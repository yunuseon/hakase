import { describe, expect, it } from 'vitest';
import { arpAt, harmonicsOf, lfsr, periodOf, STEPS } from './chip.ts';

const power = ({ real, imag }: ReturnType<typeof harmonicsOf>) =>
    real.reduce((sum, a, n) => sum + (a * a + (imag[n] ?? 0) ** 2) / 2, 0);

const variance = (steps: readonly number[]) => {
    const low = Math.min(...steps);
    const high = Math.max(...steps);
    const levels = steps.map(step => (2 * (step - low)) / (high - low) - 1);
    const mean = levels.reduce((sum, level) => sum + level, 0) / levels.length;

    return levels.reduce((sum, level) => sum + (level - mean) ** 2, 0) / levels.length;
};

describe('a chip wave', () => {
    it('keeps all of its steps’ power in its harmonics', () => {
        Object.values(STEPS).forEach(steps => {
            expect(power(harmonicsOf(steps, 2048)) / variance(steps)).toBeCloseTo(1, 2);
        });
    });

    it('is a square at half duty, with no even harmonics', () => {
        const { real, imag } = harmonicsOf(STEPS.pulse50, 8);

        expect(Math.hypot(real[2] ?? 0, imag[2] ?? 0)).toBeCloseTo(0, 6);
        expect(Math.hypot(real[1] ?? 0, imag[1] ?? 0)).toBeCloseTo(4 / Math.PI, 4);
    });
});

describe('a noise register', () => {
    it('runs 32767 steps long and 93 short, as the chip’s did', () => {
        expect(periodOf(false)).toBe(32767);
        expect(periodOf(true)).toBe(93);
    });

    it('holds each value for as many samples as a clock takes', () => {
        const samples = lfsr(64, 4, false);

        expect([...samples].every(sample => sample === 1 || sample === -1)).toBe(true);
        expect(samples[0]).toBe(samples[3]);
    });
});

describe('an arpeggio', () => {
    it('steps through its intervals at its rate for as long as the note rings', () => {
        expect(arpAt([0, 7, 12], 4, 1)).toEqual([
            { at: 0, cents: 0 },
            { at: 0.25, cents: 700 },
            { at: 0.5, cents: 1200 },
            { at: 0.75, cents: 0 },
        ]);
    });
});
