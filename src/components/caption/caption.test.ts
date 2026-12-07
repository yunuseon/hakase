import { describe, expect, it } from 'vitest';
import { GAP, holeAround, MARGIN, PAD, placedBeside, roundedPath, scrimPath } from './caption.ts';

const view = { x: 0, y: 0, width: 1000, height: 800 };
const size = { width: 300, height: 60 };

describe('placedBeside', () => {
    it('hangs below a hole with room under it, centred on it', () => {
        const hole = { x: 400, y: 100, width: 200, height: 200 };

        expect(placedBeside(hole, size, view)).toEqual({
            x: 350,
            y: 300 + GAP,
            ...size,
        });
    });

    it('goes above when below would run off', () => {
        const hole = { x: 400, y: 600, width: 200, height: 180 };

        expect(placedBeside(hole, size, view)?.y).toBe(600 - GAP - 60);
    });

    it('goes beside a hole as tall as the view', () => {
        const hole = { x: 100, y: 20, width: 300, height: 760 };
        const placed = placedBeside(hole, size, view);

        expect(placed?.x).toBe(400 + GAP);
    });

    it('keeps inside the view near an edge', () => {
        const hole = { x: 0, y: 100, width: 100, height: 100 };

        expect(placedBeside(hole, size, view)?.x).toBe(MARGIN);
    });

    it('gives up when nothing fits beside it', () => {
        expect(placedBeside({ x: 0, y: 0, width: 1000, height: 800 }, size, view)).toBeNull();
    });
});

describe('the hole', () => {
    it('pads the box and its corner', () => {
        expect(holeAround({ x: 10, y: 20, width: 30, height: 40 }, 8)).toEqual({
            x: 10 - PAD,
            y: 20 - PAD,
            width: 30 + PAD * 2,
            height: 40 + PAD * 2,
            radius: 8 + PAD,
        });
    });

    it('cuts a rounded hole out of the whole view', () => {
        const hole = { x: 10, y: 10, width: 100, height: 50, radius: 40 };

        expect(roundedPath(hole)).toContain('A25 25');
        expect(scrimPath(hole, { width: 200, height: 100 })).toMatch(/^M0 0 H200 V100 H0 Z M35 10/);
    });
});
