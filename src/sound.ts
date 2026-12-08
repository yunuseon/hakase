import { combineLatest, EMPTY, merge, Observable, of } from 'rxjs';
import {
    distinctUntilChanged,
    debounceTime,
    endWith,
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
import type { Mix, Treated } from './graph/mix.graph.ts';
import {
    applyEffect,
    applyShape,
    duck,
    effectGraph,
    releaseEffect,
    shapeOf,
    type EffectGraph,
    type EffectSettings,
} from './effect-audio.ts';
import { duckOf, type Beat, type Route } from './model/effects.ts';
import { PEDALS, valueOf, type SoundPedalKind } from './pedals.ts';
import { driverAt } from './shared/signal.ts';
import { secondsOf } from './shared/playhead.ts';
import type { Projections } from './graph/projections.graph.ts';
import type { Room } from './model/room.ts';
import { applyAmount, applyImpulse, applyMaster, hall$, type Hall } from './shared/audio.ts';
import { audible, sameStrip, type EffectStrip, type Strip } from './mix.ts';
import { DRUMS, swellOf, type Hit, type Kit } from './model/drums.ts';
import { seedOf, touchOf } from './model/instruments.ts';
import { plannedNotes, playedAt, unplanned, type Heard, type Planning } from './model/voice.ts';
import type { Clock } from './shared/playhead.ts';
import {
    frameOf,
    scheduled,
    unscheduled,
    type Schedule,
    type Span,
    type Strike,
} from './shared/schedule.ts';
import type { StoreId } from './stores.ts';

type Scheduling<S extends Span> = {
    readonly schedule: Schedule;
    readonly strikes: readonly Strike<S>[];
};

type Ends = { readonly out: AudioNode; readonly send: GainNode; readonly input: AudioNode | null };

type Announced = { readonly store: StoreId; readonly ends: Ends | null };

// Ahead of the playhead on the audio clock: struck at the frame rate, a note would land up to a frame late.
const voice$ = (frames$: Observable<readonly [Heard, Clock]>): Observable<Ends> =>
    voiceGraph$.pipe(
        switchMap((graph: VoiceGraph) =>
            merge(
                of({ out: graph.panner, send: graph.send, input: null }),
                frames$.pipe(
                    map(([heard, { at, duration, playing }]) =>
                        playedAt(heard, at, duration, playing),
                    ),
                    tap(played => {
                        applyLevel(graph, played);
                    }),
                    ignoreElements(),
                ),
                frames$.pipe(
                    map(([{ sounding }]) => sounding.voice.send),
                    distinctUntilChanged(),
                    tap(send => {
                        applySend(graph, send);
                    }),
                    ignoreElements(),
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
                    tap(({ instrument, frequency, at, held, touch, wave }) => {
                        strike(
                            graph.context,
                            graph.filter,
                            instrument,
                            frequency,
                            at,
                            held,
                            touch,
                            wave,
                        );
                    }),
                    ignoreElements(),
                ),
            ),
        ),
    );

const drums$ = (
    frames$: Observable<readonly [{ kit: Kit; hits: readonly Hit[] }, Clock]>,
): Observable<Ends> =>
    drumBus$.pipe(
        switchMap((bus: DrumBus) =>
            merge(
                of({ out: bus.out, send: bus.send, input: null }),
                frames$.pipe(
                    map(([{ kit }, { at, playing }]) => (playing ? swellOf(kit, at) : 0)),
                    distinctUntilChanged(),
                    tap(volume => {
                        applyVolume(bus, volume);
                    }),
                    ignoreElements(),
                ),
                frames$.pipe(
                    map(([{ kit }]) => kit.drums.send),
                    distinctUntilChanged(),
                    tap(send => {
                        applyDrumSend(bus, send);
                    }),
                    ignoreElements(),
                ),
                frames$.pipe(
                    map(([{ hits }, clock]) => ({
                        hits,
                        frame: frameOf(clock, bus.context.currentTime),
                    })),
                    scan(
                        ({ schedule }: Scheduling<Hit>, { hits, frame }) =>
                            scheduled(schedule, frame, hits),
                        { schedule: unscheduled, strikes: [] },
                    ),
                    mergeMap(({ strikes }) => strikes),
                    withLatestFrom(frames$),
                    map(([{ at, span }, [{ kit }]]) => ({
                        kit,
                        span,
                        touch: touchOf(
                            span.velocity,
                            seedOf(span.from, DRUMS.indexOf(span.drum)),
                            1,
                            kit.drums.humanise,
                        ),
                        at,
                    })),
                    tap(({ at, kit, span, touch }) => {
                        hit(
                            bus.context,
                            bus.input,
                            kit.drums,
                            span.drum,
                            at + touch.delay,
                            span.velocity * touch.level,
                        );
                    }),
                    ignoreElements(),
                ),
            ),
        ),
    );

type Reads = Pick<
    Mix,
    'strips$' | 'playedIn' | 'clockIn' | 'mutedIn' | 'effects$' | 'routes$' | 'effectIn' | 'beatsIn'
> &
    Pick<Projections, 'room$'>;

const settingsOf = ({ pedal, drivers }: Treated, clock: Clock): EffectSettings => ({
    values: Object.fromEntries(
        PEDALS[pedal.kind].knobs.map(({ name, min, max }) => {
            const driver = drivers[name] ?? null;

            return [
                name,
                driver === null
                    ? valueOf(pedal, name)
                    : Math.min(max, Math.max(min, driverAt(driver, clock.at))),
            ];
        }),
    ),
    choice: pedal.choice,
    seconds: secondsOf(clock),
    ticks: clock.ticks,
});

const effect$ = (
    kind: SoundPedalKind,
    settings$: Observable<EffectSettings>,
    beats$: Observable<readonly [readonly Beat[], Clock]>,
): Observable<Ends> =>
    hall$.pipe(
        switchMap(
            ({ context }) =>
                new Observable<EffectGraph>(subscriber => {
                    const graph = effectGraph(context, kind);

                    subscriber.next(graph);

                    return () => {
                        releaseEffect(graph);
                    };
                }),
        ),
        switchMap(graph =>
            merge(
                of({ out: graph.out, send: graph.send, input: graph.input }),
                settings$.pipe(
                    tap(settings => {
                        applyEffect(graph, settings);
                    }),
                    ignoreElements(),
                ),
                settings$.pipe(
                    distinctUntilChanged((a, b) => shapeOf(a, kind) === shapeOf(b, kind)),
                    tap(settings => {
                        applyShape(graph, settings);
                    }),
                    ignoreElements(),
                ),
                beats$.pipe(
                    map(([beats, clock]) => ({
                        beats,
                        frame: frameOf(clock, graph.context.currentTime),
                    })),
                    scan(
                        ({ schedule }: Scheduling<Beat>, { beats, frame }) =>
                            scheduled(schedule, frame, beats),
                        { schedule: unscheduled, strikes: [] },
                    ),
                    mergeMap(({ strikes }) => strikes),
                    withLatestFrom(settings$),
                    tap(([{ at, span }, { values }]) => {
                        duck(
                            graph,
                            at,
                            duckOf(values['depth'] ?? 0, values['release'] ?? 0, span.velocity),
                        );
                    }),
                    ignoreElements(),
                ),
            ),
        ),
    );

const routed = (
    hall: Hall,
    nodes: ReadonlyMap<StoreId, Ends>,
    routes: ReadonlyMap<StoreId, Route>,
): void => {
    nodes.forEach(({ out, send }) => {
        out.disconnect();
        send.disconnect();
    });
    nodes.forEach(({ out, send }, store) => {
        const route = routes.get(store) ?? 'room';

        if (route === 'room') {
            out.connect(hall.dry);
            out.connect(send).connect(hall.wet);
        } else {
            route.forEach(target => {
                const input = nodes.get(target)?.input;

                if (input !== null && input !== undefined) {
                    out.connect(input);
                }
            });
        }
    });
};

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
                    distinctUntilChanged((a, b) => a.glue === b.glue && a.drive === b.drive),
                    debounceTime(60),
                    tap(({ glue, drive }) => {
                        applyMaster(hall, glue, drive);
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

export const sound$ = (
    { strips$, playedIn, clockIn, mutedIn, effects$, routes$, effectIn, beatsIn, room$ }: Reads,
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
            switchMap((on): Observable<Announced> =>
                on
                    ? played$(strip).pipe(map(ends => ({ store: strip.store, ends })))
                    : of({ store: strip.store, ends: null }),
            ),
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
                endWith<Announced>({ store: strip.store, ends: null }),
            ),
        ),
    );

    const treated$ = effects$.pipe(
        startWith<readonly EffectStrip[]>([]),
        pairwise(),
        mergeMap(([before, after]) =>
            after.filter(effect => !before.some(other => other.store === effect.store)),
        ),
        mergeMap(effect =>
            effect$(
                effect.kind,
                combineLatest([effectIn(effect), clockIn(effect)]).pipe(
                    map(([treated, clock]) => settingsOf(treated, clock)),
                ),
                effect.kind === 'pump' ? combineLatest([beatsIn(effect), clockIn(effect)]) : EMPTY,
            ).pipe(
                map((ends): Announced => ({ store: effect.store, ends })),
                takeUntil(
                    effects$.pipe(
                        filter(effects => !effects.some(other => other.store === effect.store)),
                    ),
                ),
                endWith<Announced>({ store: effect.store, ends: null }),
            ),
        ),
    );

    const nodes$ = merge(each$, treated$).pipe(
        scan(
            (nodes: ReadonlyMap<StoreId, Ends>, { store, ends }: Announced) =>
                ends === null
                    ? new Map([...nodes].filter(([key]) => key !== store))
                    : new Map(nodes).set(store, ends),
            new Map<StoreId, Ends>(),
        ),
    );

    const routing$ = combineLatest([hall$, nodes$, routes$]).pipe(
        tap(([hall, nodes, routes]) => {
            routed(hall, nodes, routes);
        }),
    );

    return listening$.pipe(
        distinctUntilChanged(),
        switchMap(on => (on ? merge(routing$, roomed$(room$)) : EMPTY)),
        ignoreElements(),
    );
};
