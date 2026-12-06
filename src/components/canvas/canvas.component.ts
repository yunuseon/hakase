import { controlsSheet } from '../../shared/ui/controls.component.ts';
import { html } from 'lit-html';
import { mountView, type Rendering } from '../../lib/lit.ts';
import { EMPTY, fromEvent, merge, of, type Observable } from 'rxjs';
import { distinctUntilChanged, filter, map, mergeMap, tap } from 'rxjs/operators';
import { requireChild, styleSheet, isEditable } from '../../lib/dom.ts';
import { wheelGesture, type ViewGesture } from '../../shared/wheel.ts';
import { fromDocumentEvent$, fromElementEvent$, visibleViewport$ } from '../../lib/rx.ts';
import {
    notTouch,
    pointerDelta$,
    pointerGesture$,
    touchGesture$,
    type PointerPhase,
} from '../../shared/drag.ts';
import type { Camera } from '../../shared/camera.ts';
import {
    gridOf,
    keyEdit,
    keyCloseUp,
    keyStep,
    keyStateHold,
    keyZoom,
    sameVariables,
    type KeyEdit,
    type KeyStep,
    type KeyZoom,
} from './canvas.ts';
import css from './canvas.css?inline';

const sheet = styleSheet(css);

const TEMPLATE = () =>
    html`<div class="ground"></div>
        <div class="world"><slot></slot></div>
        <slot name="chrome"></slot>`;

export class HksCanvas extends HTMLElement {
    readonly stateHolds$: Observable<boolean>;
    readonly blurs$: Observable<void>;
    readonly escapes$: Observable<void>;
    readonly gestures$: Observable<ViewGesture>;
    readonly keys$: Observable<KeyZoom>;
    readonly edits$: Observable<KeyEdit>;
    readonly clipboard$: Observable<'copy' | 'paste'>;
    readonly steps$: Observable<KeyStep>;
    readonly closeUps$: Observable<void>;
    readonly selects$: Observable<PointerPhase>;
    readonly grounds$: Observable<void>;
    readonly shifts$: Observable<boolean>;

    private readonly ground: HTMLElement;
    private readonly world: HTMLElement;

    private readonly rendering: Rendering;

    constructor() {
        super();

        const shadow = this.attachShadow({ mode: 'open' });
        shadow.adoptedStyleSheets = [controlsSheet, sheet];
        this.rendering = mountView(shadow, () => TEMPLATE());

        this.stateHolds$ = merge(
            fromDocumentEvent$('keydown').pipe(
                mergeMap(event =>
                    keyStateHold(
                        event.code,
                        event.ctrlKey || event.metaKey || event.altKey || event.shiftKey,
                        event.repeat,
                        isEditable(event.composedPath()[0] ?? null),
                    )
                        ? of(true)
                        : EMPTY,
                ),
            ),
            fromDocumentEvent$('keyup').pipe(
                mergeMap(event => (event.code === 'KeyW' ? of(false) : EMPTY)),
            ),
        );
        this.blurs$ = merge(
            fromEvent(window, 'blur'),
            fromDocumentEvent$('visibilitychange').pipe(
                mergeMap(() => (document.hidden ? of(undefined) : EMPTY)),
            ),
        ).pipe(map(() => undefined));
        this.escapes$ = fromDocumentEvent$('keydown').pipe(
            mergeMap(event => (event.key === 'Escape' ? of(undefined) : EMPTY)),
        );

        // Not while typing: a capital letter in a window's text field would otherwise pop its tabs out.
        this.shifts$ = merge(
            fromDocumentEvent$('keydown').pipe(
                filter(
                    event => event.key === 'Shift' && !isEditable(event.composedPath()[0] ?? null),
                ),
                map(() => true),
            ),
            fromDocumentEvent$('keyup').pipe(
                filter(event => event.key === 'Shift'),
                map(() => false),
            ),
            this.blurs$.pipe(map(() => false)),
        ).pipe(distinctUntilChanged());
        this.ground = requireChild(shadow, '.ground');
        this.world = requireChild(shadow, '.world');
        this.selects$ = pointerGesture$(this.ground, event => notTouch(event) && event.shiftKey);
        this.grounds$ = fromElementEvent$(this.ground, 'pointerdown').pipe(map(() => undefined));

        this.gestures$ = merge(
            pointerDelta$(this.ground, event => notTouch(event) && !event.shiftKey).pipe(
                map(({ dx, dy }): ViewGesture => ({ kind: 'pan', dx, dy })),
            ),
            touchGesture$(
                this,
                event => {
                    const path = event.composedPath();

                    return path[0] === this.ground
                        ? true
                        : path.includes(this.world)
                          ? false
                          : null;
                },
                event => ({ x: event.clientX, y: event.clientY }),
                false,
            ),
            fromElementEvent$(this, 'wheel').pipe(
                mergeMap(event => {
                    // Handled already: a window that zooms its own content, like the frame strip, keeps the pinch.
                    if (event.defaultPrevented) {
                        return EMPTY;
                    }

                    const gesture = wheelGesture({
                        deltaX: event.deltaX,
                        deltaY: event.deltaY,
                        lines: event.deltaMode === WheelEvent.DOM_DELTA_LINE,
                        pinch: event.ctrlKey || event.metaKey,
                        // Retargeted: a wheel over the ground reads as the canvas itself, or an overlay standing in for it.
                        onGround:
                            event.target === this ||
                            (event.target instanceof HTMLElement &&
                                'ground' in event.target.dataset),
                        at: { x: event.clientX, y: event.clientY },
                    });

                    return gesture === null ? [] : [{ event, claimed: gesture }];
                }),
                // Otherwise ctrl+wheel zooms the whole browser page as well.
                tap(({ event }) => {
                    event.preventDefault();
                }),
                map(({ claimed }) => claimed),
            ),
        );

        this.clipboard$ = fromDocumentEvent$('keydown').pipe(
            filter(
                event =>
                    !event.defaultPrevented &&
                    (event.ctrlKey || event.metaKey) &&
                    !event.altKey &&
                    !isEditable(event.composedPath()[0] ?? null) &&
                    ['c', 'v'].includes(event.key.toLowerCase()),
            ),
            tap(event => event.preventDefault()),
            map(event =>
                event.key.toLowerCase() === 'c' ? ('copy' as const) : ('paste' as const),
            ),
        );

        this.edits$ = fromDocumentEvent$('keydown').pipe(
            mergeMap(event => {
                // composedPath, not target: a textarea inside a shadow root is retargeted to its host.
                const edit = keyEdit(
                    event.key,
                    event.ctrlKey || event.metaKey,
                    event.shiftKey,
                    isEditable(event.composedPath()[0] ?? null),
                );

                return edit === null ? [] : [{ event, claimed: edit }];
            }),
            tap(({ event }) => {
                event.preventDefault();
            }),
            map(({ claimed }) => claimed),
        );

        this.closeUps$ = fromDocumentEvent$('keydown').pipe(
            filter(event =>
                keyCloseUp(
                    event.code,
                    event.ctrlKey || event.metaKey || event.altKey || event.shiftKey,
                    event.repeat,
                    event.defaultPrevented || isEditable(event.composedPath()[0] ?? null),
                ),
            ),
            map(() => undefined),
        );

        this.steps$ = fromDocumentEvent$('keydown').pipe(
            mergeMap(event => {
                // defaultPrevented: a control that used the arrow itself, like a todo grip, keeps it.
                const step = keyStep(
                    event.key,
                    event.ctrlKey || event.metaKey || event.altKey,
                    event.defaultPrevented || isEditable(event.composedPath()[0] ?? null),
                );

                return step === null ? [] : [{ event, claimed: step }];
            }),
            tap(({ event }) => {
                event.preventDefault();
            }),
            map(({ claimed }) => claimed),
        );

        this.keys$ = fromDocumentEvent$('keydown').pipe(
            mergeMap(event => {
                const zoom = keyZoom(event.key, event.ctrlKey || event.metaKey);

                return zoom === null ? [] : [{ event, claimed: zoom }];
            }),
            tap(({ event }) => {
                event.preventDefault();
            }),
            map(({ claimed }) => claimed),
        );
    }

    connect$(
        camera$: Observable<Camera>,
        variables$: Observable<ReadonlyMap<string, string>>,
        stateMode$: Observable<boolean>,
    ): Observable<void> {
        return merge(
            this.rendering.lifetime$,
            merge(
                merge(
                    fromDocumentEvent$('keydown').pipe(map(event => event.shiftKey)),
                    fromDocumentEvent$('keyup').pipe(map(event => event.shiftKey)),
                    fromElementEvent$(this.ground, 'pointerenter').pipe(
                        filter(notTouch),
                        map(event => event.shiftKey),
                    ),
                    this.blurs$.pipe(map(() => false)),
                ).pipe(
                    distinctUntilChanged(),
                    tap(held => this.ground.toggleAttribute('data-select-ready', held)),
                ),
                visibleViewport$.pipe(
                    tap(({ left, top, width, height }) => {
                        this.style.setProperty('--viewport-left', `${left}px`);
                        this.style.setProperty('--viewport-top', `${top}px`);
                        this.style.setProperty('--viewport-width', `${width}px`);
                        this.style.setProperty('--viewport-height', `${height}px`);
                    }),
                ),
                stateMode$.pipe(
                    distinctUntilChanged(),
                    tap(active => {
                        this.toggleAttribute('data-state-mode', active);
                    }),
                ),
                // On the host, so every window and the toolbar inherit them across their shadow roots.
                variables$.pipe(
                    distinctUntilChanged(sameVariables),
                    tap(variables => {
                        for (const [name, value] of variables) {
                            this.style.setProperty(name, value);
                        }
                    }),
                ),
                camera$.pipe(
                    map(({ zoom }) => String(zoom)),
                    distinctUntilChanged(),
                    tap(zoom => this.style.setProperty('--workspace-zoom', zoom)),
                ),
                camera$.pipe(
                    map(({ x, y, zoom }) => `translate(${x}px, ${y}px) scale(${zoom})`),
                    distinctUntilChanged(),
                    tap(transform => {
                        this.world.style.transform = transform;
                    }),
                ),
                camera$.pipe(
                    map(camera => `${gridOf(camera).size}px`),
                    distinctUntilChanged(),
                    tap(size => {
                        this.ground.style.backgroundSize = `${size} ${size}`;
                    }),
                ),
                camera$.pipe(
                    map(camera => {
                        const { x, y } = gridOf(camera);

                        return `${x}px ${y}px`;
                    }),
                    distinctUntilChanged(),
                    tap(position => {
                        this.ground.style.backgroundPosition = position;
                    }),
                ),
            ).pipe(map(() => undefined)),
        );
    }
}

customElements.define('hks-canvas', HksCanvas);
