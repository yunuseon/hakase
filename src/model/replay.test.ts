import { describe, expect, it } from 'vitest';
import { checkpointEvery, chunksOf, replayMoment, replayStart } from './replay.ts';
import { defaultFlock, parseFlock } from './flock.ts';

describe('replayMoment', () => {
    const seconds = 8;
    const perLoop = seconds * defaultFlock.rate;
    const warmSteps = defaultFlock.warm * perLoop;

    it('counts steps from a seed a warm-up before the loop', () => {
        expect(replayMoment(0, seconds, defaultFlock)).toEqual({
            step: warmSteps,
            ghost: null,
            weight: 0,
        });
        expect(replayMoment(0.5, seconds, defaultFlock).step).toBe(warmSteps + perLoop / 2);
    });

    it('dissolves into its own start: at the end the ghost is the flock at the start', () => {
        const end = replayMoment(1 - 1e-9, seconds, defaultFlock);
        const start = replayMoment(0, seconds, defaultFlock);

        expect(end.weight).toBeCloseTo(1);
        expect(end.ghost).toBe(start.step);
        expect(replayMoment(1 - 0.5 / perLoop, seconds, defaultFlock).ghost).toBe(start.step - 1);
    });

    it('fades the ghost in only over the last stretch, continuously', () => {
        const before = replayMoment(1 - defaultFlock.fade - 0.01, seconds, defaultFlock);
        const middle = replayMoment(1 - defaultFlock.fade / 2, seconds, defaultFlock);

        expect(before.ghost).toBeNull();
        expect(middle.weight).toBeCloseTo(0.5);
        expect(middle.ghost).toBe(middle.step - perLoop);
    });

    it('never asks for a step before the seed', () => {
        const flock = parseFlock({ warm: 0, fade: 0.5 });
        const moments = Array.from({ length: 101 }, (_, index) =>
            replayMoment(index / 100, seconds, flock),
        );

        expect(moments.every(({ ghost }) => ghost === null || ghost >= 0)).toBe(true);
    });
});

describe('replaying a flight', () => {
    it('starts from the nearest state at or below the target', () => {
        expect(replayStart(null, [], 50)).toEqual({ kind: 'seed' });
        expect(replayStart(40, [0, 60], 50)).toEqual({ kind: 'own', step: 40 });
        expect(replayStart(90, [0, 60, 120], 100)).toEqual({ kind: 'own', step: 90 });
        expect(replayStart(130, [0, 60, 120], 100)).toEqual({ kind: 'saved', step: 60 });
        expect(replayStart(10, [0, 60], 70)).toEqual({ kind: 'saved', step: 60 });
    });

    it('keeps about two dozen checkpoints however long the loop, never closer than a second', () => {
        expect(checkpointEvery(8, defaultFlock)).toBe(60);
        expect(checkpointEvery(60, { rate: 60, warm: 1 })).toBe(300);
    });

    it('cuts a replay where checkpoints fall and where a submit is full', () => {
        expect(chunksOf([58, 59, 60, 61, 62], 60, 256)).toEqual([
            [58, 59, 60],
            [61, 62],
        ]);
        expect(chunksOf([1, 2, 3, 4, 5], 60, 2)).toEqual([[1, 2], [3, 4], [5]]);
    });
});
