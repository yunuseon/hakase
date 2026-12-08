import { html } from 'lit-html';
import { merge, type Observable } from 'rxjs';
import { filter, map, mergeMap, share, switchMap, take, takeUntil, tap } from 'rxjs/operators';
import { renderView, type RenderView } from '../../lib/lit.ts';
import { styleSheet } from '../../lib/dom.ts';
import { fromDocumentEvent$, fromElementEvent$ } from '../../lib/rx.ts';
import { controlsSheet } from '../../shared/ui/controls.component.ts';
import { travelled, type PinChip, type PinDrag } from './pin-drag.ts';
import css from './pin-drag.css?inline';

const sheet = styleSheet(css);

const TEMPLATE = (chip: PinChip | null) =>
    html`<span class="chip" ?data-armed=${chip?.armed === true}>${chip?.text ?? ''}</span>`;

const marked = (path: readonly EventTarget[], key: 'part' | 'process') =>
    path.flatMap(target =>
        target instanceof HTMLElement && target.dataset[key] !== undefined
            ? [target.dataset[key] ?? '']
            : [],
    )[0];

const grabbed = (event: PointerEvent) => {
    const path = event.composedPath();
    const key = path.find(
        target => target instanceof HTMLElement && target.classList.contains('key'),
    );
    const part = marked(path, 'part');
    const from = marked(path, 'process');

    return event.button !== 0 ||
        !(key instanceof HTMLElement) ||
        part === undefined ||
        from === undefined
        ? []
        : [{ from, part, label: key.textContent.trim(), x: event.clientX, y: event.clientY }];
};

const windowAt = (x: number, y: number): string | null =>
    document
        .elementsFromPoint(x, y)
        .flatMap(element =>
            element instanceof HTMLElement && element.localName === 'hks-window'
                ? [element.dataset['process'] ?? null]
                : [],
        )[0] ?? null;

export class HksPinDrag extends HTMLElement {
    readonly drags$: Observable<PinDrag>;

    private readonly rendering: RenderView<PinChip | null>;

    constructor() {
        super();

        const shadow = this.attachShadow({ mode: 'open' });
        shadow.adoptedStyleSheets = [controlsSheet, sheet];
        this.rendering = renderView<PinChip | null>(shadow, null, TEMPLATE);

        const ends$ = merge(
            fromDocumentEvent$('pointerup').pipe(map(event => ({ event, phase: 'drop' as const }))),
            fromDocumentEvent$('pointercancel').pipe(
                map(event => ({ event, phase: 'cancel' as const })),
            ),
        );

        // Capture: a slider or a window's own press would otherwise keep the press from reaching the document.
        this.drags$ = fromElementEvent$(document.documentElement, 'pointerdown', {
            capture: true,
        }).pipe(
            mergeMap(grabbed),
            switchMap(start => {
                const end$ = ends$.pipe(take(1), share());
                const moves$ = fromDocumentEvent$('pointermove').pipe(takeUntil(end$));
                const drag = (event: PointerEvent, phase: PinDrag['phase']): PinDrag => ({
                    ...start,
                    phase,
                    x: event.clientX,
                    y: event.clientY,
                    over: phase === 'cancel' ? null : windowAt(event.clientX, event.clientY),
                });

                return moves$.pipe(
                    filter(event => travelled(start, { x: event.clientX, y: event.clientY })),
                    take(1),
                    switchMap(first =>
                        merge(
                            [drag(first, 'move')],
                            moves$.pipe(map(event => drag(event, 'move'))),
                            end$.pipe(map(({ event, phase }) => drag(event, phase))),
                        ),
                    ),
                );
            }),
            share(),
        );
    }

    connect$(chip$: Observable<PinChip | null>): Observable<void> {
        return merge(
            this.rendering.lifetime$,
            chip$.pipe(
                tap(chip => {
                    this.rendering.update(chip);
                    this.toggleAttribute('data-shown', chip !== null);
                    const shown = this.shadowRoot?.querySelector('.chip');

                    if (shown instanceof HTMLElement && chip !== null) {
                        shown.style.left = `${String(chip.x)}px`;
                        shown.style.top = `${String(chip.y)}px`;
                    }
                }),
                map(() => undefined),
            ),
        );
    }
}

customElements.define('hks-pin-drag', HksPinDrag);
