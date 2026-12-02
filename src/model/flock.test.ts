import { describe, expect, it } from 'vitest';
import {
    checkpointEvery,
    chunksOf,
    defaultFlock,
    flightStart,
    gridSide,
    FLOCK_EXAMPLES,
    flockMoment,
    momentOfStep,
    parseFlock,
    reduceFlock,
} from './flock.ts';

describe('flock', () => {
    it('keeps every number in its range and whole where it must be', () => {
        const set = (field: 'count' | 'rate' | 'radius', value: number) =>
            reduceFlock(defaultFlock, { kind: 'set', field, value });

        expect(set('count', 100_000).count).toBe(8192);
        expect(set('count', 1000).count).toBe(1024);
        expect(set('rate', 59.6).rate).toBe(60);
        expect(set('radius', Number.NaN)).toBe(defaultFlock);
        expect(set('radius', defaultFlock.radius)).toBe(defaultFlock);
    });

    it('never lets the warm-up be shorter than the fade', () => {
        const short = reduceFlock(defaultFlock, { kind: 'set', field: 'warm', value: 0 });
        const long = reduceFlock(short, { kind: 'set', field: 'fade', value: 0.4 });

        expect(short.warm).toBeCloseTo(defaultFlock.fade);
        expect(long.warm).toBeCloseTo(0.4);
        expect(parseFlock({ warm: 0, fade: 0.3 }).warm).toBeCloseTo(0.3);
    });

    it('loads an example and keeps what it follows', () => {
        const linked = reduceFlock(defaultFlock, { kind: 'source', param: 'pull', source: 's-1' });
        const loaded = reduceFlock(linked, { kind: 'load', flock: FLOCK_EXAMPLES[2].flock });

        expect(loaded.pull).toBe(2);
        expect(loaded.sources.pull).toBe('s-1');
    });

    it('reads back what it saves, and falls back field by field', () => {
        const changed = reduceFlock(
            reduceFlock(defaultFlock, { kind: 'colouring', colouring: 'speed' }),
            { kind: 'source', param: 'in', source: 'store-2' },
        );

        expect(parseFlock(JSON.parse(JSON.stringify(changed)))).toEqual(changed);
        expect(parseFlock({ count: 'many', theme: 'nope' })).toEqual(defaultFlock);
        expect(parseFlock(null)).toBe(defaultFlock);
    });
});

describe('flockMoment', () => {
    const seconds = 8;
    const perLoop = seconds * defaultFlock.rate;
    const warmSteps = defaultFlock.warm * perLoop;

    it('counts steps from a seed a warm-up before the loop', () => {
        expect(flockMoment(0, seconds, defaultFlock)).toEqual({
            step: warmSteps,
            ghost: null,
            weight: 0,
        });
        expect(flockMoment(0.5, seconds, defaultFlock).step).toBe(warmSteps + perLoop / 2);
    });

    it('dissolves into its own start: at the end the ghost is the flock at the start', () => {
        const end = flockMoment(1 - 1e-9, seconds, defaultFlock);
        const start = flockMoment(0, seconds, defaultFlock);

        expect(end.weight).toBeCloseTo(1);
        expect(end.ghost).toBe(start.step);
        expect(flockMoment(1 - 0.5 / perLoop, seconds, defaultFlock).ghost).toBe(start.step - 1);
    });

    it('fades the ghost in only over the last stretch, continuously', () => {
        const before = flockMoment(1 - defaultFlock.fade - 0.01, seconds, defaultFlock);
        const middle = flockMoment(1 - defaultFlock.fade / 2, seconds, defaultFlock);

        expect(before.ghost).toBeNull();
        expect(middle.weight).toBeCloseTo(0.5);
        expect(middle.ghost).toBe(middle.step - perLoop);
    });

    it('never asks for a step before the seed', () => {
        const flock = parseFlock({ warm: 0, fade: 0.5 });
        const moments = Array.from({ length: 101 }, (_, index) =>
            flockMoment(index / 100, seconds, flock),
        );

        expect(moments.every(({ ghost }) => ghost === null || ghost >= 0)).toBe(true);
    });

    it('reads a step back as its moment in the loop', () => {
        expect(momentOfStep(warmSteps, seconds, defaultFlock)).toBeCloseTo(0);
        expect(momentOfStep(warmSteps + perLoop / 4, seconds, defaultFlock)).toBeCloseTo(0.25);
        expect(momentOfStep(warmSteps - perLoop / 4, seconds, defaultFlock)).toBeCloseTo(0.75);
    });
});

describe('replaying a flight', () => {
    it('starts from the nearest state at or below the target', () => {
        expect(flightStart(null, [], 50)).toEqual({ kind: 'seed' });
        expect(flightStart(40, [0, 60], 50)).toEqual({ kind: 'own', step: 40 });
        expect(flightStart(90, [0, 60, 120], 100)).toEqual({ kind: 'own', step: 90 });
        expect(flightStart(130, [0, 60, 120], 100)).toEqual({ kind: 'saved', step: 60 });
        expect(flightStart(10, [0, 60], 70)).toEqual({ kind: 'saved', step: 60 });
    });

    it('keeps about two dozen checkpoints however long the loop, never closer than a second', () => {
        expect(checkpointEvery(8, defaultFlock)).toBe(60);
        expect(checkpointEvery(60, { rate: 60, warm: 1 })).toBe(300);
    });

    it('cuts the sky into cells no narrower than a bird sees', () => {
        expect(gridSide(0.12)).toBe(16);
        expect(2 / gridSide(0.12)).toBeGreaterThanOrEqual(0.12);
        expect(gridSide(0.5)).toBe(4);
        expect(gridSide(1.5)).toBe(1);
    });

    it('cuts a replay where checkpoints fall and where a submit is full', () => {
        expect(chunksOf([58, 59, 60, 61, 62], 60, 256)).toEqual([
            [58, 59, 60],
            [61, 62],
        ]);
        expect(chunksOf([1, 2, 3, 4, 5], 60, 2)).toEqual([[1, 2], [3, 4], [5]]);
    });
});
