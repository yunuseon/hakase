import type { Point, Rect } from '../shared/camera.ts';

export const GAP = 16;

const ROUNDS = 64;

export const overlap = (a: Rect, b: Rect) => ({
    x: Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x),
    y: Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y),
});

const overlaps = (a: Rect, b: Rect) => {
    const { x, y } = overlap(a, b);

    return x > 0 && y > 0;
};

const beside = (box: Rect, size: Rect): readonly Point[] => [
    { x: box.x + box.width + GAP, y: box.y },
    { x: box.x, y: box.y + box.height + GAP },
    { x: box.x - size.width - GAP, y: box.y },
    { x: box.x, y: box.y - size.height - GAP },
];

export const freeSpot = (boxes: readonly Rect[], wanted: Rect): Rect => {
    const free = (spot: Rect) => boxes.every(box => !overlaps(box, spot));
    const distance = ({ x, y }: Point) => Math.hypot(x - wanted.x, y - wanted.y);

    if (free(wanted)) return wanted;
    const spots = boxes
        .flatMap(box => beside(box, wanted))
        .map(({ x, y }) => ({ ...wanted, x, y }))
        .filter(free)
        .sort((a, b) => distance(a) - distance(b));

    return spots[0] ?? wanted;
};

export type Placed = { readonly id: string; readonly box: Rect; readonly group: string };

const moved = (placed: readonly Placed[], group: string, dx: number, dy: number) =>
    placed.map(each =>
        each.group === group
            ? { ...each, box: { ...each.box, x: each.box.x + dx, y: each.box.y + dy } }
            : each,
    );

const firstClash = (placed: readonly Placed[]) =>
    placed.flatMap((front, index) =>
        placed
            .slice(0, index)
            .filter(behind => behind.group !== front.group && overlaps(behind.box, front.box))
            .map(behind => ({ behind, front })),
    )[0];

const centre = (box: Rect) => ({ x: box.x + box.width / 2, y: box.y + box.height / 2 });

const separated = (current: readonly Placed[], behind: Placed, front: Placed) => {
    const { x, y } = overlap(behind.box, front.box);
    const away = (axis: 'x' | 'y') =>
        centre(front.box)[axis] >= centre(behind.box)[axis] ? 1 : -1;

    return x <= y
        ? moved(current, front.group, away('x') * (x + GAP), 0)
        : moved(current, front.group, 0, away('y') * (y + GAP));
};

export const tidied = (placed: readonly Placed[]): readonly Placed[] => {
    let current = placed;

    for (let round = 0; round < ROUNDS * placed.length; round += 1) {
        const clash = firstClash(current);

        if (clash === undefined) break;
        current = separated(current, clash.behind, clash.front);
    }
    return current;
};
