import { describe, expect, it } from 'vitest';
import {
    BEADS,
    flowed,
    levelOf,
    readoutOf,
    STILL_FLOW,
    valueText,
    type WireLevel,
} from './wiring.ts';

describe('a live wire', () => {
    const level = (playing: boolean, at: number): WireLevel => ({
        key: 'a>b',
        from: 'a',
        to: 'b',
        value: at,
        level: at,
        path: '',
        playing,
    });

    it('moves its beads only while playing, faster as its value rises', () => {
        const slow = flowed(STILL_FLOW, [level(true, 0)], 100).offsets.get('a>b') ?? 0;
        const fast = flowed(STILL_FLOW, [level(true, 1)], 100).offsets.get('a>b') ?? 0;
        const paused = flowed(STILL_FLOW, [level(false, 1)], 100).offsets.get('a>b') ?? 0;

        expect(slow).toBeLessThan(0);
        expect(fast).toBeLessThan(slow);
        expect(paused).toBe(0);
        expect(
            Math.abs(flowed(STILL_FLOW, [level(true, 1)], 1e6).offsets.get('a>b') ?? 0),
        ).toBeLessThan(BEADS);
    });

    it('reads its value against its own range, and is found from either end', () => {
        expect(levelOf(5, [0, 10])).toBe(0.5);
        expect(levelOf(20, [0, 10])).toBe(1);
        expect(levelOf(3, [3, 3])).toBe(0.5);
        expect(readoutOf([level(true, 0.2)], 'b')?.key).toBe('a>b');
        expect(readoutOf([level(true, 0.2)], 'a')?.key).toBe('a>b');
        expect(readoutOf([level(true, 0.2)], 'c')).toBeNull();
        expect(valueText(0.123)).toBe('0.12');
        expect(valueText(123.4)).toBe('123');
    });
});
