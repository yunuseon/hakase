import { combineLatest, type Observable } from 'rxjs';
import { distinctUntilChanged, map, shareReplay, switchMap, withLatestFrom } from 'rxjs/operators';
import {
    effectsOf,
    sameEffects,
    sameStrips,
    stripsOf,
    type EffectStrip,
    type Strip,
} from '../mix.ts';
import { keyBeats, routesOf, sameRoutes, tickBeats, type Beat } from '../model/effects.ts';
import { PEDALS, sourceOf, type Pedal } from '../pedals.ts';
import type { Driver } from '../shared/curve.ts';
import { hitsOf, kitCurve, type Hit, type Kit } from '../model/drums.ts';
import { notesOf, voiceCurve, type Heard } from '../model/voice.ts';
import { curveAt, type Curve } from '../shared/curve.ts';
import { secondsOf, type Clock } from '../shared/playhead.ts';
import type { Levels, Pace } from './levels.graph.ts';
import type { StoreId } from '../stores.ts';
import type { Projections } from './projections.graph.ts';
import type { Timekeeping } from './timekeeping.graph.ts';

type Reads = Pick<Projections, 'structure$' | 'pedals$'> &
    Pick<Timekeeping, 'playbackIn'> &
    Pick<Levels, 'soundingIn' | 'kitIn' | 'voiceIn' | 'drumsIn' | 'pedalIn' | 'driverIn'>;

export type Treated = {
    readonly pedal: Pedal;
    readonly drivers: Readonly<Record<string, Driver | null>>;
};

type Played =
    | { readonly kind: 'voice'; readonly heard: Heard; readonly curve: Curve }
    | {
          readonly kind: 'drums';
          readonly kit: Kit;
          readonly hits: readonly Hit[];
          readonly curve: Curve;
      };

export const mixOf = ({
    structure$,
    pedals$,
    playbackIn,
    soundingIn,
    kitIn,
    voiceIn,
    drumsIn,
    pedalIn,
    driverIn,
}: Reads) => {
    const strips$ = structure$.pipe(
        map(stripsOf),
        distinctUntilChanged(sameStrips),
        shareReplay({ bufferSize: 1, refCount: true }),
    );

    const effects$ = structure$.pipe(
        map(effectsOf),
        distinctUntilChanged(sameEffects),
        shareReplay({ bufferSize: 1, refCount: true }),
    );

    const routes$ = combineLatest([strips$, effects$, pedals$]).pipe(
        map(([strips, effects, pedals]) =>
            routesOf(
                strips.map(({ store }) => store),
                effects.map(({ store }) => {
                    const pedal = pedals.get(store);

                    return { store, input: pedal === undefined ? null : sourceOf(pedal, 'in') };
                }),
            ),
        ),
        distinctUntilChanged(sameRoutes),
        shareReplay({ bufferSize: 1, refCount: true }),
    );

    const clockIn = (strip: { readonly clock: StoreId }): Observable<Clock> =>
        playbackIn(strip.clock);

    const paceIn = (strip: { readonly clock: StoreId }): Observable<Pace> =>
        clockIn(strip).pipe(
            map((clock): Pace => ({ seconds: secondsOf(clock), ticks: clock.ticks })),
            distinctUntilChanged((a, b) => a.seconds === b.seconds && a.ticks === b.ticks),
        );

    // Notes and hits travel with what they were made from, or a change would reach a reader by two paths.
    const playedIn = (strip: Strip): Observable<Played> => {
        const pace$ = paceIn(strip).pipe(shareReplay({ bufferSize: 1, refCount: true }));

        return strip.program === 'voice'
            ? soundingIn(strip.store, pace$).pipe(
                  withLatestFrom(pace$),
                  map(([sounding, { seconds }]): Played => ({
                      kind: 'voice',
                      heard: { sounding, notes: notesOf(sounding) },
                      curve: voiceCurve(sounding, seconds),
                  })),
              )
            : kitIn(strip.store, pace$).pipe(
                  withLatestFrom(pace$),
                  map(([kit, { seconds }]): Played => ({
                      kind: 'drums',
                      kit,
                      hits: hitsOf(kit.drums),
                      curve: kitCurve(kit, seconds),
                  })),
              );
    };

    const mutedIn = (strip: Strip): Observable<boolean> =>
        (strip.program === 'voice'
            ? voiceIn(strip.store).pipe(map(({ muted }) => muted))
            : drumsIn(strip.store).pipe(map(({ muted }) => muted))
        ).pipe(distinctUntilChanged());

    const meterIn = (strip: Strip): Observable<number> =>
        combineLatest([playedIn(strip), clockIn(strip)]).pipe(
            map(([played, { at, playing }]) => (playing ? curveAt(played.curve, at) : 0)),
            distinctUntilChanged(),
        );

    const effectIn = (effect: EffectStrip): Observable<Treated> => {
        const pace$ = paceIn(effect).pipe(shareReplay({ bufferSize: 1, refCount: true }));

        return combineLatest({
            pedal: pedalIn(effect.store),
            drivers: combineLatest(
                Object.fromEntries(
                    PEDALS[effect.kind].knobs.map(({ name }) => [
                        name,
                        driverIn(effect.store, name, pace$),
                    ]),
                ),
            ),
        });
    };

    const beatsIn = (effect: EffectStrip): Observable<readonly Beat[]> => {
        const pace$ = paceIn(effect).pipe(shareReplay({ bufferSize: 1, refCount: true }));

        return combineLatest([
            pedalIn(effect.store).pipe(map(pedal => sourceOf(pedal, 'key'))),
            structure$,
        ]).pipe(
            map(([key, { stores }]) => ({
                key,
                program: stores.find(({ id }) => id === key)?.program ?? null,
            })),
            distinctUntilChanged((a, b) => a.key === b.key && a.program === b.program),
            switchMap(({ key, program }) =>
                key !== null && program === 'drums'
                    ? kitIn(key, pace$).pipe(map(kit => keyBeats(hitsOf(kit.drums))))
                    : key !== null && program === 'voice'
                      ? soundingIn(key, pace$).pipe(map(sounding => keyBeats(notesOf(sounding))))
                      : pace$.pipe(map(({ ticks }) => tickBeats(ticks))),
            ),
        );
    };

    return {
        strips$,
        effects$,
        beatsIn,
        routes$,
        effectIn,
        clockIn,
        playedIn,
        mutedIn,
        meterIn,
    };
};

export type Mix = ReturnType<typeof mixOf>;
