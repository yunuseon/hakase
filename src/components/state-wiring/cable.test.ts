import { describe, expect, it } from 'vitest';
import { cablePath, HANGING, sagOf, swung, type Cable } from './cable.ts';

const from = { x: 0, y: 0 };

describe('a cable in hand', () => {
    it('hangs by its length, and still once it has settled', () => {
        const to = { x: 300, y: 0 };
        const settled = Array.from({ length: 400 }, (_, index) => index * 16).reduce(
            (cable: Cable, at) => swung(cable, from, to, at, true),
            HANGING,
        );

        expect(sagOf(from, { x: 100, y: 0 })).toBeLessThan(sagOf(from, to));
        expect(sagOf(from, { x: 3000, y: 0 })).toBe(60);
        expect(settled.sway.y).toBeCloseTo(sagOf(from, to), 1);
        expect(settled.sway.x).toBeCloseTo(0, 1);
    });

    it('lags the hand and swings past its rest when the end is flung', () => {
        const start = swung(HANGING, from, { x: 200, y: 0 }, 0, true);
        const flung = swung(start, from, { x: 400, y: 0 }, 16, true);
        const swings = Array.from({ length: 60 }, (_, index) => 32 + index * 16).reduce(
            (seen: readonly Cable[], at) => [
                ...seen,
                swung(seen.at(-1) ?? flung, from, { x: 400, y: 0 }, at, true),
            ],
            [flung],
        );

        expect(flung.sway.x).toBeLessThan(0);
        expect(Math.max(...swings.map(cable => cable.sway.x))).toBeGreaterThan(0);
    });

    it('only hangs, never swings, without motion', () => {
        const still = swung(
            swung(HANGING, from, { x: 200, y: 0 }, 0, false),
            from,
            { x: 600, y: 0 },
            16,
            false,
        );

        expect(still.sway).toEqual({ x: 0, y: sagOf(from, { x: 600, y: 0 }) });
        expect(cablePath(from, { x: 600, y: 0 }, still)).toMatch(/^M0 0 C/);
    });
});
