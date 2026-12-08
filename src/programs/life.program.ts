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
    lifeCommandOf,
    lifeExampleIn,
    lifeMenu,
    lifeSections,
    type LifeView,
} from '../components/life/life-sections.ts';
import { chainShowing$, presentedSide$, presentedZoom$, viewRatio$ } from '../engine/moment.ts';
import { PRESENT, pictureMenus } from '../shared/present.ts';
import { headless$, headlessToggles$, unlessHeadless } from './headless.ts';
import { view$ } from '../engine/view.ts';
import { LIFE_DRIVES, type LifeDrive } from '../model/life.ts';
import { surfacing$ } from '../surfacing.ts';
import type { Program } from '../program.ts';
import type { AppInput } from '../protocol.ts';
import { chainLine } from '../why.ts';
import { shownOf } from './output.program.ts';

const drivenOf = (
    driven: readonly boolean[],
    chains: ReadonlyMap<string, string>,
): Readonly<Record<LifeDrive, string | null>> => {
    const line = (name: LifeDrive) =>
        driven[LIFE_DRIVES.indexOf(name)] === true ? chainLine(name, chains) : null;

    return {
        density: line('density'),
        feed: line('feed'),
        threshold: line('threshold'),
        starve: line('starve'),
        splash: line('splash'),
        glow: line('glow'),
        trail: line('trail'),
    };
};

export const lifeProgram = {
    ...declarations.life,
    size: { width: 420, height: 600 },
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
                    life$,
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
                    LIFE_DRIVES.map(drive =>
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
                const lifeView$ = combineLatest([life$, pictured$, driven$, chains$]).pipe(
                    map(([life, pictured, driven, chains]): LifeView => ({
                        life,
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
                                ).pipe(map(shownOf('No life.'))),
                            ),
                            menu.picks$.pipe(filter(({ id }) => id === PRESENT)),
                            headless,
                        )
                        .pipe(ignoreElements()),
                    surfacing$(properties, lifeView$.pipe(map(lifeSections))),
                    merge(properties.changes$, told$).pipe(
                        mergeMap(lifeCommandOf),
                        map((command): AppInput => ({ kind: 'life', command })),
                    ),
                    menu
                        .connect$(
                            headless.pipe(
                                map(hidden => [
                                    ...lifeMenu(declarations.life.icon),
                                    ...pictureMenus(hidden),
                                ]),
                            ),
                            'life actions',
                        )
                        .pipe(ignoreElements()),
                    menu.picks$.pipe(
                        mergeMap(({ id }): AppInput[] => {
                            const life = lifeExampleIn(id);

                            return life === null
                                ? []
                                : [{ kind: 'life', command: { kind: 'load', life } }];
                        }),
                    ),
                );
            },
        };
    },
} satisfies Program<'life'>;
