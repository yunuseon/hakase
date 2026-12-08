import { boundsOf } from './shared/area.ts';
import { parseAgenda } from './model/agenda.ts';
import { parseBookmarks } from './model/bookmarks.ts';
import { parseClocks } from './model/clocks.ts';
import { parseHabits } from './model/habits.ts';
import { parseNotes } from './model/note.ts';
import { parseScript, type Script } from './model/script.ts';
import { parsePen, type Pen } from './model/pen.ts';
import { parseScene, type Scene } from './model/scene.ts';
import { parseParticles, type Particles } from './model/particles.ts';
import { parseTracker, type Tracker } from './model/tracker.ts';
import { parseFlock, type Flock } from './model/flock.ts';
import { parseMould, type Mould } from './model/mould.ts';
import { parseLife, type Life } from './model/life.ts';
import { formulas as registry } from './model/sketch/formulas/registry.ts';
import { parseTickets } from './shared/tickets.ts';
import { parseVoice, type Voice } from './model/voice.ts';
import { parseDrums, type Drums } from './model/drums.ts';
import type { Documents } from './documents.ts';
import { parseStoredPedal, type Pedal } from './pedals.ts';
import { parseGate, type Gate } from './gates.ts';
import { parseConverter, type Converter } from './converters.ts';
import { enveloped } from './envelopes.ts';
import { parseBox, type Box } from './boxes.ts';
import type { Bindings, InputsFor } from './inputs.ts';
import { isCustomId, isFormulaId, type CustomId, type FormulaId, type Library } from './library.ts';
import { isProgramId, type ProgramId } from './protocol.ts';
import { parseSettings, type Settings } from './settings.ts';
import { parsePicture } from './shared/picture.ts';
import { parseSignal, reachedFrom, type Linked, type Signal } from './shared/signal.ts';
import {
    isSketchParam,
    linkedSketch,
    parseSketchLink,
    SKETCH_PARAMS,
    unlinkedSketch,
    type SketchLink,
} from './model/sketch/links.ts';
import {
    ensured,
    HOLDING,
    MAIN,
    mainStore,
    renamedStore,
    settingsKey,
    type ClockSeed,
    type StoreEntry,
    type StoreId,
} from './stores.ts';
import type { Size } from './layout/frame.ts';
import type { Rect } from './shared/camera.ts';
import {
    boxOf,
    formerStoreFollows,
    linkFrom,
    ownsInputs,
    processFrom,
    storeFrom,
    type Draft,
    type Link,
} from './workspace.ts';

type HeldKind =
    | 'tickets'
    | 'notes'
    | 'scripts'
    | 'agendas'
    | 'habits'
    | 'clocks'
    | 'bookmarks'
    | 'signals'
    | 'paintings'
    | 'pens'
    | 'scenes'
    | 'particles'
    | 'flocks'
    | 'moulds'
    | 'lives'
    | 'trackers'
    | 'voices'
    | 'drums'
    | 'pedals'
    | 'gates'
    | 'converters'
    | 'boxes'
    | 'sketchLinks';

type Entries<M> =
    M extends ReadonlyMap<StoreId, infer V> ? readonly (readonly [StoreId, V])[] : never;

type Held = { readonly [K in HeldKind]: Entries<Documents[K]> };

export type BlueprintWindow = Draft & { readonly settings: Settings | null };

type BlueprintFormula = {
    readonly id: FormulaId;
    readonly label: string;
    readonly source: string;
};

export type Captured = {
    readonly name: string;
    readonly size: Size;
    readonly windows: readonly BlueprintWindow[];
    readonly stores: readonly StoreEntry[];
    readonly held: Held;
    readonly formulas: readonly BlueprintFormula[];
    readonly links: readonly Link[];
};

export type OpenEnd = {
    readonly store: StoreId;
    readonly programs: readonly ProgramId[];
    readonly params: readonly string[];
};

export type Blueprint = Captured & { readonly id: string; readonly end?: OpenEnd };

export type Blueprints = { readonly items: readonly Blueprint[] };

export const emptyBlueprints: Blueprints = { items: [] };

export type BlueprintCommand =
    | { readonly kind: 'add'; readonly blueprint: Captured }
    | { readonly kind: 'rename'; readonly id: string; readonly name: string }
    | { readonly kind: 'remove'; readonly id: string };

const named = (name: string) => name.trim() || 'Untitled';

export const reduceBlueprints = (
    blueprints: Blueprints,
    command: BlueprintCommand,
    { seq }: { readonly seq: number },
): Blueprints => {
    switch (command.kind) {
        case 'add':
            return {
                items: [...blueprints.items, { ...command.blueprint, id: `blueprint-${seq}` }],
            };
        case 'rename': {
            const name = named(command.name);

            return blueprints.items.some(({ id, name: was }) => id === command.id && was !== name)
                ? {
                      items: blueprints.items.map(blueprint =>
                          blueprint.id === command.id ? { ...blueprint, name } : blueprint,
                      ),
                  }
                : blueprints;
        }
        case 'remove':
            return blueprints.items.some(({ id }) => id === command.id)
                ? { items: blueprints.items.filter(({ id }) => id !== command.id) }
                : blueprints;
    }
};

const linkedOf = ({
    signals,
    scripts,
    pens,
    scenes,
    particles,
    flocks,
    moulds,
    lives,
    trackers,
    voices,
    drums,
    pedals,
    gates,
    converters,
    boxes,
    sketchLinks,
}: Documents) =>
    new Map<StoreId, Linked>([
        ...converters,
        ...boxes,
        ...signals,
        ...scripts,
        ...pens,
        ...scenes,
        ...particles,
        ...flocks,
        ...moulds,
        ...lives,
        ...trackers,
        ...voices,
        ...drums,
        ...pedals,
        ...gates,
        ...sketchLinks,
    ]);

const picked = <V>(map: ReadonlyMap<StoreId, V>, stores: ReadonlySet<StoreId>) =>
    [...map].filter(([id]) => stores.has(id));

const formulaOf = (settings: Settings | null) =>
    settings?.kind === 'sketch' || settings?.kind === 'formula' ? [settings.formula] : [];

// A clock is carried only with a timeline window to play it; a window on any other clock is placed on the main one.
export const blueprintOf = (
    documents: Documents,
    playback: ReadonlyMap<StoreId, ClockSeed>,
    selected: readonly string[],
    name = 'Selection',
): Captured | null => {
    const { workspace, registry: kept } = documents;
    const inside = workspace.processes.filter(p => selected.includes(p.id));
    const bounds = boundsOf(inside.map(boxOf));

    if (inside.length === 0) {
        return null;
    }

    const played = new Set(inside.filter(p => p.program === 'timeline').map(p => p.store));
    const followsOf = ({ follows }: { readonly follows: Bindings }): Bindings =>
        Object.fromEntries(
            Object.entries(follows).map(([name, binding]) => [
                name,
                binding.kind === 'playback' && !played.has(binding.store)
                    ? { ...binding, store: 'timeline' }
                    : binding,
            ]),
        );
    const windows = inside.map((process): BlueprintWindow => ({
        id: process.id,
        program: process.program,
        store: process.store,
        follows: followsOf(process),
        frame: {
            ...process.frame,
            x: process.frame.x - bounds.x,
            y: process.frame.y - bounds.y,
        },
        measured: process.measured,
        settings:
            documents.settings.get(settingsKey(process.program, process.store, process.id)) ?? null,
    }));
    const bound = new Set(
        windows.flatMap(({ store, follows }) => [
            store,
            ...Object.values(follows).flatMap(binding =>
                binding.kind === 'playback' && !played.has(binding.store) ? [] : [binding.store],
            ),
        ]),
    );
    const stores = new Set(reachedFrom(linkedOf(documents), bound));
    const entries = [...stores].flatMap((id): StoreEntry[] => {
        const entry = kept.stores.find(store => store.id === id);
        // A main store has no registry entry until a window opens on it; its id is its program's.
        const program = entry?.program ?? (isProgramId(id) ? id : undefined);
        const saved = program === 'timeline' ? playback.get(id) : undefined;
        const clock =
            saved === undefined
                ? null
                : {
                      duration: saved.duration,
                      looping: saved.looping,
                      ...(saved.ticks === undefined ? {} : { ticks: saved.ticks }),
                      ...(saved.day ? { day: true } : {}),
                  };

        return program === undefined
            ? []
            : [{ id, program, name: entry?.name ?? MAIN, kept: true, copy: null, clock }];
    });
    const formulas = [...new Set(windows.flatMap(({ settings }) => formulaOf(settings)))].flatMap(
        (id): BlueprintFormula[] => {
            if (isCustomId(id)) {
                const item = documents.library.items.find(candidate => candidate.id === id);

                return item === undefined ? [] : [{ id, label: item.label, source: item.source }];
            }

            const edited = documents.formulas.get(id);

            return edited === undefined
                ? []
                : [{ id, label: registry[id].label, source: edited.value }];
        },
    );
    const ids = new Set(windows.map(({ id }) => id));

    return {
        name,
        size: { width: bounds.width, height: bounds.height },
        windows,
        stores: entries,
        held: {
            tickets: picked(documents.tickets, stores),
            notes: picked(documents.notes, stores),
            scripts: picked(documents.scripts, stores),
            agendas: picked(documents.agendas, stores),
            habits: picked(documents.habits, stores),
            clocks: picked(documents.clocks, stores),
            bookmarks: picked(documents.bookmarks, stores),
            signals: picked(documents.signals, stores),
            paintings: picked(documents.paintings, stores),
            pens: picked(documents.pens, stores),
            scenes: picked(documents.scenes, stores),
            particles: picked(documents.particles, stores),
            flocks: picked(documents.flocks, stores),
            moulds: picked(documents.moulds, stores),
            lives: picked(documents.lives, stores),
            trackers: picked(documents.trackers, stores),
            voices: picked(documents.voices, stores),
            drums: picked(documents.drums, stores),
            pedals: picked(documents.pedals, stores),
            gates: picked(documents.gates, stores),
            converters: picked(documents.converters, stores),
            boxes: picked(documents.boxes, stores),
            sketchLinks: picked(documents.sketchLinks, stores),
        },
        formulas,
        links: workspace.links.filter(({ a, b }) => ids.has(a) && ids.has(b)),
    };
};

const formulaIdsIn = (library: Library, formulas: readonly BlueprintFormula[]) =>
    formulas.reduce(
        ({ ids, items, made }, formula) => {
            const same = items.find(({ source }) => source === formula.source);
            const id: CustomId = same?.id ?? `custom-${made + 1}`;

            return {
                ids: new Map(ids).set(formula.id, id),
                items:
                    same === undefined
                        ? [...items, { id, label: formula.label, source: formula.source }]
                        : items,
                made: same === undefined ? made + 1 : made,
            };
        },
        {
            ids: new Map<FormulaId, CustomId>(),
            items: library.items,
            made: library.made,
        },
    );

export const placedStores = (
    { stores }: Pick<Blueprint, 'stores'>,
    seq: number,
    bound: ReadonlyMap<StoreId, StoreId> = new Map(),
) => {
    const storeIds = new Map(stores.map(({ id }, index) => [id, `store-${seq}-${index + 1}`]));

    return (id: StoreId): StoreId => bound.get(id) ?? storeIds.get(id) ?? id;
};

export const placed = (
    documents: Documents,
    blueprint: Blueprint,
    view: Rect,
    seq: number,
    inputsFor: InputsFor,
    bound: ReadonlyMap<StoreId, StoreId> = new Map(),
): Documents => {
    const { workspace, registry: kept } = documents;
    const windowIds = new Map(
        blueprint.windows.map(({ id, program }, index) => [id, `${program}-${seq}-${index + 1}`]),
    );
    const storeOf = placedStores(blueprint, seq, bound);
    const sourceOf = (id: StoreId | null) => (id === null ? null : storeOf(id));
    const x = Math.round(view.x + (view.width - blueprint.size.width) / 2);
    const y = Math.round(view.y + (view.height - blueprint.size.height) / 2);
    const processes = blueprint.windows
        .map((window): Draft => ({
            id: windowIds.get(window.id) ?? window.id,
            program: window.program,
            store: storeOf(window.store),
            follows: Object.fromEntries(
                Object.entries(window.follows).map(([name, binding]) => [
                    name,
                    { ...binding, store: storeOf(binding.store) },
                ]),
            ),
            frame: { ...window.frame, x: x + window.frame.x, y: y + window.frame.y },
            measured: window.measured,
        }))
        .filter(ownsInputs(inputsFor));
    const formulas = formulaIdsIn(documents.library, blueprint.formulas);
    const settled = (settings: Settings): Settings =>
        settings.kind === 'sketch' || settings.kind === 'formula'
            ? { ...settings, formula: formulas.ids.get(settings.formula) ?? settings.formula }
            : settings.kind === 'output'
              ? {
                    ...settings,
                    pins: settings.pins.map(pin => ({ ...pin, store: storeOf(pin.store) })),
                }
              : settings;
    const settings = blueprint.windows.flatMap(({ id, program, store, settings: saved }) =>
        saved === null
            ? []
            : [
                  [
                      settingsKey(program, storeOf(store), windowIds.get(id) ?? id),
                      settled(saved),
                  ] as const,
              ],
    );
    const into = <V>(
        map: ReadonlyMap<StoreId, V>,
        entries: readonly (readonly [StoreId, V])[],
        relink: (value: V) => V = value => value,
    ): ReadonlyMap<StoreId, V> =>
        entries.length === 0
            ? map
            : new Map([
                  ...map,
                  ...entries.map(([id, value]): [StoreId, V] => [storeOf(id), relink(value)]),
              ]);
    const { held } = blueprint;
    // A piece with a stage arrives playing: what it is for is seen and heard at once.
    const staged = blueprint.windows.some(({ program }) => program === 'output');

    return {
        ...documents,
        workspace: {
            ...workspace,
            launched: workspace.launched + processes.length,
            processes: [...workspace.processes, ...processes],
            links: [
                ...workspace.links,
                ...blueprint.links.flatMap(({ a, b }) => {
                    const from = windowIds.get(a);
                    const to = windowIds.get(b);

                    return from === undefined || to === undefined ? [] : [{ a: from, b: to }];
                }),
            ],
        },
        registry: {
            ...kept,
            // A window on its program's main store registers it, as a launch would, or it shows no chip.
            stores: processes
                .filter(({ program, store }) => store === program)
                .reduce<readonly StoreEntry[]>(
                    (all, { program }) => ensured(all, mainStore(program)),
                    [
                        ...kept.stores,
                        ...blueprint.stores.map((entry): StoreEntry => ({
                            ...entry,
                            id: storeOf(entry.id),
                            // A copy is not its program's main store, so it should not answer to the name.
                            name: entry.name === MAIN ? blueprint.name : entry.name,
                            // Stores hidden in a component have no window to keep them, so a stage's own flag is kept.
                            kept: entry.kept || HOLDING[entry.program]?.sharing !== 'private',
                            clock:
                                entry.clock !== null && staged
                                    ? { ...entry.clock, playing: true }
                                    : entry.clock,
                        })),
                    ],
                ),
        },
        settings: new Map([...documents.settings, ...settings]),
        library:
            formulas.items === documents.library.items
                ? documents.library
                : { items: formulas.items, made: formulas.made },
        tickets: into(documents.tickets, held.tickets),
        notes: into(documents.notes, held.notes),
        scripts: into(documents.scripts, held.scripts, (script): Script => ({
            ...script,
            sources: {
                a: sourceOf(script.sources.a),
                b: sourceOf(script.sources.b),
                c: sourceOf(script.sources.c),
                d: sourceOf(script.sources.d),
            },
        })),
        agendas: into(documents.agendas, held.agendas),
        habits: into(documents.habits, held.habits),
        clocks: into(documents.clocks, held.clocks),
        bookmarks: into(documents.bookmarks, held.bookmarks),
        signals: into(documents.signals, held.signals, (signal): Signal => ({
            ...signal,
            sources: {
                phase: sourceOf(signal.sources.phase),
                offset: sourceOf(signal.sources.offset),
                depth: sourceOf(signal.sources.depth),
                time: sourceOf(signal.sources.time),
            },
        })),
        paintings: into(documents.paintings, held.paintings),
        pens: into(documents.pens, held.pens, (pen): Pen => ({
            ...pen,
            sources: {
                x: sourceOf(pen.sources.x),
                y: sourceOf(pen.sources.y),
                size: sourceOf(pen.sources.size),
                ink: sourceOf(pen.sources.ink),
            },
        })),
        scenes: into(documents.scenes, held.scenes, (scene): Scene => ({
            ...scene,
            sources: {
                k1: sourceOf(scene.sources.k1),
                k2: sourceOf(scene.sources.k2),
                k3: sourceOf(scene.sources.k3),
                k4: sourceOf(scene.sources.k4),
            },
        })),
        particles: into(documents.particles, held.particles, (particles): Particles => ({
            ...particles,
            sources: {
                in: sourceOf(particles.sources.in),
                force: sourceOf(particles.sources.force),
                life: sourceOf(particles.sources.life),
                size: sourceOf(particles.sources.size),
                fall: sourceOf(particles.sources.fall),
                scale: sourceOf(particles.sources.scale),
                turns: sourceOf(particles.sources.turns),
                spread: sourceOf(particles.sources.spread),
                spray: sourceOf(particles.sources.spray),
                shake: sourceOf(particles.sources.shake),
                opacity: sourceOf(particles.sources.opacity),
                streak: sourceOf(particles.sources.streak),
                m: sourceOf(particles.sources.m),
                n: sourceOf(particles.sources.n),
                burst: sourceOf(particles.sources.burst),
            },
        })),
        flocks: into(documents.flocks, held.flocks, (flock): Flock => ({
            ...flock,
            sources: {
                in: sourceOf(flock.sources.in),
                separation: sourceOf(flock.sources.separation),
                alignment: sourceOf(flock.sources.alignment),
                cohesion: sourceOf(flock.sources.cohesion),
                speed: sourceOf(flock.sources.speed),
                pull: sourceOf(flock.sources.pull),
                turn: sourceOf(flock.sources.turn),
                wander: sourceOf(flock.sources.wander),
                radius: sourceOf(flock.sources.radius),
                size: sourceOf(flock.sources.size),
                opacity: sourceOf(flock.sources.opacity),
                streak: sourceOf(flock.sources.streak),
            },
        })),
        trackers: into(documents.trackers, held.trackers, (tracker): Tracker => ({
            ...tracker,
            sources: {
                a: sourceOf(tracker.sources.a),
                b: sourceOf(tracker.sources.b),
                c: sourceOf(tracker.sources.c),
                d: sourceOf(tracker.sources.d),
            },
        })),
        moulds: into(documents.moulds, held.moulds, (mould): Mould => ({
            ...mould,
            sources: {
                in: sourceOf(mould.sources.in),
                angle: sourceOf(mould.sources.angle),
                reach: sourceOf(mould.sources.reach),
                turn: sourceOf(mould.sources.turn),
                speed: sourceOf(mould.sources.speed),
                deposit: sourceOf(mould.sources.deposit),
                decay: sourceOf(mould.sources.decay),
                spread: sourceOf(mould.sources.spread),
                wander: sourceOf(mould.sources.wander),
                pull: sourceOf(mould.sources.pull),
                exposure: sourceOf(mould.sources.exposure),
            },
        })),
        lives: into(documents.lives, held.lives, (life): Life => ({
            ...life,
            sources: {
                in: sourceOf(life.sources.in),
                drop: sourceOf(life.sources.drop),
                density: sourceOf(life.sources.density),
                feed: sourceOf(life.sources.feed),
                threshold: sourceOf(life.sources.threshold),
                starve: sourceOf(life.sources.starve),
                splash: sourceOf(life.sources.splash),
                glow: sourceOf(life.sources.glow),
                trail: sourceOf(life.sources.trail),
            },
        })),
        voices: into(documents.voices, held.voices, (voice): Voice => ({
            ...voice,
            sources: {
                pitch: sourceOf(voice.sources.pitch),
                volume: sourceOf(voice.sources.volume),
                filter: sourceOf(voice.sources.filter),
                pan: sourceOf(voice.sources.pan),
                timbre: sourceOf(voice.sources.timbre),
            },
        })),
        drums: into(documents.drums, held.drums, (drums): Drums => ({
            ...drums,
            sources: { volume: sourceOf(drums.sources.volume) },
        })),
        gates: into(documents.gates, held.gates, gate => ({
            ...gate,
            sources: Object.fromEntries(
                Object.entries(gate.sources).map(([param, source]) => [param, sourceOf(source)]),
            ),
        })),
        converters: into(documents.converters, held.converters, converter => ({
            ...converter,
            sources: {
                in: sourceOf(converter.sources.in),
                time: sourceOf(converter.sources.time),
            },
        })),
        boxes: into(documents.boxes, held.boxes, (box): Box => ({
            ...box,
            inner: box.inner.map(window => ({
                ...window,
                store: storeOf(window.store),
                follows: Object.fromEntries(
                    Object.entries(window.follows).map(([name, binding]) => [
                        name,
                        { ...binding, store: storeOf(binding.store) },
                    ]),
                ),
            })),
            inputs: box.inputs.map(storeOf),
            outputs: box.outputs.map(storeOf),
            sources: Object.fromEntries(
                Object.entries(box.sources).map(([inner, source]) => [
                    storeOf(inner),
                    sourceOf(source),
                ]),
            ),
        })),
        pedals: into(documents.pedals, held.pedals, pedal => ({
            ...pedal,
            sources: Object.fromEntries(
                Object.entries(pedal.sources).map(([param, source]) => [param, sourceOf(source)]),
            ),
        })),
        sketchLinks: into(documents.sketchLinks, held.sketchLinks, link =>
            SKETCH_PARAMS.reduce(
                (relinked, param) => linkedSketch(relinked, param, sourceOf(link.sources[param])),
                link,
            ),
        ),
    };
};

const field = (value: object, key: string): unknown =>
    Object.entries(value).find(([name]) => name === key)?.[1];

const entriesOf = <V>(value: unknown, parse: (stored: unknown) => V) =>
    Array.isArray(value)
        ? value.flatMap((entry: unknown): (readonly [StoreId, V])[] =>
              Array.isArray(entry) && typeof entry[0] === 'string'
                  ? [[entry[0], parse(entry[1])]]
                  : [],
          )
        : [];

const finite = (value: unknown) =>
    typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null;

const formerLinks = (
    saved: readonly (readonly [StoreId, SketchLink])[],
    former: readonly (readonly [StoreId, string, StoreId])[],
): readonly (readonly [StoreId, SketchLink])[] => [
    ...former
        .reduce((all, [store, param, source]) => {
            const link = all.get(store) ?? unlinkedSketch;

            return saved.some(([id]) => id === store) || !isSketchParam(param)
                ? all
                : new Map(all).set(store, linkedSketch(link, param, source));
        }, new Map<StoreId, SketchLink>())
        .entries(),
    ...saved,
];

const blueprintFrom = (value: unknown, inputsFor: InputsFor): Blueprint[] => {
    if (typeof value !== 'object' || value === null) {
        return [];
    }

    const id = field(value, 'id');
    const name = field(value, 'name');
    const size = field(value, 'size');
    const width = typeof size === 'object' && size !== null ? finite(field(size, 'width')) : null;
    const height = typeof size === 'object' && size !== null ? finite(field(size, 'height')) : null;
    const windows = field(value, 'windows');
    const stores = field(value, 'stores');
    const held = field(value, 'held');
    const formulas = field(value, 'formulas');
    const links = field(value, 'links');
    const heldOf = (kind: HeldKind | 'todos' | 'boards') =>
        typeof held === 'object' && held !== null ? field(held, kind) : undefined;

    if (typeof id !== 'string' || typeof name !== 'string' || width === null || height === null) {
        return [];
    }

    return [
        {
            id,
            name,
            size: { width, height },
            windows: Array.isArray(windows)
                ? windows.flatMap((stored: unknown): BlueprintWindow[] => {
                      const draft = processFrom(stored, inputsFor);
                      const settings =
                          typeof stored === 'object' && stored !== null
                              ? (parseSettings(field(stored, 'settings')) ??
                                (field(stored, 'program') === 'board'
                                    ? { kind: 'tickets' as const, view: 'board' as const }
                                    : null))
                              : null;

                      return draft === null ? [] : [{ ...draft, settings }];
                  })
                : [],
            stores: Array.isArray(stores) ? stores.flatMap(storeFrom) : [],
            held: {
                // Saved before tickets, to-do lists and boards are both read as ticket lists.
                tickets: [
                    ...entriesOf(heldOf('tickets'), parseTickets),
                    ...entriesOf(heldOf('todos'), parseTickets),
                    ...entriesOf(heldOf('boards'), parseTickets),
                ].map(([id, tickets]) => [renamedStore(id), tickets] as const),
                notes: entriesOf(heldOf('notes'), parseNotes),
                scripts: entriesOf(heldOf('scripts'), parseScript),
                agendas: entriesOf(heldOf('agendas'), parseAgenda),
                habits: entriesOf(heldOf('habits'), parseHabits),
                clocks: entriesOf(heldOf('clocks'), parseClocks),
                bookmarks: entriesOf(heldOf('bookmarks'), stored => parseBookmarks(stored)),
                signals: entriesOf(heldOf('signals'), parseSignal),
                paintings: entriesOf(heldOf('paintings'), parsePicture),
                pens: entriesOf(heldOf('pens'), parsePen),
                scenes: entriesOf(heldOf('scenes'), parseScene),
                particles: entriesOf(heldOf('particles'), parseParticles),
                flocks: entriesOf(heldOf('flocks'), parseFlock),
                moulds: entriesOf(heldOf('moulds'), parseMould),
                lives: entriesOf(heldOf('lives'), parseLife),
                trackers: entriesOf(heldOf('trackers'), parseTracker),
                voices: entriesOf(heldOf('voices'), parseVoice),
                drums: entriesOf(heldOf('drums'), parseDrums),
                gates: entriesOf(heldOf('gates'), parseGate).flatMap(
                    ([id, gate]): (readonly [StoreId, Gate])[] =>
                        gate === null ? [] : [[id, gate]],
                ),
                converters: entriesOf(heldOf('converters'), parseConverter).flatMap(
                    ([id, converter]): (readonly [StoreId, Converter])[] =>
                        converter === null ? [] : [[id, converter]],
                ),
                boxes: entriesOf(heldOf('boxes'), stored => parseBox(stored, inputsFor)).flatMap(
                    ([id, box]): (readonly [StoreId, Box])[] => (box === null ? [] : [[id, box]]),
                ),
                pedals: entriesOf(heldOf('pedals'), parseStoredPedal).flatMap(
                    ([id, pedal]): (readonly [StoreId, Pedal])[] =>
                        pedal === null ? [] : [[id, pedal]],
                ),
                sketchLinks: formerLinks(
                    entriesOf(heldOf('sketchLinks'), parseSketchLink),
                    Array.isArray(windows)
                        ? windows.flatMap((stored: unknown) =>
                              formerStoreFollows(stored, inputsFor),
                          )
                        : [],
                ),
            },
            formulas: Array.isArray(formulas)
                ? formulas.flatMap((stored: unknown): BlueprintFormula[] => {
                      if (typeof stored !== 'object' || stored === null) {
                          return [];
                      }

                      const formula = field(stored, 'id');
                      const label = field(stored, 'label');
                      const source = field(stored, 'source');

                      return typeof formula === 'string' &&
                          isFormulaId(formula) &&
                          typeof label === 'string' &&
                          typeof source === 'string'
                          ? [{ id: formula, label, source }]
                          : [];
                  })
                : [],
            links: Array.isArray(links) ? links.flatMap(linkFrom) : [],
        },
    ];
};

export const parseBlueprints = (value: unknown, inputsFor: InputsFor): Blueprints => {
    const items = typeof value === 'object' && value !== null ? field(value, 'items') : undefined;

    return Array.isArray(items)
        ? {
              items: items.flatMap((item: unknown) =>
                  blueprintFrom(item, inputsFor).map(withEnvelopes),
              ),
          }
        : emptyBlueprints;
};

const withEnvelopes = (blueprint: Blueprint): Blueprint => {
    const { held } = blueprint;
    const wired = enveloped({
        stores: blueprint.stores,
        sketchLinks: new Map(held.sketchLinks),
        pedals: new Map(held.pedals),
        gates: new Map(held.gates),
        converters: new Map(held.converters),
    });

    return wired.stores === blueprint.stores
        ? blueprint
        : {
              ...blueprint,
              stores: wired.stores,
              held: {
                  ...held,
                  sketchLinks: [...wired.sketchLinks],
                  pedals: [...wired.pedals],
                  gates: [...wired.gates],
                  converters: [...wired.converters],
              },
          };
};
