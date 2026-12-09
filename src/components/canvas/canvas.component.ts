import { controlsSheet } from '../../shared/ui/controls.component.ts';
import { html } from 'lit-html';
import { mountView, type Rendering } from '../../lib/lit.ts';
import {
    animationFrames,
    animationFrameScheduler,
    combineLatest,
    concat,
    EMPTY,
    fromEvent,
    merge,
    of,
    timer,
    type Observable,
} from 'rxjs';
import {
    auditTime,
    distinctUntilChanged,
    filter,
    map,
    mergeMap,
    pairwise,
    scan,
    share,
    shareReplay,
    startWith,
    switchMap,
    takeUntil,
    takeWhile,
    tap,
    withLatestFrom,
} from 'rxjs/operators';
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
import { MAX_ZOOM, MIN_ZOOM, ZOOM_STEP, type Camera, type Point } from '../../shared/camera.ts';
import {
    coasted,
    excessOf,
    FLAT,
    flickOf,
    isMoving,
    reduceOverzoom,
    stretched,
    trailed,
    type OverzoomInput,
    type Sample,
} from './motion.ts';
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
const SETTLE_AFTER_MS = 90;
const EASE_MS = 900;
const LONGEST_FRAME_MS = 64;

const TEMPLATE = () =>
    html`<div class="ground"></div>
        <div class="world"><slot></slot></div>
        <slot name="chrome"></slot>`;

export class HksCanvas extends HTMLElement {
    readonly stateHolds$: Observable<boolean>;
    readonly blurs$: Observable<void>;
    readonly zoomsAt$: Observable<{ readonly at: Point; readonly factor: number }>;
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
        this.zoomsAt$ = fromElementEvent$(this.ground, 'dblclick').pipe(
            map(event => ({
                at: { x: event.clientX, y: event.clientY },
                factor: event.altKey ? 1 / ZOOM_STEP : ZOOM_STEP,
            })),
        );

        const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        // A touch flick counts only for the first finger: a pinch lets go of a second one too.
        const flicks$ = pointerGesture$(
            this.ground,
            event => !event.shiftKey && (notTouch(event) || event.isPrimary),
        ).pipe(
            scan(
                (
                    { trail }: { trail: readonly Sample[]; flick: Point | null },
                    { phase, event },
                ) => {
                    const sample = { x: event.clientX, y: event.clientY, at: event.timeStamp };

                    return phase === 'grab'
                        ? { trail: [sample], flick: null }
                        : phase === 'move'
                          ? { trail: trailed(trail, sample), flick: null }
                          : { trail: [], flick: flickOf(trail, event.timeStamp) };
                },
                { trail: [], flick: null },
            ),
            mergeMap(({ flick }) => (flick === null || still || !isMoving(flick) ? [] : [flick])),
        );
        const stops$ = merge(
            fromElementEvent$(this, 'pointerdown'),
            fromElementEvent$(this, 'wheel'),
            fromDocumentEvent$('keydown'),
        );
        const glides$ = flicks$.pipe(
            switchMap(flick =>
                animationFrames().pipe(
                    pairwise(),
                    scan(
                        ({ speed }, [before, now]) =>
                            // Capped: after a stalled frame the glide carries on, rather than leaping.
                            coasted(
                                speed,
                                Math.min(now.timestamp - before.timestamp, LONGEST_FRAME_MS),
                            ),
                        { dx: 0, dy: 0, speed: flick },
                    ),
                    takeWhile(({ speed }) => isMoving(speed), true),
                    map(({ dx, dy }): ViewGesture => ({ kind: 'pan', dx, dy })),
                    takeUntil(stops$),
                ),
            ),
        );

        this.gestures$ = merge(
            pointerDelta$(this.ground, event => notTouch(event) && !event.shiftKey).pipe(
                map(({ dx, dy }): ViewGesture => ({ kind: 'pan', dx, dy })),
            ),
            glides$,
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
        ).pipe(share());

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
        const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        const pushes$ = this.gestures$.pipe(
            withLatestFrom(camera$),
            mergeMap(([gesture, { zoom }]): OverzoomInput[] => {
                const excess =
                    gesture.kind === 'zoom' && !still
                        ? excessOf(zoom, gesture.factor, MIN_ZOOM, MAX_ZOOM)
                        : 0;

                return gesture.kind === 'zoom' && excess !== 0
                    ? [{ kind: 'push', excess, at: gesture.at }]
                    : [];
            }),
            share(),
        );
        const overzoom$ = merge(
            pushes$,
            pushes$.pipe(
                switchMap(() =>
                    timer(SETTLE_AFTER_MS).pipe(
                        switchMap(() =>
                            concat(
                                animationFrames().pipe(
                                    pairwise(),
                                    map(([before, now]): OverzoomInput => ({
                                        kind: 'ease',
                                        ms: now.timestamp - before.timestamp,
                                    })),
                                    takeUntil(timer(EASE_MS)),
                                ),
                                of<OverzoomInput>({ kind: 'ease', ms: Infinity }),
                            ),
                        ),
                    ),
                ),
            ),
        ).pipe(scan(reduceOverzoom, FLAT), startWith(FLAT), distinctUntilChanged());
        const shown$ = combineLatest([camera$, overzoom$]).pipe(
            map(([camera, overzoom]) => stretched(camera, overzoom)),
            shareReplay({ bufferSize: 1, refCount: true }),
        );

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
                shown$.pipe(
                    map(({ x, y, zoom }) => `translate(${x}px, ${y}px) scale(${zoom})`),
                    distinctUntilChanged(),
                    tap(transform => {
                        this.world.style.transform = transform;
                    }),
                ),
                shown$.pipe(
                    map(camera => `${gridOf(camera).size}px`),
                    distinctUntilChanged(),
                    tap(size => {
                        this.ground.style.setProperty('--grid-size', size);
                    }),
                ),
                shown$.pipe(
                    map(camera => {
                        const { x, y } = gridOf(camera);

                        return `${x}px ${y}px`;
                    }),
                    distinctUntilChanged(),
                    tap(position => {
                        this.ground.style.setProperty('--grid-at', position);
                    }),
                ),
                fromElementEvent$(this, 'pointermove').pipe(
                    filter(notTouch),
                    auditTime(0, animationFrameScheduler),
                    tap(({ clientX, clientY }) => {
                        this.ground.style.setProperty('--pointer-x', `${clientX}px`);
                        this.ground.style.setProperty('--pointer-y', `${clientY}px`);
                    }),
                ),
                fromElementEvent$(this, 'pointerleave').pipe(
                    tap(() => {
                        this.ground.style.removeProperty('--pointer-x');
                    }),
                ),
            ).pipe(map(() => undefined)),
        );
    }
}

customElements.define('hks-canvas', HksCanvas);
