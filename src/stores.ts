import type { Observable } from 'rxjs';
import { distinctUntilChanged, map } from 'rxjs/operators';
import { isProgramId, type ProgramId } from './protocol.ts';

export type StoreId = string;

type Sharing = 'shared' | 'private';

type Holding = {
    // What the store holds: the program's document, or its window settings when it has no document.
    readonly holds: 'document' | 'settings';
    // What a new window binds to: the program's main store, or a fresh one of its own.
    readonly sharing: Sharing;
};

const document: Holding = { holds: 'document', sharing: 'shared' };
const settings: Holding = { holds: 'settings', sharing: 'private' };
const stage: Holding = { holds: 'document', sharing: 'private' };

export const HOLDING: Readonly<Record<ProgramId, Holding | null>> = {
    formula: settings,
    theme: settings,
    appearance: null,
    sketch: settings,
    timeline: document,
    playhead: null,
    signal: document,
    plot: null,
    output: null,
    colourmap: stage,
    kaleido: stage,
    feedback: stage,
    mix: stage,
    blur: stage,
    noise: stage,
    shader: stage,
    filter: stage,
    echo: stage,
    chorus: stage,
    drive: stage,
    crush: stage,
    tremolo: stage,
    pump: stage,
    nand: stage,
    delay: stage,
    switch: stage,
    pattern: stage,
    'schedule-level': stage,
    'sound-level': stage,
    'timer-level': stage,
    'tasks-level': stage,
    'level-level': stage,
    'level-bit': stage,
    'schedule-bit': stage,
    'timer-bit': stage,
    'tasks-bit': stage,
    'sound-bit': stage,
    'clock-level': stage,
    'clock-bit': stage,
    'zones-level': stage,
    'zones-bit': stage,
    'habits-level': stage,
    'habits-bit': stage,
    'picture-level': stage,
    compare: stage,
    lamp: stage,
    'pin-in': stage,
    'pin-out': stage,
    box: stage,
    paint: document,
    pen: document,
    scene: stage,
    particles: stage,
    flock: stage,
    mould: stage,
    life: stage,
    tracker: stage,
    voice: document,
    drums: document,
    mixer: null,
    blueprints: null,
    tasks: null,
    tickets: document,
    note: document,
    focus: document,
    agenda: document,
    progress: null,
    habits: document,
    clocks: document,
    bookmarks: document,
    history: null,
    streams: null,
    state: null,
    terminal: document,
    script: stage,
    storybook: null,
};

export type StoreEntry = {
    readonly id: StoreId;
    readonly program: ProgramId;
    readonly name: string;
    // False only for a store a launch made for one window; it goes when no window uses it.
    readonly kept: boolean;
    readonly copy: StoreId | null;
    // A clock placed from a blueprint: its loop as it was saved, since the clock it was saved from may be gone.
    readonly clock: ClockSeed | null;
};

export type ClockSeed = {
    readonly duration: number;
    readonly looping: boolean;
    readonly ticks?: number;
    readonly day?: boolean;
    readonly playing?: boolean;
};

export const MAIN = 'Main';

// Stores that changed id when their program grew into another: the to-do list's Main is the tickets' Main.
const STORES_RENAMED: Readonly<Record<string, StoreId>> = { todo: 'tickets' };

export const renamedStore = (store: StoreId): StoreId =>
    Object.entries(STORES_RENAMED).find(([old]) => old === store)?.[1] ?? store;

export const settingsKey = (program: ProgramId, store: StoreId, window: string): string =>
    HOLDING[program]?.holds === 'settings' ? store : window;

export const mainStore = (program: ProgramId): StoreEntry => ({
    id: program,
    program,
    name: MAIN,
    kept: true,
    copy: null,
    clock: null,
});

export const ensured = (stores: readonly StoreEntry[], entry: StoreEntry): readonly StoreEntry[] =>
    stores.some(({ id }) => id === entry.id) ? stores : [...stores, entry];

export type Registry = {
    readonly stores: readonly StoreEntry[];
    // Monotone, so a deleted store's id is never handed out again.
    readonly made: number;
};

export type StoreCommand =
    | {
          readonly kind: 'make';
          readonly program: ProgramId;
          readonly name: string | null;
          readonly copy: StoreId | null;
      }
    | { readonly kind: 'rename'; readonly store: StoreId; readonly name: string }
    | { readonly kind: 'remove'; readonly store: StoreId };

const registered = (registry: Registry, store: StoreId): Registry =>
    isProgramId(store) && HOLDING[store] !== null
        ? { ...registry, stores: ensured(registry.stores, mainStore(store)) }
        : registry;

export const reduceRegistry = (
    registry: Registry,
    command: StoreCommand,
    used: ReadonlySet<StoreId>,
    seq?: number,
): Registry => {
    switch (command.kind) {
        case 'make': {
            if (HOLDING[command.program] === null) {
                return registry;
            }

            const made = registry.made + 1;
            const name = command.name?.trim() ?? '';
            const entry: StoreEntry = {
                id: `store-${seq ?? made}`,
                program: command.program,
                name: name === '' ? `Store ${made}` : name,
                kept: true,
                copy: command.copy,
                clock: null,
            };

            return { stores: [...registry.stores, entry], made };
        }
        case 'rename': {
            const name = command.name.trim();
            const known = registered(registry, command.store);

            return name === '' || !known.stores.some(({ id }) => id === command.store)
                ? registry
                : {
                      ...known,
                      stores: known.stores.map(entry =>
                          entry.id === command.store ? { ...entry, name, kept: true } : entry,
                      ),
                  };
        }
        case 'remove':
            return used.has(command.store) ||
                !registry.stores.some(({ id }) => id === command.store)
                ? registry
                : { ...registry, stores: registry.stores.filter(({ id }) => id !== command.store) };
    }
};

export const pruned = (
    stores: readonly StoreEntry[],
    bound: ReadonlySet<StoreId>,
): readonly StoreEntry[] => {
    const kept = stores.filter(store => store.kept || bound.has(store.id));

    return kept.length === stores.length ? stores : kept;
};

export const colourOf = (id: StoreId): string => {
    const hash = [...id].reduce((total, letter) => (total * 31 + letter.charCodeAt(0)) >>> 0, 7);

    return `oklch(0.66 0.13 ${Math.round((hash * 137.508) % 360)})`;
};

export type Stamped<C> = {
    readonly store: StoreId;
    readonly command: C;
};

type Copy = {
    readonly from: StoreId;
    readonly to: StoreId;
};

export type StoreEvent =
    | ({ readonly kind: 'copy' } & Copy)
    | { readonly kind: 'keep'; readonly stores: ReadonlySet<StoreId> };

export const storeEvent = <S>(
    all: ReadonlyMap<StoreId, S>,
    event: StoreEvent,
): ReadonlyMap<StoreId, S> => {
    if (event.kind === 'keep') {
        const kept = new Map([...all].filter(([store]) => event.stores.has(store)));

        return kept.size === all.size ? all : kept;
    }

    const source = all.get(event.from);

    // Only into an empty store: undoing and redoing a split must not overwrite what was done since.
    return source === undefined || all.has(event.to) ? all : new Map(all).set(event.to, source);
};

export const inStore =
    <S>(all$: Observable<ReadonlyMap<StoreId, S>>, empty: S) =>
    (store: StoreId): Observable<S> =>
        all$.pipe(
            map(all => all.get(store) ?? empty),
            distinctUntilChanged(),
        );

// A main store is kept with no window open: it has no entry until one opens, and dropping it lost every document.
export const keptStores = <S>(
    all: ReadonlyMap<StoreId, S>,
    stores: readonly StoreEntry[],
): ReadonlyMap<StoreId, S> =>
    new Map([...all].filter(([id]) => isProgramId(id) || stores.some(store => store.id === id)));

export const withMain = (
    program: ProgramId,
    stores: readonly StoreEntry[],
): readonly StoreEntry[] => {
    const own = stores.filter(store => store.program === program);

    return HOLDING[program]?.holds === 'document' &&
        HOLDING[program]?.sharing === 'shared' &&
        !own.some(({ id }) => id === program)
        ? [mainStore(program), ...own]
        : own;
};
