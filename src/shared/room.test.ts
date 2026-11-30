import { describe, expect, it } from 'vitest';
import { roomImpulse, RT60 } from './room.ts';

const RATE = 8000;
const energy = (samples: Float32Array, from: number, to: number) =>
    samples
        .slice(Math.round(from * RATE), Math.round(to * RATE))
        .reduce((sum, v) => sum + v * v, 0);

describe('a room', () => {
    const [left, right] = roomImpulse(RATE);

    it('falls about 60 dB over its RT60', () => {
        const early = energy(left, 0.05, 0.15);
        const late = energy(left, RT60 - 0.05, RT60 + 0.05);
        const fall = 10 * Math.log10(early / late);

        expect(fall).toBeGreaterThan(45);
        expect(fall).toBeLessThan(75);
    });

    it('hears each ear apart, the same every time, at unit energy', () => {
        expect(left).not.toEqual(right);
        expect(roomImpulse(RATE)[0]).toEqual(left);
        expect(energy(left, 0, 10)).toBeCloseTo(1, 5);
    });

    it('waits for its pre-delay before anything arrives', () => {
        expect(left.slice(0, Math.round(0.01 * RATE)).every(value => value === 0)).toBe(true);
    });
});
