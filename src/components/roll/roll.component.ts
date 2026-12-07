import { controlsSheet } from '../../shared/ui/controls.component.ts';
import { html } from 'lit-html';
import { ifDefined } from 'lit-html/directives/if-defined.js';
import { repeat } from 'lit-html/directives/repeat.js';
import { styleMap } from 'lit-html/directives/style-map.js';
import { mountView, renderView, type RenderView, type Rendering } from '../../lib/lit.ts';
import { combineLatest, merge, type Observable } from 'rxjs';
import {
    distinctUntilChanged,
    filter,
    map,
    mergeMap,
    scan,
    share,
    switchMap,
    take,
    takeWhile,
    tap,
    withLatestFrom,
} from 'rxjs/operators';
import { requireChild, styleSheet } from '../../lib/dom.ts';
import { fromDocumentEvent$, fromElementEvent$, observeResize$ } from '../../lib/rx.ts';
import { emptyRoll, PITCHES, type Roll, type RollNote } from '../../model/roll.ts';
import {
    cellAt,
    focusOf,
    lanesOf,
    ROWS,
    strokeOf,
    stroked,
    type Cell,
    type Grab,
    type RollEdit,
    type Stroke,
} from './roll.ts';
import css from './roll.css?inline';

const sheet = styleSheet(css);

export type RollView = { readonly roll: Roll; readonly root: number };

const keyOf = ({ step, pitch }: RollNote) => `${step}:${pitch}`;

const TEMPLATE = () =>
    html`<div class="sheet" data-scrolls>
        <div class="paper" style=${styleMap({ '--rows': String(ROWS) })}>
            <div class="keys"></div>
            <div class="grid"></div>
        </div>
    </div>`;

const numberOf = (element: Element, name: string) => Number(element.getAttribute(name));

const grabOf = (target: EventTarget | null, cell: Cell, hard: boolean): Grab => {
    const found = target instanceof Element ? target.closest('.note') : null;

    if (found === null) {
        return { kind: 'draw', at: cell, hard };
    }

    const note = {
        step: numberOf(found, 'data-step'),
        pitch: numberOf(found, 'data-pitch'),
        length: numberOf(found, 'data-length'),
        velocity: numberOf(found, 'data-velocity'),
    };

    return target instanceof Element && target.closest('.edge') !== null
        ? { kind: 'stretch', note }
        : { kind: 'move', note, offset: cell.step - note.step };
};

export class HksRoll extends HTMLElement {
    readonly changes$: Observable<RollEdit>;

    private readonly shadow: ShadowRoot;

    private readonly rendering: Rendering;

    private readonly keysView: RenderView<number>;

    private readonly gridView: RenderView<RollView>;

    constructor() {
        super();

        const shadow = this.attachShadow({ mode: 'open' });
        this.shadow = shadow;
        shadow.adoptedStyleSheets = [controlsSheet, sheet];
        this.rendering = mountView(shadow, () => TEMPLATE());
        this.keysView = renderView<number>(requireChild(shadow, '.keys'), PITCHES.low, root =>
            repeat(
                lanesOf(root),
                ({ pitch }) => pitch,
                lane =>
                    html`<span
                        class="key"
                        data-black=${ifDefined(lane.black ? '' : undefined)}
                        data-c=${ifDefined(lane.c ? '' : undefined)}
                        data-root=${ifDefined(lane.root ? '' : undefined)}
                        >${lane.label}</span
                    >`,
            ),
        );
        this.gridView = renderView<RollView>(
            requireChild(shadow, '.grid'),
            { roll: emptyRoll, root: PITCHES.low },
            ({ roll }) =>
                repeat(
                    roll.notes,
                    keyOf,
                    note =>
                        html`<div
                            class="note"
                            data-step=${String(note.step)}
                            data-pitch=${String(note.pitch)}
                            data-length=${String(note.length)}
                            data-velocity=${String(note.velocity)}
                            style=${styleMap({
                                '--step': String(note.step),
                                '--length': String(note.length),
                                '--lane': String(PITCHES.high - note.pitch),
                                '--velocity': String(note.velocity),
                            })}
                        >
                            <span class="edge"></span>
                        </div>`,
                ),
        );

        const grid = requireChild(shadow, '.grid');
        const cellOf = (event: PointerEvent) =>
            cellAt(
                event.clientX,
                event.clientY,
                grid.getBoundingClientRect(),
                Number(grid.getAttribute('data-steps')) || 16,
            );

        this.changes$ = fromElementEvent$(grid, 'pointerdown').pipe(
            filter(down => down.isPrimary && down.button === 0),
            tap(down => {
                down.preventDefault();
            }),
            switchMap(down => {
                const same = (event: PointerEvent) => event.pointerId === down.pointerId;
                const ended$ = merge(
                    fromDocumentEvent$('pointerup'),
                    fromDocumentEvent$('pointercancel'),
                ).pipe(filter(same), take(1));

                return merge(
                    fromDocumentEvent$('pointermove').pipe(
                        filter(same),
                        map(move => ({ cell: cellOf(move), done: false })),
                        distinctUntilChanged(
                            (a, b) => a.cell.step === b.cell.step && a.cell.pitch === b.cell.pitch,
                        ),
                    ),
                    ended$.pipe(map(end => ({ cell: cellOf(end), done: true }))),
                ).pipe(
                    takeWhile(({ done }) => !done, true),
                    scan(
                        (stroke: Stroke, { cell, done }) => stroked(stroke, cell, done),
                        strokeOf(
                            grabOf(down.composedPath()[0] ?? null, cellOf(down), down.shiftKey),
                        ),
                    ),
                    mergeMap(({ edits }) => edits),
                );
            }),
            share(),
        );
    }

    connect$(view$: Observable<RollView>, t$: Observable<number>): Observable<void> {
        const shadow = this.shadow;
        const sheetElement = requireChild(shadow, '.sheet');
        const grid = requireChild(shadow, '.grid');

        const keys$ = view$.pipe(
            map(({ root }) => root),
            distinctUntilChanged(),
            tap(root => {
                this.keysView.update(root);
            }),
        );

        const notes$ = view$.pipe(
            distinctUntilChanged((a, b) => a.roll === b.roll),
            tap(view => {
                grid.setAttribute('data-steps', String(view.roll.steps));
                grid.style.setProperty('--steps', String(view.roll.steps));
                this.gridView.update(view);
            }),
        );

        const focused$ = observeResize$(sheetElement).pipe(
            filter(() => sheetElement.clientHeight > 0),
            take(1),
            withLatestFrom(view$),
            map(([, { roll, root }]) => focusOf(roll.notes, root)),
            tap(pitch => {
                const row = grid.offsetHeight / ROWS;

                sheetElement.scrollTop =
                    (PITCHES.high - pitch) * row - sheetElement.clientHeight / 2;
            }),
        );

        const now$ = combineLatest([view$, t$]).pipe(
            map(([, t]) => String(((t % 1) + 1) % 1)),
            distinctUntilChanged(),
            tap(at => {
                grid.style.setProperty('--t', at);
            }),
        );

        return merge(
            this.rendering.lifetime$,
            this.keysView.lifetime$,
            this.gridView.lifetime$,
            merge(keys$, notes$, focused$, now$).pipe(map(() => undefined)),
        );
    }
}

customElements.define('hks-roll', HksRoll);
