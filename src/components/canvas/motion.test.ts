import { describe, expect, it } from 'vitest';
import {
    coasted,
    excessOf,
    FLAT,
    flickOf,
    isMoving,
    reduceOverzoom,
    stretched,
    stretchOf,
    trailed,
    type Sample,
} from './motion.ts';

describe('a flicked canvas', () => {
    const samples: readonly Sample[] = [0, 16, 32, 48].map(at => ({ x: at * 2, y: 0, at }));
    const trail = samples.reduce(trailed, []);

    it('glides on at the speed it was let go, unless the hand paused first', () => {
        expect(flickOf(trail, 50)).toEqual({ x: 2, y: 0 });
        expect(flickOf(trail, 400)).toEqual({ x: 0, y: 0 });
        expect(flickOf([], 0)).toEqual({ x: 0, y: 0 });
    });

    it('slows to a stop, travelling as far whatever the frame rate', () => {
        const once = coasted({ x: 2, y: 0 }, 32);
        const twice = coasted(coasted({ x: 2, y: 0 }, 16).speed, 16);

        expect(once.speed.x).toBeCloseTo(twice.speed.x, 9);
        expect(once.dx).toBeCloseTo(
            coasted({ x: 2, y: 0 }, 16).dx + coasted(coasted({ x: 2, y: 0 }, 16).speed, 16).dx,
            9,
        );
        expect(isMoving(coasted({ x: 2, y: 0 }, 2000).speed)).toBe(false);
    });
});

describe('zooming past a limit', () => {
    it('counts only what lies past the limit', () => {
        expect(excessOf(2, 1.5, 0.1, 4)).toBe(0);
        expect(excessOf(4, 1.5, 0.1, 4)).toBeCloseTo(Math.log(1.5));
        expect(excessOf(0.1, 0.5, 0.1, 4)).toBeLessThan(0);
    });

    it('gives a little about the pointer, never much, and settles flat', () => {
        const pushed = reduceOverzoom(FLAT, { kind: 'push', excess: 100, at: { x: 100, y: 50 } });
        const camera = { x: 0, y: 0, zoom: 4 };
        const shown = stretched(camera, pushed);

        expect(stretchOf(pushed)).toBeLessThan(1.13);
        expect(shown.zoom).toBeGreaterThan(4);
        expect((100 - shown.x) / shown.zoom).toBeCloseTo((100 - camera.x) / camera.zoom);
        expect(stretched(camera, FLAT)).toBe(camera);
        const settled = Array.from({ length: 60 }, () => 16).reduce(
            overzoom => reduceOverzoom(overzoom, { kind: 'ease', ms: 16 }),
            pushed,
        );
        expect(settled).toBe(FLAT);
    });
});
