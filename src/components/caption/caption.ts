export type Spot = { readonly selector: string; readonly part: string | null };

export type CaptionView = {
    readonly text: string;
    readonly shown: boolean;
    readonly key: string;
    readonly speaker: string | null;
    readonly spot: Spot | null;
};

export type CaptionAsk = {
    readonly kind: 'next' | 'end';
    readonly key: string;
    readonly speaker: string | null;
};

export const hidden: CaptionView = { text: '', shown: false, key: '', speaker: null, spot: null };

export type Box = {
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
};

export type Hole = Box & { readonly radius: number };

export type Size = { readonly width: number; readonly height: number };

export const PAD = 6;
export const GAP = 14;
export const MARGIN = 12;

export const holeAround = (box: Box, radius: number): Hole => ({
    x: box.x - PAD,
    y: box.y - PAD,
    width: box.width + PAD * 2,
    height: box.height + PAD * 2,
    radius: radius + PAD,
});

const clamp = (value: number, low: number, high: number): number =>
    Math.min(Math.max(value, low), Math.max(low, high));

const overlaps = (a: Box, b: Box): boolean =>
    a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

const inside = (box: Box, view: Box): boolean =>
    box.x >= view.x + MARGIN - 0.5 &&
    box.y >= view.y + MARGIN - 0.5 &&
    box.x + box.width <= view.x + view.width - MARGIN + 0.5 &&
    box.y + box.height <= view.y + view.height - MARGIN + 0.5;

export const placedBeside = (hole: Box, size: Size, view: Box): Box | null => {
    const across = (centre: number, length: number, start: number, span: number) =>
        clamp(centre - length / 2, start + MARGIN, start + span - MARGIN - length);
    const centreX = hole.x + hole.width / 2;
    const centreY = hole.y + hole.height / 2;
    const x = across(centreX, size.width, view.x, view.width);
    const y = across(centreY, size.height, view.y, view.height);
    const candidates: readonly Box[] = [
        { x, y: hole.y + hole.height + GAP, ...size },
        { x, y: hole.y - GAP - size.height, ...size },
        { x: hole.x + hole.width + GAP, y, ...size },
        { x: hole.x - GAP - size.width, y, ...size },
    ];

    return candidates.find(box => inside(box, view) && !overlaps(box, hole)) ?? null;
};

const arc = (radius: number, x: number, y: number) => `A${radius} ${radius} 0 0 1 ${x} ${y}`;

export const roundedPath = ({ x, y, width, height, radius }: Hole): string => {
    const r = Math.min(radius, width / 2, height / 2);

    return [
        `M${x + r} ${y}`,
        `H${x + width - r}`,
        arc(r, x + width, y + r),
        `V${y + height - r}`,
        arc(r, x + width - r, y + height),
        `H${x + r}`,
        arc(r, x, y + height - r),
        `V${y + r}`,
        arc(r, x + r, y),
        'Z',
    ].join(' ');
};

export const scrimPath = (hole: Hole, view: Size): string =>
    `M0 0 H${view.width} V${view.height} H0 Z ${roundedPath(hole)}`;

export const sameHole = (a: Hole | null, b: Hole | null): boolean =>
    a === b ||
    (a !== null &&
        b !== null &&
        a.x === b.x &&
        a.y === b.y &&
        a.width === b.width &&
        a.height === b.height &&
        a.radius === b.radius);
