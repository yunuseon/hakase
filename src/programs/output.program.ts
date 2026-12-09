import { CONVERTERS } from '../converters.ts';
import { declarations } from '../declarations.ts';
import { asapScheduler, combineLatest, EMPTY, merge, of, type Observable } from 'rxjs';
import {
    distinctUntilChanged,
    exhaustMap,
    filter,
    observeOn,
    ignoreElements,
    map,
    mergeMap,
    share,
    shareReplay,
    startWith,
    switchMap,
    takeUntil,
    withLatestFrom,
} from 'rxjs/operators';
import type { Shown } from '../shared/shown.ts';
import {
    followed,
    frameAtX,
    isZoom,
    markerX,
    sameLayout,
    stripGeometry,
    tilesIn,
    zoomedStrip,
    type ZoomGesture,
} from '../components/sketch/animation.ts';
import { aspectSize, exportPixels, frameCount, withExportChange } from '../model/sketch/export.ts';
import { filmstrip$ } from '../engine/thumbnails.ts';
import { statusOf } from '../components/sketch/export/export.ts';
import type {
    ExportStatus,
    SavedFile,
} from '../components/sketch/export/export-panel.component.ts';
import { imageExport$, imageStill$ } from '../engine/export.ts';
import { chainShowing$, presentedSide$, presentedZoom$, viewRatio$ } from '../engine/moment.ts';
import { PRESENT, presentMenu } from '../shared/present.ts';
import { view$, type View } from '../engine/view.ts';
import type { Program } from '../program.ts';
import type { AppInput } from '../protocol.ts';
import { asOutput } from '../settings.ts';
import { pinChangeOf, pinSections, type Pin, type PinRow, type StageView } from '../model/stage.ts';
import type { MenuGroup } from '../shared/menu.ts';
import { ICONS } from '../shared/ui/icons.ts';

export const shownOf =
    (empty: string) =>
    (view: View): Shown =>
        view.kind === 'frame'
            ? view
            : { kind: 'message', text: view.kind === 'empty' ? empty : view.message };

const UNPIN = 'unpin:';

const unpinMenu = (rows: readonly PinRow[]): MenuGroup[] =>
    rows.length === 0
        ? []
        : [
              {
                  id: 'pins',
                  items: rows.map((row, index) => ({
                      id: `${UNPIN}${index}`,
                      label: `Unpin ${row.name} · ${row.property?.label ?? row.pin.part}`,
                      glyph: ICONS.close,
                  })),
              },
          ];

const MACRO = 'macro';

const macroMenu: MenuGroup = {
    id: 'macro',
    items: [{ id: MACRO, label: 'Add a macro', glyph: CONVERTERS['level-level'].icon }],
};

const unpinOf = (rows: readonly PinRow[], id: string): Pin | null =>
    id.startsWith(UNPIN) ? (rows[Number(id.slice(UNPIN.length))]?.pin ?? null) : null;

const unlessExport = <T>(view: Observable<StageView>, source$: Observable<T>) =>
    view.pipe(switchMap(shown => (shown === 'export' ? source$ : EMPTY)));

// Large enough that rounding keeps the ratio: at 1 every aspect rounds to a square.
const ASPECT_SIDE = 2160;

export const outputProgram = {
    ...declarations.output,
    size: { width: 480, height: 620 },
    minimum: { width: 220, height: 180 },
    launch: async () => {
        const [
            { HksImageView },
            { HksFrameStrip },
            { HksExportPanel },
            { HksMenu },
            { HksStage },
            { HksProperties },
        ] = await Promise.all([
            import('../components/image-view/image-view.component.ts'),
            import('../components/sketch/strip/frame-strip.component.ts'),
            import('../components/sketch/export/export-panel.component.ts'),
            import('../shared/ui/menu.component.ts'),
            import('../components/stage/stage.component.ts'),
            import('../shared/ui/properties.component.ts'),
        ]);
        const menu = new HksMenu();
        const view = new HksImageView();
        const stage = new HksStage();
        const pins = new HksProperties();
        const strip = new HksFrameStrip();
        const exporter = new HksExportPanel();
        stage.slot = 'controls';
        pins.slot = 'pins';
        strip.slot = 'export';
        exporter.slot = 'export';
        stage.append(pins, strip, exporter);
        view.append(stage);

        return {
            element: view,
            actions: menu,
            run$: (
                {
                    followedImage$,
                    clock$,
                    zoom$,
                    duration$,
                    playhead$,
                    playing$,
                    aspect$,
                    previewSide$,
                    listening$,
                    pinned$,
                },
                self,
            ) => {
                const settings$ = self.settings$.pipe(map(asOutput), distinctUntilChanged());
                const stageView$ = settings$.pipe(
                    map(settings => settings.view),
                    distinctUntilChanged(),
                    shareReplay({ bufferSize: 1, refCount: true }),
                );
                const rows$ = settings$.pipe(
                    map(settings => settings.pins),
                    distinctUntilChanged(),
                    switchMap(pinned$),
                    shareReplay({ bufferSize: 1, refCount: true }),
                );
                const exportSettings$ = settings$.pipe(
                    map(settings => settings.export),
                    distinctUntilChanged(),
                );
                const image$ = followedImage$('in').pipe(
                    shareReplay({ bufferSize: 1, refCount: true }),
                );
                const frames$ = combineLatest([duration$, exportSettings$]).pipe(
                    map(([seconds, { fps }]) => frameCount(seconds, fps)),
                    distinctUntilChanged(),
                );
                const shape$ = aspect$.pipe(
                    map(aspect => aspectSize(aspect, ASPECT_SIDE)),
                    shareReplay({ bufferSize: 1, refCount: true }),
                );
                const ratio$ = viewRatio$(presentedZoom$(zoom$, view.presenting$)).pipe(
                    shareReplay({ bufferSize: 1, refCount: true }),
                );
                const geometry$ = combineLatest([
                    frames$,
                    settings$.pipe(
                        map(({ stripLevel }) => stripLevel),
                        distinctUntilChanged(),
                    ),
                    shape$,
                ]).pipe(
                    map(([frames, level, shape]) => stripGeometry(frames, level, shape)),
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
                const follow$ = playhead$.pipe(
                    withLatestFrom(geometry$, visible$, playing$),
                    mergeMap(([t, geometry, visible, playing]) => {
                        const left = playing ? followed(markerX(t, geometry), visible) : null;

                        return left === null ? EMPTY : of(left);
                    }),
                );

                const request$ = combineLatest([image$, duration$, shape$, exportSettings$]).pipe(
                    map(([image, seconds, size, settings]) => ({
                        image,
                        seconds,
                        size,
                        settings,
                    })),
                );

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
                    mergeMap(event =>
                        event.kind === 'file'
                            ? of({ blob: event.blob, name: `hakase-output.${event.extension}` })
                            : EMPTY,
                    ),
                );

                const summary$ = combineLatest([shape$, exportSettings$, frames$]).pipe(
                    map(([size, settings, frames]) => {
                        const { width, height } = exportPixels(size, settings.size);

                        return `${width} × ${height} · ${frames} frames`;
                    }),
                );

                return merge(
                    stage
                        .connect$(
                            playing$,
                            listening$,
                            stageView$,
                            rows$.pipe(map(rows => rows.length)),
                        )
                        .pipe(ignoreElements()),
                    pins.connect$(rows$.pipe(map(pinSections))).pipe(ignoreElements()),
                    pins.changes$.pipe(
                        withLatestFrom(rows$),
                        mergeMap(([change, rows]): AppInput[] => {
                            const told = pinChangeOf(rows, change);

                            return told === null ? [] : [{ kind: 'tell', ...told }];
                        }),
                    ),
                    stage.toggles$.pipe(
                        map((): AppInput => ({ kind: 'transport', command: 'toggle' })),
                    ),
                    stage.listens$.pipe(map((): AppInput => ({ kind: 'listen' }))),
                    stage.views$.pipe(
                        withLatestFrom(settings$),
                        map(([stageView, settings]): AppInput => ({
                            kind: 'settings',
                            settings: { ...settings, view: stageView },
                        })),
                    ),
                    menu
                        .connect$(
                            rows$.pipe(map(rows => [presentMenu, macroMenu, ...unpinMenu(rows)])),
                            'picture actions',
                        )
                        .pipe(ignoreElements()),
                    menu.picks$.pipe(
                        withLatestFrom(rows$),
                        mergeMap(([{ id }, rows]): AppInput[] => {
                            const pin = unpinOf(rows, id);

                            return id === MACRO
                                ? [{ kind: 'macro' }]
                                : pin === null
                                  ? []
                                  : [{ kind: 'unpin', pin }];
                        }),
                    ),
                    view
                        .connect$(
                            view$(
                                image$,
                                chainShowing$(
                                    clock$,
                                    aspect$,
                                    presentedSide$(previewSide$, view.presenting$),
                                    view.sizes$,
                                    ratio$,
                                ),
                            ).pipe(
                                map(
                                    shownOf(
                                        'Nothing plugged in. In state mode, wire a sketch into in.',
                                    ),
                                ),
                            ),
                            menu.picks$.pipe(filter(({ id }) => id === PRESENT)),
                        )
                        .pipe(ignoreElements()),
                    strip
                        .connect$(
                            layout$,
                            playhead$,
                            unlessExport(
                                stageView$,
                                filmstrip$(
                                    image$,
                                    shape$.pipe(map(shape => ({ frame: null, shape }))),
                                    duration$,
                                    ratio$,
                                    layout$,
                                ),
                            ),
                            merge(
                                follow$,
                                stripZooms$.pipe(
                                    map(({ left }) => left),
                                    observeOn(asapScheduler),
                                ),
                            ),
                        )
                        .pipe(ignoreElements()),
                    exporter
                        .connect$(exportSettings$, summary$, status$, files$, aspect$)
                        .pipe(ignoreElements()),
                    strip.seeks$.pipe(
                        withLatestFrom(geometry$),
                        map(([{ phase, x }, geometry]): AppInput => ({
                            kind: 'scrub',
                            phase,
                            at: frameAtX(x, geometry) / geometry.frames,
                        })),
                    ),
                    stripZooms$.pipe(
                        withLatestFrom(settings$),
                        map(([{ level }, settings]): AppInput => ({
                            kind: 'settings',
                            settings: { ...settings, stripLevel: level },
                        })),
                    ),
                    exporter.aspects$.pipe(map((aspect): AppInput => ({ kind: 'aspect', aspect }))),
                    exporter.changes$.pipe(
                        withLatestFrom(settings$),
                        map(([change, settings]): AppInput => ({
                            kind: 'settings',
                            settings: {
                                ...settings,
                                export: withExportChange(settings.export, change),
                            },
                        })),
                    ),
                );
            },
        };
    },
} satisfies Program;
