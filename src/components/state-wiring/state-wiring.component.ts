import { controlsSheet } from '../../shared/ui/controls.component.ts';
import { html } from 'lit-html';
import { ifDefined } from 'lit-html/directives/if-defined.js';
import { styleMap } from 'lit-html/directives/style-map.js';
import { repeat } from 'lit-html/directives/repeat.js';
import { when } from 'lit-html/directives/when.js';
import { withValue } from '../../lib/lit.ts';

import { renderView, type RenderView } from '../../lib/lit.ts';
import {
    animationFrames,
    combineLatest,
    concat,
    EMPTY,
    merge,
    of,
    timer,
    type Observable,
} from 'rxjs';
import {
    distinctUntilChanged,
    filter,
    map,
    mergeMap,
    scan,
    share,
    shareReplay,
    startWith,
    switchMap,
    tap,
    withLatestFrom,
} from 'rxjs/operators';
import { requireChild, requireElement, styleSheet } from '../../lib/dom.ts';
import { fromElementEvent$, fromDocumentEvent$ } from '../../lib/rx.ts';
import { pointerGesture$ } from '../../shared/drag.ts';
import { type Phase } from '../../shared/phase.ts';
import { cablePath, HANGING, swung, type Cable } from './cable.ts';
import {
    anchorOf,
    connectionOf,
    SPARK,
    type Previews,
    type GroupRow,
    type Socket,
    readoutOf,
    valueText,
    type Flow,
    type WiringEvent,
    type WiringView,
} from './wiring.ts';
import css from './state-wiring.css?inline';

const sheet = styleSheet(css);
const LANDING_MS = 600;

type Drag = {
    readonly start: string | null;
    readonly over: string | null;
    readonly group: string | null;
    readonly phase: Phase;
    readonly at: { readonly x: number; readonly y: number };
    readonly cancelled: boolean;
};

const released: Drag = {
    start: null,
    over: null,
    group: null,
    phase: 'release',
    at: { x: 0, y: 0 },
    cancelled: false,
};

const closestData = (target: EventTarget | null, name: string) =>
    target instanceof Element
        ? (target.closest(`[data-${name}]`)?.getAttribute(`data-${name}`) ?? null)
        : null;

const keyOf = (target: EventTarget | null) => closestData(target, 'jack');

const focusedIn = (shadow: ShadowRoot) => {
    const active = shadow.activeElement;

    return ['group', 'picker', 'jack', 'manage', 'choice'].flatMap(name => {
        const value = active?.getAttribute(`data-${name}`);
        const option = active?.getAttribute('data-value');

        return value === null || value === undefined
            ? []
            : [
                  name === 'choice'
                      ? `[data-choice="${CSS.escape(value)}"][data-value="${CSS.escape(option ?? '')}"]`
                      : `[data-${name}="${CSS.escape(value)}"]`,
              ];
    })[0];
};

type WiringRender = {
    readonly view: WiringView | null;
    readonly rows: readonly (Socket | GroupRow)[];
};
const socketOf = (row: Socket | GroupRow | undefined): Socket | undefined =>
    row !== undefined && 'end' in row ? row : undefined;
const groupOf = (row: Socket | GroupRow | undefined): GroupRow | undefined =>
    row !== undefined && !('end' in row) ? row : undefined;

const withNone = ({ options, current }: Socket) => {
    const none = { id: '', name: 'None', colour: 'var(--muted)', hint: '' };

    return current === ''
        ? [none, ...options]
        : [...options.slice(0, 1), none, ...options.slice(1)];
};

const SocketRow = (props: { readonly socket: Socket }) =>
    html`<div
        class=${ifDefined(`socket ${props.socket.end.kind === 'store' ? 'output' : 'input'}`)}
        data-socket=${ifDefined(props.socket.key)}
        data-side=${ifDefined(props.socket.side)}
        data-member=${ifDefined(props.socket.group !== null ? '' : undefined)}
        ?data-lit=${props.socket.lit === true}
        style=${styleMap({
            left: `${props.socket.x}px`,
            top: `${props.socket.y}px`,
            'z-index': String(props.socket.z),
            '--socket-width': `${props.socket.width}px`,
            '--store': props.socket.colour,
        })}
    >
        <button
            type="button"
            class="jack ui-jack"
            data-jack=${ifDefined(props.socket.key)}
            data-type=${ifDefined(props.socket.type ?? undefined)}
            aria-label=${ifDefined(`connect ${props.socket.title}${props.socket.type === null ? '' : `, a ${props.socket.type}`}`)}
            title=${ifDefined(`drag to connect ${props.socket.title}`)}
        ></button
        ><span
            >${props.socket.title}${when(
                props.socket.type !== null,
                () => html`<small class="type">${props.socket.type}</small>`,
            )}</span
        ><button
            type="button"
            class="selector"
            data-picker=${ifDefined(props.socket.key)}
            role="combobox"
            aria-haspopup="listbox"
            aria-expanded="false"
            aria-label=${ifDefined(`${props.socket.title} state`)}
        >
            ${
                props.socket.options.find(option => option.id === props.socket.current)?.name ??
                'None'
            }
        </button>
        <div
            class="choices"
            role="listbox"
            aria-label=${ifDefined(`${props.socket.title} states`)}
            style=${styleMap({ 'max-height': `${props.socket.menu.height}px` })}
            data-above=${ifDefined(props.socket.menu.above ? '' : undefined)}
        >
            ${repeat(
                props.socket.optional ? withNone(props.socket) : props.socket.options,
                item => item,
                option =>
                    html`<button
                        type="button"
                        class="choice"
                        data-choice=${ifDefined(props.socket.key)}
                        data-value=${ifDefined(option.id)}
                        role="option"
                        aria-selected=${ifDefined(option.id === props.socket.current)}
                        style=${styleMap({ '--choice-colour': option.colour })}
                    >
                        <span class="name">${option.name}</span>${
                            option.hint !== ''
                                ? html`<small class="via">${option.hint}</small>`
                                : ''
                        }<span class="preview" aria-hidden="true"
                            ><svg
                                class="spark"
                                viewBox=${`0 0 ${SPARK.width} ${SPARK.height}`}
                                preserveAspectRatio="none"
                            >
                                <path></path></svg
                            ><span class="at"></span
                        ></span>
                    </button>`,
            )}
        </div>
        ${when(props.socket.end.kind === 'store', () => html`<button type="button" class="manage" data-manage=${ifDefined(props.socket.window)} aria-label="manage output state">⋯</button>`)}
    </div>`;
const GroupPill = (props: { readonly group: GroupRow }) =>
    html`<button
        type="button"
        class="group"
        data-group=${ifDefined(props.group.key)}
        data-side=${ifDefined(props.group.side)}
        data-bound=${ifDefined(props.group.bound > 0 ? '' : undefined)}
        ?data-folded=${props.group.folded}
        ?data-lit=${props.group.lit === true}
        style=${styleMap({
            left: `${props.group.x}px`,
            top: `${props.group.y}px`,
            'z-index': String(props.group.z),
            '--socket-width': `${props.group.width}px`,
            '--store': props.group.colour,
        })}
        aria-expanded=${ifDefined(props.group.open)}
        title=${ifDefined(`${props.group.title}: ${props.group.bound === 0 ? 'none' : `${props.group.bound} of ${props.group.total}`} connected. Click to ${props.group.open ? 'hide' : 'show'} its inputs.`)}
    >
        <span class="hub"></span
        ><span class="pill"
            ><span class="name">${props.group.title}</span
            ><span class="count">${props.group.bound === 0 ? '' : props.group.bound}</span
            ><span class="chevron" aria-hidden="true"></span
        ></span>
    </button>`;

export class HksStateWiring extends HTMLElement {
    readonly changes$: Observable<WiringEvent>;
    readonly hovered$: Observable<string | null>;
    private readonly shadow: ShadowRoot;
    private readonly drags$: Observable<Drag>;
    readonly open$: Observable<string | null>;
    private readonly choices$: Observable<{ readonly key: string; readonly value: string }>;

    private readonly rendering: RenderView<WiringRender>;

    constructor() {
        super();
        const shadow = this.attachShadow({ mode: 'open' });
        shadow.adoptedStyleSheets = [controlsSheet, sheet];
        this.rendering = renderView<WiringRender>(
            shadow,
            { view: null, rows: [] },
            state =>
                html`<svg class="rubber" aria-hidden="true"><path></path></svg>
                    <div class="readout" role="status" hidden>
                        <svg
                            class="trend"
                            viewBox=${`0 0 ${SPARK.width} ${SPARK.height}`}
                            preserveAspectRatio="none"
                            aria-hidden="true"
                        >
                            <path></path></svg
                        ><output></output>
                    </div>
                    <div class="ports">
                        ${repeat(
                            state.rows.map(row => row.key),
                            item => item,
                            key =>
                                html`${withValue(socketOf(state.rows.find(row => row.key === key)), socket => SocketRow({ socket: socket }))}${withValue(
                                    groupOf(state.rows.find(row => row.key === key)),
                                    group =>
                                        html`${when(
                                            group.open,
                                            () =>
                                                html`<div
                                                    class="rail"
                                                    style=${styleMap({
                                                        'z-index': String(group.z),
                                                        left: `${group.side === 'left' ? group.x + group.width - 10 * (state.view?.unit ?? 1) : group.x + 10 * (state.view?.unit ?? 1)}px`,
                                                        top: `${group.y + (state.view?.rowHeight ?? 28) / 2}px`,
                                                        height: `${
                                                            (state.view?.sockets
                                                                .filter(socket =>
                                                                    group.members.includes(
                                                                        socket.key,
                                                                    ),
                                                                )
                                                                .at(-1)?.y ?? group.y) - group.y
                                                        }px`,
                                                    })}
                                                ></div>`,
                                        )}${GroupPill({ group: group })}`,
                                )}`,
                        )}
                    </div>`,
        );
        this.shadow = shadow;
        const ports = requireChild(shadow, '.ports');
        this.drags$ = pointerGesture$(ports, event => keyOf(event.target) !== null).pipe(
            map(({ phase, event }) => {
                const rect = this.getBoundingClientRect();

                return {
                    phase,
                    key: keyOf(event.target),
                    over: keyOf(shadow.elementFromPoint(event.clientX, event.clientY)),
                    group: closestData(
                        shadow.elementFromPoint(event.clientX, event.clientY),
                        'group',
                    ),
                    at: {
                        x: (event.clientX - rect.x) / rect.width,
                        y: (event.clientY - rect.y) / rect.height,
                    },
                    cancelled: event.type === 'pointercancel',
                };
            }),
            scan(
                (drag: Drag, next): Drag => ({
                    start: next.phase === 'grab' ? next.key : drag.start,
                    over: next.over,
                    group: next.group,
                    phase: next.phase,
                    at: next.at,
                    cancelled: next.cancelled,
                }),
                released,
            ),
            share(),
        );
        this.hovered$ = merge(
            fromElementEvent$(ports, 'pointerover').pipe(
                map(({ target }) => closestData(target, 'socket')),
            ),
            fromElementEvent$(ports, 'pointerleave').pipe(map(() => null)),
        ).pipe(distinctUntilChanged());
        this.choices$ = fromElementEvent$(ports, 'click').pipe(
            mergeMap(({ target }) => {
                const option = target instanceof Element ? target.closest('[data-choice]') : null;

                return option instanceof HTMLElement &&
                    option.dataset['choice'] !== undefined &&
                    option.dataset['value'] !== undefined
                    ? of({ key: option.dataset['choice'], value: option.dataset['value'] })
                    : EMPTY;
            }),
        );
        this.open$ = merge(
            fromElementEvent$(ports, 'click').pipe(
                mergeMap(({ target }) => {
                    const picker =
                        target instanceof Element
                            ? (target.closest('[data-picker]')?.getAttribute('data-picker') ?? null)
                            : null;

                    return picker === null ? EMPTY : of(picker);
                }),
            ),
            this.choices$.pipe(map(() => null)),
            fromDocumentEvent$('pointerdown').pipe(
                mergeMap(event => (event.composedPath().includes(this) ? EMPTY : of(null))),
            ),
            fromDocumentEvent$('keydown').pipe(
                mergeMap(event => (event.key === 'Escape' ? of(null) : EMPTY)),
            ),
            fromElementEvent$(ports, 'focusout').pipe(
                mergeMap(event =>
                    event.relatedTarget instanceof Node && shadow.contains(event.relatedTarget)
                        ? EMPTY
                        : of(null),
                ),
            ),
        ).pipe(
            scan((open: string | null, key): string | null => (key === open ? null : key), null),
            startWith(null),
            shareReplay({ bufferSize: 1, refCount: true }),
        );
        // Apply choices and drops before releasing their locks, or a released W discards the command.
        this.changes$ = merge(
            this.choices$.pipe(map((choice): WiringEvent => ({ kind: 'select', ...choice }))),
            this.open$.pipe(
                map((open): WiringEvent => ({
                    kind: 'busy',
                    key: 'selector',
                    busy: open !== null,
                })),
            ),
            this.drags$.pipe(
                mergeMap((drag): WiringEvent[] =>
                    drag.phase !== 'release' || drag.cancelled || drag.start === null
                        ? []
                        : drag.over !== null
                          ? [{ kind: 'drag', from: drag.start, to: drag.over }]
                          : drag.group !== null
                            ? [{ kind: 'drop', from: drag.start, group: drag.group }]
                            : [],
                ),
            ),
            this.drags$.pipe(
                map(({ phase, start, group }) =>
                    phase === 'move' && start !== null && group !== null
                        ? { from: start, group }
                        : null,
                ),
                distinctUntilChanged((a, b) => a?.from === b?.from && a?.group === b?.group),
                mergeMap((hover): WiringEvent[] =>
                    hover === null ? [] : [{ kind: 'hover', ...hover }],
                ),
            ),
            this.drags$.pipe(
                mergeMap((drag): WiringEvent[] =>
                    drag.phase === 'release' && drag.start !== null
                        ? [{ kind: 'land', to: drag.cancelled ? null : drag.over }]
                        : [],
                ),
            ),
            fromElementEvent$(ports, 'click').pipe(
                mergeMap(({ target }): WiringEvent[] => {
                    const group = closestData(target, 'group');

                    return group === null ? [] : [{ kind: 'toggle', group }];
                }),
            ),
            this.drags$.pipe(
                map((drag): WiringEvent => ({
                    kind: 'busy',
                    key: 'drag',
                    busy: drag.phase !== 'release',
                })),
            ),
            fromElementEvent$(ports, 'click').pipe(
                mergeMap(({ target }): WiringEvent[] => {
                    const window =
                        target instanceof Element
                            ? (target.closest('[data-manage]')?.getAttribute('data-manage') ?? null)
                            : null;

                    return window === null ? [] : [{ kind: 'manage', window }];
                }),
            ),
        );
    }

    connect$(
        view$: Observable<WiringView | null>,
        previews$: Observable<Previews> = EMPTY,
        previewAt$: Observable<number> = EMPTY,
        flow$: Observable<Flow> = EMPTY,
    ): Observable<void> {
        const shadow = this.shadow;
        const ports = requireChild(shadow, '.ports');
        const rubber = requireElement(shadow, '.rubber path', SVGPathElement);
        const drawn$ = view$.pipe(
            tap(view => {
                this.hidden = view === null;
                this.toggleAttribute('data-all', view?.all === true);
                this.style.setProperty('--socket-height', `${view?.rowHeight ?? 28}px`);

                const focused = focusedIn(shadow);
                const sockets = view?.sockets ?? [];
                const windows = [...new Set(sockets.map(socket => socket.window))];
                const rows = [
                    ...(view?.groups ?? []),
                    ...sockets.filter(socket => !socket.hidden),
                ].sort(
                    (a, b) => windows.indexOf(a.window) - windows.indexOf(b.window) || a.y - b.y,
                );
                this.rendering.update({ view, rows });

                const replacement = focused === undefined ? null : ports.querySelector(focused);

                if (replacement instanceof HTMLElement) {
                    replacement.focus();
                }
            }),
            shareReplay({ bufferSize: 1, refCount: true }),
        );
        const opened$ = combineLatest([drawn$, this.open$]).pipe(
            tap(([, open]) => {
                for (const row of ports.querySelectorAll('[data-socket]')) {
                    const active = row.getAttribute('data-socket') === open;
                    row.toggleAttribute('data-open', active);
                    row.querySelector('[data-picker]')?.setAttribute(
                        'aria-expanded',
                        String(active),
                    );
                }
            }),
        );
        const dragged$ = combineLatest([drawn$, this.drags$.pipe(startWith(released))]).pipe(
            map(([view, drag]) => {
                const from = view?.sockets.find(socket => socket.key === drag.start);
                const live = drag.phase !== 'release' && from !== undefined;

                return {
                    ends:
                        live && from !== undefined
                            ? {
                                  from: anchorOf(from, view?.unit ?? 1, view?.rowHeight),
                                  to: drag.at,
                              }
                            : null,
                    groups: view?.groups ?? [],
                    live,
                    over: drag.over,
                    valid: new Set(
                        (from !== undefined && live
                            ? (view?.sockets ?? []).filter(to => connectionOf(from, to) !== null)
                            : []
                        ).map(socket => socket.key),
                    ),
                };
            }),
            tap(({ live, valid, over, groups }) => {
                this.toggleAttribute('data-dragging', live);

                for (const row of ports.querySelectorAll('[data-group]')) {
                    const members = groups.find(
                        group => group.key === row.getAttribute('data-group'),
                    )?.members;
                    row.toggleAttribute(
                        'data-compatible',
                        members?.some(key => valid.has(key)) === true,
                    );
                }

                for (const jack of ports.querySelectorAll('[data-jack]')) {
                    const key = jack.getAttribute('data-jack') ?? '';
                    jack.toggleAttribute('data-compatible', valid.has(key));
                    jack.parentElement?.toggleAttribute('data-compatible', valid.has(key));
                    jack.toggleAttribute('data-over', valid.has(key) && key === over);
                }
            }),
        );

        // Applied after every draw: a rebuilt list has fresh, empty sparklines.
        const previewed$ = combineLatest([drawn$, previews$]).pipe(
            tap(([, { key, paths }]) => {
                for (const choice of ports.querySelectorAll('[data-choice]')) {
                    const path =
                        choice.getAttribute('data-choice') === key
                            ? paths.get(choice.getAttribute('data-value') ?? '')
                            : undefined;
                    choice.toggleAttribute('data-previewed', path !== undefined);
                    choice.querySelector('.spark path')?.setAttribute('d', path ?? '');
                }
            }),
        );
        const marked$ = previewAt$.pipe(
            tap(at => {
                this.style.setProperty('--preview-at', String(at));
            }),
        );

        const ends$ = dragged$.pipe(
            map(({ ends }) => ends),
            shareReplay({ bufferSize: 1, refCount: true }),
        );
        const swings = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        const cable$ = ends$.pipe(
            map(ends => ends !== null),
            distinctUntilChanged(),
            switchMap(live =>
                live
                    ? animationFrames().pipe(
                          withLatestFrom(ends$),
                          scan(
                              (
                                  { cable }: { cable: Cable; path: string },
                                  [{ timestamp }, ends],
                              ) => {
                                  const next =
                                      ends === null
                                          ? cable
                                          : swung(cable, ends.from, ends.to, timestamp, swings);

                                  return {
                                      cable: next,
                                      path:
                                          ends === null ? '' : cablePath(ends.from, ends.to, next),
                                  };
                              },
                              { cable: HANGING, path: '' },
                          ),
                          map(({ path }) => path),
                      )
                    : of(''),
            ),
            tap(path => {
                rubber.setAttribute('d', path);
            }),
        );
        // Only jacks that can take the wire are hit while dragging, so a refusal is a drop on nothing.
        const landed$ = this.drags$.pipe(
            filter(
                ({ phase, cancelled, start }) =>
                    phase === 'release' && !cancelled && start !== null,
            ),
            withLatestFrom(drawn$),
            mergeMap(([{ start, over, group }, view]) => {
                const sockets = view?.sockets ?? [];
                const from = sockets.find(socket => socket.key === start);
                const to = sockets.find(socket => socket.key === over);

                return from === undefined || group !== null || over === start
                    ? EMPTY
                    : to === undefined
                      ? of({ keys: [from.key], mark: 'data-refused' })
                      : connectionOf(from, to) === null
                        ? EMPTY
                        : of({ keys: [from.key, to.key], mark: 'data-wink' });
            }),
            mergeMap(landing =>
                concat(
                    of({ ...landing, on: true }),
                    timer(LANDING_MS).pipe(map(() => ({ ...landing, on: false }))),
                ),
            ),
            tap(({ keys, mark, on }) => {
                for (const jack of ports.querySelectorAll('[data-jack]')) {
                    if (keys.includes(jack.getAttribute('data-jack') ?? '')) {
                        jack.toggleAttribute(mark, on);
                    }
                }
            }),
        );

        const readout = requireChild(shadow, '.readout');
        const breathes = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        const flown$ = flow$.pipe(share());
        const read$ = combineLatest([
            this.hovered$.pipe(startWith(null)),
            flown$.pipe(map(({ levels }) => levels)),
            drawn$,
        ]).pipe(
            tap(([key, levels, view]) => {
                const shown = readoutOf(levels, key);
                const socket = view?.sockets.find(each => each.key === key);

                readout.hidden = shown === null || socket === undefined;
                if (shown === null || socket === undefined) {
                    return;
                }
                const at = anchorOf(socket, view?.unit ?? 1, view?.rowHeight);
                readout.dataset['side'] = socket.side;
                readout.style.left = `${at.x}px`;
                readout.style.top = `${at.y}px`;
                readout.style.setProperty('--store', socket.colour);
                readout.style.setProperty('--level', shown.level.toFixed(3));
                readout.querySelector('path')?.setAttribute('d', shown.path);
                requireChild(readout, 'output').textContent = valueText(shown.value);
            }),
        );
        const breathed$ = combineLatest([flown$, drawn$]).pipe(
            map(([{ levels }]) => levels),
            tap(levels => {
                for (const jack of ports.querySelectorAll('[data-jack]')) {
                    const key = jack.getAttribute('data-jack') ?? '';
                    const level = levels.find(({ from }) => from === key)?.level;

                    if (!(jack instanceof HTMLElement)) {
                        continue;
                    }
                    if (level === undefined || !breathes) {
                        jack.style.removeProperty('--level');
                    } else {
                        jack.style.setProperty('--level', level.toFixed(3));
                    }
                }
            }),
        );

        return merge(
            this.rendering.lifetime$,
            drawn$,
            read$,
            breathed$,
            cable$,
            landed$,
            opened$,
            previewed$,
            marked$,
        ).pipe(map(() => undefined));
    }
}

customElements.define('hks-state-wiring', HksStateWiring);
