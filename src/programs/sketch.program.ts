import { declarations } from '../declarations.ts';
import { asapScheduler, combineLatest, EMPTY, merge, of, type Observable } from 'rxjs';
import {
    distinctUntilChanged,
    exhaustMap,
    filter,
    ignoreElements,
    map,
    mergeMap,
    observeOn,
    share,
    shareReplay,
    startWith,
    switchMap,
    takeUntil,
    withLatestFrom,
} from 'rxjs/operators';
import { reduceOrbit, type OrbitAction } from '../model/sketch/space.ts';
import { optionsOf } from '../library.ts';
import type { Program, Surfaced } from '../program.ts';
import {
    controlChangeOf,
    headSections,
    parameterSections,
    sceneSections,
} from '../components/sketch/controls/sketch-sections.ts';
import type { AppInput } from '../protocol.ts';
import { liveReadouts } from '../model/sketch/controls.ts';
import { filmstrip$ } from '../engine/thumbnails.ts';
import type {
    ExportStatus,
    SavedFile,
} from '../components/sketch/export/export-panel.component.ts';
import { statusOf } from '../components/sketch/export/export.ts';
import { imageExport$, imageStill$ } from '../engine/export.ts';
import {
    followed,
    markerX,
    frameAtX,
    isZoom,
    sameLayout,
    stripGeometry,
    tilesIn,
    zoomedStrip,
    type ZoomGesture,
} from '../components/sketch/animation.ts';
import { exportPixels, frameCount, withExportChange } from '../model/sketch/export.ts';
import {
    centre,
    DRIVES,
    panelParams,
    type Pointer,
    type SketchParams,
} from '../model/sketch/params.ts';
import { asSketch, controlsView, withControl, type SketchSettings } from '../settings.ts';
import { devicePixelRatio$ } from '../lib/rx.ts';
import { presentedZoom$, viewRatio$, windowShowing$ } from '../engine/moment.ts';
import { PRESENT, presentMenu } from '../shared/present.ts';
import { checked$, view$ } from '../engine/view.ts';
import { shownOf } from './output.program.ts';
import type { Size } from '../layout/frame.ts';

const sameSize = (a: Size, b: Size): boolean => a.width === b.width && a.height === b.height;

export const sketchProgram = {
    ...declarations.sketch,
    size: { width: 640, height: 820 },
    minimum: { width: 220, height: 180 },
    launch: async () => {
        const [
            { HksFpsCounter },
            { HksSketch },
            { HksSketchControls },
            { HksFrameStrip },
            { HksExportPanel },
            { HksMenu },
        ] = await Promise.all([
            import('../components/fps-counter/fps-counter.component.ts'),
            import('../components/sketch/sketch.component.ts'),
            import('../components/sketch/controls/sketch-controls.component.ts'),
            import('../components/sketch/strip/frame-strip.component.ts'),
            import('../components/sketch/export/export-panel.component.ts'),
            import('../shared/ui/menu.component.ts'),
        ]);
        const sketch = new HksSketch();
        const menu = new HksMenu();

        const fpsCounter = new HksFpsCounter();
        fpsCounter.slot = 'status';

        const controls = new HksSketchControls();
        controls.slot = 'controls';

        const strip = new HksFrameStrip();
        strip.slot = 'animation';
        const exporter = new HksExportPanel();
        exporter.slot = 'animation';
        controls.append(strip, exporter);

        sketch.append(fpsCounter, controls);

        return {
            element: sketch,
            actions: menu,
            run$: (state, { settings$: stored$, told$ }) => {
                const { playhead$, zoom$ } = state;
                // Without the comparator, every resize observation would re-prepare the shader even at the same size.
                const size$ = sketch.sizes$.pipe(
                    distinctUntilChanged(sameSize),
                    shareReplay({ bufferSize: 1, refCount: true }),
                );

                const settings$ = stored$.pipe(
                    map(asSketch),
                    distinctUntilChanged(),
                    shareReplay({ bufferSize: 1, refCount: true }),
                );

                const points$ = state.image$.pipe(
                    mergeMap(image => (image.kind === 'points' ? of(image) : EMPTY)),
                    shareReplay({ bufferSize: 1, refCount: true }),
                );

                const signals$ = points$.pipe(
                    map(({ drivers }) => drivers),
                    distinctUntilChanged(),
                );

                const params$ = combineLatest([points$, size$]).pipe(
                    map(([{ panel, drivers, sheet, theme }, size]): SketchParams => ({
                        ...panelParams(panel, drivers, sheet),
                        ...size,
                        theme,
                    })),
                    shareReplay({ bufferSize: 1, refCount: true }),
                );

                const formula$ = settings$.pipe(
                    map(({ formula }) => formula),
                    distinctUntilChanged(),
                    shareReplay({ bufferSize: 1, refCount: true }),
                );

                const text$ = points$.pipe(
                    map(({ source }) => source),
                    distinctUntilChanged(),
                    shareReplay({ bufferSize: 1, refCount: true }),
                );

                const checks$ = checked$(text$).pipe(
                    shareReplay({ bufferSize: 1, refCount: true }),
                );

                const pointer$ = combineLatest([
                    sketch.pointers$.pipe(startWith(centre)),
                    sketch.presses$.pipe(startWith(false), distinctUntilChanged()),
                ]).pipe(map(([{ x, y }, down]): Pointer => ({ x, y, down })));

                const shown$ = view$(
                    points$,
                    windowShowing$(
                        state.clock$,
                        size$,
                        viewRatio$(presentedZoom$(zoom$, sketch.presenting$)),
                        pointer$,
                    ),
                ).pipe(map(shownOf('This window shows no sketch.')));

                const exportSettings$ = settings$.pipe(
                    map(settings => settings.export),
                    distinctUntilChanged(),
                );

                const frames$ = combineLatest([state.duration$, exportSettings$]).pipe(
                    map(([seconds, { fps }]) => frameCount(seconds, fps)),
                    distinctUntilChanged(),
                );

                const geometry$ = combineLatest([
                    frames$,
                    settings$.pipe(
                        map(({ stripLevel }) => stripLevel),
                        distinctUntilChanged(),
                    ),
                    size$,
                ]).pipe(
                    map(([frames, level, size]) => stripGeometry(frames, level, size)),
                    shareReplay({ bufferSize: 1, refCount: true }),
                );

                const visible$ = strip.visible$.pipe(
                    shareReplay({ bufferSize: 1, refCount: true }),
                );

                const layout$ = combineLatest([visible$, geometry$]).pipe(
                    map(([visible, geometry]) => ({ geometry, range: tilesIn(visible, geometry) })),
                    distinctUntilChanged(sameLayout),
                    shareReplay({ bufferSize: 1, refCount: true }),
                );

                const tab$ = settings$.pipe(
                    map(({ tab }) => tab),
                    distinctUntilChanged(),
                );

                const stripZooms$ = merge(
                    strip.zooms$.pipe(
                        filter(isZoom),
                        map((zoom): ZoomGesture => ({ kind: 'step', zoom })),
                    ),
                    strip.pinches$.pipe(
                        map(({ factor, x }): ZoomGesture => ({ kind: 'pinch', factor, x })),
                    ),
                ).pipe(
                    withLatestFrom(geometry$, visible$),
                    map(([gesture, geometry, visible]) => zoomedStrip(gesture, geometry, visible)),
                    share(),
                );

                // Only while playing: a paused strip belongs to whoever is scrolling it.
                const follow$ = playhead$.pipe(
                    withLatestFrom(geometry$, visible$, state.playing$, tab$),
                    mergeMap(([t, geometry, visible, playing, tab]) => {
                        const left =
                            playing && tab === 'animation'
                                ? followed(markerX(t, geometry), visible)
                                : null;

                        return left === null ? EMPTY : of(left);
                    }),
                );

                // A context of their own only while the tab is open: a closed tab holds no GPU at all.
                const thumbnailed$ = tab$.pipe(
                    switchMap(tab =>
                        tab === 'animation'
                            ? filmstrip$(
                                  points$,
                                  size$.pipe(map(size => ({ frame: size, shape: size }))),
                                  state.duration$,
                                  devicePixelRatio$,
                                  layout$,
                              )
                            : EMPTY,
                    ),
                );

                const request$ = combineLatest([
                    points$,
                    state.duration$,
                    size$,
                    exportSettings$,
                ]).pipe(
                    map(([image, seconds, size, settings]) => ({
                        image,
                        seconds,
                        size,
                        settings,
                        framed: true,
                    })),
                );

                // exhaustMap: a second click while exporting is ignored, not a second export.
                const exported$ = merge(
                    exporter.starts$.pipe(
                        withLatestFrom(request$),
                        exhaustMap(([, request]) =>
                            imageExport$(request).pipe(takeUntil(exporter.cancels$)),
                        ),
                    ),
                    exporter.stills$.pipe(
                        withLatestFrom(request$, playhead$),
                        exhaustMap(([, request, t]) => imageStill$(request, t)),
                    ),
                ).pipe(share());

                const status$ = merge(
                    exported$.pipe(map(statusOf)),
                    exporter.cancels$.pipe(map((): ExportStatus => ({ kind: 'idle' }))),
                ).pipe(startWith({ kind: 'idle' as const }));

                const files$: Observable<SavedFile> = exported$.pipe(
                    mergeMap(event => (event.kind === 'file' ? of(event) : EMPTY)),
                    withLatestFrom(formula$),
                    map(([{ blob, extension }, formula]) => ({
                        blob,
                        name: `hakase-${formula}.${extension}`,
                    })),
                );

                const summary$ = combineLatest([size$, exportSettings$, frames$]).pipe(
                    map(([size, settings, frames]) => {
                        const { width, height } = exportPixels(size, settings.size);

                        return `${width} × ${height} · ${frames} frames`;
                    }),
                );

                const changed = (settings: SketchSettings): AppInput => ({
                    kind: 'settings',
                    settings,
                });

                const controlsView$ = settings$.pipe(map(controlsView));
                const knobs$ = checks$.pipe(
                    mergeMap(check => (check.ok ? of(check.knobs) : EMPTY)),
                );
                const formulas$ = state.library$.pipe(map(optionsOf));
                const driven$ = signals$.pipe(
                    map(signals => DRIVES.filter(drive => signals[drive] !== null)),
                );
                const surface$ = combineLatest([
                    controlsView$,
                    knobs$.pipe(startWith([])),
                    formulas$,
                    driven$.pipe(startWith([])),
                    state.chains$.pipe(startWith(new Map<string, string>())),
                ]).pipe(
                    map(([view, knobs, formulas, driven, chains]): Surfaced => {
                        const input = {
                            view,
                            knobs,
                            driven,
                            live: new Map<string, string>(),
                            chains,
                        };

                        return {
                            kind: 'surface',
                            sections: [
                                ...headSections(view, formulas),
                                ...parameterSections(input),
                                ...sceneSections(input),
                            ],
                        };
                    }),
                );

                return merge(
                    sketch
                        .connect$(shown$, menu.picks$.pipe(filter(({ id }) => id === PRESENT)))
                        .pipe(ignoreElements()),
                    menu.connect$(of([presentMenu]), 'sketch actions').pipe(ignoreElements()),
                    surface$,
                    fpsCounter.connect$(playhead$).pipe(ignoreElements()),
                    controls
                        .connect$(
                            controlsView$,
                            knobs$,
                            formulas$,
                            driven$,
                            params$.pipe(
                                switchMap(params =>
                                    DRIVES.some(drive => params.signals[drive] !== null)
                                        ? playhead$.pipe(map(t => liveReadouts(params, t)))
                                        : of(new Map<string, string>()),
                                ),
                            ),
                            state.chains$,
                        )
                        .pipe(ignoreElements()),
                    controls.whys$.pipe(map((input): AppInput => ({ kind: 'why', input }))),
                    strip
                        .connect$(
                            layout$,
                            playhead$,
                            thumbnailed$,
                            merge(
                                follow$,
                                stripZooms$.pipe(
                                    map(({ left }) => left),
                                    // After the fold has laid out the new level: before it, the track still has its old width and clamps the scroll.
                                    observeOn(asapScheduler),
                                ),
                            ),
                        )
                        .pipe(ignoreElements()),
                    exporter
                        .connect$(exportSettings$, summary$, status$, files$, of(null))
                        .pipe(ignoreElements()),
                    strip.seeks$.pipe(
                        withLatestFrom(geometry$),
                        map(([{ phase, x }, geometry]): AppInput => ({
                            kind: 'scrub',
                            phase,
                            at: frameAtX(x, geometry) / geometry.frames,
                        })),
                    ),
                    merge(
                        merge(controls.changes$, told$.pipe(mergeMap(controlChangeOf))).pipe(
                            withLatestFrom(settings$),
                            map(([change, current]) => withControl(current, change)),
                        ),
                        merge(
                            sketch.orbits$,
                            controls.resets$.pipe(map((): OrbitAction => ({ kind: 'reset' }))),
                        ).pipe(
                            withLatestFrom(settings$),
                            map(([action, current]) => ({
                                ...current,
                                orbit: reduceOrbit(current.orbit, action),
                            })),
                        ),
                        stripZooms$.pipe(
                            withLatestFrom(settings$),
                            map(([{ level }, current]) => ({ ...current, stripLevel: level })),
                        ),
                        exporter.changes$.pipe(
                            withLatestFrom(settings$),
                            map(([change, current]) => ({
                                ...current,
                                export: withExportChange(current.export, change),
                            })),
                        ),
                    ).pipe(map(changed)),
                    checks$.pipe(
                        withLatestFrom(formula$),
                        map(([check, formula]): AppInput => ({
                            kind: 'diagnostic',
                            formula,
                            message: check.ok ? null : check.message,
                        })),
                    ),
                );
            },
        };
    },
} satisfies Program;
