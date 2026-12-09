export type SeamView = {
    readonly a: string;
    readonly b: string;
    readonly x: number;
    readonly y: number;
    readonly vertical: boolean;
    readonly side: Side;
    readonly linked: boolean;
    readonly z: number;
};

export type SeamToggle = {
    readonly a: string;
    readonly b: string;
};

export const sameSeams = (first: readonly SeamView[], second: readonly SeamView[]): boolean =>
    first.length === second.length &&
    first.every((seam, index) => {
        const other = second[index];

        return (
            other !== undefined &&
            seam.a === other.a &&
            seam.b === other.b &&
            seam.x === other.x &&
            seam.y === other.y &&
            seam.vertical === other.vertical &&
            seam.side === other.side &&
            seam.linked === other.linked &&
            seam.z === other.z
        );
    });

export const SIDES = ['left', 'right', 'top', 'bottom'] as const;
export type Side = (typeof SIDES)[number];

const OPPOSITE = { left: 'right', right: 'left', top: 'bottom', bottom: 'top' } as const;

export type Meeting = { readonly id: string; readonly side: Side };

export const meetingsOf = (
    before: readonly SeamView[],
    after: readonly SeamView[],
): readonly Meeting[] => {
    const known = new Set(before.map(({ a, b }) => `${a}|${b}`));

    return after
        .filter(({ a, b }) => !known.has(`${a}|${b}`) && !known.has(`${b}|${a}`))
        .flatMap(({ a, b, side }): readonly Meeting[] => [
            { id: a, side },
            { id: b, side: OPPOSITE[side] },
        ]);
};

export type Guide = {
    readonly x: number;
    readonly y: number;
    readonly length: number;
    readonly vertical: boolean;
};

type Box = {
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
};

const ALIGNED = 0.5;

const span = (a0: number, a1: number, b0: number, b1: number) => ({
    from: Math.min(a0, b0),
    length: Math.max(a1, b1) - Math.min(a0, b0),
});

export const guidesBetween = (
    moving: readonly Box[],
    still: readonly Box[],
    reach: number,
): readonly Guide[] => {
    const lines = moving.flatMap(m =>
        still.flatMap(f => {
            const across = (a0: number, a1: number, b0: number, b1: number) =>
                Math.min(a1, b1) - Math.max(a0, b0);
            const nearY = across(m.y, m.y + m.height, f.y, f.y + f.height) >= -reach;
            const nearX = across(m.x, m.x + m.width, f.x, f.x + f.width) >= -reach;
            const ys = span(m.y, m.y + m.height, f.y, f.y + f.height);
            const xs = span(m.x, m.x + m.width, f.x, f.x + f.width);
            const vertical = [
                [m.x, f.x],
                [m.x + m.width, f.x + f.width],
            ].flatMap(([a = 0, b = 0]): Guide[] =>
                nearY && Math.abs(a - b) <= ALIGNED
                    ? [{ x: b, y: ys.from, length: ys.length, vertical: true }]
                    : [],
            );
            const horizontal = [
                [m.y, f.y],
                [m.y + m.height, f.y + f.height],
            ].flatMap(([a = 0, b = 0]): Guide[] =>
                nearX && Math.abs(a - b) <= ALIGNED
                    ? [{ x: xs.from, y: b, length: xs.length, vertical: false }]
                    : [],
            );

            return [...vertical, ...horizontal];
        }),
    );

    return lines.filter(
        (line, index) =>
            lines.findIndex(
                other =>
                    other.vertical === line.vertical &&
                    other.x === line.x &&
                    other.y === line.y &&
                    other.length === line.length,
            ) === index,
    );
};
