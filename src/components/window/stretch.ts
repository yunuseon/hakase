import type { ResizeEdge } from '../../layout/frame.ts';
import type { Rect as Frame } from '../../shared/camera.ts';

export type StretchInput =
    | {
          readonly kind: 'grab';
          readonly edge: ResizeEdge;
          readonly x: number;
          readonly y: number;
          readonly frame: Frame;
      }
    | {
          readonly kind: 'move';
          readonly x: number;
          readonly y: number;
          readonly frame: Frame;
          readonly zoom: number;
      }
    | { readonly kind: 'release' }
    | { readonly kind: 'clear' };

export type Stretch = {
    readonly x: number;
    readonly y: number;
    readonly origin: string | null;
    readonly size: {
        readonly width: number;
        readonly height: number;
        readonly smallest: boolean;
    } | null;
    readonly grabbed: {
        readonly edge: ResizeEdge;
        readonly x: number;
        readonly y: number;
        readonly frame: Frame;
    } | null;
};

export const SLACK: Stretch = { x: 1, y: 1, origin: null, size: null, grabbed: null };

const DEAD = 12;
const GIVE = 24;
const SOFTNESS = 140;

const given = (overshoot: number, zoom: number, side: number): number => {
    const beyond = Math.max(0, overshoot - DEAD / zoom);

    return side > 0 ? 1 - (GIVE * (1 - Math.exp(-beyond / SOFTNESS))) / side : 1;
};

const originOf = (edge: ResizeEdge): string =>
    `${edge.includes('w') ? '100%' : edge.includes('e') ? '0%' : '50%'} ${
        edge.includes('n') ? '100%' : edge.includes('s') ? '0%' : '50%'
    }`;

export const overshootOf = (
    edge: ResizeEdge,
    dx: number,
    dy: number,
    before: Frame,
    after: Frame,
): { readonly x: number; readonly y: number } => ({
    x: edge.includes('e')
        ? after.x + after.width - (before.x + before.width) - dx
        : edge.includes('w')
          ? dx - (after.x - before.x)
          : 0,
    y: edge.includes('s')
        ? after.y + after.height - (before.y + before.height) - dy
        : edge.includes('n')
          ? dy - (after.y - before.y)
          : 0,
});

export const reduceStretch = (stretch: Stretch, input: StretchInput): Stretch => {
    switch (input.kind) {
        case 'grab':
            return {
                x: 1,
                y: 1,
                origin: originOf(input.edge),
                size: { width: input.frame.width, height: input.frame.height, smallest: false },
                grabbed: { edge: input.edge, x: input.x, y: input.y, frame: input.frame },
            };
        case 'move': {
            const { grabbed } = stretch;
            if (grabbed === null || input.zoom <= 0) {
                return stretch;
            }
            const pushed = overshootOf(
                grabbed.edge,
                (input.x - grabbed.x) / input.zoom,
                (input.y - grabbed.y) / input.zoom,
                grabbed.frame,
                input.frame,
            );

            return {
                ...stretch,
                x: given(pushed.x, input.zoom, input.frame.width),
                y: given(pushed.y, input.zoom, input.frame.height),
                size: {
                    width: input.frame.width,
                    height: input.frame.height,
                    smallest: Math.max(pushed.x, pushed.y) > DEAD / input.zoom,
                },
            };
        }
        case 'release':
            return { ...stretch, x: 1, y: 1, size: null, grabbed: null };
        case 'clear':
            return stretch.grabbed === null ? SLACK : stretch;
    }
};
