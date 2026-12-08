export type PinDrag = {
    readonly phase: 'move' | 'drop' | 'cancel';
    readonly from: string;
    readonly part: string;
    readonly label: string;
    readonly x: number;
    readonly y: number;
    readonly over: string | null;
};

export type PinChip = {
    readonly text: string;
    readonly armed: boolean;
    readonly x: number;
    readonly y: number;
};

export const DRAG_SLOP = 6;

export const travelled = (
    start: { readonly x: number; readonly y: number },
    now: { readonly x: number; readonly y: number },
): boolean => Math.hypot(now.x - start.x, now.y - start.y) >= DRAG_SLOP;

// From a stage, a drop anywhere but the stage itself unpins.
export const chipText = (
    label: string,
    target: string | null,
    fromStage: boolean,
    overSelf: boolean,
): Pick<PinChip, 'text' | 'armed'> =>
    fromStage
        ? overSelf
            ? { text: `${label}: drag off to unpin`, armed: false }
            : { text: `unpin ${label}`, armed: true }
        : target === null
          ? { text: `${label}: drop on an Output`, armed: false }
          : { text: `${label} → ${target}`, armed: true };
