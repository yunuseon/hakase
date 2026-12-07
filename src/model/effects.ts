import type { Span } from '../shared/schedule.ts';

type StoreId = string;

type Effect = { readonly store: StoreId; readonly input: StoreId | null };

export type Route = readonly StoreId[] | 'room';

export const routesOf = (
    sources: readonly StoreId[],
    effects: readonly Effect[],
): ReadonlyMap<StoreId, Route> =>
    new Map(
        [...sources, ...effects.map(({ store }) => store)].map(store => {
            const takers = effects.filter(({ input }) => input === store).map(each => each.store);

            return [store, takers.length > 0 ? takers : 'room'] as const;
        }),
    );

export const sameRoutes = (
    a: ReadonlyMap<StoreId, Route>,
    b: ReadonlyMap<StoreId, Route>,
): boolean =>
    a.size === b.size &&
    [...a].every(([store, route]) => {
        const other = b.get(store);

        return (
            other !== undefined &&
            (route === 'room' || other === 'room'
                ? route === other
                : route.length === other.length &&
                  route.every((each, index) => each === other[index]))
        );
    });

const LOWEST = 40;
const HIGHEST = 16000;
export const LONGEST_ECHO = 4;

export const cutoffOf = (knob: number): number => LOWEST * (HIGHEST / LOWEST) ** knob;

export const qOf = (resonance: number): number => 0.5 + 17.5 * resonance * resonance;

export const echoSecondsOf = (ticks: number, seconds: number, perLoop: number): number =>
    Math.min(LONGEST_ECHO, Math.max(0.001, (ticks * seconds) / Math.max(1, perLoop)));

const CURVE = 2048;

export const curved = (shape: (x: number) => number) =>
    Float32Array.from({ length: CURVE }, (_, index) => shape((index / (CURVE - 1)) * 2 - 1));

export const driveCurve = (choice: string, amount: number): Float32Array<ArrayBuffer> => {
    const push = 1 + 24 * amount;

    switch (choice) {
        case 'hard':
            return curved(x => Math.max(-1, Math.min(1, x * push)));
        case 'fold':
            return curved(x => Math.sin(((x * push) / 2) * Math.PI));
        default:
            return curved(x => Math.tanh(x * push) / Math.tanh(push));
    }
};

export const crushCurve = (bits: number): Float32Array<ArrayBuffer> => {
    const steps = 2 ** Math.max(1, Math.round(bits)) / 2;

    return curved(x => Math.round(x * steps) / steps);
};

export type Beat = Span & { readonly velocity: number };

export const tickBeats = (ticks: number): readonly Beat[] => {
    const count = Math.max(1, Math.round(ticks));

    return Array.from({ length: count }, (_, index) => ({
        from: index / count,
        to: (index + 1) / count,
        carried: false,
        velocity: 1,
    }));
};

export const keyBeats = (
    struck: readonly (Span & { readonly velocity: number; readonly drum?: string })[],
): readonly Beat[] =>
    struck
        .filter(({ drum }) => drum === undefined || drum === 'kick')
        .map(({ from, to, carried, velocity }) => ({ from, to, carried, velocity }));

export type Duck = { readonly floor: number; readonly hold: number; readonly recover: number };

const HOLD = 0.03;

export const duckOf = (depth: number, release: number, velocity: number): Duck => ({
    floor: 1 - Math.min(1, Math.max(0, depth)) * Math.min(1, Math.max(0, velocity)),
    hold: HOLD,
    recover: Math.max(0.01, release) / 4,
});
