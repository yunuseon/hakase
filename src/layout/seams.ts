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
