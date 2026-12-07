import { describe, expect, it } from 'vitest';
import { GAP, placedAt } from './said-tip.ts';

describe('a said tip', () => {
    const size = { width: 200, height: 40 };
    const viewport = { width: 800, height: 600 };

    it('sits below and right of the pointer', () => {
        expect(placedAt({ x: 100, y: 100 }, size, viewport)).toEqual({
            left: 100 + GAP,
            top: 100 + GAP,
        });
    });

    it('turns to the other side near an edge, and never leaves the screen', () => {
        expect(placedAt({ x: 700, y: 580 }, size, viewport)).toEqual({
            left: 700 - GAP - 200,
            top: 580 - GAP - 40,
        });
        expect(placedAt({ x: 10, y: 10 }, { width: 900, height: 40 }, viewport).left).toBe(GAP / 2);
    });
});
