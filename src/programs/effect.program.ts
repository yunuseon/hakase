import { pedalDeclaration } from '../declarations.ts';
import { combineLatest, merge } from 'rxjs';
import { distinctUntilChanged, ignoreElements, map, mergeMap, shareReplay } from 'rxjs/operators';
import { pedalChangeOf, pedalSections, type PedalView } from '../components/pedal/pedal.ts';
import { PEDALS, valueOf, type SoundPedalKind } from '../pedals.ts';
import { surfacing$ } from '../surfacing.ts';
import type { Program } from '../program.ts';
import type { AppInput } from '../protocol.ts';
import { chainLine } from '../why.ts';

export const effectProgram = <K extends SoundPedalKind>(kind: K) => {
    const spec = PEDALS[kind];

    return {
        ...pedalDeclaration(kind),
        size: { width: 300, height: 300 },
        minimum: { width: 200, height: 160 },
        launch: async () => {
            const [{ HksPedal }, { HksProperties }] = await Promise.all([
                import('../components/pedal/pedal.component.ts'),
                import('../shared/ui/properties.component.ts'),
            ]);
            const pedal = new HksPedal();
            pedal.setAttribute('staged', '');
            const properties = new HksProperties();
            pedal.append(properties);

            return {
                element: pedal,
                run$: ({ pedal$, linkedDriver$, linkedName$, chains$ }, { told$ }) => {
                    const driven$ = combineLatest(
                        spec.knobs.map(({ name }) =>
                            linkedDriver$(name).pipe(
                                map(driver => driver !== null),
                                distinctUntilChanged(),
                            ),
                        ),
                    );
                    const pedalView$ = combineLatest([
                        pedal$,
                        driven$,
                        combineLatest(
                            spec.inputs.map(name =>
                                linkedName$(name).pipe(map(from => ({ name, from }))),
                            ),
                        ),
                        chains$,
                    ]).pipe(
                        map(([document, driven, inputs, chains]): PedalView => ({
                            summary: spec.summary,
                            knobs: spec.knobs.map((knob, index) => ({
                                ...knob,
                                label: knob.name,
                                value: valueOf(document, knob.name),
                                driven: driven[index] ?? false,
                                chain: chainLine(knob.name, chains),
                            })),
                            choices: spec.choices,
                            choice: document.choice,
                            inputs,
                            code: null,
                        })),
                        shareReplay({ bufferSize: 1, refCount: true }),
                    );

                    return merge(
                        pedal.connect$(pedalView$).pipe(ignoreElements()),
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
