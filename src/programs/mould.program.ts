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
    mouldCommandOf,
    mouldExampleIn,
    mouldMenu,
    mouldSections,
    type MouldView,
} from '../components/mould/mould-sections.ts';
import { chainShowing$, presentedSide$, presentedZoom$, viewRatio$ } from '../engine/moment.ts';
import { PRESENT, pictureMenus } from '../shared/present.ts';
import { headless$, headlessToggles$, unlessHeadless } from './headless.ts';
import { view$ } from '../engine/view.ts';
import { MOULD_DRIVES, type MouldDrive } from '../model/mould.ts';
import { surfacing$ } from '../surfacing.ts';
import type { Program } from '../program.ts';
import type { AppInput } from '../protocol.ts';
import { chainLine } from '../why.ts';
import { shownOf } from './output.program.ts';

const drivenOf = (
    driven: readonly boolean[],
    chains: ReadonlyMap<string, string>,
): Readonly<Record<MouldDrive, string | null>> => {
    const line = (name: MouldDrive) =>
        driven[MOULD_DRIVES.indexOf(name)] === true ? chainLine(name, chains) : null;

    return {
        angle: line('angle'),
        reach: line('reach'),
        turn: line('turn'),
        speed: line('speed'),
        deposit: line('deposit'),
        decay: line('decay'),
        spread: line('spread'),
        wander: line('wander'),
        pull: line('pull'),
        exposure: line('exposure'),
    };
};

export const mouldProgram = {
    ...declarations.mould,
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
                    mould$,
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
                    MOULD_DRIVES.map(drive =>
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
                const mouldView$ = combineLatest([mould$, pictured$, driven$, chains$]).pipe(
                    map(([mould, pictured, driven, chains]): MouldView => ({
                        mould,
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
                                ).pipe(map(shownOf('No mould.'))),
                            ),
                            menu.picks$.pipe(filter(({ id }) => id === PRESENT)),
                            headless,
                        )
                        .pipe(ignoreElements()),
                    surfacing$(properties, mouldView$.pipe(map(mouldSections))),
                    merge(properties.changes$, told$).pipe(
                        mergeMap(mouldCommandOf),
                        map((command): AppInput => ({ kind: 'mould', command })),
                    ),
                    menu
                        .connect$(
                            headless.pipe(
                                map(hidden => [
                                    ...mouldMenu(declarations.mould.icon),
                                    ...pictureMenus(hidden),
                                ]),
                            ),
                            'slime mould actions',
                        )
                        .pipe(ignoreElements()),
                    menu.picks$.pipe(
                        mergeMap(({ id }): AppInput[] => {
                            const mould = mouldExampleIn(id);

                            return mould === null
                                ? []
                                : [{ kind: 'mould', command: { kind: 'load', mould } }];
                        }),
                    ),
                );
            },
        };
    },
} satisfies Program<'mould'>;
