import { describe, expect, it } from 'vitest';
import { DEFAULT_ROOM, glueOf, masterCurve, parseRoom, reduceRoom } from './room.ts';

describe('the room and the master', () => {
    it('reads an older room without glue or drive as the defaults', () => {
        expect(parseRoom({ size: 2, amount: 0.5, brightness: 0.2 })).toEqual({
            ...DEFAULT_ROOM,
            size: 2,
            amount: 0.5,
            brightness: 0.2,
        });
        expect(reduceRoom(DEFAULT_ROOM, 'drive', 4).drive).toBe(1);
    });

    it('squeezes harder and lifts more as the glue rises', () => {
        const [loose, tight] = [0, 1].map(glueOf);

        expect(tight?.threshold).toBeLessThan(loose?.threshold ?? 0);
        expect(tight?.ratio).toBeGreaterThan(loose?.ratio ?? 0);
        expect(tight?.makeup).toBeGreaterThan(loose?.makeup ?? 0);
    });

    it('saturates a quiet signal more as the drive rises, and never past full scale', () => {
        const at = (drive: number, x: number) => {
            const curve = masterCurve(drive);

            return curve[Math.round(((x + 1) / 2) * (curve.length - 1))] ?? 0;
        };

        expect(at(0, 0.25)).toBeCloseTo(0.25, 1);
        expect(at(1, 0.25)).toBeGreaterThan(0.5);
        expect(Math.max(...masterCurve(1))).toBeLessThanOrEqual(1);
    });
});
