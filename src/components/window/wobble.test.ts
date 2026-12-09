import { describe, expect, it } from 'vitest';
import { MAX_TILT, reduceCarried, reduceWobble, STILL, type WobbleInput } from './wobble.ts';

const run = (inputs: readonly WobbleInput[]) => inputs.reduce(reduceWobble, STILL);

describe('a window swinging from the pointer', () => {
    it('hangs from where it was grabbed and trails the way it moves', () => {
        const grabbed = run([{ kind: 'grab', x: 300, at: 0, offset: 300, width: 400 }]);
        const right = run([
            { kind: 'grab', x: 300, at: 0, offset: 300, width: 400 },
            { kind: 'move', x: 320, at: 16 },
            { kind: 'move', x: 340, at: 32 },
        ]);
        const left = run([
            { kind: 'grab', x: 300, at: 0, offset: 300, width: 400 },
            { kind: 'move', x: 280, at: 16 },
        ]);

        expect(grabbed.origin).toBe(0.75);
        expect(right.tilt).toBeGreaterThan(0);
        expect(left.tilt).toBeLessThan(0);
    });

    it('never swings past its limit, and settles when the pointer rests or lets go', () => {
        const flung = run([
            { kind: 'grab', x: 0, at: 0, offset: 0, width: 400 },
            ...Array.from({ length: 20 }, (_, index): WobbleInput => ({
                kind: 'move',
                x: (index + 1) * 400,
                at: (index + 1) * 16,
            })),
        ]);

        expect(flung.tilt).toBeLessThanOrEqual(MAX_TILT);
        expect(reduceWobble(flung, { kind: 'rest' }).tilt).toBe(0);
        expect(reduceWobble(flung, { kind: 'release' })).toMatchObject({ held: false, tilt: 0 });
        expect(reduceWobble(STILL, { kind: 'move', x: 50, at: 10 })).toBe(STILL);
    });

    it('counts a brisk back-and-forth as a shake, and a slow wander as none', () => {
        const swing = (step: number, every: number) =>
            run([
                { kind: 'grab', x: 0, at: 0, offset: 0, width: 400 },
                ...Array.from({ length: 12 }, (_, index): WobbleInput => ({
                    kind: 'move',
                    x: (Math.floor(index / 2) % 2 === 0 ? 1 : -1) * step * (index % 2),
                    at: (index + 1) * every,
                })),
            ]);

        expect(swing(40, 16).shaken).toBe(true);
        expect(swing(4, 16).shaken).toBe(false);
        expect(swing(40, 400).shaken).toBe(false);
    });
});

describe('a carried window', () => {
    it('is held while it moves, tilts with its motion, and lets go', () => {
        const moved = [
            { x: 0, at: 0 },
            { x: 40, at: 16 },
            { x: 90, at: 32 },
        ].reduce(reduceCarried, STILL);

        expect(moved.held).toBe(true);
        expect(moved.tilt).not.toBe(0);
        expect(reduceCarried(moved, { x: null, at: 48 }).held).toBe(false);
        expect(reduceCarried(STILL, { x: null, at: 0 })).toBe(STILL);
    });
});
