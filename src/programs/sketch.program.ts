import { declarations } from '../declarations.ts';
import { combineLatest, EMPTY, merge, of } from 'rxjs';
import {
    distinctUntilChanged,
    filter,
    ignoreElements,
    map,
    mergeMap,
    shareReplay,
    startWith,
    switchMap,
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
import {
    centre,
    DRIVES,
    panelParams,
    type Pointer,
    type SketchParams,
} from '../model/sketch/params.ts';
import { asSketch, controlsView, withControl, type SketchSettings } from '../settings.ts';
import { presentedZoom$, viewRatio$, windowShowing$ } from '../engine/moment.ts';
import { OPEN_OUTPUT, outputMenu, PRESENT, pictureMenus } from '../shared/present.ts';
import { checked$, view$ } from '../engine/view.ts';
import { outputProgram, shownOf } from './output.program.ts';
import { headless$, headlessToggles$, unlessHeadless } from './headless.ts';
import type { Size } from '../layout/frame.ts';

const sameSize = (a: Size, b: Size): boolean => a.width === b.width && a.height === b.height;

export const sketchProgram = {
    ...declarations.sketch,
    size: { width: 640, height: 820 },
    minimum: { width: 220, height: 180 },
    launch: async () => {
        const [{ HksFpsCounter }, { HksSketch }, { HksSketchControls }, { HksMenu }] =
            await Promise.all([
                import('../components/fps-counter/fps-counter.component.ts'),
                import('../components/sketch/sketch.component.ts'),
                import('../components/sketch/controls/sketch-controls.component.ts'),
                import('../shared/ui/menu.component.ts'),
            ]);
        const sketch = new HksSketch();
        const menu = new HksMenu();

        const fpsCounter = new HksFpsCounter();
        fpsCounter.slot = 'status';

        const controls = new HksSketchControls();
        controls.slot = 'controls';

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

                const headless = headless$(stored$);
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
                    headlessToggles$(menu.picks$, stored$),
                    sketch
                        .connect$(
                            unlessHeadless(headless, shown$),
                            menu.picks$.pipe(filter(({ id }) => id === PRESENT)),
                            headless,
                        )
                        .pipe(ignoreElements()),
                    menu
                        .connect$(
                            headless.pipe(
                                map(hidden => [
                                    outputMenu(declarations.output.icon),
                                    ...pictureMenus(hidden),
                                ]),
                            ),
                            'sketch actions',
                        )
                        .pipe(ignoreElements()),
                    menu.picks$.pipe(
                        filter(({ id }) => id === OPEN_OUTPUT),
                        map((): AppInput => ({ kind: 'open-output', size: outputProgram.size })),
                    ),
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
