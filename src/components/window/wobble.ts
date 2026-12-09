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
    readonly heading: number;
    readonly turns: readonly number[];
    readonly shaken: boolean;
};

export const STILL: Wobble = {
    held: false,
    tilt: 0,
    origin: 0.5,
    x: 0,
    at: 0,
    heading: 0,
    turns: [],
    shaken: false,
};

export const MAX_TILT = 3;
const PER_SPEED = 2.4;
const FOLLOW = 0.35;
const BRISK = 0.5;
export const SHAKES = 4;
export const SHAKE_MS = 900;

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
                heading: 0,
                turns: [],
                shaken: false,
            };
        case 'move': {
            if (!wobble.held) {
                return wobble;
            }
            const elapsed = Math.max(input.at - wobble.at, 1);
            const speed = (input.x - wobble.x) / elapsed;
            const target = clamp(speed * PER_SPEED, MAX_TILT);
            const heading = Math.abs(speed) < BRISK ? wobble.heading : Math.sign(speed);
            const turned = wobble.heading !== 0 && heading !== wobble.heading;
            const turns = turned
                ? [...wobble.turns.filter(at => input.at - at < SHAKE_MS), input.at]
                : wobble.turns;

            return {
                ...wobble,
                tilt: wobble.tilt + (target - wobble.tilt) * FOLLOW,
                x: input.x,
                at: input.at,
                heading,
                turns,
                shaken: wobble.shaken || turns.length >= SHAKES,
            };
        }
        case 'rest':
            return wobble.tilt === 0 ? wobble : { ...wobble, tilt: 0 };
        case 'release':
            return { ...wobble, held: false, tilt: 0 };
    }
};

export const reduceCarried = (
    wobble: Wobble,
    { x, at }: { readonly x: number | null; readonly at: number },
): Wobble =>
    x === null
        ? wobble.held
            ? reduceWobble(wobble, { kind: 'release' })
            : wobble
        : wobble.held
          ? reduceWobble(wobble, { kind: 'move', x, at })
          : reduceWobble(wobble, { kind: 'grab', x, at, offset: 1, width: 2 });
