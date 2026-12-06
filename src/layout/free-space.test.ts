import { describe, expect, it } from 'vitest';
import { freeSpot, GAP, overlap, tidied, type Placed } from './free-space.ts';

const box = (x: number, y: number, width = 100, height = 100) => ({ x, y, width, height });

describe('a free spot', () => {
    it('keeps the place asked for while it is free', () => {
        expect(freeSpot([box(500, 500)], box(0, 0))).toEqual(box(0, 0));
    });

    it('moves beside the window in the way, to the free place nearest the one asked for', () => {
        expect(freeSpot([box(0, 0)], box(10, 0))).toEqual(box(100 + GAP, 0));
        expect(freeSpot([box(0, 0), box(100 + GAP, 0)], box(10, 0))).toEqual(box(0, 100 + GAP));
    });
});

describe('tidying', () => {
    const at = (id: string, x: number, y: number, group = id): Placed => ({
        id,
        box: box(x, y),
        group,
    });

    it('pushes the window in front out of the one behind, along the shallower overlap', () => {
        const [behind, front] = tidied([at('a', 0, 0), at('b', 80, 20)]);

        expect(behind?.box).toEqual(box(0, 0));
        expect(front?.box).toEqual(box(100 + GAP, 20));
    });

    it('leaves nothing overlapping, and moves an attached group together', () => {
        const done = tidied([
            at('a', 0, 0),
            at('b', 30, 30, 'pair'),
            at('c', 130, 30, 'pair'),
            at('d', 60, 60),
        ]);
        const clash = done.some((one, index) =>
            done.slice(0, index).some(other => {
                const { x, y } = overlap(one.box, other.box);

                return other.group !== one.group && x > 0 && y > 0;
            }),
        );
        const pair = done.filter(({ group }) => group === 'pair').map(({ box: { x } }) => x);

        expect(clash).toBe(false);
        expect((pair[1] ?? 0) - (pair[0] ?? 0)).toBe(100);
    });
});
