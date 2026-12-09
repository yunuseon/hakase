type Point = { readonly x: number; readonly y: number };

export type Cable = {
    readonly sway: Point;
    readonly speed: Point;
    readonly middle: Point | null;
    readonly at: number;
};

export const HANGING: Cable = { sway: { x: 0, y: 0 }, speed: { x: 0, y: 0 }, middle: null, at: 0 };

const STIFFNESS = 140;
const DAMPING = 9;
const REACH = 140;
const LONGEST_STEP = 1 / 30;

export const sagOf = (from: Point, to: Point): number =>
    Math.min(60, Math.hypot(to.x - from.x, to.y - from.y) * 0.18);

const kept = (value: number) => Math.max(-REACH, Math.min(REACH, value));

export const swung = (cable: Cable, from: Point, to: Point, at: number, swings: boolean): Cable => {
    const middle = { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 };
    const rest = { x: 0, y: sagOf(from, to) };

    if (!swings || cable.middle === null) {
        return { sway: rest, speed: { x: 0, y: 0 }, middle, at };
    }
    const step = Math.min(Math.max(at - cable.at, 0) / 1000, LONGEST_STEP);
    const left = {
        x: cable.sway.x - (middle.x - cable.middle.x),
        y: cable.sway.y - (middle.y - cable.middle.y),
    };
    const speed = {
        x: cable.speed.x + (STIFFNESS * (rest.x - left.x) - DAMPING * cable.speed.x) * step,
        y: cable.speed.y + (STIFFNESS * (rest.y - left.y) - DAMPING * cable.speed.y) * step,
    };

    return {
        sway: { x: kept(left.x + speed.x * step), y: kept(left.y + speed.y * step) },
        speed,
        middle,
        at,
    };
};

export const cablePath = (from: Point, to: Point, { sway }: Cable): string => {
    const dx = to.x - from.x;
    const pull = dx >= 0 ? Math.max(40, dx / 2) : Math.min(160, Math.max(60, -dx / 2));
    const bend = { x: sway.x * 1.33, y: sway.y * 1.33 };

    return `M${from.x} ${from.y} C${from.x + pull + bend.x} ${from.y + bend.y} ${to.x - pull + bend.x} ${to.y + bend.y} ${to.x} ${to.y}`;
};
