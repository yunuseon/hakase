import { combineLatest, EMPTY, merge, type Observable } from 'rxjs';
import {
    distinctUntilChanged,
    debounceTime,
    filter,
    ignoreElements,
    map,
    mergeMap,
    pairwise,
    scan,
    shareReplay,
    startWith,
    switchMap,
    takeUntil,
    tap,
    withLatestFrom,
} from 'rxjs/operators';
import {
    applyDrumSend,
    applyVolume,
    drumBus$,
    type DrumBus,
} from './components/drums/audio/bus.ts';
import { hit } from './components/drums/audio/hit.ts';
import {
    applyLevel,
    applySend,
    voiceGraph$,
    type VoiceGraph,
} from './components/voice/audio/graph.ts';
import { strike } from './components/voice/audio/strike.ts';
import type { Mix } from './graph/mix.graph.ts';
import type { Projections } from './graph/projections.graph.ts';
import type { Room } from './model/room.ts';
import { applyAmount, applyImpulse, hall$ } from './shared/audio.ts';
import { audible, sameStrip, type Strip } from './mix.ts';
import { DRUMS, swellOf, type Hit, type Kit } from './model/drums.ts';
import { seedOf, touchOf } from './model/instruments.ts';
import { plannedNotes, playedAt, unplanned, type Heard, type Planning } from './model/voice.ts';
import type { Clock } from './shared/playhead.ts';
import { frameOf, scheduled, unscheduled, type Schedule, type Strike } from './shared/schedule.ts';
import type { StoreId } from './stores.ts';

type Scheduling = { readonly schedule: Schedule; readonly strikes: readonly Strike<Hit>[] };

// Ahead of the playhead on the audio clock: struck at the frame rate, a note would land up to a frame late.
const voice$ = (frames$: Observable<readonly [Heard, Clock]>) =>
    voiceGraph$.pipe(
        switchMap((graph: VoiceGraph) =>
            merge(
                frames$.pipe(
                    map(([heard, { at, duration, playing }]) =>
                        playedAt(heard, at, duration, playing),
                    ),
                    tap(played => {
                        applyLevel(graph, played);
                    }),
                ),
                frames$.pipe(
                    map(([{ sounding }]) => sounding.voice.send),
                    distinctUntilChanged(),
                    tap(send => {
                        applySend(graph, send);
                    }),
                ),
                frames$.pipe(
                    // Stamped before the fold, so the fold reads nothing but its arguments.
                    map(([heard, clock]) => ({
                        heard,
                        frame: frameOf(clock, graph.context.currentTime),
                    })),
                    scan(
                        (planning: Planning, { heard, frame }) =>
                            plannedNotes(planning, heard, frame),
                        unplanned,
                    ),
                    mergeMap(({ strikes }) => strikes),
                    withLatestFrom(frames$),
                    map(([planned, [{ sounding }]]) => ({
                        ...planned,
                        touch: touchOf(
                            planned.span.velocity,
                            seedOf(planned.span.from, planned.span.semitones),
                            sounding.voice.dynamics,
                            sounding.voice.humanise,
                        ),
                    })),
                    tap(({ instrument, frequency, at, held, touch }) => {
                        strike(graph.context, graph.filter, instrument, frequency, at, held, touch);
                    }),
                ),
            ),
        ),
    );

const drums$ = (frames$: Observable<readonly [{ kit: Kit; hits: readonly Hit[] }, Clock]>) =>
    drumBus$.pipe(
        switchMap((bus: DrumBus) =>
            merge(
                frames$.pipe(
                    map(([{ kit }, { at, playing }]) => (playing ? swellOf(kit, at) : 0)),
                    distinctUntilChanged(),
                    tap(volume => {
                        applyVolume(bus, volume);
                    }),
                ),
                frames$.pipe(
                    map(([{ kit }]) => kit.drums.send),
                    distinctUntilChanged(),
                    tap(send => {
                        applyDrumSend(bus, send);
                    }),
                ),
                frames$.pipe(
                    map(([{ hits }, clock]) => ({
                        hits,
                        frame: frameOf(clock, bus.context.currentTime),
                    })),
                    scan(
                        ({ schedule }: Scheduling, { hits, frame }) =>
                            scheduled(schedule, frame, hits),
                        { schedule: unscheduled, strikes: [] },
                    ),
                    mergeMap(({ strikes }) => strikes),
                    withLatestFrom(frames$),
                    map(([{ at, span }, [{ kit }]]) => ({
                        span,
                        touch: touchOf(
                            span.velocity,
                            seedOf(span.from, DRUMS.indexOf(span.drum)),
                            1,
                            kit.drums.humanise,
                        ),
                        at,
                    })),
                    tap(({ at, span, touch }) => {
                        hit(
                            bus.context,
                            bus.input,
                            span.drum,
                            at + touch.delay,
                            span.velocity * touch.level,
                        );
                    }),
                ),
            ),
        ),
    );

type Reads = Pick<Mix, 'strips$' | 'playedIn' | 'clockIn' | 'mutedIn'> & Pick<Projections, 'room$'>;

// A new size or brightness rebuilds the impulse, so it waits for a drag to settle; the amount glides at once.
const roomed$ = (room$: Observable<Room>) =>
    hall$.pipe(
        switchMap(hall =>
            merge(
                room$.pipe(
                    map(({ amount }) => amount),
                    distinctUntilChanged(),
                    tap(amount => {
                        applyAmount(hall, amount);
                    }),
                ),
                room$.pipe(
                    distinctUntilChanged(
                        (a, b) => a.size === b.size && a.brightness === b.brightness,
                    ),
                    debounceTime(150),
                    tap(({ size, brightness }) => {
                        applyImpulse(hall, size, brightness);
                    }),
                ),
            ),
        ),
    );

// Every sound store plays, window or not: what a store sounds like is the core's, the speakers are this effect's.
export const sound$ = (
    { strips$, playedIn, clockIn, mutedIn, room$ }: Reads,
    listening$: Observable<boolean>,
    soloed$: Observable<ReadonlySet<StoreId>>,
): Observable<never> => {
    const played$ = (strip: Strip) => {
        const frames = playedIn(strip).pipe(shareReplay({ bufferSize: 1, refCount: true }));

        return strip.program === 'voice'
            ? voice$(
                  combineLatest([
                      frames.pipe(
                          mergeMap(played => (played.kind === 'voice' ? [played.heard] : [])),
                      ),
                      clockIn(strip),
                  ]),
              )
            : drums$(
                  combineLatest([
                      frames.pipe(
                          mergeMap(played =>
                              played.kind === 'drums'
                                  ? [{ kit: played.kit, hits: played.hits }]
                                  : [],
                          ),
                      ),
                      clockIn(strip),
                  ]),
              );
    };

    const heard$ = (strip: Strip) =>
        combineLatest([mutedIn(strip), soloed$]).pipe(
            map(([muted, soloed]) => audible(strip.store, muted, soloed)),
            distinctUntilChanged(),
            switchMap(on => (on ? played$(strip) : EMPTY)),
        );

    // One sound per strip for as long as the strip lasts, so a new voice does not restart the others.
    const each$ = strips$.pipe(
        startWith<readonly Strip[]>([]),
        pairwise(),
        mergeMap(([before, after]) =>
            after.filter(strip => !before.some(other => sameStrip(strip, other))),
        ),
        mergeMap(strip =>
            heard$(strip).pipe(
                takeUntil(
                    strips$.pipe(filter(strips => !strips.some(other => sameStrip(strip, other)))),
                ),
            ),
        ),
    );

    return listening$.pipe(
        distinctUntilChanged(),
        switchMap(on => (on ? merge(each$, roomed$(room$)) : EMPTY)),
        ignoreElements(),
    );
};
