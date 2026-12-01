import { describe, expect, it } from 'vitest';
import {
    envelopeAt,
    INSTRUMENT_NAMES,
    INSTRUMENTS,
    ringOf,
    seedOf,
    STAGE,
    touchOf,
} from './instruments.ts';

const adsr = { attack: 0.1, decay: 0.3, sustain: 0.5, release: 0.6 };

describe('an instrument', () => {
    it('rises over its attack, settles towards its sustain, and lets go over its release', () => {
        expect(envelopeAt(adsr, -0.1, 1)).toBe(0);
        expect(envelopeAt(adsr, 0.05, 1)).toBeCloseTo(0.5);
        expect(envelopeAt(adsr, 0.1 + 0.3 / STAGE, 1)).toBeCloseTo(0.5 + 0.5 * Math.exp(-1));
        expect(envelopeAt(adsr, 0.9, 1)).toBeCloseTo(0.5, 2);
        expect(envelopeAt(adsr, 1 + 0.6 / STAGE, 1)).toBeCloseTo(
            envelopeAt(adsr, 1, 1) * Math.exp(-1),
        );
    });

    it('rings until its release is done, or until it falls silent by itself', () => {
        expect(ringOf(INSTRUMENTS.organ, 1)).toBeCloseTo(1 + 2 * INSTRUMENTS.organ.amp.release);
        expect(ringOf(INSTRUMENTS.bell, 0.2)).toBeCloseTo(0.2 + 2 * INSTRUMENTS.bell.amp.release);
        expect(ringOf(INSTRUMENTS.bell, 30)).toBeCloseTo(
            INSTRUMENTS.bell.amp.attack + 2 * INSTRUMENTS.bell.amp.decay,
        );
        expect(ringOf(INSTRUMENTS.harp, 30)).toBeLessThanOrEqual(4);
    });

    it('lists every preset by name, each with something to sound', () => {
        expect(INSTRUMENT_NAMES).toEqual(Object.keys(INSTRUMENTS));
        INSTRUMENT_NAMES.forEach(name => {
            expect(INSTRUMENTS[name].sources.length).toBeGreaterThan(0);
        });
    });
});

describe('a touch', () => {
    it('is brighter and quicker the harder a note is struck', () => {
        const soft = touchOf(0.2, 5);
        const hard = touchOf(1, 5);

        expect(hard.tone).toBeGreaterThan(soft.tone * 2);
        expect(hard.attack).toBeLessThan(soft.attack);
        expect(hard.index).toBeGreaterThan(soft.index);
        expect(hard.overtones ** Math.log2(10)).toBeGreaterThan(
            soft.overtones ** Math.log2(10) * 2,
        );
    });

    it('varies a little from note to note, the same note the same way every time', () => {
        const seeds = Array.from({ length: 50 }, (_, index) => seedOf(index / 50, 3));
        const touches = seeds.map(seed => touchOf(1, seed));

        expect(new Set(touches.map(({ cents }) => cents.toFixed(3))).size).toBeGreaterThan(40);
        expect(touches.every(({ cents }) => Math.abs(cents) <= 4)).toBe(true);
        expect(touches.every(({ delay }) => delay >= 0 && delay <= 0.006)).toBe(true);
        expect(touchOf(1, seeds[7] ?? 0)).toEqual(touches[7]);
    });

    it('takes its dynamics and humanise from the voice', () => {
        expect(touchOf(0.2, 5, 0).tone).toBe(touchOf(1, 5, 0).tone);
        expect(touchOf(1, 5, 1, 0).cents).toBe(0);
        expect(touchOf(1, 5, 1, 0).delay).toBe(0);
        expect(Math.abs(touchOf(1, 5, 1, 2).cents)).toBeCloseTo(2 * Math.abs(touchOf(1, 5).cents));
    });
});
