import { describe, expect, it } from 'vitest';
import { harmonicsOf, ringAt, RINGS, RING_SAMPLES, timbreAt, type Rings } from './timbre.ts';

const ring = (at: (angle: number) => number) =>
    Float32Array.from({ length: RING_SAMPLES }, (_, index) =>
        at((2 * Math.PI * index) / RING_SAMPLES),
    );

describe('a picture read as a wave', () => {
    it('reads a cosine as its first harmonic, the mean left out', () => {
        const wave = harmonicsOf(ring(angle => 0.5 + 0.25 * Math.cos(angle)));

        expect(wave?.real[1]).toBeCloseTo(0.25, 5);
        expect(wave?.imag[1]).toBeCloseTo(0, 5);
        expect(wave?.real[2]).toBeCloseTo(0, 5);
    });

    it('reads a half-bright ring as a square, with no even harmonics', () => {
        const wave = harmonicsOf(ring(angle => (angle < Math.PI ? 1 : 0)));

        expect(Math.hypot(wave?.real[1] ?? 0, wave?.imag[1] ?? 0)).toBeCloseTo(2 / Math.PI, 2);
        expect(Math.hypot(wave?.real[2] ?? 0, wave?.imag[2] ?? 0)).toBeCloseTo(0, 5);
        expect(Math.hypot(wave?.real[3] ?? 0, wave?.imag[3] ?? 0)).toBeCloseTo(
            2 / (3 * Math.PI),
            2,
        );
    });

    it('has no wave where the ring is one colour', () => {
        expect(harmonicsOf(ring(() => 0.7))).toBeNull();
    });

    it('blends between rings and holds each moment', () => {
        const flat = (value: number) => ring(() => value);
        const rings: Rings = [
            Array.from({ length: RINGS }, (_, index) => flat(index)),
            Array.from({ length: RINGS }, (_, index) => flat(10 + index)),
        ];

        expect(ringAt(rings, 0.25, 0)?.[0]).toBe(0);
        expect(ringAt(rings, 0.25, 0.5)?.[0]).toBeCloseTo(1.5);
        expect(ringAt(rings, 0.75, 1)?.[0]).toBe(13);
        expect(ringAt(rings, 1.25, 0)?.[0]).toBe(0);
        expect(timbreAt(null, 0, 0)).toBeNull();
    });
});
