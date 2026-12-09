import { describe, expect, it } from 'vitest';
import { guidesBetween } from './seams.ts';

describe('snap guides', () => {
    const still = { x: 0, y: 0, width: 100, height: 100 };

    it('draws a line along an edge that lines up, spanning both boxes', () => {
        const below = { x: 0, y: 105, width: 60, height: 50 };

        expect(guidesBetween([below], [still], 10)).toEqual([
            { x: 0, y: 0, length: 155, vertical: true },
        ]);
    });

    it('draws nothing for edges that do not line up, or boxes too far across', () => {
        expect(guidesBetween([{ x: 5, y: 105, width: 60, height: 50 }], [still], 10)).toEqual([]);
        expect(guidesBetween([{ x: 105, y: 0, width: 60, height: 50 }], [still], 10)).toEqual([
            { x: 0, y: 0, length: 165, vertical: false },
        ]);
        expect(guidesBetween([{ x: 300, y: 500, width: 60, height: 50 }], [still], 10)).toEqual([]);
    });
});
