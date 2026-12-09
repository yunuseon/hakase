import { SHADER_EXAMPLES } from './shader-examples.ts';
import type { Appearance } from './appearance.ts';
import type { AppearanceName } from './appearances.ts';
import type { Aspect } from './model/sketch/export.ts';
import type { StateCommand, WireStyle } from './shared/connections.ts';
import { reduceAgenda, type Agenda, type AgendaCommand } from './model/agenda.ts';
import {
    defaultBookmarks,
    reduceBookmarks,
    type BookmarkCommand,
    type Bookmarks,
} from './model/bookmarks.ts';
import { defaultClocks, reduceClocks, type ClockCommand, type Clocks } from './model/clocks.ts';
import { emptyHabits, reduceHabits, type HabitCommand, type Habits } from './model/habits.ts';
import {
    emptySession,
    reduceSession,
    type Session,
    type SessionCommand,
} from './model/terminal.ts';
import {
    emptyScript,
    isScriptInput,
    reduceScript,
    type Script,
    type ScriptCommand,
} from './model/script.ts';
import { emptyNotes, reduceNotes, type NoteCommand, type Notes } from './model/note.ts';
import type { Theme } from './model/sketch/theme.ts';
import { reducePicture, type PaintCommand } from './model/paint.ts';
import { defaultPicture, type Picture } from './shared/picture.ts';
import { defaultPen, isPenParam, reducePen, type Pen, type PenCommand } from './model/pen.ts';
import {
    defaultScene,
    isSceneKnob,
    reduceScene,
    type Scene,
    type SceneCommand,
} from './model/scene.ts';
import { reduceRoom, type Room, type RoomField } from './model/room.ts';
import {
    defaultParticles,
    isParticleSource,
    reduceParticles,
    type Particles,
    type ParticlesCommand,
} from './model/particles.ts';
import {
    defaultFlock,
    isFlockSource,
    reduceFlock,
    type Flock,
    type FlockCommand,
} from './model/flock.ts';
import {
    defaultTracker,
    isTrackerSource,
    reduceTracker,
    type Tracker,
    type TrackerCommand,
} from './model/tracker.ts';
import {
    defaultMould,
    isMouldSource,
    reduceMould,
    type Mould,
    type MouldCommand,
} from './model/mould.ts';
import {
    defaultLife,
    isLifeSource,
    reduceLife,
    type Life,
    type LifeCommand,
} from './model/life.ts';
import { defaultDrums, reduceDrums, type Drums, type DrumsCommand } from './model/drums.ts';
import type { FocusLink } from './model/focus.ts';
import { defaultPedal, isPedalKind, reducePedal, type Pedal, type PedalCommand } from './pedals.ts';
import { shaderOf } from './pedal-code.ts';
import type { Size } from './layout/frame.ts';
import {
    GATE_DEFAULTS,
    GATES,
    isGateKind,
    loopEdges,
    readsTickBefore,
    reduceGate,
    type Gate,
    type GateCommand,
} from './gates.ts';
import {
    CONVERTER_DEFAULTS,
    CONVERTERS,
    UNSHAPED,
    isConverterKind,
    isConverterParam,
    reduceConverter,
    type Converter,
    type ConverterCommand,
} from './converters.ts';
import { boxed, EMPTY_BOX, reduceBox, unboxed, type Box, type BoxCommand } from './boxes.ts';
import {
    isSketchParam,
    isUnlinked,
    linkedSketch,
    unlinkedSketch,
    type SketchLink,
    type SketchParam,
} from './model/sketch/links.ts';
import {
    defaultVoice,
    isVoiceSource,
    reduceVoice,
    type Voice,
    type VoiceCommand,
} from './model/voice.ts';
import { isProgramId, type ProgramId } from './protocol.ts';
import {
    placed,
    placedStores,
    reduceBlueprints,
    type BlueprintCommand,
    type Blueprints,
    type Captured,
} from './blueprints.ts';
import { blueprintIn } from './starters.ts';
import type { Rect } from './shared/camera.ts';
import type { ThemeName } from './model/sketch/themes/registry.ts';
import {
    defaultTickets,
    reduceTickets,
    type TicketCommand,
    type Tickets,
} from './shared/tickets.ts';
import { emptyAgenda } from './model/agenda.ts';
import {
    playbackBinding,
    storeInputOf,
    type Bindings,
    type Follow,
    type InputsFor,
} from './inputs.ts';
import { attached } from './attach.ts';
import { reduceLibrary, type FormulaId, type Library, type LibraryCommand } from './library.ts';
import type { ProcessId, Written } from './protocol.ts';
import { asOutput, viewOnly, type Settings } from './settings.ts';
import { pinned, unpinned, type Pin } from './model/stage.ts';
import {
    closesLoop,
    defaultSignal,
    isSourceParam,
    reachedFrom,
    reduceSignal,
    type Linked,
    type Signal,
    type SignalCommand,
} from './shared/signal.ts';
import {
    reduceRegistry,
    settingsKey,
    storeEvent,
    type Registry,
    type StoreCommand,
    type StoreEntry,
    type StoreEvent,
    type StoreId,
} from './stores.ts';
import {
    logged,
    redone,
    takenBack,
    travelled,
    undone,
    type Kit,
    type StepKind,
    type Timeline,
} from './timeline.ts';
import {
    keepingView,
    labelOf as workspaceLabel,
    reduceWorkspace,
    settledAction,
    stepOf as workspaceStep,
    joined,
    parted,
    usedStores,
    type Layout,
    type Workspace,
    type WorkspaceAction,
} from './workspace.ts';

export type Documents = {
    readonly workspace: Layout;
    readonly registry: Registry;
    readonly settings: ReadonlyMap<string, Settings>;
    readonly tickets: ReadonlyMap<StoreId, Tickets>;
    readonly notes: ReadonlyMap<StoreId, Notes>;
    readonly agendas: ReadonlyMap<StoreId, Agenda>;
    readonly habits: ReadonlyMap<StoreId, Habits>;
    readonly terminals: ReadonlyMap<StoreId, Session>;
    readonly scripts: ReadonlyMap<StoreId, Script>;
    readonly clocks: ReadonlyMap<StoreId, Clocks>;
    readonly bookmarks: ReadonlyMap<StoreId, Bookmarks>;
    readonly signals: ReadonlyMap<StoreId, Signal>;
    readonly paintings: ReadonlyMap<StoreId, Picture>;
    readonly pens: ReadonlyMap<StoreId, Pen>;
    readonly scenes: ReadonlyMap<StoreId, Scene>;
    readonly particles: ReadonlyMap<StoreId, Particles>;
    readonly flocks: ReadonlyMap<StoreId, Flock>;
    readonly moulds: ReadonlyMap<StoreId, Mould>;
    readonly lives: ReadonlyMap<StoreId, Life>;
    readonly trackers: ReadonlyMap<StoreId, Tracker>;
    readonly voices: ReadonlyMap<StoreId, Voice>;
    readonly drums: ReadonlyMap<StoreId, Drums>;
    readonly pedals: ReadonlyMap<StoreId, Pedal>;
    readonly gates: ReadonlyMap<StoreId, Gate>;
    readonly converters: ReadonlyMap<StoreId, Converter>;
    readonly boxes: ReadonlyMap<StoreId, Box>;
    readonly focusLinks: ReadonlyMap<StoreId, FocusLink>;
    readonly sketchLinks: ReadonlyMap<StoreId, SketchLink>;
    readonly library: Library;
    readonly blueprints: Blueprints;
    readonly formulas: ReadonlyMap<FormulaId, Written<string>>;
    readonly themes: ReadonlyMap<ThemeName, Written<Theme>>;
    readonly looks: ReadonlyMap<AppearanceName, Written<Appearance>>;
    readonly look: AppearanceName;
    readonly aspect: Aspect;
    readonly wires: WireStyle;
    readonly room: Room;
};

type StoreCommands = {
    readonly tickets: TicketCommand;
    readonly notes: NoteCommand;
    readonly agendas: AgendaCommand;
    readonly habits: HabitCommand;
    readonly terminals: SessionCommand;
    readonly scripts: ScriptCommand;
    readonly clocks: ClockCommand;
    readonly bookmarks: BookmarkCommand;
    readonly signals: SignalCommand;
    readonly paintings: PaintCommand;
    readonly pens: PenCommand;
    readonly scenes: SceneCommand;
    readonly particles: ParticlesCommand;
    readonly flocks: FlockCommand;
    readonly moulds: MouldCommand;
    readonly lives: LifeCommand;
    readonly trackers: TrackerCommand;
    readonly voices: VoiceCommand;
    readonly drums: DrumsCommand;
    readonly pedals: PedalCommand;
    readonly gates: GateCommand;
    readonly converters: ConverterCommand;
    readonly boxes: BoxCommand;
};

type StoreDocument = keyof StoreCommands;

export type DocumentAction =
    | { readonly kind: 'workspace'; readonly action: WorkspaceAction }
    | { readonly kind: 'prune' }
    | { readonly kind: 'stores'; readonly command: StoreCommand }
    | { readonly kind: 'settings'; readonly key: string; readonly settings: Settings }
    | {
          [K in StoreDocument]: {
              readonly kind: K;
              readonly store: StoreId;
              readonly command: StoreCommands[K];
          };
      }[StoreDocument]
    | { readonly kind: 'box'; readonly ids: readonly ProcessId[] }
    | { readonly kind: 'unbox'; readonly id: ProcessId }
    | { readonly kind: 'as-shader'; readonly id: ProcessId; readonly minimum: Size }
    | { readonly kind: 'open-output'; readonly id: ProcessId; readonly size: Size }
    | { readonly kind: 'macro'; readonly stage: ProcessId }
    | {
          readonly kind: 'pin';
          readonly stage: ProcessId;
          readonly pin: Pin;
          readonly on: boolean;
      }
    | {
          readonly kind: 'shared-script';
          readonly launch: Extract<WorkspaceAction, { readonly kind: 'launch' }>;
          readonly script: Pick<Script, 'text' | 'mode'>;
      }
    | { readonly kind: 'library'; readonly command: LibraryCommand }
    | { readonly kind: 'blueprints'; readonly command: BlueprintCommand }
    | {
          readonly kind: 'place';
          readonly blueprint: string;
          readonly view: Rect;
          readonly onto?: ProcessId;
      }
    | {
          readonly kind: 'paste';
          readonly blueprint: Captured;
          readonly view: Rect;
      }
    | {
          readonly kind: 'link';
          readonly store: StoreId;
          readonly param: string;
          readonly source: string | null;
      }
    | {
          readonly kind: 'formula';
          readonly formula: FormulaId;
          readonly text: string;
          readonly from: ProcessId;
      }
    | {
          readonly kind: 'theme';
          readonly theme: ThemeName;
          readonly value: Theme;
          readonly from: ProcessId;
      }
    | {
          readonly kind: 'appearance';
          readonly name: AppearanceName;
          readonly value: Appearance;
          readonly from: ProcessId;
      }
    | { readonly kind: 'look'; readonly name: AppearanceName }
    | { readonly kind: 'aspect'; readonly aspect: Aspect }
    | { readonly kind: 'wires'; readonly wires: WireStyle }
    | { readonly kind: 'room'; readonly field: RoomField; readonly value: number }
    | Convert;

type Convert = Extract<StateCommand, { readonly kind: 'convert' }>;

const commanded = <S, C>(
    all: ReadonlyMap<StoreId, S>,
    store: StoreId,
    empty: S,
    reduce: (state: S, command: C, logged?: { readonly seq: number }) => S,
    command: C,
    seq: number,
) => {
    const before = all.get(store) ?? empty;
    const after = reduce(before, command, { seq });

    return after === before ? all : new Map(all).set(store, after);
};

const withEvent = (documents: Documents, event: StoreEvent): Documents => ({
    ...documents,
    settings: storeEvent(documents.settings, event),
    tickets: storeEvent(documents.tickets, event),
    notes: storeEvent(documents.notes, event),
    agendas: storeEvent(documents.agendas, event),
    habits: storeEvent(documents.habits, event),
    terminals: storeEvent(documents.terminals, event),
    scripts: storeEvent(documents.scripts, event),
    clocks: storeEvent(documents.clocks, event),
    bookmarks: storeEvent(documents.bookmarks, event),
    signals: storeEvent(documents.signals, event),
    paintings: storeEvent(documents.paintings, event),
    pens: storeEvent(documents.pens, event),
    scenes: storeEvent(documents.scenes, event),
    particles: storeEvent(documents.particles, event),
    flocks: storeEvent(documents.flocks, event),
    moulds: storeEvent(documents.moulds, event),
    lives: storeEvent(documents.lives, event),
    trackers: storeEvent(documents.trackers, event),
    voices: storeEvent(documents.voices, event),
    drums: storeEvent(documents.drums, event),
    pedals: storeEvent(documents.pedals, event),
    gates: storeEvent(documents.gates, event),
    converters: storeEvent(documents.converters, event),
    boxes: storeEvent(documents.boxes, event),
    focusLinks: storeEvent(documents.focusLinks, event),
    sketchLinks: storeEvent(documents.sketchLinks, event),
});

export const linkedOf = ({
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
    focusLinks,
    sketchLinks,
}: Pick<
    Documents,
    | 'signals'
    | 'scripts'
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
    | 'focusLinks'
    | 'sketchLinks'
>) =>
    new Map<StoreId, Linked>([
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
        ...converters,
        ...boxes,
        ...focusLinks,
        ...sketchLinks,
    ]);

const sameSources = (a: Linked['sources'], b: Linked['sources']): boolean => {
    const keys = Object.keys(a);

    return keys.length === Object.keys(b).length && keys.every(key => a[key] === b[key]);
};

export const sameLinked = (
    a: ReadonlyMap<StoreId, Linked>,
    b: ReadonlyMap<StoreId, Linked>,
): boolean =>
    a.size === b.size &&
    [...a].every(([id, { sources }]) => {
        const other = b.get(id);

        return other !== undefined && sameSources(sources, other.sources);
    });

export const loopsOf = (documents: Parameters<typeof linkedOf>[0]) =>
    new Map<StoreId, Linked>([
        ...linkedOf(documents),
        ...[...documents.gates].map(([id, gate]): [StoreId, Linked] => [id, loopEdges(gate)]),
    ]);

const waitless = (before: Documents, after: Documents) => (circuitWaits(after) ? before : after);

// The circuit table reads every non-gate source of a gate while it is being made, so none may lead back to a gate.
const circuitWaits = (documents: Documents): boolean => {
    const isGate = (id: string) => {
        const owner = ownerOf(documents.registry, id);

        return owner !== null && isGateKind(owner);
    };
    const outside = [...documents.gates.values()].flatMap(gate =>
        [...GATES[gate.kind].bits, ...GATES[gate.kind].drives].flatMap(param => {
            const source = gate.sources[param] ?? null;

            return source === null || isGate(source) ? [] : [source];
        }),
    );

    return [...reachedFrom(linkedOf(documents), outside)].some(isGate);
};

const linkedSketchIn = (
    documents: Documents,
    store: StoreId,
    param: SketchParam,
    source: StoreId | null,
): Documents => {
    const before = documents.sketchLinks.get(store) ?? unlinkedSketch;
    const after = linkedSketch(before, param, source);

    return after === before
        ? documents
        : {
              ...documents,
              sketchLinks: isUnlinked(after)
                  ? new Map([...documents.sketchLinks].filter(([id]) => id !== store))
                  : new Map(documents.sketchLinks).set(store, after),
          };
};

const linkedFocus = (documents: Documents, store: StoreId, agenda: StoreId | null): Documents =>
    (documents.focusLinks.get(store)?.sources.agenda ?? null) === agenda
        ? documents
        : {
              ...documents,
              focusLinks:
                  agenda === null
                      ? new Map([...documents.focusLinks].filter(([id]) => id !== store))
                      : new Map(documents.focusLinks).set(store, { sources: { agenda } }),
          };

export const ownerOf = ({ stores }: Pick<Workspace, 'stores'>, store: StoreId) =>
    stores.find(({ id }) => id === store)?.program ?? (isProgramId(store) ? store : null);

// A fork's copy belongs to the step that made the fork, so undoing one undoes both.
const copiesOf = (before: readonly StoreEntry[], after: readonly StoreEntry[]): StoreEvent[] =>
    after === before
        ? []
        : after.flatMap(({ id, copy }): StoreEvent[] =>
              copy === null || before.some(store => store.id === id)
                  ? []
                  : [{ kind: 'copy', from: copy, to: id }],
          );

const written = <K, V>(all: ReadonlyMap<K, Written<V>>, key: K, value: V, from: ProcessId) =>
    new Map(all).set(key, { value, from });

const linked = (
    inputsFor: InputsFor,
    documents: Documents,
    owner: ProgramId,
    store: StoreId,
    param: string,
    source: StoreId | null,
    seq: number,
): Documents => {
    const reduce = reduceDocuments(inputsFor);

    switch (owner) {
        case 'signal':
            return isSourceParam(param)
                ? reduce(
                      documents,
                      { kind: 'signals', store, command: { kind: 'source', param, source } },
                      seq,
                  )
                : documents;
        case 'pen':
            return isPenParam(param)
                ? reduce(
                      documents,
                      { kind: 'pens', store, command: { kind: 'source', param, source } },
                      seq,
                  )
                : documents;
        case 'scene':
            return isSceneKnob(param)
                ? reduce(
                      documents,
                      { kind: 'scenes', store, command: { kind: 'source', param, source } },
                      seq,
                  )
                : documents;
        case 'particles':
            return isParticleSource(param)
                ? reduce(
                      documents,
                      { kind: 'particles', store, command: { kind: 'source', param, source } },
                      seq,
                  )
                : documents;
        case 'flock':
            return isFlockSource(param)
                ? reduce(
                      documents,
                      { kind: 'flocks', store, command: { kind: 'source', param, source } },
                      seq,
                  )
                : documents;
        case 'tracker':
            return isTrackerSource(param)
                ? reduce(
                      documents,
                      { kind: 'trackers', store, command: { kind: 'source', param, source } },
                      seq,
                  )
                : documents;
        case 'mould':
            return isMouldSource(param)
                ? reduce(
                      documents,
                      { kind: 'moulds', store, command: { kind: 'source', param, source } },
                      seq,
                  )
                : documents;
        case 'life':
            return isLifeSource(param)
                ? reduce(
                      documents,
                      { kind: 'lives', store, command: { kind: 'source', param, source } },
                      seq,
                  )
                : documents;
        case 'voice':
            return isVoiceSource(param)
                ? reduce(
                      documents,
                      { kind: 'voices', store, command: { kind: 'source', param, source } },
                      seq,
                  )
                : documents;
        case 'script':
            return isScriptInput(param)
                ? reduce(
                      documents,
                      { kind: 'scripts', store, command: { kind: 'source', param, source } },
                      seq,
                  )
                : documents;
        case 'drums':
            return param === 'volume'
                ? reduce(
                      documents,
                      { kind: 'drums', store, command: { kind: 'source', param, source } },
                      seq,
                  )
                : documents;
        case 'focus':
            return param === 'agenda' ? linkedFocus(documents, store, source) : documents;
        case 'sketch':
            return isSketchParam(param)
                ? linkedSketchIn(documents, store, param, source)
                : documents;
        default:
            return isPedalKind(owner)
                ? reduce(
                      documents,
                      { kind: 'pedals', store, command: { kind: 'source', param, source } },
                      seq,
                  )
                : isGateKind(owner)
                  ? reduce(
                        documents,
                        { kind: 'gates', store, command: { kind: 'source', param, source } },
                        seq,
                    )
                  : isConverterKind(owner) && isConverterParam(param)
                    ? reduce(
                          documents,
                          { kind: 'converters', store, command: { kind: 'source', param, source } },
                          seq,
                      )
                    : documents;
    }
};

// A store something links to is kept, as a named one is: closing its window must not take it out from under the link.
const keptSource = (documents: Documents, source: StoreId | null): Documents =>
    source === null || !documents.registry.stores.some(({ id, kept }) => id === source && !kept)
        ? documents
        : {
              ...documents,
              registry: {
                  ...documents.registry,
                  stores: documents.registry.stores.map(entry =>
                      entry.id === source ? { ...entry, kept: true } : entry,
                  ),
              },
          };

export const workspaceOf = ({
    workspace,
    registry,
}: Pick<Documents, 'workspace' | 'registry'>): Workspace => joined(workspace, registry);

export const fromWorkspace = (workspace: Workspace): Pick<Documents, 'workspace' | 'registry'> => {
    const { layout, registry } = parted(workspace);

    return { workspace: layout, registry };
};

const withWorkspace = (documents: Documents, workspace: Workspace): Documents => {
    const { workspace: layout, registry } = fromWorkspace(workspace);

    return {
        ...documents,
        workspace: layout,
        registry:
            registry.stores === documents.registry.stores &&
            registry.made === documents.registry.made
                ? documents.registry
                : registry,
    };
};

const CONVERTER_GAP = 48;

// All or nothing: a converter whose link either way is refused would be left reading nothing.
const converted = (
    inputsFor: InputsFor,
    documents: Documents,
    action: Convert,
    seq: number,
): Documents => {
    const kind = action.converter;
    const target = documents.workspace.processes.find(({ id }) => id === action.window);

    if (!isConverterKind(kind) || target === undefined) {
        return documents;
    }

    const reduce = reduceDocuments(inputsFor);
    const { size, makes } = CONVERTERS[kind];
    const opened = reduce(
        documents,
        {
            kind: 'workspace',
            action: {
                kind: 'launch',
                program: kind,
                size,
                viewport: { width: size.width * 2, height: size.height * 2 },
            },
        },
        seq,
    );
    const store = `${kind}-${seq}`;
    const placed: Documents = {
        ...opened,
        workspace: {
            ...opened.workspace,
            processes: opened.workspace.processes.map(process =>
                process.id === store
                    ? {
                          ...process,
                          frame: {
                              x: target.frame.x - size.width - CONVERTER_GAP,
                              y: target.frame.y,
                              z: 0,
                              ...size,
                          },
                          measured: size,
                      }
                    : process,
            ),
        },
        converters:
            makes === 'level'
                ? new Map(opened.converters).set(store, {
                      ...CONVERTER_DEFAULTS[kind],
                      shape: { ...UNSHAPED, fit: true, low: action.low, high: action.high },
                  })
                : opened.converters,
    };
    const reading = reduce(
        placed,
        { kind: 'link', store, param: 'in', source: action.source },
        seq,
    );
    const fed =
        action.owner === 'store'
            ? reduce(
                  reading,
                  { kind: 'link', store: action.sink, param: action.input, source: store },
                  seq,
              )
            : reduce(
                  reading,
                  {
                      kind: 'workspace',
                      action: {
                          kind: 'follow',
                          id: action.sink,
                          input: action.input,
                          source: kind,
                          store,
                      },
                  },
                  seq,
              );

    return opened === documents || reading === placed || fed === reading ? documents : fed;
};

const OUTPUT_GAP = 48;

const openOutput = (
    inputsFor: InputsFor,
    documents: Documents,
    id: ProcessId,
    size: Size,
    seq: number,
): Documents => {
    const target = documents.workspace.processes.find(process => process.id === id);

    if (target === undefined) {
        return documents;
    }

    const reduce = reduceDocuments(inputsFor);
    const opened = reduce(
        documents,
        {
            kind: 'workspace',
            action: {
                kind: 'launch',
                program: 'output',
                size,
                viewport: { width: size.width * 2, height: size.height * 2 },
            },
        },
        seq,
    );
    const output = opened.workspace.processes.at(-1);

    if (opened === documents || output === undefined || output.program !== 'output') {
        return documents;
    }

    const box = target.measured ?? target.frame;
    const placed: Documents = {
        ...opened,
        workspace: {
            ...opened.workspace,
            processes: opened.workspace.processes.map(process =>
                process.id === output.id
                    ? {
                          ...process,
                          frame: {
                              x: target.frame.x + box.width + OUTPUT_GAP,
                              y: target.frame.y,
                              z: 0,
                              ...size,
                          },
                          measured: size,
                      }
                    : process,
            ),
        },
    };
    const fed = reduce(
        placed,
        {
            kind: 'workspace',
            action: {
                kind: 'follow',
                id: output.id,
                input: 'in',
                source: target.program,
                store: target.store,
            },
        },
        seq,
    );
    const clock = bindingsOf(target.follows).find(([input]) => input === 'playback')?.[1];
    const clocked =
        clock === undefined
            ? fed
            : reduce(
                  fed,
                  {
                      kind: 'workspace',
                      action: {
                          kind: 'follow',
                          id: output.id,
                          input: 'playback',
                          source: clock.kind,
                          store: clock.store,
                      },
                  },
                  seq,
              );

    return fed === placed ? documents : clocked;
};

const MACRO = /^Macro( \d+)?$/;

const addMacro = (
    inputsFor: InputsFor,
    documents: Documents,
    id: ProcessId,
    seq: number,
): Documents => {
    const stage = documents.workspace.processes.find(process => process.id === id);

    if (stage === undefined || stage.program !== 'output') {
        return documents;
    }

    const reduce = reduceDocuments(inputsFor);
    const { size } = CONVERTERS['level-level'];
    const opened = reduce(
        documents,
        {
            kind: 'workspace',
            action: {
                kind: 'launch',
                program: 'level-level',
                size,
                viewport: { width: size.width * 2, height: size.height * 2 },
            },
        },
        seq,
    );
    const macro = opened.workspace.processes.at(-1);

    if (opened === documents || macro === undefined || macro.program !== 'level-level') {
        return documents;
    }

    const below = documents.workspace.processes
        .filter(({ frame }) => frame.x === stage.frame.x && frame.y >= stage.frame.y)
        .map(({ frame, measured }) => frame.y + (measured?.height ?? frame.height));
    const taken = documents.registry.stores.filter(({ name }) => MACRO.test(name)).length;
    const placed: Documents = {
        ...opened,
        workspace: {
            ...opened.workspace,
            processes: opened.workspace.processes.map(process =>
                process.id === macro.id
                    ? {
                          ...process,
                          frame: {
                              x: stage.frame.x,
                              y: Math.max(...below) + MACRO_GAP,
                              z: 0,
                              ...size,
                          },
                          measured: size,
                      }
                    : process,
            ),
        },
    };
    const named = reduce(
        placed,
        {
            kind: 'stores',
            command: {
                kind: 'rename',
                store: macro.store,
                name: taken === 0 ? 'Macro' : `Macro ${taken + 1}`,
            },
        },
        seq,
    );

    return reduce(
        named,
        { kind: 'pin', stage: stage.id, pin: { store: macro.store, part: 'hand' }, on: true },
        seq,
    );
};

const MACRO_GAP = 16;

const bindingsOf = (follows: Bindings): [string, Follow][] => Object.entries(follows);

const asShader = (
    inputsFor: InputsFor,
    documents: Documents,
    id: ProcessId,
    minimum: Size,
    seq: number,
): Documents => {
    const index = documents.workspace.processes.findIndex(process => process.id === id);
    const process = documents.workspace.processes[index];
    const owner = process === undefined ? null : ownerOf(documents.registry, process.store);
    const before = process === undefined ? undefined : documents.pedals.get(process.store);
    const shader =
        owner === null || !isPedalKind(owner) ? null : shaderOf(before ?? defaultPedal(owner));

    if (process === undefined || shader === null) {
        return documents;
    }

    const reduce = reduceDocuments(inputsFor);
    const replaced = reduce(
        documents,
        {
            kind: 'workspace',
            action: { kind: 'replace', id, program: 'shader', store: null, minimum },
        },
        seq,
    );
    const replacement = replaced.workspace.processes[index];

    if (replaced === documents || replacement === undefined) {
        return documents;
    }

    const old = process.store;
    const store = replacement.store;
    const written: Documents = {
        ...replaced,
        pedals: new Map(replaced.pedals).set(store, shader),
    };
    const clocked = bindingsOf(process.follows).reduce(
        (done, [input, binding]) =>
            reduce(
                done,
                {
                    kind: 'workspace',
                    action: {
                        kind: 'follow',
                        id: replacement.id,
                        input,
                        source: binding.kind,
                        store: binding.store,
                    },
                },
                seq,
            ),
        written,
    );
    const linked = [...linkedOf(clocked)].flatMap(([reader, { sources }]) =>
        Object.entries(sources).flatMap(([param, source]) =>
            source === old ? [{ reader, param }] : [],
        ),
    );
    const relinked = linked.reduce(
        (done, { reader, param }) =>
            reduce(done, { kind: 'link', store: reader, param, source: store }, seq),
        clocked,
    );

    return relinked.workspace.processes
        .flatMap(reader =>
            bindingsOf(reader.follows).flatMap(([input, binding]) =>
                binding.store === old ? [{ reader: reader.id, input }] : [],
            ),
        )
        .reduce(
            (done, { reader, input }) =>
                reduce(
                    done,
                    {
                        kind: 'workspace',
                        action: { kind: 'follow', id: reader, input, source: 'shader', store },
                    },
                    seq,
                ),
            relinked,
        );
};

const reduceDocuments =
    (inputsFor: InputsFor) =>
    (documents: Documents, action: DocumentAction, seq: number): Documents => {
        switch (action.kind) {
            case 'workspace': {
                const before = workspaceOf(documents);
                const workspace = reduceWorkspace(before, action.action, inputsFor, seq);
                const opened =
                    action.action.kind === 'launch' && workspace !== before
                        ? workspace.processes.at(-1)
                        : undefined;
                const named =
                    action.action.kind === 'launch' && action.action.as !== undefined && opened
                        ? { ...action.action.as, store: opened.store }
                        : undefined;
                const after =
                    workspace === before
                        ? documents
                        : copiesOf(documents.registry.stores, workspace.stores).reduce(
                              withEvent,
                              withWorkspace(documents, workspace),
                          );

                return named === undefined
                    ? after
                    : {
                          ...after,
                          terminals: commanded(
                              after.terminals,
                              named.session,
                              emptySession,
                              reduceSession,
                              { kind: 'name', name: named.name, store: named.store },
                              seq,
                          ),
                      };
            }
            case 'stores': {
                const registry = reduceRegistry(
                    documents.registry,
                    action.command,
                    usedStores(documents.workspace.processes),
                    seq,
                );

                return registry === documents.registry
                    ? documents
                    : copiesOf(documents.registry.stores, registry.stores).reduce(withEvent, {
                          ...documents,
                          registry,
                      });
            }
            case 'prune': {
                const linked = linkedOf(documents);
                const workspace = reduceWorkspace(
                    workspaceOf(documents),
                    { kind: 'prune-stores', followed: linked },
                    inputsFor,
                    seq,
                );
                const { processes } = documents.workspace;

                // Settings of a document program are kept by window, so the windows' ids are kept too.
                return withEvent(withWorkspace(documents, workspace), {
                    kind: 'keep',
                    stores: new Set([
                        ...reachedFrom(linked, usedStores(processes)),
                        ...processes.map(({ id }) => id),
                    ]),
                });
            }
            case 'settings':
                return documents.settings.get(action.key) === action.settings
                    ? documents
                    : {
                          ...documents,
                          settings: new Map(documents.settings).set(action.key, action.settings),
                      };
            case 'tickets':
                return {
                    ...documents,
                    tickets: commanded(
                        documents.tickets,
                        action.store,
                        defaultTickets,
                        reduceTickets,
                        action.command,
                        seq,
                    ),
                };
            case 'notes':
                return {
                    ...documents,
                    notes: commanded(
                        documents.notes,
                        action.store,
                        emptyNotes,
                        reduceNotes,
                        action.command,
                        seq,
                    ),
                };
            case 'agendas':
                return {
                    ...documents,
                    agendas: commanded(
                        documents.agendas,
                        action.store,
                        emptyAgenda,
                        reduceAgenda,
                        action.command,
                        seq,
                    ),
                };
            case 'scripts':
                return {
                    ...documents,
                    scripts: commanded(
                        documents.scripts,
                        action.store,
                        emptyScript,
                        reduceScript,
                        action.command,
                        seq,
                    ),
                };
            case 'terminals':
                return {
                    ...documents,
                    terminals: commanded(
                        documents.terminals,
                        action.store,
                        emptySession,
                        reduceSession,
                        action.command,
                        seq,
                    ),
                };
            case 'habits':
                return {
                    ...documents,
                    habits: commanded(
                        documents.habits,
                        action.store,
                        emptyHabits,
                        reduceHabits,
                        action.command,
                        seq,
                    ),
                };
            case 'clocks':
                return {
                    ...documents,
                    clocks: commanded(
                        documents.clocks,
                        action.store,
                        defaultClocks,
                        reduceClocks,
                        action.command,
                        seq,
                    ),
                };
            case 'bookmarks':
                return {
                    ...documents,
                    bookmarks: commanded(
                        documents.bookmarks,
                        action.store,
                        defaultBookmarks,
                        reduceBookmarks,
                        action.command,
                        seq,
                    ),
                };
            case 'signals': {
                const { command, store } = action;

                // Refused here, against the very state it would change: a source that reaches back is a loop.
                return command.kind === 'source' &&
                    command.source !== null &&
                    closesLoop(documents.signals, store, command.source)
                    ? documents
                    : {
                          ...documents,
                          signals: commanded(
                              documents.signals,
                              store,
                              defaultSignal,
                              reduceSignal,
                              command,
                              seq,
                          ),
                      };
            }
            case 'paintings':
                return {
                    ...documents,
                    paintings: commanded(
                        documents.paintings,
                        action.store,
                        defaultPicture,
                        reducePicture,
                        action.command,
                        seq,
                    ),
                };
            case 'pens':
                return {
                    ...documents,
                    pens: commanded(
                        documents.pens,
                        action.store,
                        defaultPen,
                        reducePen,
                        action.command,
                        seq,
                    ),
                };
            case 'scenes':
                return {
                    ...documents,
                    scenes: commanded(
                        documents.scenes,
                        action.store,
                        defaultScene,
                        reduceScene,
                        action.command,
                        seq,
                    ),
                };
            case 'particles':
                return {
                    ...documents,
                    particles: commanded(
                        documents.particles,
                        action.store,
                        defaultParticles,
                        reduceParticles,
                        action.command,
                        seq,
                    ),
                };
            case 'trackers':
                return {
                    ...documents,
                    trackers: commanded(
                        documents.trackers,
                        action.store,
                        defaultTracker,
                        reduceTracker,
                        action.command,
                        seq,
                    ),
                };
            case 'flocks':
                return {
                    ...documents,
                    flocks: commanded(
                        documents.flocks,
                        action.store,
                        defaultFlock,
                        reduceFlock,
                        action.command,
                        seq,
                    ),
                };
            case 'moulds':
                return {
                    ...documents,
                    moulds: commanded(
                        documents.moulds,
                        action.store,
                        defaultMould,
                        reduceMould,
                        action.command,
                        seq,
                    ),
                };
            case 'lives':
                return {
                    ...documents,
                    lives: commanded(
                        documents.lives,
                        action.store,
                        defaultLife,
                        reduceLife,
                        action.command,
                        seq,
                    ),
                };
            case 'voices':
                return {
                    ...documents,
                    voices: commanded(
                        documents.voices,
                        action.store,
                        defaultVoice,
                        reduceVoice,
                        action.command,
                        seq,
                    ),
                };
            case 'drums':
                return {
                    ...documents,
                    drums: commanded(
                        documents.drums,
                        action.store,
                        defaultDrums,
                        reduceDrums,
                        action.command,
                        seq,
                    ),
                };
            case 'gates': {
                const owner = ownerOf(documents.registry, action.store);

                return owner === null || !isGateKind(owner)
                    ? documents
                    : {
                          ...documents,
                          gates: commanded(
                              documents.gates,
                              action.store,
                              GATE_DEFAULTS[owner],
                              reduceGate,
                              action.command,
                              seq,
                          ),
                      };
            }
            case 'converters': {
                const owner = ownerOf(documents.registry, action.store);

                return owner === null || !isConverterKind(owner)
                    ? documents
                    : {
                          ...documents,
                          converters: commanded(
                              documents.converters,
                              action.store,
                              CONVERTER_DEFAULTS[owner],
                              reduceConverter,
                              action.command,
                              seq,
                          ),
                      };
            }
            case 'boxes':
                return ownerOf(documents.registry, action.store) !== 'box' ||
                    !documents.boxes.has(action.store)
                    ? documents
                    : {
                          ...documents,
                          boxes: commanded(
                              documents.boxes,
                              action.store,
                              EMPTY_BOX,
                              reduceBox,
                              action.command,
                              seq,
                          ),
                      };
            case 'shared-script': {
                const opened = reduceDocuments(inputsFor)(
                    documents,
                    { kind: 'workspace', action: { ...action.launch, program: 'script' } },
                    seq,
                );
                const script = opened.workspace.processes.at(-1);

                return opened === documents || script?.program !== 'script'
                    ? documents
                    : {
                          ...opened,
                          scripts: commanded(
                              opened.scripts,
                              script.store,
                              emptyScript,
                              reduceScript,
                              { kind: 'load', script: action.script },
                              seq,
                          ),
                      };
            }
            case 'box':
            case 'unbox': {
                const whole = { ...documents, workspace: workspaceOf(documents) };
                const parts =
                    action.kind === 'box'
                        ? boxed(whole, action.ids, seq, inputsFor)
                        : unboxed(whole, action.id, seq, inputsFor);

                return parts === null
                    ? documents
                    : { ...withWorkspace(documents, parts.workspace), boxes: parts.boxes };
            }
            case 'pedals': {
                const owner = ownerOf(documents.registry, action.store);

                return owner === null || !isPedalKind(owner)
                    ? documents
                    : {
                          ...documents,
                          pedals: commanded(
                              documents.pedals,
                              action.store,
                              defaultPedal(owner),
                              reducePedal,
                              action.command,
                              seq,
                          ),
                      };
            }
            case 'link': {
                const { store, param, source } = action;
                const owner = ownerOf(documents.registry, store);
                const definition =
                    owner === null ? undefined : storeInputOf(inputsFor(owner), param);
                const from = source === null ? null : ownerOf(documents.registry, source);

                return owner === null ||
                    definition === undefined ||
                    (source !== null &&
                        ((from !== null &&
                            !definition.sources.some(({ program }) => program === from)) ||
                            (!readsTickBefore(owner) &&
                                closesLoop(loopsOf(documents), store, source))))
                    ? documents
                    : waitless(
                          documents,
                          keptSource(
                              linked(inputsFor, documents, owner, store, param, source, seq),
                              source,
                          ),
                      );
            }
            case 'convert':
                return converted(inputsFor, documents, action, seq);
            case 'as-shader':
                return asShader(inputsFor, documents, action.id, action.minimum, seq);
            case 'open-output':
                return openOutput(inputsFor, documents, action.id, action.size, seq);
            case 'macro':
                return addMacro(inputsFor, documents, action.stage, seq);
            case 'pin': {
                const stage = documents.workspace.processes.find(({ id }) => id === action.stage);

                if (stage === undefined || stage.program !== 'output') {
                    return documents;
                }

                const key = settingsKey(stage.program, stage.store, stage.id);
                const before = asOutput(documents.settings.get(key));
                const pins = (action.on ? pinned : unpinned)(before.pins, action.pin);

                return pins === before.pins
                    ? documents
                    : {
                          ...documents,
                          settings: new Map(documents.settings).set(key, { ...before, pins }),
                      };
            }
            case 'library': {
                const library = reduceLibrary(documents.library, action.command);

                return library === documents.library ? documents : { ...documents, library };
            }
            case 'blueprints': {
                const blueprints = reduceBlueprints(documents.blueprints, action.command, { seq });

                return blueprints === documents.blueprints
                    ? documents
                    : { ...documents, blueprints };
            }
            case 'paste':
                return placed(
                    documents,
                    { ...action.blueprint, id: 'clipboard' },
                    action.view,
                    seq,
                    inputsFor,
                );
            case 'place': {
                const blueprint = blueprintIn(documents.blueprints, action.blueprint);
                const target = documents.workspace.processes.find(({ id }) => id === action.onto);
                const onto =
                    blueprint === undefined || target === undefined
                        ? null
                        : attached(blueprint, {
                              program: target.program,
                              store: target.store,
                              clock:
                                  playbackBinding(
                                      inputsFor(target.program),
                                      target.store,
                                      target.follows,
                                  )?.store ?? 'timeline',
                          });

                if (blueprint === undefined || (action.onto !== undefined && onto === null)) {
                    return documents;
                }
                if (onto === null || target === undefined) {
                    return placed(documents, blueprint, action.view, seq, inputsFor);
                }
                const storeOf = placedStores(onto.blueprint, seq, onto.bound);

                return onto.links.reduce(
                    (all, [param, source]) =>
                        reduceDocuments(inputsFor)(
                            all,
                            { kind: 'link', store: target.store, param, source: storeOf(source) },
                            seq,
                        ),
                    placed(documents, onto.blueprint, action.view, seq, inputsFor, onto.bound),
                );
            }
            case 'formula':
                return documents.formulas.get(action.formula)?.value === action.text
                    ? documents
                    : {
                          ...documents,
                          formulas: written(
                              documents.formulas,
                              action.formula,
                              action.text,
                              action.from,
                          ),
                      };
            case 'theme':
                return {
                    ...documents,
                    themes: written(documents.themes, action.theme, action.value, action.from),
                };
            case 'appearance':
                return {
                    ...documents,
                    looks: written(documents.looks, action.name, action.value, action.from),
                };
            case 'look':
                return action.name === documents.look
                    ? documents
                    : { ...documents, look: action.name };
            case 'aspect':
                return action.aspect === documents.aspect
                    ? documents
                    : { ...documents, aspect: action.aspect };
            case 'wires':
                return action.wires === documents.wires
                    ? documents
                    : { ...documents, wires: action.wires };
            case 'room': {
                const room = reduceRoom(documents.room, action.field, action.value);

                return room === documents.room ? documents : { ...documents, room };
            }
        }
    };

const idOf = (command: object) =>
    'id' in command && typeof command.id === 'string'
        ? command.id
        : 'param' in command && typeof command.param === 'string'
          ? command.param
          : 'name' in command && typeof command.name === 'string'
            ? command.name
            : '';

const JOINING: Readonly<Record<StoreDocument, readonly string[]>> = {
    tickets: ['rename', 'describe', 'rename-status'],
    notes: ['edit'],
    agendas: ['move', 'resize', 'rename'],
    habits: ['rename'],
    terminals: [],
    scripts: ['edit'],
    clocks: [],
    bookmarks: ['rename', 'readdress', 'rename-group'],
    signals: ['nudge', 'drag-wave', 'draw', 'set'],
    paintings: ['shift'],
    pens: ['weight'],
    scenes: ['object', 'set', 'knob', 'code', 'orbit'],
    particles: ['set'],
    flocks: ['set'],
    moulds: ['set'],
    lives: ['set'],
    trackers: [],
    voices: ['decay', 'glide', 'volume', 'scan'],
    drums: ['swing', 'volume'],
    pedals: ['value', 'code'],
    gates: ['threshold', 'rename'],
    converters: [],
    boxes: ['rename'],
};

export const stepOfDocument = (action: DocumentAction, before: Documents): StepKind => {
    switch (action.kind) {
        case 'workspace': {
            const step = workspaceStep(action.action);

            return step ?? { key: null, breaks: action.action.kind === 'raise' };
        }
        case 'stores':
            return action.command.kind === 'rename'
                ? { key: `store:${action.command.store}`, joins: true }
                : { key: action.kind, joins: false };
        case 'prune':
        case 'library':
        case 'look':
        case 'aspect':
        case 'wires':
        case 'paste':
        case 'place':
        case 'box':
        case 'unbox':
        case 'as-shader':
        case 'open-output':
        case 'macro':
        case 'pin':
        case 'shared-script':
            return { key: action.kind, joins: false };
        case 'blueprints':
            return action.command.kind === 'rename'
                ? { key: `blueprint:${action.command.id}`, joins: true }
                : { key: action.kind, joins: false };
        case 'link':
            return { key: `link:${action.store}:${action.param}`, joins: false };
        case 'convert':
            return { key: action.kind, joins: false };
        case 'room':
            return { key: `room:${action.field}`, joins: true };
        case 'settings':
            return viewOnly(before.settings.get(action.key), action.settings)
                ? { key: null, breaks: false }
                : { key: `settings:${action.key}`, joins: true };
        case 'formula':
            return { key: `formula:${action.formula}`, joins: true };
        case 'theme':
            return { key: `theme:${action.theme}`, joins: true };
        case 'appearance':
            return { key: `appearance:${action.name}`, joins: true };
        default: {
            const kind = action.command.kind;

            // A stroke joins only the moves of its own gesture: two strokes in a row are two steps.
            if (
                action.kind === 'drums' &&
                (action.command.kind === 'tap' || action.command.kind === 'paint')
            ) {
                return {
                    key: `drums:${action.store}:stroke`,
                    joins: action.command.kind === 'paint',
                };
            }

            if (action.kind === 'terminals') {
                return { key: null, breaks: false };
            }

            if (action.kind === 'voices' && action.command.kind === 'roll') {
                return { key: `voices:${action.store}:roll`, joins: !action.command.start };
            }

            if (action.kind === 'paintings' && action.command.kind === 'stroke') {
                return { key: `paintings:${action.store}:stroke`, joins: !action.command.start };
            }

            return {
                key: `${action.kind}:${action.store}:${kind}:${idOf(action.command)}`,
                joins: JOINING[action.kind].includes(kind),
            };
        }
    }
};

const TITLES: Readonly<Record<StoreDocument, string>> = {
    tickets: 'tickets',
    notes: 'notes',
    agendas: 'agenda',
    habits: 'habits',
    terminals: 'terminal',
    scripts: 'script',
    clocks: 'world clock',
    bookmarks: 'bookmarks',
    signals: 'signal',
    paintings: 'painting',
    pens: 'pen',
    scenes: 'scene',
    particles: 'particles',
    flocks: 'flock',
    moulds: 'slime mould',
    lives: 'life',
    trackers: 'tracker',
    voices: 'voice',
    drums: 'drum machine',
    pedals: 'pedal',
    gates: 'gate',
    converters: 'converter',
    boxes: 'component',
};

const storeName = ({ stores }: Pick<Registry, 'stores'>, id: StoreId) =>
    stores.find(store => store.id === id)?.name ?? (isProgramId(id) ? 'Main' : id);

const labelOfDocument = (action: DocumentAction, before: Documents): string => {
    switch (action.kind) {
        case 'workspace':
            return workspaceLabel(action.action, workspaceOf(before));
        case 'prune':
            return 'Pruned unused states';
        case 'link':
            return `Set ${storeName(before.registry, action.store)} ${action.param} to follow ${
                action.source === null ? 'nothing' : storeName(before.registry, action.source)
            }`;
        case 'convert':
            return `Read ${storeName(before.registry, action.source)} into ${action.input} through a converter`;
        case 'settings':
            return action.settings.kind === 'state-map'
                ? 'Arranged the state map'
                : `Changed ${action.settings.kind} settings`;
        case 'library':
            return action.command.kind === 'remove'
                ? 'Deleted a formula'
                : `Saved formula ${action.command.label}`;
        case 'blueprints': {
            const { command } = action;
            const was = before.blueprints.items.find(
                ({ id }) => command.kind !== 'add' && id === command.id,
            );

            return command.kind === 'add'
                ? `Saved blueprint ${command.blueprint.name}`
                : command.kind === 'rename'
                  ? `Renamed blueprint ${was?.name ?? ''} to ${command.name}`
                  : `Deleted blueprint ${was?.name ?? ''}`;
        }
        case 'stores': {
            const { command } = action;

            return command.kind === 'make'
                ? `Made state ${command.name ?? ''}`.trim()
                : command.kind === 'rename'
                  ? `Renamed ${storeName(before.registry, command.store)} to ${command.name}`
                  : `Deleted ${storeName(before.registry, command.store)}`;
        }
        case 'box':
            return `Made a component of ${action.ids.length} programs`;
        case 'shared-script':
            return 'Opened a shared script';
        case 'pin':
            return `${action.on ? 'Pinned' : 'Unpinned'} ${storeName(before.registry, action.pin.store)}.${action.pin.part}`;
        case 'macro':
            return 'Added a macro to the stage';
        case 'open-output':
            return `Opened ${storeName(before.registry, before.workspace.processes.find(({ id }) => id === action.id)?.store ?? '')} in an Output`;
        case 'as-shader':
            return `Rewrote ${storeName(before.registry, before.workspace.processes.find(({ id }) => id === action.id)?.store ?? '')} as a shader`;
        case 'unbox':
            return `Opened ${storeName(before.registry, before.workspace.processes.find(({ id }) => id === action.id)?.store ?? '')}`;
        case 'paste':
            return `Pasted ${action.blueprint.windows.length} programs`;
        case 'place':
            return `Placed blueprint ${blueprintIn(before.blueprints, action.blueprint)?.name ?? ''}${
                action.onto === undefined
                    ? ''
                    : ` onto ${storeName(before.registry, before.workspace.processes.find(({ id }) => id === action.onto)?.store ?? '')}`
            }`;
        case 'formula':
            return `Edited formula ${before.library.items.find(({ id }) => id === action.formula)?.label ?? action.formula}`;
        case 'theme':
            return `Edited theme ${action.theme}`;
        case 'appearance':
            return `Edited the ${action.name} look`;
        case 'look':
            return `Switched to the ${action.name} look`;
        case 'aspect':
            return `Made pictures ${action.aspect}`;
        case 'wires':
            return `Drew wires as ${action.wires}`;
        case 'room':
            return `Set the room's ${action.field}`;
        case 'pedals':
            return action.command.kind === 'example'
                ? action.command.example === null
                    ? `Set ${storeName(before.registry, action.store)} to its own code`
                    : `Set ${storeName(before.registry, action.store)} to follow the example ${SHADER_EXAMPLES[action.command.example].label}`
                : action.command.kind === 'own'
                  ? `Made a copy of ${storeName(before.registry, action.store)}'s code its own`
                  : `Edited ${TITLES[action.kind]} ${storeName(before.registry, action.store)}`;
        default:
            return `Edited ${TITLES[action.kind]} ${storeName(before.registry, action.store)}`;
    }
};

// A restored edit is nobody's own: stamped by its writer, that writer's editor would never show it.
const restamped = <K, V>(
    restored: ReadonlyMap<K, Written<V>>,
    current: ReadonlyMap<K, Written<V>>,
) =>
    new Map(
        [...restored].map(([key, entry]): [K, Written<V>] => [
            key,
            current.get(key) === entry ? entry : { value: entry.value, from: null },
        ]),
    );

const keptSessions = (restored: Documents['terminals'], current: Documents['terminals']) =>
    new Map(
        [...new Set([...restored.keys(), ...current.keys()])].map(store => {
            const { at, history } = current.get(store) ?? emptySession;

            return [store, { at, history, names: (restored.get(store) ?? emptySession).names }];
        }),
    );

const keptDocuments = (restored: Documents, current: Documents): Documents => ({
    ...restored,
    workspace: keepingView(restored.workspace, current.workspace),
    terminals: keptSessions(restored.terminals, current.terminals),
    formulas: restamped(restored.formulas, current.formulas),
    themes: restamped(restored.themes, current.themes),
    looks: restamped(restored.looks, current.looks),
});

const sharedSettled = (
    action: Extract<DocumentAction, { readonly kind: 'shared-script' }>,
    launch: WorkspaceAction,
): DocumentAction => (launch.kind === 'launch' ? { ...action, launch } : action);

export const documentsKit = (inputsFor: InputsFor): Kit<Documents, DocumentAction> => ({
    reduce: reduceDocuments(inputsFor),
    settled: (action, before) =>
        action.kind === 'workspace'
            ? { kind: 'workspace', action: settledAction(before.workspace, action.action) }
            : action.kind === 'shared-script'
              ? sharedSettled(action, settledAction(before.workspace, action.launch))
              : action,
    stepOf: stepOfDocument,
    labelOf: labelOfDocument,
    kept: keptDocuments,
});

// A save from before the log had no sequence: start above every counter, so no new id meets an old one.
export const seqFloor = (documents: Documents) =>
    Math.max(
        documents.workspace.launched,
        documents.registry.made,
        documents.library.made,
        ...[
            documents.tickets,
            documents.notes,
            documents.agendas,
            documents.habits,
            documents.bookmarks,
        ].flatMap(all => [...all.values()].map(({ made }) => made)),
    );

export type TimeCommand =
    | { readonly kind: 'undo' }
    | { readonly kind: 'redo' }
    | { readonly kind: 'travel'; readonly offset: number }
    | { readonly kind: 'take-back'; readonly id: number };

export type History = Timeline<Documents, DocumentAction>;

const isTime = (action: DocumentAction | TimeCommand): action is TimeCommand =>
    action.kind === 'undo' ||
    action.kind === 'redo' ||
    action.kind === 'travel' ||
    action.kind === 'take-back';

const timed = (kit: Kit<Documents, DocumentAction>, history: History, time: TimeCommand) => {
    switch (time.kind) {
        case 'undo':
            return undone(kit)(history);
        case 'redo':
            return redone(kit)(history);
        case 'travel':
            return travelled(kit)(history, Math.round(time.offset));
        case 'take-back':
            return takenBack(kit)(history, time.id);
    }
};

export const reduceHistory =
    (kit: Kit<Documents, DocumentAction>) =>
    (history: History, action: DocumentAction | TimeCommand): History => {
        if (isTime(action)) {
            return timed(kit, history, action);
        }

        const inner = action.kind === 'workspace' ? action.action : null;

        // Undo, redo and travel still also arrive as workspace actions, from the keys, the navigator and the palette.
        return inner?.kind === 'undo' || inner?.kind === 'redo' || inner?.kind === 'travel'
            ? timed(kit, history, inner)
            : logged(kit)(history, action);
    };
