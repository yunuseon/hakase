import { declarations } from '../declarations.ts';
import { combineLatest, merge } from 'rxjs';
import { ignoreElements, map, mergeMap, withLatestFrom } from 'rxjs/operators';
import { clockChangeOf, clockSections } from '../components/transport/clock-surface.ts';
import type { Program, Surfaced } from '../program.ts';
import type { AppInput } from '../protocol.ts';
import { bpmOf, elapsedLabel, secondsAtBpm, timeOfDayLabel } from '../shared/playhead.ts';

export const timelineProgram = {
    ...declarations.timeline,
    size: { width: 340, height: 136 },
    minimum: { width: 310, height: 110 },
    launch: async () => {
        const [{ HksLinearSlider }, { HksTransport }] = await Promise.all([
            import('../components/slider/linear/linear-slider.component.ts'),
            import('../components/transport/transport.component.ts'),
        ]);
        const slider = new HksLinearSlider();
        const transport = new HksTransport();
        transport.slot = 'controls';
        slider.append(transport);

        return {
            element: slider,
            run$: (
                { playhead$, playing$, looping$, duration$, ticks$, clock$: now$ },
                { told$ },
            ) => {
                const day$ = now$.pipe(map(({ day }) => day));
                const clock$ = combineLatest([playhead$, duration$, day$]).pipe(
                    map(([at, duration, day]) =>
                        day ? timeOfDayLabel(at) : elapsedLabel(at, duration),
                    ),
                );

                const shown$ = combineLatest({
                    duration: duration$,
                    ticks: ticks$,
                    looping: looping$,
                    day: day$,
                });

                return merge(
                    shown$.pipe(
                        map((shown): Surfaced => ({
                            kind: 'surface',
                            sections: clockSections(shown),
                        })),
                    ),
                    told$.pipe(
                        withLatestFrom(shown$),
                        mergeMap(([change, shown]) => clockChangeOf(change, shown)),
                        map((change): AppInput =>
                            change.kind === 'loop'
                                ? { kind: 'transport', command: 'loop' }
                                : change,
                        ),
                    ),
                    slider.connect$(playhead$).pipe(ignoreElements()),
                    transport
                        .connect$(
                            playing$,
                            looping$,
                            clock$,
                            duration$,
                            ticks$,
                            day$,
                            shown$.pipe(map(({ duration, ticks }) => bpmOf(duration, ticks))),
                        )
                        .pipe(ignoreElements()),
                    slider.changes$.pipe(map((scrub): AppInput => ({ kind: 'scrub', ...scrub }))),
                    transport.commands$.pipe(
                        map((command): AppInput => ({ kind: 'transport', command })),
                    ),
                    transport.days$.pipe(map((): AppInput => ({ kind: 'day' }))),
                    transport.ticks$.pipe(map((count): AppInput => ({ kind: 'ticks', count }))),
                    transport.tempos$.pipe(
                        withLatestFrom(ticks$),
                        mergeMap(([bpm, ticks]) => {
                            const seconds = secondsAtBpm(ticks, bpm);

                            return seconds === null
                                ? []
                                : [{ kind: 'duration' as const, seconds } satisfies AppInput];
                        }),
                    ),
                    transport.durations$.pipe(
                        map((seconds): AppInput => ({ kind: 'duration', seconds })),
                    ),
                );
            },
        };
    },
} satisfies Program;
