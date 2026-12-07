import { describe, expect, it } from 'vitest';
import { clockChangeOf, clockSections } from './clock-surface.ts';

describe("a clock's settings, as words", () => {
    it('sets a loop and ticks, and turns looping or the day only when they differ', () => {
        const shown = { looping: true, day: false, ticks: 16 };

        expect(clockChangeOf({ id: 'duration', value: 8 }, shown)).toEqual([
            { kind: 'duration', seconds: 8 },
        ]);
        expect(clockChangeOf({ id: 'duration', value: 0 }, shown)).toEqual([]);
        expect(clockChangeOf({ id: 'ticks', value: 31.6 }, shown)).toEqual([
            { kind: 'ticks', count: 32 },
        ]);
        expect(clockChangeOf({ id: 'looping', value: true }, shown)).toEqual([]);
        expect(clockChangeOf({ id: 'looping', value: false }, shown)).toEqual([{ kind: 'loop' }]);
        expect(clockChangeOf({ id: 'day', value: true }, shown)).toEqual([{ kind: 'day' }]);
    });

    it('reads a tick as a beat, so a tempo sets the loop', () => {
        const shown = { looping: true, day: false, ticks: 16 };

        expect(clockChangeOf({ id: 'bpm', value: 120 }, shown)).toEqual([
            { kind: 'duration', seconds: 8 },
        ]);
        expect(clockChangeOf({ id: 'bpm', value: 0 }, shown)).toEqual([]);
        expect(
            clockSections({ duration: 16 / 2.1, ticks: 16, looping: true, day: false })[0]
                ?.properties[1],
        ).toMatchObject({ id: 'bpm', value: 126 });
    });
});
