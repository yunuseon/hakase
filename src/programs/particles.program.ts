import { declarations } from '../declarations.ts';
import { combineLatest, merge, of } from 'rxjs';
import { distinctUntilChanged, ignoreElements, map, mergeMap, shareReplay } from 'rxjs/operators';
import {
    particleCommandOf,
    particleExampleIn,
    particleSections,
    particlesMenu,
    type ParticlesView,
} from '../components/particles/particle-sections.ts';
import { chainShowing$, viewRatio$ } from '../engine/moment.ts';
import { view$ } from '../engine/view.ts';
import { PARTICLE_DRIVES, PARTICLE_MODES } from '../model/particles.ts';
import type { Program } from '../program.ts';
import type { AppInput } from '../protocol.ts';
import { chainLine } from '../why.ts';
import { shownOf } from './output.program.ts';

export const particlesProgram = {
    ...declarations.particles,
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
            run$: ({
                particles$,
                image$,
                linkedDriver$,
                chains$,
                clock$,
                zoom$,
                aspect$,
                previewSide$,
            }) => {
                const driven$ = combineLatest(
                    [...PARTICLE_DRIVES, ...PARTICLE_MODES].map(drive =>
                        linkedDriver$(drive).pipe(
                            map(driver => driver !== null),
                            distinctUntilChanged(),
                        ),
                    ),
                );
                const particlesView$ = combineLatest([particles$, driven$, chains$]).pipe(
                    map(([particles, driven, chains]): ParticlesView => ({
                        particles,
                        driven: {
                            force: driven[0] === true ? chainLine('force', chains) : null,
                            life: driven[1] === true ? chainLine('life', chains) : null,
                            size: driven[2] === true ? chainLine('size', chains) : null,
                            fall: driven[3] === true ? chainLine('fall', chains) : null,
                            m: driven[4] === true ? chainLine('m', chains) : null,
                            n: driven[5] === true ? chainLine('n', chains) : null,
                        },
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
                                    previewSide$,
                                    view.sizes$,
                                    viewRatio$(zoom$),
                                ),
                            ).pipe(map(shownOf('No particles.'))),
                        )
                        .pipe(ignoreElements()),
                    properties
                        .connect$(particlesView$.pipe(map(particleSections)))
                        .pipe(ignoreElements()),
                    properties.changes$.pipe(
                        mergeMap(particleCommandOf),
                        map((command): AppInput => ({ kind: 'particles', command })),
                    ),
                    menu
                        .connect$(
                            of(particlesMenu(declarations.particles.icon)),
                            'particles actions',
                        )
                        .pipe(ignoreElements()),
                    menu.picks$.pipe(
                        mergeMap(({ id }): AppInput[] => {
                            const particles = particleExampleIn(id);

                            return particles === null
                                ? []
                                : [{ kind: 'particles', command: { kind: 'load', particles } }];
                        }),
                    ),
                );
            },
        };
    },
} satisfies Program<'particles'>;
