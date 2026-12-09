import { controlsSheet } from '../../shared/ui/controls.component.ts';
import { html } from 'lit-html';
import { ifDefined } from 'lit-html/directives/if-defined.js';
import { repeat } from 'lit-html/directives/repeat.js';
import { withValue } from '../../lib/lit.ts';
import { when } from 'lit-html/directives/when.js';
import { styleMap } from 'lit-html/directives/style-map.js';
import { ref } from 'lit-html/directives/ref.js';

import {
    mountView,
    renderView,
    displayValue,
    type RenderView,
    type Rendering,
} from '../../lib/lit.ts';
import {
    animationFrameScheduler,
    asapScheduler,
    combineLatest,
    concat,
    defer,
    EMPTY,
    merge,
    of,
    race,
    timer,
    type Observable,
} from 'rxjs';
import {
    distinctUntilChanged,
    filter,
    ignoreElements,
    map,
    mergeMap,
    scan,
    share,
    startWith,
    switchMap,
    take,
    finalize,
    observeOn,
    tap,
    withLatestFrom,
} from 'rxjs/operators';
import { requireChild, requireElement, styleSheet, visibleViewport } from '../../lib/dom.ts';
import { fromDocumentEvent$, fromElementEvent$, observeResize$ } from '../../lib/rx.ts';
import { pointerDelta$, pointerGesture$ } from '../../shared/drag.ts';
import { reduceCarried, reduceWobble, STILL, type Wobble, type WobbleInput } from './wobble.ts';
import { reduceStretch, SLACK, type Stretch, type StretchInput } from './stretch.ts';
import type { Phase } from '../../shared/phase.ts';
import type { Side } from '../../layout/seams.ts';
import {
    RESIZE_EDGES,
    FOLDED,
    opensAbove,
    tooSmall,
    type ResizeEdge,
    type FollowGroup,
    type StoreOption,
    type SwitchGroup,
    type SwitchItem,
    type WindowGesture,
    type WindowView,
} from '../../layout/frame.ts';
import css from './window.css?inline';

const REST_MS = 90;
const SPRING_MS = 600;
// Inside the transform, after the translate: an individual rotate would turn about the canvas origin, not the grab.
const SWING =
    'rotate(calc(var(--tilt) * var(--wobble, 1))) scale(calc(var(--lift) * (1 + (var(--stretch-x) - 1) * var(--wobble, 1))), calc(var(--lift) * (1 + (var(--stretch-y) - 1) * var(--wobble, 1))))';

const sheet = styleSheet(css);

const opened$ = (
    host: HTMLElement,
    panel: HTMLElement,
    open$: Observable<boolean>,
): Observable<never> =>
    open$.pipe(
        tap(open => {
            panel.removeAttribute('data-above');
            panel.toggleAttribute('data-open', open);
        }),
        filter(open => open),
        map(() =>
            opensAbove(
                panel.getBoundingClientRect(),
                host.getBoundingClientRect(),
                visibleViewport(),
            ),
        ),
        tap(above => {
            panel.toggleAttribute('data-above', above);
            // The panel itself, not its first control: that is + or fork, and Enter would act on it. Leaving the panel then closes it.
            if (!panel.matches(':focus-within')) {
                panel.focus({ preventScroll: true });
            }
        }),
        finalize(() => {
            panel.removeAttribute('data-open');
        }),
        ignoreElements(),
    );

const TEMPLATE = () =>
    html`<div class="title">
            <span class="glyph"></span
            ><button
                class="name"
                type="button"
                aria-haspopup="true"
                aria-expanded="false"
                title="change program"
            ></button
            ><span class="wired" aria-label="wired inputs"></span><slot name="actions"></slot
            ><button class="store" type="button" aria-haspopup="true" aria-expanded="false" hidden>
                <span class="dot"></span><span class="store-name"></span></button
            ><button
                class="ui-icon console"
                type="button"
                aria-label="terminal"
                title="This window's terminal: commands that speak only to it"
            >
                <svg viewBox="0 0 12 12" aria-hidden="true">
                    <path d="M2.5 3.5 L5 6 L2.5 8.5 M6.5 8.5 H9.5"></path>
                </svg></button
            ><button
                class="ui-icon fold"
                type="button"
                aria-label="fold"
                aria-pressed="false"
                title="Fold to a strip (double-click the title)"
            >
                <svg viewBox="0 0 12 12" aria-hidden="true">
                    <path d="M3.5 5 L6 7.5 L8.5 5"></path>
                </svg></button
            ><button class="ui-icon close" type="button" aria-label="quit">
                <svg viewBox="0 0 12 12" aria-hidden="true">
                    <path d="M3.5 3.5 L8.5 8.5 M8.5 3.5 L3.5 8.5"></path>
                </svg>
            </button>
        </div>
        <div class="body"><slot></slot></div>
        <output class="size" aria-hidden="true"></output>
        <slot name="console"></slot>
        <div class="stores menu" role="dialog" aria-label="window state" tabindex="-1">
            <header
                class="stores-head"
                title="the state this window keeps: what it reads and writes"
            >
                <span class="direction" aria-hidden="true">→</span><span>Output</span
                ><button
                    class="ui-button add connections"
                    type="button"
                    title="Show every connection on the canvas (state mode, or hold W)"
                    aria-label="show connections"
                >
                    <svg viewBox="0 0 24 24" aria-hidden="true">
                        <path
                            d="M3 7 a2 2 0 1 0 4 0 a2 2 0 1 0 -4 0 M17 17 a2 2 0 1 0 4 0 a2 2 0 1 0 -4 0 M7 7 C13 7 11 17 17 17"
                        ></path>
                    </svg></button
                ><button
                    class="ui-button add"
                    type="button"
                    data-copy="false"
                    title="New empty state"
                    aria-label="new empty state"
                >
                    <svg viewBox="0 0 24 24" aria-hidden="true">
                        <path d="M12 5 V19 M5 12 H19"></path>
                    </svg></button
                ><button
                    class="ui-button add"
                    type="button"
                    data-copy="true"
                    title="Fork: continue on a copy of this state"
                    aria-label="fork this state into a copy"
                >
                    <svg viewBox="0 0 24 24" aria-hidden="true">
                        <circle cx="7" cy="5.5" r="2"></circle>
                        <circle cx="7" cy="18.5" r="2"></circle>
                        <circle cx="17" cy="5.5" r="2"></circle>
                        <path d="M7 7.5 V16.5 M17 7.5 C17 12 7 11 7 16.5"></path>
                    </svg>
                </button>
            </header>
            <ul class="options"></ul>
            <div class="follows"></div>
        </div>
        <div class="switcher menu" role="dialog" aria-label="change program" tabindex="-1">
            <header class="stores-head">
                <button
                    class="ui-icon back"
                    type="button"
                    aria-label="back to programs"
                    title="back to programs"
                    hidden
                >
                    <svg viewBox="0 0 24 24" aria-hidden="true">
                        <path d="M14 6 L8 12 L14 18"></path>
                    </svg></button
                ><span class="switch-title">Program</span
                ><button
                    class="ui-button add switch-new"
                    type="button"
                    title="New empty state"
                    aria-label="new empty state"
                    hidden
                >
                    <svg viewBox="0 0 24 24" aria-hidden="true">
                        <path d="M12 5 V19 M5 12 H19"></path>
                    </svg>
                </button>
            </header>
            <div class="switch-list"></div>
        </div>
        ${RESIZE_EDGES.map(
            edge => html`<div class=${ifDefined(`handle handle--${edge}`)}></div>`,
        )}`;

// Further than this between press and click, and the press was a drag of the title, not a click on the name.
const CLICK_SLOP = 4;

type Switching =
    | { readonly step: 'closed' }
    | { readonly step: 'programs' }
    | { readonly step: 'stores'; readonly program: string };

type SwitchAction =
    | { readonly kind: 'toggle' }
    | { readonly kind: 'close' }
    | { readonly kind: 'pick'; readonly program: string }
    | { readonly kind: 'back' };

const reduceSwitching = (state: Switching, action: SwitchAction): Switching => {
    switch (action.kind) {
        case 'toggle':
            return state.step === 'closed' ? { step: 'programs' } : { step: 'closed' };
        case 'close':
            return { step: 'closed' };
        case 'pick':
            return { step: 'stores', program: action.program };
        case 'back':
            return { step: 'programs' };
    }
};

// By attribute, not dataset: dataset wants camelCase, so a hyphenated key like follow-store never matched.
const leaves = (next: EventTarget | null, ...owners: readonly Node[]): boolean =>
    next instanceof Node && !owners.some(owner => owner === next || owner.contains(next));

const dataOf = (target: EventTarget | null, key: string): string | undefined =>
    (target instanceof Element ? target.closest(`[data-${key}]`) : null)?.getAttribute(
        `data-${key}`,
    ) ?? undefined;
const detailOf = (detail: string | undefined) =>
    withValue(detail, text => html`<span class="detail" title=${text}>${text}</span>`);

const usersLabel = (users: number): string =>
    users === 0 ? 'unused' : users === 1 ? '1 window' : `${users} windows`;
type SwitchRender = {
    readonly groups: readonly SwitchGroup[];
    readonly item: SwitchItem | undefined;
};
type FollowRender = { readonly follows: readonly FollowGroup[]; readonly expanded: string | null };
const StoreOptions = (options: readonly StoreOption[]) =>
    html`${withValue(options[0]?.type, type => html`<li class="kind">${type} states</li>`)}${repeat(
        options.map(option => option.id),
        item => item,
        id =>
            withValue(
                options.find(option => option.id === id),
                option =>
                    html`<li
                        class="option"
                        data-current=${ifDefined(option.current ? '' : undefined)}
                    >
                        ${when(
                            option.current,
                            () =>
                                html`<div class="pick">
                                    <span
                                        class="dot"
                                        style=${styleMap({ '--store': option.colour })}
                                    ></span
                                    ><input
                                        class="ui-field option-name"
                                        data-rename=${ifDefined(id)}
                                        autocomplete="off"
                                        title="rename"
                                        aria-label="name of this state"
                                        ${ref(element => {
                                            if (element instanceof HTMLInputElement) {
                                                {
                                                    displayValue(element, option.name);
                                                    (() => {
                                                        element.defaultValue = option.name;
                                                    })();
                                                }
                                            }
                                        })}
                                    /><span class="users">${usersLabel(option.users)}</span
                                    >${detailOf(option.detail)}
                                </div>`,
                            () =>
                                html`<button type="button" class="pick" data-bind=${ifDefined(id)}>
                                    <span
                                        class="dot"
                                        style=${styleMap({ '--store': option.colour })}
                                    ></span
                                    ><span class="option-name">${option.name}</span
                                    ><span class="users">${usersLabel(option.users)}</span
                                    >${detailOf(option.detail)}
                                </button>`,
                        )}${when(option.users === 0, () => html`<button type="button" class="remove" data-remove=${ifDefined(id)} aria-label=${ifDefined(`delete ${option.name}`)}>×</button>`)}
                    </li>`,
            ),
    )}`;
const FollowOptions = (state: FollowRender) =>
    when(
        state.follows.length > 0,
        () =>
            html`<p class="follow-title" title="what this window reads from other state">Inputs</p>
                ${repeat(
                    [...new Set(state.follows.map(group => group.input))],
                    item => item,
                    input => {
                        const groups = () => state.follows.filter(group => group.input === input);
                        const current = () =>
                            groups()
                                .flatMap(group => group.options)
                                .find(option => option.current);
                        const open = () => state.expanded === input;
                        const label = () => groups()[0]?.label ?? input;
                        const setAside = () =>
                            groups().find(group => group.setAside !== null)?.setAside ?? null;
                        return html`<button
                                type="button"
                                class="input-line"
                                data-set-aside=${ifDefined(setAside() === null ? undefined : '')}
                                data-expand=${ifDefined(input)}
                                aria-expanded=${ifDefined(open())}
                                title=${ifDefined(open() ? 'close the list' : `choose what ${label()} follows`)}
                            >
                                <span class="direction" aria-hidden="true">←</span
                                ><span class="input-name">${label()}</span
                                ><span class="type">${groups()[0]?.type ?? ''}</span
                                ><span
                                    class="dot"
                                    data-none=${ifDefined(current() === undefined ? '' : undefined)}
                                    style=${styleMap({ '--store': current()?.colour ?? '' })}
                                ></span
                                ><span class="option-name">${current()?.name ?? 'None'}</span
                                >${when(setAside() !== null, () => html`<span class="aside">read on ${setAside()}</span>`)}<span
                                    class="chevron"
                                    aria-hidden="true"
                                ></span></button
                            >${when(
                                open(),
                                () =>
                                    html`<div class="input-list">
                                        ${when(groups()[0]?.optional === true, () => html`<button type="button" class="pick follow none" data-unfollow=${ifDefined(input)} data-current=${ifDefined(current() === undefined ? '' : undefined)} aria-pressed=${ifDefined(current() === undefined)}><span class="dot"></span><span class="option-name">None</span></button>`)}${repeat(
                                            groups(),
                                            item => item,
                                            group =>
                                                html`${when(groups().length > 1, () => html`<p class="source-title">${group.title}</p>`)}${repeat(
                                                    group.options,
                                                    item => item,
                                                    option =>
                                                        html`<button
                                                            type="button"
                                                            class="pick follow"
                                                            data-follow-store=${ifDefined(option.id)}
                                                            data-follow-input=${ifDefined(input)}
                                                            data-follow-source=${ifDefined(group.source)}
                                                            data-current=${ifDefined(option.current ? '' : undefined)}
                                                            aria-pressed=${ifDefined(option.current)}
                                                        >
                                                            <span
                                                                class="dot"
                                                                style=${styleMap({ '--store': option.colour })}
                                                            ></span
                                                            ><span class="option-name"
                                                                >${option.name}</span
                                                            ><span class="users"
                                                                >${usersLabel(option.users)}</span
                                                            >
                                                        </button>`,
                                                )}`,
                                        )}
                                    </div>`,
                            )}`;
                    },
                )}`,
    );
const SwitchOptions = (state: SwitchRender) =>
    withValue(
        state.item,
        item =>
            repeat(
                item.stores ?? [],
                item => item,
                store =>
                    html`<button
                        type="button"
                        class="pick switch-row"
                        data-program=${ifDefined(item.id)}
                        data-width=${ifDefined(item.minimum.width)}
                        data-height=${ifDefined(item.minimum.height)}
                        data-stateful="true"
                        data-store=${ifDefined(store.id)}
                    >
                        <span class="dot" style=${styleMap({ '--store': store.colour })}></span
                        ><span class="option-name">${store.name}</span
                        ><span class="users">${usersLabel(store.users)}</span>
                    </button>`,
            ),
        repeat(
            state.groups,
            item => item,
            group =>
                html`<p class="switch-group">${group.title}</p>
                    ${repeat(
                        group.items,
                        item => item,
                        entry =>
                            html`<button
                                type="button"
                                class="pick switch-row"
                                data-current=${ifDefined(entry.current ? '' : undefined)}
                                data-program=${ifDefined(entry.id)}
                                data-width=${ifDefined(entry.minimum.width)}
                                data-height=${ifDefined(entry.minimum.height)}
                                data-stateful=${ifDefined(String(entry.stores !== null))}
                            >
                                <svg viewBox="0 0 24 24" aria-hidden="true">
                                    <path d=${ifDefined(entry.icon)}></path></svg
                                ><span class="option-name">${entry.title}</span
                                ><span class="users">${entry.current ? 'open here' : ''}</span>
                            </button>`,
                    )}`,
        ),
    );

const sameView = (a: WindowView, b: WindowView): boolean =>
    a.kind === b.kind &&
    a.frame === b.frame &&
    a.focused === b.focused &&
    a.selected === b.selected &&
    a.receded === b.receded &&
    a.folded === b.folded &&
    a.wired === b.wired &&
    a.far === b.far;

export class HksWindow extends HTMLElement {
    readonly gestures$: Observable<WindowGesture>;
    readonly selectionToggles$: Observable<void>;
    readonly hovers$: Observable<boolean>;
    readonly shakes$: Observable<void>;
    private readonly wobbles$: Observable<Wobble>;
    private readonly pulls$: Observable<{
        readonly phase: Phase;
        readonly edge: ResizeEdge;
        readonly x: number;
        readonly y: number;
    }>;

    private readonly name: HTMLElement;
    private readonly glyph: HTMLElement;
    private readonly shadow: ShadowRoot;
    private readonly expanded$: Observable<string | null>;
    readonly stateModes$: Observable<void>;
    readonly consoles$: Observable<void>;
    readonly approaches$: Observable<void>;
    // This window's own menu, apart from one opened from state mode, which alone keeps the mode on.
    readonly menus$: Observable<boolean>;
    private readonly switching$: Observable<SwitchAction>;

    private readonly rendering: Rendering;

    private readonly glyphView: RenderView<string | null>;
    private readonly optionView: RenderView<readonly StoreOption[]>;
    private readonly followView: RenderView<FollowRender>;
    private readonly switchView: RenderView<SwitchRender>;

    constructor() {
        super();

        const shadow = this.attachShadow({ mode: 'open' });
        shadow.adoptedStyleSheets = [controlsSheet, sheet];
        this.rendering = mountView(shadow, () => TEMPLATE());

        this.shadow = shadow;
        this.name = requireChild(shadow, '.name');
        this.glyph = requireChild(shadow, '.glyph');
        this.glyphView = renderView<string | null>(this.glyph, null, icon =>
            withValue(
                icon,
                path =>
                    html`<svg viewBox="0 0 24 24" aria-hidden="true">
                        <path d=${ifDefined(path)}></path>
                    </svg>`,
            ),
        );
        this.optionView = renderView<readonly StoreOption[]>(
            requireChild(shadow, '.options'),
            [],
            StoreOptions,
        );
        this.followView = renderView<FollowRender>(
            requireChild(shadow, '.follows'),
            { follows: [], expanded: null },
            FollowOptions,
        );
        this.switchView = renderView<SwitchRender>(
            requireChild(shadow, '.switch-list'),
            { groups: [], item: undefined },
            SwitchOptions,
        );

        const chip = requireChild(shadow, '.store');
        const popover = requireChild(shadow, '.stores');
        const inside = (event: Event): boolean =>
            event.composedPath().includes(popover) || event.composedPath().includes(chip);

        const connections = requireChild(shadow, '.connections');

        this.menus$ = merge(
            fromElementEvent$(chip, 'click').pipe(map(() => 'toggle' as const)),
            fromElementEvent$(connections, 'click').pipe(map(() => 'close' as const)),
            fromDocumentEvent$('pointerdown').pipe(
                filter(event => !inside(event)),
                map(() => 'close' as const),
            ),
            fromDocumentEvent$('keydown').pipe(
                filter(({ key }) => key === 'Escape'),
                map(() => 'close' as const),
            ),
            merge(fromElementEvent$(popover, 'focusout'), fromElementEvent$(chip, 'focusout')).pipe(
                filter(({ relatedTarget }) => leaves(relatedTarget, popover, chip)),
                map(() => 'close' as const),
            ),
            // Not after + or fork: the new store's name is focused next, so it can be named straight away.
            fromElementEvent$(popover, 'click').pipe(
                filter(
                    ({ target }) =>
                        dataOf(target, 'bind') !== undefined ||
                        dataOf(target, 'follow-store') !== undefined,
                ),
                map(() => 'close' as const),
            ),
        ).pipe(
            scan((open: boolean, action) => (action === 'toggle' ? !open : false), false),
            startWith(false),
            distinctUntilChanged(),
            share(),
        );

        this.stateModes$ = fromElementEvent$(connections, 'click').pipe(map(() => undefined));
        this.consoles$ = fromElementEvent$(requireChild(shadow, '.console'), 'click').pipe(
            map(() => undefined),
        );

        this.approaches$ = fromElementEvent$(chip, 'click').pipe(
            map(() => ({ shown: this.getBoundingClientRect().width, laid: this.offsetWidth })),
            filter(({ shown, laid }) => tooSmall(shown, laid)),
            map(() => undefined),
        );

        this.expanded$ = merge(
            fromElementEvent$(popover, 'click').pipe(
                mergeMap(({ target }) => {
                    const input = dataOf(target, 'expand');

                    return input === undefined ? EMPTY : of({ kind: 'toggle' as const, input });
                }),
            ),
            fromElementEvent$(popover, 'click').pipe(
                filter(
                    ({ target }) =>
                        dataOf(target, 'follow-store') !== undefined ||
                        dataOf(target, 'unfollow') !== undefined,
                ),
                map(() => ({ kind: 'close' as const, input: null })),
            ),
            this.menus$.pipe(
                filter(open => !open),
                map(() => ({ kind: 'close' as const, input: null })),
            ),
        ).pipe(
            scan(
                (open: string | null, action): string | null =>
                    action.kind === 'toggle' && open !== action.input ? action.input : null,
                null,
            ),
            startWith(null),
            distinctUntilChanged(),
        );

        const name = this.name;
        const switcher = requireChild(shadow, '.switcher');
        const insideSwitcher = (event: Event): boolean =>
            event.composedPath().includes(switcher) || event.composedPath().includes(name);
        const rowOf = (target: EventTarget | null): HTMLElement | null => {
            const row =
                target instanceof Element ? target.closest('.switch-row, .switch-new') : null;

            return row instanceof HTMLElement ? row : null;
        };

        // Shared: the picker's steps and the replace it ends in read one sequence of clicks.
        this.switching$ = merge(
            merge(
                fromElementEvent$(name, 'pointerdown').pipe(
                    filter(event => !event.shiftKey),
                    switchMap(down =>
                        // On the title, not the name: the drag captures the pointer there, and the click follows it.
                        fromElementEvent$(requireChild(shadow, '.title'), 'click').pipe(
                            take(1),
                            filter(
                                up =>
                                    Math.hypot(
                                        up.clientX - down.clientX,
                                        up.clientY - down.clientY,
                                    ) < CLICK_SLOP,
                            ),
                        ),
                    ),
                ),
                // A click from the keyboard has no press before it.
                fromElementEvent$(name, 'click').pipe(filter(({ detail }) => detail === 0)),
            ).pipe(map((): SwitchAction => ({ kind: 'toggle' }))),
            fromDocumentEvent$('pointerdown').pipe(
                filter(event => !insideSwitcher(event)),
                map((): SwitchAction => ({ kind: 'close' })),
            ),
            fromDocumentEvent$('keydown').pipe(
                filter(({ key }) => key === 'Escape'),
                map((): SwitchAction => ({ kind: 'close' })),
            ),
            merge(
                fromElementEvent$(switcher, 'focusout'),
                fromElementEvent$(name, 'focusout'),
            ).pipe(
                filter(({ relatedTarget }) => leaves(relatedTarget, switcher, name)),
                map((): SwitchAction => ({ kind: 'close' })),
            ),
            fromElementEvent$(requireChild(shadow, '.back'), 'click').pipe(
                map((): SwitchAction => ({ kind: 'back' })),
            ),
            fromElementEvent$(switcher, 'click').pipe(
                mergeMap(({ target }): Observable<SwitchAction> => {
                    const row = rowOf(target);
                    const program = row?.dataset['program'];

                    if (row === null || program === undefined) {
                        return EMPTY;
                    }

                    return row.dataset['stateful'] === 'true' && row.dataset['store'] === undefined
                        ? of({ kind: 'pick', program })
                        : of({ kind: 'close' });
                }),
            ),
        ).pipe(share());

        this.hovers$ = merge(
            fromElementEvent$(this, 'pointerenter').pipe(map(() => true)),
            fromElementEvent$(this, 'pointerleave').pipe(map(() => false)),
        );

        this.selectionToggles$ = fromElementEvent$(this, 'pointerdown', { capture: true }).pipe(
            switchMap(down =>
                down.isPrimary && down.button === 0 && down.shiftKey
                    ? fromElementEvent$(this, 'click', { capture: true }).pipe(
                          take(1),
                          filter(
                              click =>
                                  click.detail > 0 &&
                                  Math.hypot(
                                      click.clientX - down.clientX,
                                      click.clientY - down.clientY,
                                  ) < CLICK_SLOP,
                          ),
                      )
                    : EMPTY,
            ),
            tap(event => {
                event.preventDefault();
                event.stopImmediatePropagation();
            }),
            map(() => undefined),
        );

        const swings$ = pointerGesture$(
            requireChild(shadow, '.title'),
            event => !event.shiftKey,
        ).pipe(
            map(({ phase, event }): WobbleInput => {
                if (phase === 'release') {
                    return { kind: 'release' };
                }
                if (phase === 'move') {
                    return { kind: 'move', x: event.clientX, at: event.timeStamp };
                }
                const box = this.getBoundingClientRect();

                return {
                    kind: 'grab',
                    x: event.clientX,
                    at: event.timeStamp,
                    offset: event.clientX - box.left,
                    width: box.width,
                };
            }),
            share(),
        );
        this.wobbles$ = merge(
            swings$,
            swings$.pipe(
                filter(({ kind }) => kind === 'move'),
                switchMap(() => timer(REST_MS).pipe(map((): WobbleInput => ({ kind: 'rest' })))),
            ),
        ).pipe(scan(reduceWobble, STILL), share());
        this.shakes$ = this.wobbles$.pipe(
            map(({ shaken }) => shaken),
            distinctUntilChanged(),
            filter(shaken => shaken),
            map(() => undefined),
        );
        this.pulls$ = merge(
            ...RESIZE_EDGES.map(edge =>
                pointerGesture$(
                    requireChild(shadow, `.handle--${edge}`),
                    event => !event.shiftKey,
                ).pipe(
                    map(({ phase, event }) => ({
                        phase,
                        edge,
                        x: event.clientX,
                        y: event.clientY,
                    })),
                ),
            ),
        ).pipe(share());

        const resize = (edge: ResizeEdge) =>
            pointerDelta$(requireChild(shadow, `.handle--${edge}`), event => !event.shiftKey).pipe(
                map(({ dx, dy }): WindowGesture => ({ kind: 'resize', edge, dx, dy })),
            );

        this.gestures$ = merge(
            pointerDelta$(requireChild(shadow, '.title'), event => !event.shiftKey).pipe(
                map(({ dx, dy }): WindowGesture => ({ kind: 'move', dx, dy })),
            ),
            ...RESIZE_EDGES.map(resize),
            fromElementEvent$(this, 'pointerdown').pipe(
                filter(event => !event.shiftKey),
                map((): WindowGesture => ({ kind: 'raise' })),
            ),
            // The button sits inside the drag handle; its press must not also drag.
            fromElementEvent$(requireChild(shadow, '.fold'), 'click').pipe(
                map((): WindowGesture => ({ kind: 'fold' })),
            ),
            fromElementEvent$(requireChild(shadow, '.title'), 'dblclick').pipe(
                filter(({ target }) =>
                    target instanceof Element
                        ? target.closest('.store, .close, .fold, .console, slot') === null
                        : true,
                ),
                map((): WindowGesture => ({ kind: 'fold' })),
            ),
            merge(
                fromElementEvent$(requireChild(shadow, '.close'), 'pointerdown'),
                fromElementEvent$(requireChild(shadow, '.fold'), 'pointerdown'),
                fromElementEvent$(requireChild(shadow, '.console'), 'pointerdown'),
            ).pipe(
                tap(event => {
                    event.stopPropagation();
                }),
                ignoreElements(),
            ),
            fromElementEvent$(requireChild(shadow, '.close'), 'click').pipe(
                map((): WindowGesture => ({ kind: 'quit' })),
            ),
            // The chip and a program's ⋯ sit inside the drag handle too; they raise by themselves, so their menu is not under a neighbour.
            merge(
                fromElementEvent$(chip, 'pointerdown'),
                fromElementEvent$(requireChild(shadow, 'slot[name="actions"]'), 'pointerdown'),
            ).pipe(
                tap(event => {
                    event.stopPropagation();
                }),
                map((): WindowGesture => ({ kind: 'raise' })),
            ),
            fromElementEvent$(popover, 'click').pipe(
                mergeMap(({ target }): Observable<WindowGesture> => {
                    const input = dataOf(target, 'unfollow');

                    return input === undefined ? EMPTY : of({ kind: 'unfollow', input });
                }),
            ),
            fromElementEvent$(popover, 'click').pipe(
                mergeMap(({ target }): Observable<WindowGesture> => {
                    const row =
                        target instanceof Element ? target.closest('[data-follow-store]') : null;

                    return row instanceof HTMLElement &&
                        row.dataset['followStore'] !== undefined &&
                        row.dataset['followInput'] !== undefined &&
                        row.dataset['followSource'] !== undefined
                        ? of({
                              kind: 'follow',
                              input: row.dataset['followInput'],
                              source: row.dataset['followSource'],
                              store: row.dataset['followStore'],
                          })
                        : EMPTY;
                }),
            ),
            fromElementEvent$(popover, 'click').pipe(
                mergeMap(({ target }): Observable<WindowGesture> => {
                    const bind = dataOf(target, 'bind');
                    const remove = dataOf(target, 'remove');
                    const copy = dataOf(target, 'copy');

                    return bind !== undefined
                        ? of({ kind: 'bind-store', store: bind })
                        : remove !== undefined
                          ? of({ kind: 'remove-store', store: remove })
                          : copy !== undefined
                            ? of({ kind: 'add-store', copy: copy === 'true' })
                            : EMPTY;
                }),
            ),
            // The row carries what it stands for: the window holds no data about programs.
            fromElementEvent$(switcher, 'click').pipe(
                mergeMap(({ target }): Observable<WindowGesture> => {
                    const row = rowOf(target);
                    const program = row?.dataset['program'];

                    if (row === null || program === undefined) {
                        return EMPTY;
                    }

                    const store = row.dataset['store'];
                    const chosen = row.dataset['stateful'] !== 'true' || store !== undefined;
                    const minimum = {
                        width: Number(row.dataset['width'] ?? 0),
                        height: Number(row.dataset['height'] ?? 0),
                    };

                    return chosen
                        ? of({
                              kind: 'replace',
                              program,
                              store: store === '' || store === undefined ? null : store,
                              minimum,
                          })
                        : EMPTY;
                }),
            ),
            fromElementEvent$(popover, 'change').pipe(
                mergeMap(({ target }): Observable<WindowGesture> => {
                    const store =
                        target instanceof HTMLInputElement ? target.dataset['rename'] : undefined;

                    return target instanceof HTMLInputElement && store !== undefined
                        ? of({ kind: 'rename-store', store, name: target.value })
                        : EMPTY;
                }),
            ),
            // offset*, not getBoundingClientRect: the size in world units, before the zoom.
            observeResize$(this).pipe(
                map((): WindowGesture => ({
                    kind: 'measure',
                    width: this.offsetWidth,
                    height: this.offsetHeight,
                })),
            ),
        );
    }

    // An icon is path data on a 24x24 viewBox, built as nodes so it can never be markup.
    label(title: string, icon: string | null): this {
        this.name.textContent = title;

        this.glyphView.update(icon);

        return this;
    }

    // The owner keeps the window mounted until this completes, then tears it down.
    disappear$(): Observable<void> {
        return defer(() => {
            this.inert = true;
            this.toggleAttribute('data-closing', true);

            return window.matchMedia('(prefers-reduced-motion: reduce)').matches
                ? of(undefined)
                : race(
                      fromElementEvent$(this, 'animationend').pipe(
                          filter(
                              event =>
                                  event.target === this &&
                                  event.animationName === 'program-disappear',
                          ),
                      ),
                      // A detached/hidden surface may never dispatch animationend.
                      timer(360),
                  ).pipe(
                      take(1),
                      map(() => undefined),
                  );
        }).pipe(
            finalize(() => {
                this.inert = false;
                this.removeAttribute('data-closing');
            }),
        );
    }

    connect$(
        view$: Observable<WindowView>,
        stores$: Observable<readonly StoreOption[] | null> = of(null),
        programs$: Observable<readonly SwitchGroup[] | null> = of(null),
        follows$: Observable<readonly FollowGroup[] | null> = of(null),
        manage$: Observable<boolean> = EMPTY,
        meets$: Observable<Side> = EMPTY,
        carried$: Observable<number | null> = EMPTY,
    ): Observable<void> {
        const shadow = this.shadow;
        const chip = requireChild(shadow, '.store');
        const popover = requireChild(shadow, '.stores');
        const options = requireChild(shadow, '.options');
        const switcher = requireChild(shadow, '.switcher');
        const back = requireChild(shadow, '.back');
        const fresh = requireChild(shadow, '.switch-new');
        const heading = requireChild(shadow, '.switch-title');
        const name = this.name;
        const sized = (row: HTMLElement, { id, minimum }: SwitchItem): HTMLElement => {
            row.dataset['program'] = id;
            row.dataset['width'] = String(minimum.width);
            row.dataset['height'] = String(minimum.height);

            return row;
        };

        const switched$ = combineLatest([
            this.switching$.pipe(
                scan(reduceSwitching, { step: 'closed' }),
                startWith<Switching>({ step: 'closed' }),
            ),
            programs$,
        ]).pipe(share());

        const drawer = requireElement(shadow, 'slot[name="console"]', HTMLSlotElement);
        const sameWobble = (a: Wobble, b: Wobble) =>
            a.held === b.held && a.tilt === b.tilt && a.origin === b.origin;
        const sameStretch = (a: Stretch, b: Stretch) =>
            a.x === b.x &&
            a.y === b.y &&
            a.origin === b.origin &&
            a.grabbed === b.grabbed &&
            a.size?.width === b.size?.width &&
            a.size?.height === b.size?.height &&
            a.size?.smallest === b.size?.smallest;
        const sizeReadout = requireChild(shadow, '.size');
        const frame$ = view$.pipe(map(({ frame }) => frame));
        const zoomOf = () =>
            Number(getComputedStyle(this).getPropertyValue('--workspace-zoom')) || 1;

        return merge(
            this.rendering.lifetime$,
            this.pulls$.pipe(
                // After the fold: the frame read must be the one this very pull made.
                observeOn(asapScheduler),
                withLatestFrom(frame$),
                mergeMap(([{ phase, edge, x, y }, frame]): Observable<StretchInput> =>
                    phase === 'grab'
                        ? of({ kind: 'grab', edge, x, y, frame })
                        : phase === 'move'
                          ? of({ kind: 'move', x, y, frame, zoom: zoomOf() })
                          : concat(
                                of<StretchInput>({ kind: 'release' }),
                                timer(SPRING_MS).pipe(map((): StretchInput => ({ kind: 'clear' }))),
                            ),
                ),
                scan(reduceStretch, SLACK),
                distinctUntilChanged(sameStretch),
                tap(({ x, y, origin, grabbed, size }) => {
                    this.toggleAttribute('data-pulled', grabbed !== null);
                    sizeReadout.textContent =
                        size === null
                            ? ''
                            : `${Math.round(size.width)} × ${Math.round(size.height)}${size.smallest ? ' · smallest' : ''}`;
                    sizeReadout.toggleAttribute('data-smallest', size?.smallest === true);
                    this.style.setProperty('--stretch-x', x.toFixed(4));
                    this.style.setProperty('--stretch-y', y.toFixed(4));
                    if (origin === null) {
                        this.style.removeProperty('--stretch-origin');
                    } else {
                        this.style.setProperty('--stretch-origin', origin);
                    }
                }),
                ignoreElements(),
            ),
            meets$.pipe(
                switchMap(side =>
                    concat(
                        of(side),
                        race(
                            fromElementEvent$(this, 'animationend').pipe(
                                filter(({ animationName }) => animationName === 'bump'),
                            ),
                            timer(SPRING_MS),
                        ).pipe(
                            take(1),
                            map(() => null),
                        ),
                    ),
                ),
                tap(side => {
                    if (side === null) {
                        this.removeAttribute('data-bump');
                    } else {
                        this.setAttribute('data-bump', side);
                    }
                }),
                ignoreElements(),
            ),
            merge(
                this.wobbles$,
                carried$.pipe(
                    switchMap(x =>
                        x === null
                            ? of(null)
                            : concat(of(x), timer(REST_MS * 2).pipe(map(() => null))),
                    ),
                    map(x => ({ x, at: performance.now() })),
                    scan(reduceCarried, STILL),
                ),
            ).pipe(
                distinctUntilChanged(sameWobble),
                tap(({ held, tilt, origin }) => {
                    this.toggleAttribute('data-held', held);
                    this.style.setProperty('--tilt', `${tilt.toFixed(2)}deg`);
                    this.style.setProperty('--grab-x', `${(origin * 100).toFixed(1)}%`);
                }),
                ignoreElements(),
            ),
            fromElementEvent$(drawer, 'slotchange').pipe(
                map(() => drawer.assignedElements().length > 0),
                tap(open => {
                    this.toggleAttribute('data-console', open);
                }),
                ignoreElements(),
            ),
            this.glyphView.lifetime$,
            this.optionView.lifetime$,
            this.followView.lifetime$,
            this.switchView.lifetime$,
            merge(
                switched$.pipe(
                    tap(([state, groups]) => {
                        const item =
                            state.step === 'stores'
                                ? groups
                                      ?.flatMap(({ items }) => items)
                                      .find(({ id }) => id === state.program)
                                : undefined;
                        const open = groups !== null && state.step !== 'closed';

                        name.toggleAttribute('data-switchable', groups !== null);
                        name.setAttribute('aria-expanded', String(open));

                        if (!open || groups === null) {
                            return;
                        }

                        back.hidden = item === undefined;
                        fresh.hidden = item === undefined;

                        this.switchView.update({ groups, item });
                        heading.textContent = item?.title ?? 'Program';
                        if (item !== undefined) {
                            sized(fresh, item);
                            fresh.dataset['stateful'] = 'true';
                            fresh.dataset['store'] = '';
                        }
                    }),
                ),
                combineLatest([stores$, follows$, this.expanded$]).pipe(
                    tap(([stores, follows, expanded]) => {
                        const current =
                            stores?.find(option => option.current) ??
                            follows
                                ?.flatMap(({ options: list }) => list)
                                .find(option => option.current);
                        chip.hidden = current === undefined;
                        popover.toggleAttribute('data-own', stores !== null);

                        if (current === undefined) {
                            return;
                        }

                        if (!(shadow.activeElement instanceof HTMLInputElement)) {
                            this.followView.update({ follows: follows ?? [], expanded });
                        }

                        chip.style.setProperty('--store', current.colour);
                        chip.title = `${current.name}: shared with ${current.users - 1} other window${current.users === 2 ? '' : 's'}`;
                        chip.toggleAttribute('data-shared', current.users > 1);
                        chip.toggleAttribute('data-quiet', !current.kept && current.users <= 1);

                        const label = chip.querySelector('.store-name');

                        if (label !== null) {
                            label.textContent = current.name;
                        }

                        // Not while a name is being typed: rebuilding the list would take the input away.
                        if (
                            stores !== null &&
                            !(shadow.activeElement instanceof HTMLInputElement)
                        ) {
                            this.optionView.update(stores);
                        }
                    }),
                ),
                opened$(
                    this,
                    switcher,
                    switched$.pipe(
                        map(([state, groups]) => groups !== null && state.step !== 'closed'),
                        distinctUntilChanged(),
                    ),
                ),
                manage$.pipe(
                    distinctUntilChanged(),
                    tap(open => {
                        chip.setAttribute('aria-expanded', String(open));
                    }),
                ),
                opened$(this, popover, manage$.pipe(distinctUntilChanged())),
                this.expanded$.pipe(
                    filter(input => input !== null),
                    observeOn(animationFrameScheduler),
                    tap(() => {
                        popover.querySelector('.input-list')?.scrollIntoView({
                            block: 'nearest',
                            behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches
                                ? 'auto'
                                : 'smooth',
                        });
                    }),
                ),
                // Captured, so the binding is read before the add is applied, whichever listener runs first.
                fromElementEvent$(popover, 'click', { capture: true }).pipe(
                    filter(({ target }) => dataOf(target, 'copy') !== undefined),
                    map(() => {
                        const name = options.querySelector('input.option-name');

                        return name instanceof HTMLInputElement
                            ? name.dataset['rename']
                            : undefined;
                    }),
                    switchMap(was =>
                        stores$.pipe(
                            map(stores => stores?.find(option => option.current)?.id),
                            filter(id => id !== undefined && id !== was),
                            take(1),
                        ),
                    ),
                    tap(() => {
                        const name = options.querySelector('input.option-name');

                        if (name instanceof HTMLInputElement) {
                            name.focus();
                            name.select();
                        }
                    }),
                ),
                fromElementEvent$(popover, 'keydown').pipe(
                    tap(event => {
                        const { target } = event;

                        if (!(target instanceof HTMLInputElement)) {
                            return;
                        }

                        // Escape puts the old name back first, so the blur that follows changes nothing.
                        if (event.key === 'Escape') {
                            target.value = target.defaultValue;
                        }

                        if (event.key === 'Enter' || event.key === 'Escape') {
                            event.preventDefault();
                            target.blur();
                        }
                    }),
                ),
                view$.pipe(
                    distinctUntilChanged(sameView),
                    tap(
                        ({
                            kind,
                            frame,
                            focused,
                            selected = false,
                            receded = false,
                            folded = false,
                            wired = 0,
                            far = false,
                        }) => {
                            this.toggleAttribute('data-folded', folded);
                            this.toggleAttribute('data-far', far && !folded);
                            requireChild(this.shadow, '.fold').setAttribute(
                                'aria-pressed',
                                String(folded),
                            );
                            requireChild(this.shadow, '.wired').textContent =
                                folded && wired > 0 ? String(wired) : '';
                            this.toggleAttribute('data-receded', receded);
                            this.toggleAttribute('data-focused', focused);
                            this.toggleAttribute('data-selected', selected);
                            this.toggleAttribute('data-fitted', kind === 'fitted');
                            this.style.transform = `translate(${frame.x.toFixed(0)}px, ${frame.y.toFixed(0)}px) ${SWING}`;
                            this.style.zIndex = frame.z.toFixed(0);

                            if (kind === 'fitted') {
                                this.style.removeProperty('width');
                                this.style.removeProperty('height');

                                return;
                            }

                            this.style.setProperty('--open-width', `${frame.width.toFixed(0)}px`);
                            this.style.setProperty('--open-height', `${frame.height.toFixed(0)}px`);
                            this.style.width = `${(folded ? FOLDED.width : frame.width).toFixed(0)}px`;
                            this.style.height = `${(folded ? FOLDED.height : frame.height).toFixed(0)}px`;
                        },
                    ),
                ),
            ).pipe(map(() => undefined)),
        );
    }
}

customElements.define('hks-window', HksWindow);
