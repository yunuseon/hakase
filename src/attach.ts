import { boundsOf } from './shared/area.ts';
import { reachedFrom, type Linked } from './shared/signal.ts';
import type { Blueprint, OpenEnd } from './blueprints.ts';
import type { StoreId } from './stores.ts';

export type Target = {
    readonly program: string;
    readonly store: StoreId;
    readonly clock: StoreId;
};

export type Attached = {
    readonly blueprint: Blueprint;
    readonly bound: ReadonlyMap<StoreId, StoreId>;
    readonly links: readonly (readonly [string, StoreId])[];
};

const heldLinks = ({ held }: Blueprint): ReadonlyMap<StoreId, Linked> =>
    new Map<StoreId, Linked>([
        ...held.converters,
        ...held.boxes,
        ...held.signals,
        ...held.scripts,
        ...held.pens,
        ...held.scenes,
        ...held.particles,
        ...held.flocks,
        ...held.moulds,
        ...held.lives,
        ...held.trackers,
        ...held.voices,
        ...held.drums,
        ...held.pedals,
        ...held.gates,
        ...held.sketchLinks,
    ]);

export const takes = (end: OpenEnd | undefined, program: string): end is OpenEnd =>
    end !== undefined && end.programs.some(each => each === program);

export const attached = (blueprint: Blueprint, target: Target): Attached | null => {
    const { end } = blueprint;

    if (!takes(end, target.program)) {
        return null;
    }
    const linked = heldLinks(blueprint);
    const own = linked.get(end.store)?.sources ?? {};
    const links = end.params.flatMap((param): (readonly [string, StoreId])[] => {
        const source = own[param];

        return source === undefined || source === null ? [] : [[param, source]];
    });
    const readers = [...linked].flatMap(([id, { sources }]) =>
        Object.values(sources).includes(end.store) ? [id] : [],
    );
    const reached = reachedFrom(new Map([...linked].filter(([id]) => id !== end.store)), [
        ...links.map(([, source]) => source),
        ...readers,
    ]);
    const kept = new Set([...reached].filter(id => id !== end.store));
    const clocks = blueprint.stores.flatMap(({ id, program }) =>
        program === 'timeline' && !kept.has(id) ? [id] : [],
    );
    const windows = blueprint.windows.filter(({ store }) => kept.has(store));
    const ids = new Set(windows.map(({ id }) => id));
    const bounds = boundsOf(windows.map(({ frame }) => frame));
    const only = <V>(entries: readonly (readonly [StoreId, V])[]) =>
        entries.filter(([id]) => kept.has(id));
    const { held } = blueprint;

    return windows.length === 0
        ? null
        : {
              blueprint: {
                  ...blueprint,
                  size: { width: bounds.width, height: bounds.height },
                  windows: windows.map(window => ({
                      ...window,
                      frame: {
                          ...window.frame,
                          x: window.frame.x - bounds.x,
                          y: window.frame.y - bounds.y,
                      },
                  })),
                  stores: blueprint.stores.filter(({ id }) => kept.has(id)),
                  held: {
                      tickets: only(held.tickets),
                      notes: only(held.notes),
                      scripts: only(held.scripts),
                      agendas: only(held.agendas),
                      habits: only(held.habits),
                      clocks: only(held.clocks),
                      bookmarks: only(held.bookmarks),
                      signals: only(held.signals),
                      paintings: only(held.paintings),
                      pens: only(held.pens),
                      scenes: only(held.scenes),
                      particles: only(held.particles),
                      flocks: only(held.flocks),
                      moulds: only(held.moulds),
                      lives: only(held.lives),
                      trackers: only(held.trackers),
                      voices: only(held.voices),
                      drums: only(held.drums),
                      pedals: only(held.pedals),
                      gates: only(held.gates),
                      converters: only(held.converters),
                      boxes: only(held.boxes),
                      sketchLinks: only(held.sketchLinks),
                  },
                  links: blueprint.links.filter(({ a, b }) => ids.has(a) && ids.has(b)),
              },
              bound: new Map([
                  [end.store, target.store],
                  ...clocks.map((clock): [StoreId, StoreId] => [clock, target.clock]),
              ]),
              links,
          };
};

export type Aimed = Target & { readonly id: string; readonly name: string };

export const sameAimed = (a: Aimed | null, b: Aimed | null) =>
    a === b ||
    (a !== null &&
        b !== null &&
        a.id === b.id &&
        a.name === b.name &&
        a.program === b.program &&
        a.store === b.store);

export const attachingOf = (blueprints: readonly Blueprint[], aimed: Aimed | null) =>
    new Map(
        aimed === null
            ? []
            : blueprints.flatMap(blueprint => {
                  const onto = attached(blueprint, aimed);

                  return onto === null
                      ? []
                      : [[blueprint.id, { onto: aimed.name, blueprint: onto.blueprint }] as const];
              }),
    );
