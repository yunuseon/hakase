import { controlsSheet } from '../../shared/ui/controls.component.ts';
import { html } from 'lit-html';
import { EMPTY, merge, of, type Observable } from 'rxjs';
import { filter, map, tap } from 'rxjs/operators';
import { mountView, type Rendering } from '../../lib/lit.ts';
import { requireChild, requireElement, styleSheet } from '../../lib/dom.ts';
import { fromElementEvent$, fullScreenOf$, observeResize$ } from '../../lib/rx.ts';
import { pointerDelta$ } from '../../shared/drag.ts';
import type { OrbitAction } from '../../model/sketch/space.ts';
import type { Size } from '../../layout/frame.ts';
import type { Shown } from '../../shared/shown.ts';
import css from './image-view.css?inline';

const sheet = styleSheet(css);

const TEMPLATE = () =>
    html`<div class="ui-staged">
        <div class="viewport" data-stage>
            <canvas></canvas>
            <p class="message" hidden></p>
            <span class="samples" hidden></span>
        </div>
        <slot name="controls" data-detail></slot>
    </div>`;

export class HksImageView extends HTMLElement {
    readonly sizes$: Observable<Size>;
    readonly presenting$: Observable<boolean>;
    readonly orbits$: Observable<OrbitAction>;

    private readonly canvas: HTMLCanvasElement;
    private readonly viewport: HTMLElement;
    private readonly message: HTMLElement;
    private readonly samples: HTMLElement;
    private readonly rendering: Rendering;

    constructor() {
        super();

        const shadow = this.attachShadow({ mode: 'open' });
        shadow.adoptedStyleSheets = [controlsSheet, sheet];
        this.rendering = mountView(shadow, () => TEMPLATE());

        const viewport = requireChild(shadow, '.viewport');
        this.canvas = requireElement(shadow, 'canvas', HTMLCanvasElement);
        this.message = requireChild(shadow, '.message');
        this.samples = requireChild(shadow, '.samples');

        this.sizes$ = merge(of(undefined), observeResize$(viewport)).pipe(
            map((): Size => ({ width: viewport.clientWidth, height: viewport.clientHeight })),
            filter(({ width, height }) => width > 0 && height > 0),
        );
        this.viewport = viewport;
        this.presenting$ = fullScreenOf$(this);

        this.orbits$ = merge(
            pointerDelta$(this.canvas).pipe(
                map(({ dx, dy }): OrbitAction => ({ kind: 'turn', dx, dy })),
            ),
            fromElementEvent$(this.canvas, 'wheel').pipe(
                // A pinch arrives as ctrl+wheel and belongs to the canvas zoom, not the camera.
                filter(event => !event.ctrlKey && !event.metaKey),
                map((event): OrbitAction => ({ kind: 'dolly', delta: event.deltaY })),
            ),
            fromElementEvent$(this.canvas, 'dblclick').pipe(
                map((): OrbitAction => ({ kind: 'reset' })),
            ),
        );
    }

    connect$(
        shown$: Observable<Shown>,
        present$: Observable<unknown> = EMPTY,
        headless$: Observable<boolean> = of(false),
    ): Observable<void> {
        const context = this.canvas.getContext('bitmaprenderer');

        return merge(
            this.rendering.lifetime$,
            headless$.pipe(
                tap(headless => {
                    this.viewport.hidden = headless;
                }),
                map(() => undefined),
            ),
            present$.pipe(
                tap(() => {
                    void this.viewport.requestFullscreen().catch(() => undefined);
                }),
                map(() => undefined),
            ),
            shown$.pipe(
                tap(shown => {
                    this.message.hidden = shown.kind === 'frame';
                    const samples = shown.kind === 'frame' ? (shown.samples ?? null) : null;
                    this.samples.hidden = samples === null;
                    this.samples.textContent = samples === null ? '' : `${samples} spp`;

                    if (shown.kind === 'frame') {
                        context?.transferFromImageBitmap(shown.bitmap);
                    } else {
                        this.message.textContent = shown.text;
                        context?.transferFromImageBitmap(null);
                    }
                }),
                map(() => undefined),
            ),
        );
    }
}

customElements.define('hks-image-view', HksImageView);
