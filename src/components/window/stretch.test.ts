import { describe, expect, it } from 'vitest';
import { overshootOf, reduceStretch, SLACK, type StretchInput } from './stretch.ts';

const frame = { x: 0, y: 0, width: 300, height: 200 };
const run = (inputs: readonly StretchInput[]) => inputs.reduce(reduceStretch, SLACK);

describe('a window stretched past its minimum', () => {
    it('measures how far the pointer pushed past the edge on each side', () => {
        const held = { ...frame, width: 240 };

        expect(overshootOf('e', -100, 0, frame, held)).toEqual({ x: 40, y: 0 });
        expect(overshootOf('w', 100, 0, frame, { ...held, x: 60 })).toEqual({ x: 40, y: 0 });
        expect(overshootOf('s', 0, 30, frame, { ...frame, height: 230 })).toEqual({ x: 0, y: 0 });
    });

    it('gives a little, never much, and springs back when let go', () => {
        const grab: StretchInput = { kind: 'grab', edge: 'e', x: 300, y: 50, frame };
        const pushed = run([grab, { kind: 'move', x: 100, y: 50, frame, zoom: 1 }]);
        const shoved = run([grab, { kind: 'move', x: -2000, y: 50, frame, zoom: 1 }]);
        const nudged = run([grab, { kind: 'move', x: 295, y: 50, frame, zoom: 1 }]);

        expect(pushed.x).toBeLessThan(1);
        expect(pushed.y).toBe(1);
        expect(shoved.x).toBeGreaterThan(1 - 24 / 300 - 1e-9);
        expect(nudged.x).toBe(1);
        expect(pushed.origin).toBe('0% 50%');
        expect(reduceStretch(pushed, { kind: 'release' }).x).toBe(1);
        expect(run([grab, { kind: 'release' }, { kind: 'clear' }])).toBe(SLACK);
    });

    it('says the size while held, and when the window is at its smallest', () => {
        const frame = { x: 0, y: 0, width: 300, height: 200 };
        const held = run([
            { kind: 'grab', edge: 'e', x: 300, y: 100, frame },
            { kind: 'move', x: 250, y: 100, frame: { ...frame, width: 250 }, zoom: 1 },
        ]);
        const pushed = run([
            { kind: 'grab', edge: 'e', x: 300, y: 100, frame },
            { kind: 'move', x: 100, y: 100, frame: { ...frame, width: 240 }, zoom: 1 },
        ]);

        expect(held.size).toEqual({ width: 250, height: 200, smallest: false });
        expect(pushed.size?.smallest).toBe(true);
        expect(reduceStretch(pushed, { kind: 'release' }).size).toBeNull();
    });
});
