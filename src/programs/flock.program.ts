import { declarations } from '../declarations.ts';
import { combineLatest, merge } from 'rxjs';
import {
    distinctUntilChanged,
    filter,
    ignoreElements,
    map,
    mergeMap,
    shareReplay,
} from 'rxjs/operators';
import {
    flockCommandOf,
    flockExampleIn,
    flockMenu,
    flockSections,
    type FlockView,
} from '../components/flock/flock-sections.ts';
import { chainShowing$, presentedSide$, presentedZoom$, viewRatio$ } from '../engine/moment.ts';
import { PRESENT, pictureMenus } from '../shared/present.ts';
import { headless$, headlessToggles$, unlessHeadless } from './headless.ts';
import { view$ } from '../engine/view.ts';
import { FLOCK_DRIVES, type FlockDrive } from '../model/flock.ts';
import { surfacing$ } from '../surfacing.ts';
import type { Program } from '../program.ts';
import type { AppInput } from '../protocol.ts';
import { chainLine } from '../why.ts';
import { shownOf } from './output.program.ts';

const drivenOf = (
    driven: readonly boolean[],
    chains: ReadonlyMap<string, string>,
): Readonly<Record<FlockDrive, string | null>> => {
    const line = (name: FlockDrive) =>
        driven[FLOCK_DRIVES.indexOf(name)] === true ? chainLine(name, chains) : null;

    return {
        separation: line('separation'),
        alignment: line('alignment'),
        cohesion: line('cohesion'),
        speed: line('speed'),
        pull: line('pull'),
        turn: line('turn'),
        wander: line('wander'),
        radius: line('radius'),
        size: line('size'),
        opacity: line('opacity'),
        streak: line('streak'),
    };
};

export const flockProgram = {
    ...declarations.flock,
    size: { width: 420, height: 620 },
    minimum: { width: 200, height: 160 },
    launch: async () => {
        const [{ HksImageView }, { HksProperties }, { HksMenu }] = await Promise.all([
            import('../components/image-view/image-view.component.ts'),
            import('../shared/ui/properties.component.ts'),
            import('../shared/ui/menu.component.ts'),
        ]);
        const menu = new HksMenu();
        const view = new HksImageView();
        const properties = new HksProperties();
        properties.slot = 'controls';
        view.append(properties);

        return {
            element: view,
            actions: menu,
            run$: (
                {
                    flock$,
                    image$,
                    linkedDriver$,
                    linkedName$,
                    chains$,
                    clock$,
                    zoom$,
                    aspect$,
                    previewSide$,
                },
                { told$, settings$ },
            ) => {
                const headless = headless$(settings$);
                const driven$ = combineLatest(
                    FLOCK_DRIVES.map(drive =>
                        linkedDriver$(drive).pipe(
                            map(driver => driver !== null),
                            distinctUntilChanged(),
                        ),
                    ),
                );
                const pictured$ = linkedName$('in').pipe(
                    map(name => name !== null),
                    distinctUntilChanged(),
                );
                const flockView$ = combineLatest([flock$, pictured$, driven$, chains$]).pipe(
                    map(([flock, pictured, driven, chains]): FlockView => ({
                        flock,
                        pictured,
                        driven: drivenOf(driven, chains),
                    })),
                    shareReplay({ bufferSize: 1, refCount: true }),
                );

                return merge(
                    headlessToggles$(menu.picks$, settings$),
                    view
                        .connect$(
                            unlessHeadless(
                                headless,
                                view$(
                                    image$,
                                    chainShowing$(
                                        clock$,
                                        aspect$,
                                        presentedSide$(previewSide$, view.presenting$),
                                        view.sizes$,
                                        viewRatio$(presentedZoom$(zoom$, view.presenting$)),
                                    ),
                                ).pipe(map(shownOf('No flock.'))),
                            ),
                            menu.picks$.pipe(filter(({ id }) => id === PRESENT)),
                            headless,
                        )
                        .pipe(ignoreElements()),
                    surfacing$(properties, flockView$.pipe(map(flockSections))),
                    merge(properties.changes$, told$).pipe(
                        mergeMap(flockCommandOf),
                        map((command): AppInput => ({ kind: 'flock', command })),
                    ),
                    menu
                        .connect$(
                            headless.pipe(
                                map(hidden => [
                                    ...flockMenu(declarations.flock.icon),
                                    ...pictureMenus(hidden),
                                ]),
                            ),
                            'flock actions',
                        )
                        .pipe(ignoreElements()),
                    menu.picks$.pipe(
                        mergeMap(({ id }): AppInput[] => {
                            const flock = flockExampleIn(id);

                            return flock === null
                                ? []
                                : [{ kind: 'flock', command: { kind: 'load', flock } }];
                        }),
                    ),
                );
            },
        };
    },
} satisfies Program<'flock'>;
