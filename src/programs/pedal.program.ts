import { pedalDeclaration } from '../declarations.ts';
import { combineLatest, merge, of } from 'rxjs';
import {
    distinctUntilChanged,
    filter,
    ignoreElements,
    map,
    mergeMap,
    shareReplay,
    startWith,
    withLatestFrom,
} from 'rxjs/operators';
import { pedalChangeOf, pedalSections, type PedalView } from '../components/pedal/pedal.ts';
import { chainShowing$, presentedSide$, presentedZoom$, viewRatio$ } from '../engine/moment.ts';
import { PRESENT, pictureMenus } from '../shared/present.ts';
import { headless$, headlessToggles$, unlessHeadless } from './headless.ts';
import { view$ } from '../engine/view.ts';
import {
    codeOf,
    exampleOf,
    PEDALS,
    SHADER_CODE,
    sourceOf,
    valueOf,
    type PedalKind,
} from '../pedals.ts';
import { knobLabelsOf } from '../components/sketch/gpu/sketch-program.ts';
import { shaderChecked$ } from '../engine/view.ts';
import { surfacing$ } from '../surfacing.ts';
import { codeChoicesOf, codePickOf, isEffectKind } from '../pedal-code.ts';
import type { MenuGroup } from '../shared/menu.ts';
import type { Program } from '../program.ts';
import type { AppInput } from '../protocol.ts';
import { chainLine } from '../why.ts';
import { shownOf } from './output.program.ts';

const SHADER_SIZE = { width: 380, height: 640 };
const MINIMUM = { width: 200, height: 280 };
const AS_SHADER = 'as-shader';

const asShaderMenu: MenuGroup = {
    id: AS_SHADER,
    items: [{ id: AS_SHADER, label: 'Edit as shader', glyph: PEDALS.shader.icon }],
};

export const pedalProgram = <K extends PedalKind>(kind: K) => {
    const spec = PEDALS[kind];

    return {
        ...pedalDeclaration(kind),
        size: kind === 'shader' ? SHADER_SIZE : { width: 300, height: 380 },
        minimum: MINIMUM,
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
                        codeScripts$,
                    },
                    { told$, store$, settings$ },
                ) => {
                    const headless = headless$(settings$);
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
                    const writes = kind === 'shader';
                    const code$ = pedal$.pipe(map(codeOf), distinctUntilChanged());
                    const error$ = writes
                        ? shaderChecked$(code$).pipe(
                              map(check => (check.ok ? null : check.message)),
                              startWith(null),
                          )
                        : of(null);
                    const from$ = writes ? codeScripts$ : of(null);
                    const pedalView$ = combineLatest([
                        pedal$,
                        driven$,
                        inputs$,
                        chains$,
                        error$,
                        from$,
                    ]).pipe(
                        map(([document, driven, inputs, chains, error, from]): PedalView => ({
                            summary: spec.summary,
                            knobs: spec.knobs.map((knob, index) => ({
                                ...knob,
                                label: writes
                                    ? (Object.entries(knobLabelsOf(codeOf(document))).find(
                                          ([name]) => name === knob.name,
                                      )?.[1] ?? knob.name)
                                    : knob.name,
                                value: valueOf(document, knob.name),
                                driven: driven[index] ?? false,
                                chain: chainLine(knob.name, chains),
                            })),
                            choices: spec.choices,
                            choice: document.choice,
                            inputs,
                            code:
                                from === null
                                    ? null
                                    : {
                                          text: codeOf(document),
                                          error,
                                          from: codeChoicesOf(
                                              from,
                                              sourceOf(document, SHADER_CODE),
                                              exampleOf(document),
                                          ),
                                      },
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
                                    ).pipe(
                                        map(
                                            shownOf(
                                                'Nothing plugged in. In state mode, wire a picture into in.',
                                            ),
                                        ),
                                    ),
                                ),
                                menu.picks$.pipe(filter(({ id }) => id === PRESENT)),
                                headless,
                            )
                            .pipe(ignoreElements()),
                        pedal.connect$(pedalView$).pipe(ignoreElements()),
                        menu
                            .connect$(
                                headless.pipe(
                                    map(hidden =>
                                        writes || !isEffectKind(kind)
                                            ? pictureMenus(hidden)
                                            : [asShaderMenu, ...pictureMenus(hidden)],
                                    ),
                                ),
                                'picture actions',
                            )
                            .pipe(ignoreElements()),
                        pedal.codes$.pipe(
                            map((code): AppInput => ({
                                kind: 'pedal',
                                command: { kind: 'code', code },
                            })),
                        ),
                        pedal.copies$.pipe(
                            withLatestFrom(pedalView$),
                            mergeMap(([, view]) =>
                                view.code === null
                                    ? []
                                    : [
                                          {
                                              kind: 'pedal' as const,
                                              command: {
                                                  kind: 'own' as const,
                                                  code: view.code.text,
                                              },
                                          },
                                      ],
                            ),
                        ),
                        surfacing$(properties, pedalView$.pipe(map(pedalSections))),
                        merge(properties.changes$, told$).pipe(
                            mergeMap(pedalChangeOf),
                            map((command): AppInput => ({ kind: 'pedal', command })),
                        ),
                        menu.picks$.pipe(
                            filter(({ id }) => id === AS_SHADER),
                            map((): AppInput => ({ kind: 'as-shader', minimum: MINIMUM })),
                        ),
                        pedal.sources$.pipe(
                            withLatestFrom(store$),
                            map(([value, store]): AppInput => {
                                const pick = codePickOf(value);

                                return pick.kind === 'script'
                                    ? {
                                          kind: 'modulate',
                                          store,
                                          param: SHADER_CODE,
                                          source: pick.store,
                                      }
                                    : {
                                          kind: 'pedal',
                                          command: {
                                              kind: 'example',
                                              example:
                                                  pick.kind === 'example' ? pick.example : null,
                                          },
                                      };
                            }),
                        ),
                        pedal.whys$.pipe(map((input): AppInput => ({ kind: 'why', input }))),
                        pedal.edits$.pipe(map((store): AppInput => ({ kind: 'edit', store }))),
                    );
                },
            };
        },
    } satisfies Program<K>;
};
