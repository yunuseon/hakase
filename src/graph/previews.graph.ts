import { animationFrames, combineLatest, EMPTY, merge, of, type Observable } from 'rxjs';
import {
    distinctUntilChanged,
    map,
    pairwise,
    scan,
    share,
    shareReplay,
    startWith,
    switchMap,
    take,
    withLatestFrom,
} from 'rxjs/operators';
import {
    flowed,
    levelOf,
    SPARK,
    sparkOf,
    STILL_FLOW,
    type Flow,
    type Previews,
    type WireLevel,
    type WiringView,
} from '../components/state-wiring/wiring.ts';
import { isConverterKind } from '../converters.ts';
import { followedBy, progressBinding } from '../inputs.ts';
import { driverAt } from '../shared/signal.ts';
import { secondsOf } from '../shared/playhead.ts';
import type { Chrome } from './chrome.graph.ts';
import type { Levels, Pace } from './levels.graph.ts';
import type { Projections } from './projections.graph.ts';
import type { StateMode } from './state-mode.graph.ts';
import type { Timekeeping } from './timekeeping.graph.ts';

type Reads = Pick<Chrome, 'wiring'> &
    Pick<StateMode, 'wiringView$'> &
    Pick<Projections, 'workspace$'> &
    Pick<Timekeeping, 'playbackIn'> &
    Pick<Levels, 'boundIn' | 'offeredIn'>;

const NONE: Previews = { key: null, paths: new Map() };

export const previewsOf = ({
    wiring,
    wiringView$,
    workspace$,
    playbackIn,
    boundIn,
    offeredIn,
}: Reads) => {
    const open$ = combineLatest([wiring.open$, wiringView$]).pipe(
        map(([key, view]) => view?.sockets.find(socket => socket.key === key) ?? null),
        distinctUntilChanged(
            (a, b) =>
                a?.key === b?.key &&
                a?.options.map(({ id, via }) => `${id}>${via}`).join() ===
                    b?.options.map(({ id, via }) => `${id}>${via}`).join(),
        ),
    );
    const clockOf$ = (window: string) =>
        workspace$.pipe(
            take(1),
            map(
                ({ processes }) =>
                    followedBy(processes.find(({ id }) => id === window)?.follows ?? {}, 'playback')
                        ?.store ?? 'timeline',
            ),
        );

    const previews$: Observable<Previews> = open$.pipe(
        switchMap(socket =>
            socket === null || socket.end.kind !== 'port'
                ? of(NONE)
                : clockOf$(socket.window).pipe(
                      switchMap(clock => {
                          const pace$ = playbackIn(clock).pipe(
                              map((now): Pace => ({ seconds: secondsOf(now), ticks: now.ticks })),
                              distinctUntilChanged(
                                  (a, b) => a.seconds === b.seconds && a.ticks === b.ticks,
                              ),
                          );
                          const lines = socket.options.map(option => {
                              const binding = progressBinding(option.source, option.id);
                              const driver$ =
                                  binding === null
                                      ? of(null)
                                      : option.via !== null && isConverterKind(option.via)
                                        ? offeredIn(option.via, binding, pace$)
                                        : boundIn(binding, pace$, new Set());

                              return driver$.pipe(
                                  map(driver =>
                                      driver === null
                                          ? null
                                          : sparkOf(
                                                Array.from({ length: SPARK.samples }, (_, index) =>
                                                    driverAt(driver, index / SPARK.samples),
                                                ),
                                            ),
                                  ),
                                  startWith(null),
                                  map(path => [option.id, path] as const),
                              );
                          });

                          return lines.length === 0
                              ? of({ key: socket.key, paths: new Map<string, string>() })
                              : combineLatest(lines).pipe(
                                    map((pairs): Previews => ({
                                        key: socket.key,
                                        paths: new Map(
                                            pairs.flatMap(([id, path]) =>
                                                path === null ? [] : [[id, path] as const],
                                            ),
                                        ),
                                    })),
                                );
                      }),
                  ),
        ),
    );
    const previewAt$ = open$.pipe(
        switchMap(socket =>
            socket === null
                ? EMPTY
                : clockOf$(socket.window).pipe(
                      switchMap(clock => playbackIn(clock)),
                      map(({ at }) => at),
                      distinctUntilChanged(),
                  ),
        ),
    );

    const levelsIn = (view: WiringView): Observable<readonly WireLevel[]> => {
        const lines = view.wires.flatMap(wire => {
            const target = view.sockets.find(socket => socket.key === wire.to);
            const option = target?.options.find(({ id }) => id === target.current);
            const binding = option === undefined ? null : progressBinding(option.source, option.id);

            return target === undefined || binding === null
                ? []
                : [
                      clockOf$(target.window).pipe(
                          switchMap(clock => {
                              const now$ = playbackIn(clock);
                              const pace$ = now$.pipe(
                                  map((now): Pace => ({
                                      seconds: secondsOf(now),
                                      ticks: now.ticks,
                                  })),
                                  distinctUntilChanged(
                                      (a, b) => a.seconds === b.seconds && a.ticks === b.ticks,
                                  ),
                              );

                              return boundIn(binding, pace$, new Set()).pipe(
                                  map(driver =>
                                      driver === null
                                          ? null
                                          : {
                                                driver,
                                                samples: Array.from(
                                                    { length: SPARK.samples },
                                                    (_, index) =>
                                                        driverAt(driver, index / SPARK.samples),
                                                ),
                                            },
                                  ),
                                  switchMap(read =>
                                      read === null
                                          ? of(null)
                                          : now$.pipe(
                                                map((now): WireLevel => {
                                                    const value = driverAt(read.driver, now.at);

                                                    return {
                                                        key: `${wire.from}>${wire.to}`,
                                                        from: wire.from,
                                                        to: wire.to,
                                                        value,
                                                        level: levelOf(value, read.samples),
                                                        path: sparkOf(read.samples),
                                                        playing: now.playing && !now.held,
                                                    };
                                                }),
                                            ),
                                  ),
                              );
                          }),
                      ),
                  ];
        });

        return lines.length === 0
            ? of([])
            : combineLatest(lines).pipe(
                  map(levels => levels.flatMap(level => (level === null ? [] : [level]))),
              );
    };
    const levels$ = wiringView$.pipe(
        switchMap(view => (view === null ? of([]) : levelsIn(view))),
        shareReplay({ bufferSize: 1, refCount: true }),
    );
    const frames$ = levels$.pipe(
        map(levels => levels.some(({ playing }) => playing)),
        distinctUntilChanged(),
        switchMap(playing => (playing ? animationFrames().pipe(pairwise()) : EMPTY)),
        map(([before, now]) => Math.min(now.timestamp - before.timestamp, 64)),
    );
    const flow$: Observable<Flow> = merge(
        levels$.pipe(map(levels => ({ levels, ms: 0 }))),
        frames$.pipe(
            withLatestFrom(levels$),
            map(([ms, levels]) => ({ levels, ms })),
        ),
    ).pipe(
        scan((flow: Flow, { levels, ms }) => flowed(flow, levels, ms), STILL_FLOW),
        share(),
    );

    return { previews$, previewAt$, flow$ };
};

export type PreviewsGraph = ReturnType<typeof previewsOf>;
