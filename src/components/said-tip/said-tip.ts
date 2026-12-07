export type Pointed = {
    readonly process: string;
    readonly part: string;
    readonly x: number;
    readonly y: number;
};

export type TipView = {
    readonly lines: readonly string[];
    readonly x: number;
    readonly y: number;
};

export const hiddenTip: TipView = { lines: [], x: 0, y: 0 };

export const GAP = 14;

export const placedAt = (
    { x, y }: Pick<TipView, 'x' | 'y'>,
    size: { readonly width: number; readonly height: number },
    viewport: { readonly width: number; readonly height: number },
): { readonly left: number; readonly top: number } => ({
    left:
        x + GAP + size.width <= viewport.width ? x + GAP : Math.max(GAP / 2, x - GAP - size.width),
    top:
        y + GAP + size.height <= viewport.height
            ? y + GAP
            : Math.max(GAP / 2, y - GAP - size.height),
});
