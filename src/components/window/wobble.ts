export type WobbleInput =
    | {
          readonly kind: 'grab';
          readonly x: number;
          readonly at: number;
          readonly offset: number;
          readonly width: number;
      }
    | { readonly kind: 'move'; readonly x: number; readonly at: number }
    | { readonly kind: 'rest' }
    | { readonly kind: 'release' };

export type Wobble = {
    readonly held: boolean;
    readonly tilt: number;
    readonly origin: number;
    readonly x: number;
    readonly at: number;
};

export const STILL: Wobble = { held: false, tilt: 0, origin: 0.5, x: 0, at: 0 };

export const MAX_TILT = 3;
const PER_SPEED = 2.4;
const FOLLOW = 0.35;

const clamp = (value: number, limit: number) => Math.max(-limit, Math.min(limit, value));

export const reduceWobble = (wobble: Wobble, input: WobbleInput): Wobble => {
    switch (input.kind) {
        case 'grab':
            return {
                held: true,
                tilt: 0,
                origin:
                    input.width > 0 ? Math.max(0, Math.min(1, input.offset / input.width)) : 0.5,
                x: input.x,
                at: input.at,
            };
        case 'move': {
            if (!wobble.held) {
                return wobble;
            }
            const elapsed = Math.max(input.at - wobble.at, 1);
            const target = clamp(((input.x - wobble.x) / elapsed) * PER_SPEED, MAX_TILT);

            return {
                ...wobble,
                tilt: wobble.tilt + (target - wobble.tilt) * FOLLOW,
                x: input.x,
                at: input.at,
            };
        }
        case 'rest':
            return wobble.tilt === 0 ? wobble : { ...wobble, tilt: 0 };
        case 'release':
            return { ...wobble, held: false, tilt: 0 };
    }
};
