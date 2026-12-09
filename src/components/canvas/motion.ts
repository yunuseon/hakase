import type { Camera, Point } from '../../shared/camera.ts';

export type Sample = { readonly x: number; readonly y: number; readonly at: number };

const RECENT_MS = 90;
const STALE_MS = 60;

export const trailed = (trail: readonly Sample[], sample: Sample): readonly Sample[] => [
    ...trail.filter(({ at }) => sample.at - at <= RECENT_MS),
    sample,
];

export const flickOf = (trail: readonly Sample[], at: number): Point => {
    const first = trail[0];
    const last = trail.at(-1);

    if (
        first === undefined ||
        last === undefined ||
        at - last.at > STALE_MS ||
        last.at <= first.at
    ) {
        return { x: 0, y: 0 };
    }
    const span = last.at - first.at;

    return { x: (last.x - first.x) / span, y: (last.y - first.y) / span };
};

const FRICTION = 0.0035;
export const RESTING = 0.02;

export const coasted = (
    speed: Point,
    ms: number,
): { readonly dx: number; readonly dy: number; readonly speed: Point } => {
    const kept = Math.exp(-FRICTION * ms);
    const travelled = (1 - kept) / FRICTION;

    return {
        dx: speed.x * travelled,
        dy: speed.y * travelled,
        speed: { x: speed.x * kept, y: speed.y * kept },
    };
};

export const isMoving = ({ x, y }: Point): boolean => Math.hypot(x, y) >= RESTING;

export type Overzoom = { readonly excess: number; readonly at: Point };

export const FLAT: Overzoom = { excess: 0, at: { x: 0, y: 0 } };

const GIVE = 0.12;
const SETTLE_MS = 110;

export type OverzoomInput =
    | { readonly kind: 'push'; readonly excess: number; readonly at: Point }
    | { readonly kind: 'ease'; readonly ms: number };

export const reduceOverzoom = (overzoom: Overzoom, input: OverzoomInput): Overzoom =>
    input.kind === 'push'
        ? { excess: Math.max(-4, Math.min(4, overzoom.excess + input.excess)), at: input.at }
        : Math.abs(overzoom.excess) < 0.002
          ? FLAT
          : { ...overzoom, excess: overzoom.excess * Math.exp(-input.ms / SETTLE_MS) };

export const stretchOf = ({ excess }: Overzoom): number =>
    Math.exp(GIVE * Math.tanh(excess / GIVE));

export const excessOf = (zoom: number, factor: number, least: number, most: number): number => {
    const wanted = zoom * factor;

    return wanted > most ? Math.log(wanted / most) : wanted < least ? Math.log(wanted / least) : 0;
};

export const stretched = (camera: Camera, overzoom: Overzoom): Camera => {
    const scale = stretchOf(overzoom);
    const { at } = overzoom;

    return scale === 1
        ? camera
        : {
              zoom: camera.zoom * scale,
              x: at.x + (camera.x - at.x) * scale,
              y: at.y + (camera.y - at.y) * scale,
          };
};
