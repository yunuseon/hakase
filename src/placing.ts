import { freeSpot, GAP } from './layout/free-space.ts';
import { attached } from './attach.ts';
import type { ProcessId } from './protocol.ts';
import { boxOf, type Workspace } from './workspace.ts';
import type { GhostView } from './components/placement/placement.ts';
import type { Size } from './layout/frame.ts';
import type { Blueprint } from './blueprints.ts';
import { worldAt, type Camera, type Point, type Rect } from './shared/camera.ts';

// Dropped is a state, not a separate event: the drop reads its blueprint from the very fold that ends the mode.
type Placing =
    | { readonly mode: 'idle' }
    | {
          readonly mode: 'placing';
          readonly blueprint: string | Blueprint;
          readonly at: Point;
      }
    | {
          readonly mode: 'dropped';
          readonly blueprint: string | Blueprint;
          readonly at: Point;
          readonly view: Rect | null;
          readonly onto: ProcessId | null;
      };

export type PlacingAction =
    | {
          readonly kind: 'start';
          readonly blueprint: string | Blueprint;
          readonly at: Point;
      }
    | {
          readonly kind: 'place';
          readonly blueprint: string | Blueprint;
          readonly at: Point;
          readonly view: Rect | null;
          readonly onto: ProcessId | null;
      }
    | { readonly kind: 'move'; readonly at: Point }
    | { readonly kind: 'drop'; readonly at: Point }
    | { readonly kind: 'cancel' };

export const idle: Placing = { mode: 'idle' };

export const reducePlacing = (placing: Placing, action: PlacingAction): Placing => {
    switch (action.kind) {
        case 'start':
            return { mode: 'placing', blueprint: action.blueprint, at: action.at };
        case 'place':
            return {
                mode: 'dropped',
                blueprint: action.blueprint,
                at: action.at,
                view: action.view,
                onto: action.onto,
            };
        case 'move':
            return placing.mode === 'placing' ? { ...placing, at: action.at } : placing;
        case 'drop':
            return placing.mode === 'placing'
                ? {
                      mode: 'dropped',
                      blueprint: placing.blueprint,
                      at: action.at,
                      view: null,
                      onto: null,
                  }
                : placing;
        case 'cancel':
            return placing.mode === 'idle' ? placing : idle;
    }
};

export const footprintAt = ({ width, height }: Size, at: Point, camera: Camera): Rect => {
    const centre = worldAt(camera, at);

    return {
        x: Math.round(centre.x - width / 2),
        y: Math.round(centre.y - height / 2),
        width,
        height,
    };
};

export const freeView = (
    size: Size,
    at: Point,
    { camera, processes }: Pick<Workspace, 'camera' | 'processes'>,
): Rect => freeSpot(processes.map(boxOf), footprintAt(size, at, camera));

export const droppedView = (
    size: Size,
    { at, view }: Extract<Placing, { readonly mode: 'dropped' }>,
    camera: Camera,
): Rect => view ?? footprintAt(size, at, camera);

const onScreen = (camera: Camera, { x, y, width, height }: Rect): Rect => ({
    x: x * camera.zoom + camera.x,
    y: y * camera.zoom + camera.y,
    width: width * camera.zoom,
    height: height * camera.zoom,
});

export const ghostOf = (
    { name, size, windows }: Pick<Blueprint, 'name' | 'size' | 'windows'>,
    at: Point,
    camera: Camera,
): GhostView => {
    const footprint = footprintAt(size, at, camera);

    return {
        name,
        section: onScreen(camera, footprint),
        windows: windows.map(({ frame }) =>
            onScreen(camera, {
                x: footprint.x + frame.x,
                y: footprint.y + frame.y,
                width: frame.width,
                height: frame.height,
            }),
        ),
    };
};

export const besideOf = (
    blueprint: Blueprint,
    id: ProcessId,
    { processes }: Pick<Workspace, 'processes'>,
): { readonly view: Rect; readonly onto: ProcessId } | null => {
    const target = processes.find(process => process.id === id);
    const onto =
        target === undefined
            ? null
            : attached(blueprint, {
                  program: target.program,
                  store: target.store,
                  clock: 'timeline',
              });

    if (target === undefined || onto === null) {
        return null;
    }
    const box = boxOf(target);
    const { width, height } = onto.blueprint.size;

    return {
        onto: id,
        view: freeSpot(processes.map(boxOf), {
            x: box.x - GAP - width,
            y: box.y,
            width,
            height,
        }),
    };
};
