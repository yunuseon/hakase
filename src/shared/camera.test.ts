import { describe, expect, it } from 'vitest';
import {
    centredOn,
    closeUp,
    FAR_ZOOM,
    fitted,
    flight,
    framingOf,
    IDENTITY,
    isFar,
    worldAt,
    zoomedAround,
    zoomedBetween,
} from './camera.ts';

const viewport = { width: 1400, height: 900 };
const panned = (x: number) => ({ zoom: 1, x: -x, y: 0 });
const durationOver = (distance: number) => flight(panned(0), panned(distance), viewport).duration;

describe('flight duration', () => {
    it('grows with distance', () => {
        const durations = [100, 1400, 8000, 60000].map(durationOver);

        expect([...durations].sort((a, b) => a - b)).toEqual(durations);
    });

    it('gives a short hop time to read, and a long way no more than two seconds', () => {
        expect(durationOver(100)).toBeGreaterThan(800);
        expect(durationOver(60000)).toBeLessThanOrEqual(2000);
    });

    it('compresses the range, so a far jump takes nowhere near its distance in extra time', () => {
        expect(durationOver(60000) / durationOver(100)).toBeLessThan(2.5);
    });
});

describe('framing above the navigator', () => {
    const viewport = { width: 800, height: 600 };

    it('frames above what covers the bottom, never in less than half the screen', () => {
        expect(framingOf(viewport, 520)).toEqual({ left: 0, top: 0, width: 800, height: 508 });
        expect(framingOf(viewport, 100).height).toBe(300);
        expect(framingOf(viewport, 900).height).toBe(600);
    });

    it('fits and centres in that area, not the whole screen', () => {
        const area = framingOf(viewport, 412);
        const box = { x: 0, y: 0, width: 200, height: 100 };
        const camera = centredOn(IDENTITY, box, area);

        expect(camera.y + 50 * camera.zoom).toBeCloseTo(200);
        expect(fitted([box], area).y + 50 * fitted([box], area).zoom).toBeCloseTo(200);
    });
});

describe('far away', () => {
    it('turns windows into cards below the readable zoom, and back above it', () => {
        expect(isFar({ x: 0, y: 0, zoom: FAR_ZOOM - 0.01 })).toBe(true);
        expect(isFar({ x: 0, y: 0, zoom: FAR_ZOOM })).toBe(false);
        expect(isFar(IDENTITY)).toBe(false);
    });
});

describe('a close-up', () => {
    const viewport = { x: 0, y: 0, width: 1000, height: 800 };
    const box = { x: 100, y: 100, width: 200, height: 100 };
    const start = { x: 30, y: -20, zoom: 0.5 };

    it('fills the view with the window, past 100% if it is small, and remembers where it came from', () => {
        const { target, memory } = closeUp(null, start, box, viewport);

        expect(target?.zoom).toBeGreaterThan(1);
        expect(memory?.from).toEqual(start);
    });

    it('goes back with a second press only while the view stands where the first left it', () => {
        const first = closeUp(null, start, box, viewport);
        const landed = first.target === null ? start : flight(start, first.target, viewport).at(1);

        expect(closeUp(first.memory, landed, box, viewport).target).toEqual(start);
        expect(
            closeUp(first.memory, { ...landed, x: landed.x + 40 }, box, viewport).target,
        ).not.toEqual(start);
    });

    it('does nothing with no window to frame', () => {
        expect(closeUp(null, start, null, viewport)).toEqual({ target: null, memory: null });
    });
});

describe('a zoom glide', () => {
    it('holds the point under its centre and ends where it was going', () => {
        const from = { x: 10, y: 20, zoom: 1 };
        const centre = { x: 400, y: 300 };
        const to = zoomedAround(from, 1.25, centre);
        const half = zoomedBetween(from, to, centre, 0.5);

        expect(zoomedBetween(from, to, centre, 0)).toEqual(from);
        expect(zoomedBetween(from, to, centre, 1).zoom).toBeCloseTo(to.zoom);
        expect(zoomedBetween(from, to, centre, 1).x).toBeCloseTo(to.x);
        expect(half.zoom).toBeCloseTo(Math.sqrt(1.25));
        expect(worldAt(half, centre).x).toBeCloseTo(worldAt(from, centre).x);
    });
});
