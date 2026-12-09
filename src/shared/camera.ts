import { clamp } from '../lib/math.ts';

export type Point = {
    readonly x: number;
    readonly y: number;
};

export type Rect = Point & {
    readonly width: number;
    readonly height: number;
};

export type Extent = {
    readonly width: number;
    readonly height: number;
};

export type Area = Extent & { readonly left?: number; readonly top?: number };

export type Camera = Point & {
    readonly zoom: number;
};

export const IDENTITY: Camera = { x: 0, y: 0, zoom: 1 };

export const FAR_ZOOM = 0.35;

export const isFar = ({ zoom }: Camera): boolean => zoom < FAR_ZOOM;

export const MIN_ZOOM = 0.1;
export const MAX_ZOOM = 4;
export const ZOOM_STEP = 1.25;

const FIT_MARGIN = 64;

export const panned = (camera: Camera, dx: number, dy: number): Camera => ({
    ...camera,
    x: camera.x + dx,
    y: camera.y + dy,
});

export const worldAt = (camera: Camera, screen: Point): Point => ({
    x: (screen.x - camera.x) / camera.zoom,
    y: (screen.y - camera.y) / camera.zoom,
});

export const zoomedTo = (camera: Camera, zoom: number, screen: Point): Camera => {
    const next = clamp(zoom, MIN_ZOOM, MAX_ZOOM);
    const anchor = worldAt(camera, screen);

    return { zoom: next, x: screen.x - anchor.x * next, y: screen.y - anchor.y * next };
};

export const zoomedAround = (camera: Camera, factor: number, screen: Point): Camera =>
    zoomedTo(camera, camera.zoom * factor, screen);

export const centreOf = ({ width, height, left = 0, top = 0 }: Area): Point => ({
    x: left + width / 2,
    y: top + height / 2,
});

const FRAMING_GAP = 12;

export const framingOf = (viewport: Extent, coveredFrom: number): Area => ({
    left: 0,
    top: 0,
    width: viewport.width,
    height: clamp(coveredFrom - FRAMING_GAP, viewport.height / 2, viewport.height),
});

export const sameArea = (a: Area, b: Area): boolean =>
    a.width === b.width &&
    a.height === b.height &&
    (a.left ?? 0) === (b.left ?? 0) &&
    (a.top ?? 0) === (b.top ?? 0);

export const fitted = (rects: readonly Rect[], viewport: Area, most = 1): Camera => {
    if (rects.length === 0) {
        return IDENTITY;
    }

    const left = Math.min(...rects.map(({ x }) => x));
    const top = Math.min(...rects.map(({ y }) => y));
    const right = Math.max(...rects.map(({ x, width }) => x + width));
    const bottom = Math.max(...rects.map(({ y, height }) => y + height));

    const zoom = clamp(
        Math.min(
            (viewport.width - 2 * FIT_MARGIN) / Math.max(right - left, 1),
            (viewport.height - 2 * FIT_MARGIN) / Math.max(bottom - top, 1),
        ),
        MIN_ZOOM,
        most,
    );

    const centre = centreOf(viewport);

    return {
        zoom,
        x: centre.x - ((left + right) / 2) * zoom,
        y: centre.y - ((top + bottom) / 2) * zoom,
    };
};

export const centredOn = (camera: Camera, rect: Rect, viewport: Area): Camera => {
    const zoom = Math.min(camera.zoom, fitted([rect], viewport).zoom);
    const centre = centreOf(viewport);

    return {
        zoom,
        x: centre.x - (rect.x + rect.width / 2) * zoom,
        y: centre.y - (rect.y + rect.height / 2) * zoom,
    };
};

export const zoomLabel = ({ zoom }: Camera): string => `${Math.round(zoom * 100)}%`;

type Flight = {
    readonly duration: number;
    readonly at: (t: number) => Camera;
};

const RHO = 1.5;
const BASE_FLIGHT_MS = 700;
const MS_PER_ROOT_UNIT = 520;
const MAX_FLIGHT_MS = 2000;

export const flight = (from: Camera, to: Camera, viewport: Area): Flight => {
    const centre = centreOf(viewport);
    const start = worldAt(from, centre);
    const end = worldAt(to, centre);
    const w0 = viewport.width / from.zoom;
    const w1 = viewport.width / to.zoom;
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    const u1 = Math.hypot(dx, dy);

    const cameraAt = (x: number, y: number, width: number): Camera => {
        const zoom = clamp(viewport.width / width, MIN_ZOOM, MAX_ZOOM);

        return { zoom, x: centre.x - x * zoom, y: centre.y - y * zoom };
    };
    const duration = (s: number): number =>
        Math.min(BASE_FLIGHT_MS + MS_PER_ROOT_UNIT * Math.sqrt(s), MAX_FLIGHT_MS);

    if (u1 < 1e-6) {
        const s = Math.abs(Math.log(w1 / w0)) / RHO;

        return {
            duration: duration(s),
            at: t => cameraAt(start.x, start.y, w0 * Math.pow(w1 / w0, t)),
        };
    }

    const rho2 = RHO * RHO;
    const b0 = (w1 * w1 - w0 * w0 + rho2 * rho2 * u1 * u1) / (2 * w0 * rho2 * u1);
    const b1 = (w1 * w1 - w0 * w0 - rho2 * rho2 * u1 * u1) / (2 * w1 * rho2 * u1);
    const r0 = Math.log(Math.sqrt(b0 * b0 + 1) - b0);
    const r1 = Math.log(Math.sqrt(b1 * b1 + 1) - b1);
    const length = (r1 - r0) / RHO;

    return {
        duration: duration(length),
        at: t => {
            const s = t * length;
            const u = (w0 / rho2) * (Math.cosh(r0) * Math.tanh(RHO * s + r0) - Math.sinh(r0));
            const width = (w0 * Math.cosh(r0)) / Math.cosh(RHO * s + r0);

            return cameraAt(start.x + (dx / u1) * u, start.y + (dy / u1) * u, width);
        },
    };
};

type CloseUp = { readonly from: Camera; readonly to: Camera };

const STILL = 0.5;

const sameCamera = (a: Camera, b: Camera) =>
    Math.abs(a.x - b.x) < STILL && Math.abs(a.y - b.y) < STILL && Math.abs(a.zoom - b.zoom) < 1e-3;

export const closeUp = (
    last: CloseUp | null,
    camera: Camera,
    box: Rect | null,
    viewport: Area,
): { readonly target: Camera | null; readonly memory: CloseUp | null } => {
    if (last !== null && sameCamera(camera, last.to)) {
        return { target: last.from, memory: null };
    }
    if (box === null) {
        return { target: null, memory: null };
    }
    const to = fitted([box], viewport, MAX_ZOOM);

    return { target: to, memory: { from: camera, to } };
};

export const zoomedBetween = (from: Camera, to: Camera, centre: Point, t: number): Camera => {
    const zoom = from.zoom * (to.zoom / from.zoom) ** t;
    const anchor = worldAt(from, centre);
    const settled = worldAt(to, centre);
    const world = {
        x: anchor.x + (settled.x - anchor.x) * t,
        y: anchor.y + (settled.y - anchor.y) * t,
    };

    return { zoom, x: centre.x - world.x * zoom, y: centre.y - world.y * zoom };
};

export const arrivalOf = (camera: Camera, screen: Point, frame: Rect): Point => {
    const at = worldAt(camera, screen);

    return { x: at.x - (frame.x + frame.width / 2), y: at.y - (frame.y + frame.height / 2) };
};
