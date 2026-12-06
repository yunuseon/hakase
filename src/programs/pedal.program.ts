import { pedalDeclaration } from '../declarations.ts';
import { combineLatest, merge, of } from 'rxjs';
import {
    distinctUntilChanged,
    filter,
    ignoreElements,
    map,
    mergeMap,
    shareReplay,
} from 'rxjs/operators';
import { pedalChangeOf, pedalSections, type PedalView } from '../components/pedal/pedal.ts';
import { chainShowing$, presentedSide$, presentedZoom$, viewRatio$ } from '../engine/moment.ts';
import { PRESENT, presentMenu } from '../shared/present.ts';
import { view$ } from '../engine/view.ts';
import { PEDALS, valueOf, type PedalKind } from '../pedals.ts';
import { surfacing$ } from '../surfacing.ts';
import type { Program } from '../program.ts';
import type { AppInput } from '../protocol.ts';
import { chainLine } from '../why.ts';
import { shownOf } from './output.program.ts';

export const pedalProgram = <K extends PedalKind>(kind: K) => {
    const spec = PEDALS[kind];

    return {
        ...pedalDeclaration(kind),
        size: { width: 300, height: 380 },
        minimum: { width: 200, height: 280 },
        launch: async () => {
            const [{ HksImageView }, { HksPedal }, { HksProperties }, { HksMenu }] =
                await Promise.all([
                    import('../components/image-view/image-view.component.ts'),
                    import('../components/pedal/pedal.component.ts'),
                    import('../shared/ui/properties.component.ts'),
                    import('../shared/ui/menu.component.ts'),
                ]);
            const menu = new HksMenu();
            const view = new HksImageView();
            const pedal = new HksPedal();
            const properties = new HksProperties();
            pedal.slot = 'controls';
            pedal.append(properties);
            view.append(pedal);

            return {
                element: view,
                actions: menu,
                run$: (
                    {
                        image$,
                        pedal$,
                        linkedDriver$,
                        linkedName$,
                        chains$,
                        clock$,
                        zoom$,
                        aspect$,
                        previewSide$,
                    },
                    { told$ },
                ) => {
                    const driven$ = combineLatest(
                        spec.knobs.map(({ name }) =>
                            linkedDriver$(name).pipe(
                                map(driver => driver !== null),
                                distinctUntilChanged(),
                            ),
                        ),
                    );
                    // A generator has no inputs, and combineLatest of none never emits, so its panel would never draw.
                    const inputs$ =
                        spec.inputs.length === 0
                            ? of([])
                            : combineLatest(
                                  spec.inputs.map(name =>
                                      linkedName$(name).pipe(map(from => ({ name, from }))),
                                  ),
                              );
                    const pedalView$ = combineLatest([pedal$, driven$, inputs$, chains$]).pipe(
                        map(([document, driven, inputs, chains]): PedalView => ({
                            summary: spec.summary,
                            knobs: spec.knobs.map((knob, index) => ({
                                ...knob,
                                value: valueOf(document, knob.name),
                                driven: driven[index] ?? false,
                                chain: chainLine(knob.name, chains),
                            })),
                            choices: spec.choices,
                            choice: document.choice,
                            inputs,
                        })),
                        shareReplay({ bufferSize: 1, refCount: true }),
                    );

                    return merge(
                        view
                            .connect$(
                                view$(
                                    image$,
                                    chainShowing$(
                                        clock$,
                                        aspect$,
                                        presentedSide$(previewSide$, view.presenting$),
                                        view.sizes$,
                                        viewRatio$(presentedZoom$(zoom$, view.presenting$)),
                                    ),
                                ).pipe(
                                    map(
                                        shownOf(
                                            'Nothing plugged in. In state mode, wire a picture into in.',
                                        ),
                                    ),
                                ),
                                menu.picks$.pipe(filter(({ id }) => id === PRESENT)),
                            )
                            .pipe(ignoreElements()),
                        pedal.connect$(pedalView$).pipe(ignoreElements()),
                        menu.connect$(of([presentMenu]), 'picture actions').pipe(ignoreElements()),
                        surfacing$(properties, pedalView$.pipe(map(pedalSections))),
                        merge(properties.changes$, told$).pipe(
                            mergeMap(pedalChangeOf),
                            map((command): AppInput => ({ kind: 'pedal', command })),
                        ),
                        pedal.whys$.pipe(map((input): AppInput => ({ kind: 'why', input }))),
                    );
                },
            };
        },
    } satisfies Program<K>;
};
