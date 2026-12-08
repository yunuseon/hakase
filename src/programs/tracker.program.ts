import { declarations } from '../declarations.ts';
import { merge } from 'rxjs';
import { filter, ignoreElements, map, mergeMap } from 'rxjs/operators';
import { trackerCommandOf, trackerSections } from '../components/tracker/tracker-sections.ts';
import { chainShowing$, presentedSide$, presentedZoom$, viewRatio$ } from '../engine/moment.ts';
import { PRESENT, pictureMenus } from '../shared/present.ts';
import { headless$, headlessToggles$, unlessHeadless } from './headless.ts';
import { view$ } from '../engine/view.ts';
import { surfacing$ } from '../surfacing.ts';
import type { Program } from '../program.ts';
import type { AppInput } from '../protocol.ts';
import { shownOf } from './output.program.ts';

export const trackerProgram = {
    ...declarations.tracker,
    size: { width: 380, height: 520 },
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
                { tracker$, image$, clock$, zoom$, aspect$, previewSide$ },
                { told$, settings$ },
            ) => {
                const headless = headless$(settings$);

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
                                ).pipe(map(shownOf('No pattern.'))),
                            ),
                            menu.picks$.pipe(filter(({ id }) => id === PRESENT)),
                            headless,
                        )
                        .pipe(ignoreElements()),
                    surfacing$(properties, tracker$.pipe(map(trackerSections))),
                    merge(properties.changes$, told$).pipe(
                        mergeMap(trackerCommandOf),
                        map((command): AppInput => ({ kind: 'tracker', command })),
                    ),
                    menu
                        .connect$(headless.pipe(map(pictureMenus)), 'tracker actions')
                        .pipe(ignoreElements()),
                );
            },
        };
    },
} satisfies Program<'tracker'>;
