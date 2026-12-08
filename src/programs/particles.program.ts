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
    particleCommandOf,
    particleExampleIn,
    particleSections,
    particlesMenu,
    type ParticlesView,
} from '../components/particles/particle-sections.ts';
import { chainShowing$, presentedSide$, presentedZoom$, viewRatio$ } from '../engine/moment.ts';
import { PRESENT, pictureMenus } from '../shared/present.ts';
import { headless$, headlessToggles$, unlessHeadless } from './headless.ts';
import { view$ } from '../engine/view.ts';
import {
    PARTICLE_DRIVES,
    PARTICLE_MODES,
    type ParticleDrive,
    type ParticleMode,
} from '../model/particles.ts';
import { surfacing$ } from '../surfacing.ts';
import type { Program } from '../program.ts';
import type { AppInput } from '../protocol.ts';
import { chainLine } from '../why.ts';
import { shownOf } from './output.program.ts';

const drivenOf = (
    driven: readonly boolean[],
    chains: ReadonlyMap<string, string>,
): Readonly<Record<ParticleDrive | ParticleMode, string | null>> => {
    const line = (name: ParticleDrive | ParticleMode) =>
        driven[[...PARTICLE_DRIVES, ...PARTICLE_MODES].indexOf(name)] === true
            ? chainLine(name, chains)
            : null;

    return {
        force: line('force'),
        life: line('life'),
        size: line('size'),
        fall: line('fall'),
        scale: line('scale'),
        turns: line('turns'),
        spread: line('spread'),
        spray: line('spray'),
        shake: line('shake'),
        opacity: line('opacity'),
        streak: line('streak'),
        m: line('m'),
        n: line('n'),
    };
};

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
            run$: (
                {
                    particles$,
                    image$,
                    linkedDriver$,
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
                                ).pipe(map(shownOf('No particles.'))),
                            ),
                            menu.picks$.pipe(filter(({ id }) => id === PRESENT)),
                            headless,
                        )
                        .pipe(ignoreElements()),
                    surfacing$(properties, particlesView$.pipe(map(particleSections))),
                    merge(properties.changes$, told$).pipe(
                        mergeMap(particleCommandOf),
                        map((command): AppInput => ({ kind: 'particles', command })),
                    ),
                    menu
                        .connect$(
                            headless.pipe(
                                map(hidden => [
                                    ...particlesMenu(declarations.particles.icon),
                                    ...pictureMenus(hidden),
                                ]),
                            ),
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
