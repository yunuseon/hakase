import { combineLatest, type Observable } from 'rxjs';
import { map } from 'rxjs/operators';
import type { Agenda } from './model/agenda.ts';
import type { Focus, Plan } from './model/focus.ts';
import type { Reading } from './model/reading.ts';
import type { Tickets } from './shared/tickets.ts';
import { dayOf, minuteOfDay } from './lib/day.ts';
import type { ProgramId } from './protocol.ts';
import {
    isSoundPedal,
    PEDALS,
    SHADER_CODE,
    type PedalKind,
    type SoundPedalKind,
} from './pedals.ts';
import { GATES, type GateKind } from './gates.ts';
import { CONVERTERS, converterTitle, type ConverterKind } from './converters.ts';
import { agendaReading, focusReading, ticketsReading } from './readings.ts';
import type { PortType } from './port-types.ts';
import type { StoreId } from './stores.ts';

export type PlaybackBinding = { readonly kind: 'playback'; readonly store: StoreId };
export type FocusBinding = { readonly kind: 'focus'; readonly store: StoreId };
export type AgendaBinding = { readonly kind: 'agenda'; readonly store: StoreId };
export type TicketsBinding = { readonly kind: 'tickets'; readonly store: StoreId };
type SignalBinding = { readonly kind: 'signal'; readonly store: StoreId };
type ScriptBinding = { readonly kind: 'script'; readonly store: StoreId };
type PaintBinding = { readonly kind: 'paint'; readonly store: StoreId };
type PenBinding = { readonly kind: 'pen'; readonly store: StoreId };
type VoiceBinding = { readonly kind: 'voice'; readonly store: StoreId };
type DrumsBinding = { readonly kind: 'drums'; readonly store: StoreId };
type SketchBinding = { readonly kind: 'sketch'; readonly store: StoreId };
type SceneBinding = { readonly kind: 'scene'; readonly store: StoreId };
type ParticlesBinding = { readonly kind: 'particles'; readonly store: StoreId };
type FlockBinding = { readonly kind: 'flock'; readonly store: StoreId };
type MouldBinding = { readonly kind: 'mould'; readonly store: StoreId };
type LifeBinding = { readonly kind: 'life'; readonly store: StoreId };
type TrackerBinding = { readonly kind: 'tracker'; readonly store: StoreId };
type PedalBinding = { readonly kind: PedalKind; readonly store: StoreId };
type GateBinding = { readonly kind: GateKind; readonly store: StoreId };
type ConverterBinding = { readonly kind: ConverterKind; readonly store: StoreId };
type ClocksBinding = { readonly kind: 'clocks'; readonly store: StoreId };
type HabitsBinding = { readonly kind: 'habits'; readonly store: StoreId };
export type Follow =
    | PlaybackBinding
    | FocusBinding
    | AgendaBinding
    | TicketsBinding
    | SignalBinding
    | ScriptBinding
    | PaintBinding
    | PenBinding
    | VoiceBinding
    | DrumsBinding
    | SketchBinding
    | SceneBinding
    | ParticlesBinding
    | FlockBinding
    | MouldBinding
    | LifeBinding
    | TrackerBinding
    | PedalBinding
    | GateBinding
    | ConverterBinding
    | ClocksBinding
    | HabitsBinding;

type InputSources = {
    readonly focus$: (store: StoreId) => Observable<Focus>;
    readonly plan$: (store: StoreId) => Observable<Plan | null>;
    readonly agenda$: (store: StoreId) => Observable<Agenda>;
    readonly tickets$: (store: StoreId) => Observable<Tickets>;
    readonly now$: Observable<number>;
};

const playbackSource = {
    kind: 'playback',
    makes: 'clock',
    program: 'timeline',
    title: 'Playback',
    access: 'scrub',
} as const;

const focusSource = {
    kind: 'focus',
    makes: 'timer',
    program: 'focus',
    title: 'Focus',
    access: 'read',
    read: (store: StoreId, sources: InputSources): Observable<Reading> =>
        combineLatest([sources.focus$(store), sources.plan$(store)]).pipe(
            map(([focus, plan]) => focusReading(focus, plan)),
        ),
} as const;

const agendaSource = {
    kind: 'agenda',
    makes: 'schedule',
    program: 'agenda',
    title: 'Agenda',
    access: 'read',
    read: (store: StoreId, sources: InputSources): Observable<Reading> =>
        combineLatest([sources.agenda$(store), sources.now$]).pipe(
            map(([agenda, now]) => agendaReading(agenda, dayOf(now), minuteOfDay(now))),
        ),
} as const;

const ticketsSource = {
    kind: 'tickets',
    makes: 'tasks',
    program: 'tickets',
    title: 'Tickets',
    access: 'read',
    read: (store: StoreId, sources: InputSources): Observable<Reading> =>
        sources.tickets$(store).pipe(map(ticketsReading)),
} as const;

const clocksSource = {
    kind: 'clocks',
    makes: 'zones',
    program: 'clocks',
    title: 'Clocks',
    access: 'read',
} as const;

const habitsSource = {
    kind: 'habits',
    makes: 'habits',
    program: 'habits',
    title: 'Habits',
    access: 'read',
} as const;

const signalSource = {
    kind: 'signal',
    makes: 'level',
    program: 'signal',
    title: 'Signal',
    access: 'read',
} as const;

const scriptSource = {
    kind: 'script',
    makes: 'script',
    program: 'script',
    title: 'Script',
    access: 'read',
} as const;

const paintSource = {
    kind: 'paint',
    makes: 'sheet',
    program: 'paint',
    title: 'Painting',
    access: 'read',
} as const;

const penSource = {
    kind: 'pen',
    makes: 'sheet',
    program: 'pen',
    title: 'Pen',
    access: 'read',
} as const;

const voiceSource = {
    kind: 'voice',
    makes: 'sound',
    program: 'voice',
    title: 'Voice',
    access: 'read',
} as const;

const drumsSource = {
    kind: 'drums',
    makes: 'sound',
    program: 'drums',
    title: 'Drums',
    access: 'read',
} as const;

const sketchSource = {
    kind: 'sketch',
    makes: 'picture',
    program: 'sketch',
    title: 'Sketch',
    access: 'read',
} as const;

const sceneSource = {
    kind: 'scene',
    makes: 'picture',
    program: 'scene',
    title: 'Scene',
    access: 'read',
} as const;

const particlesSource = {
    kind: 'particles',
    makes: 'picture',
    program: 'particles',
    title: 'Particles',
    access: 'read',
} as const;

const flockSource = {
    kind: 'flock',
    makes: 'picture',
    program: 'flock',
    title: 'Flock',
    access: 'read',
} as const;

const mouldSource = {
    kind: 'mould',
    makes: 'picture',
    program: 'mould',
    title: 'Slime mould',
    access: 'read',
} as const;

const lifeSource = {
    kind: 'life',
    makes: 'picture',
    program: 'life',
    title: 'Life',
    access: 'read',
} as const;

const trackerSource = {
    kind: 'tracker',
    makes: 'picture',
    program: 'tracker',
    title: 'Tracker',
    access: 'read',
} as const;

const pedalSource = <K extends PedalKind>(kind: K) =>
    ({ kind, makes: 'picture', program: kind, title: PEDALS[kind].title, access: 'read' }) as const;

const effectSource = <K extends SoundPedalKind>(kind: K) =>
    ({ kind, makes: 'sound', program: kind, title: PEDALS[kind].title, access: 'read' }) as const;

const EFFECT_SOURCES = [
    effectSource('filter'),
    effectSource('echo'),
    effectSource('chorus'),
    effectSource('drive'),
    effectSource('crush'),
    effectSource('tremolo'),
    effectSource('pump'),
] as const;

const IMAGE_SOURCES = [
    sketchSource,
    sceneSource,
    particlesSource,
    flockSource,
    mouldSource,
    lifeSource,
    trackerSource,
    pedalSource('colourmap'),
    pedalSource('kaleido'),
    pedalSource('feedback'),
    pedalSource('mix'),
    pedalSource('blur'),
    pedalSource('noise'),
    pedalSource('shader'),
] as const;

export const isImageKind = (kind: string): boolean =>
    IMAGE_SOURCES.some(source => source.kind === kind);

const gateSource = <K extends GateKind>(kind: K) =>
    ({ kind, makes: 'bit', program: kind, title: GATES[kind].title, access: 'read' }) as const;

const GATE_SOURCES = [
    gateSource('nand'),
    gateSource('delay'),
    gateSource('switch'),
    gateSource('pattern'),
    gateSource('compare'),
    gateSource('lamp'),
    gateSource('pin-in'),
    gateSource('pin-out'),
] as const;

const converterSource = <K extends ConverterKind>(kind: K) =>
    ({
        kind,
        makes: CONVERTERS[kind].makes,
        program: kind,
        title: converterTitle(kind),
        access: 'read',
    }) as const;

const CONVERTER_SOURCES = [
    converterSource('schedule-level'),
    converterSource('sound-level'),
    converterSource('timer-level'),
    converterSource('tasks-level'),
    converterSource('level-level'),
    converterSource('level-bit'),
    converterSource('schedule-bit'),
    converterSource('timer-bit'),
    converterSource('tasks-bit'),
    converterSource('sound-bit'),
    converterSource('clock-level'),
    converterSource('clock-bit'),
    converterSource('zones-level'),
    converterSource('zones-bit'),
    converterSource('habits-level'),
    converterSource('habits-bit'),
    converterSource('picture-level'),
] as const;

export const SOURCES = [
    playbackSource,
    focusSource,
    agendaSource,
    ticketsSource,
    clocksSource,
    habitsSource,
    signalSource,
    scriptSource,
    paintSource,
    penSource,
    voiceSource,
    drumsSource,
    ...IMAGE_SOURCES,
    ...EFFECT_SOURCES,
    ...GATE_SOURCES,
    ...CONVERTER_SOURCES,
] as const;

type Source = (typeof SOURCES)[number];

const OWN_TYPES = {
    note: 'notes',
    bookmarks: 'bookmarks',
    formula: 'formula',
    theme: 'theme',
    box: 'component',
    terminal: 'session',
} as const satisfies Partial<Record<ProgramId, PortType>>;

export const madeBy = (program: ProgramId): PortType | null =>
    SOURCES.find(source => source.program === program)?.makes ??
    Object.entries(OWN_TYPES).find(([id]) => id === program)?.[1] ??
    null;

type FollowedInput = {
    readonly title: string;
    readonly takes: PortType;
    readonly from: 'followed';
    readonly group: string | null;
    readonly sources: readonly Source[];
    readonly initial: Follow | null;
    readonly span?: Span;
};

type OwnInput = {
    readonly title: string;
    readonly takes: PortType;
    readonly from: 'own';
    readonly kind: 'playback';
};

type StoreInput = {
    readonly title: string;
    readonly takes: PortType;
    readonly from: 'store';
    readonly param: string;
    readonly group: string | null;
    readonly sources: readonly Source[];
    readonly initial: null;
    readonly span?: Span;
};

type Span = readonly [low: number, high: number];

export const UNIT_SPAN: Span = [0, 1];

export const spanOf = (definition: InputDefinition | undefined): Span =>
    definition === undefined || definition.from === 'own'
        ? UNIT_SPAN
        : (definition.span ?? UNIT_SPAN);

type InputDefinition = FollowedInput | OwnInput | StoreInput;
export type ProgramInputs = { readonly [name: string]: InputDefinition };
export type InputsFor = (program: ProgramId) => ProgramInputs;

export const playbackInput = {
    title: 'Playback',
    takes: 'clock',
    from: 'followed',
    group: null,
    sources: [playbackSource],
    initial: { kind: 'playback', store: 'timeline' },
} as const satisfies FollowedInput;

export const loosePlaybackInput = {
    ...playbackInput,
    initial: null,
} as const satisfies FollowedInput;

export const progressInput = {
    title: 'Progress',
    takes: 'clock',
    from: 'followed',
    group: null,
    sources: [playbackSource],
    initial: { kind: 'playback', store: 'timeline' },
} as const satisfies FollowedInput;

export const sourceInput = {
    title: 'Source',
    takes: 'reading',
    from: 'followed',
    group: null,
    sources: [focusSource, agendaSource, ticketsSource],
    initial: { kind: 'focus', store: 'focus' },
} as const satisfies FollowedInput;

const LEVEL_SOURCES = [signalSource, scriptSource, ...GATE_SOURCES, ...CONVERTER_SOURCES] as const;

const signalInput = (title: string, group: string) =>
    ({
        title,
        takes: 'level',
        from: 'followed',
        group,
        sources: LEVEL_SOURCES,
        initial: null,
    }) as const satisfies FollowedInput;

const driveInput = (title: string, param: string, group: string, span: Span = UNIT_SPAN) =>
    ({
        title,
        takes: 'level',
        from: 'store',
        param,
        group,
        sources: LEVEL_SOURCES,
        initial: null,
        span,
    }) satisfies StoreInput;

// Not a bit: a compare's input is read while the circuit table is made, so a gate there would wait on itself.
const levelInput = (param: string) =>
    ({
        title: param,
        takes: 'level',
        from: 'store',
        param,
        group: null,
        sources: [signalSource, scriptSource, ...CONVERTER_SOURCES],
        initial: null,
    }) satisfies StoreInput;

const storedSignalInput = (param: string, span: Span = UNIT_SPAN) =>
    ({
        title: param,
        takes: 'level',
        from: 'store',
        param,
        group: null,
        sources: LEVEL_SOURCES,
        initial: null,
        span,
    }) satisfies StoreInput;

const timeInput = {
    title: 'read on',
    takes: 'clock',
    from: 'store',
    param: 'time',
    group: null,
    sources: [playbackSource],
    initial: null,
} satisfies StoreInput;

export const signalInputs = {
    phase: storedSignalInput('phase'),
    offset: storedSignalInput('offset'),
    depth: storedSignalInput('depth'),
    time: timeInput,
};

export const knobInputs = {
    k1: driveInput('k1', 'k1', 'Knobs'),
    k2: driveInput('k2', 'k2', 'Knobs'),
    k3: driveInput('k3', 'k3', 'Knobs'),
    k4: driveInput('k4', 'k4', 'Knobs'),
};

export const sceneInputs = {
    turn: driveInput('turn', 'turn', 'Camera'),
    pitch: driveInput('pitch', 'pitch', 'Camera', [-0.1, 0.1]),
    distance: driveInput('distance', 'distance', 'Camera', [3, 8]),
    focus: driveInput('focus', 'focus', 'Look', [0.5, 2]),
    colour: driveInput('colour', 'colour', 'Look'),
    size: driveInput('dot size', 'size', 'Look'),
    depth: driveInput('depth', 'depth', 'Look'),
    trails: driveInput('trails', 'trails', 'Look', [0, 0.9]),
};

export const paintInput = {
    title: 'paint',
    takes: 'sheet',
    from: 'store',
    param: 'paint',
    group: null,
    sources: [paintSource, penSource],
    initial: null,
} satisfies StoreInput;

export const penInputs = {
    x: storedSignalInput('x'),
    y: storedSignalInput('y'),
    size: storedSignalInput('size'),
    ink: storedSignalInput('ink'),
};

export const focusInputs = {
    agenda: {
        title: 'agenda',
        takes: 'schedule',
        from: 'store',
        param: 'agenda',
        group: null,
        sources: [agendaSource],
        initial: null,
    } satisfies StoreInput,
};

export const drumsInputs = {
    volume: storedSignalInput('volume'),
};

export const scriptInputs = {
    a: storedSignalInput('a'),
    b: storedSignalInput('b'),
    c: storedSignalInput('c'),
    d: storedSignalInput('d'),
};

export const plotInputs = {
    a: signalInput('a', 'Signals'),
    b: signalInput('b', 'Signals'),
    c: signalInput('c', 'Signals'),
    d: signalInput('d', 'Signals'),
};

export const imageInput = (title: string) =>
    ({
        title,
        takes: 'picture',
        from: 'followed',
        group: null,
        sources: IMAGE_SOURCES,
        initial: null,
    }) as const satisfies FollowedInput;

const imageStoreInput = (param: string) =>
    ({
        title: param,
        takes: 'picture',
        from: 'store',
        param,
        group: null,
        sources: IMAGE_SOURCES,
        initial: null,
    }) satisfies StoreInput;

const soundStoreInput = (param: string) =>
    ({
        title: param,
        takes: 'sound',
        from: 'store',
        param,
        group: null,
        sources: [voiceSource, drumsSource, ...EFFECT_SOURCES],
        initial: null,
    }) satisfies StoreInput;

const codeInput = {
    title: 'code',
    takes: 'script',
    from: 'store',
    param: SHADER_CODE,
    group: null,
    sources: [scriptSource],
    initial: null,
} satisfies StoreInput;

export const pedalInputs = (kind: PedalKind): Readonly<Record<string, StoreInput>> => {
    const entries: readonly (readonly [string, StoreInput])[] = [
        ...PEDALS[kind].inputs.map(
            input =>
                [
                    input,
                    PEDALS[kind].medium === 'sound'
                        ? soundStoreInput(input)
                        : imageStoreInput(input),
                ] as const,
        ),
        ...(kind === 'shader' ? [[SHADER_CODE, codeInput] as const] : []),
        ...PEDALS[kind].knobs.map(({ name }) => [name, driveInput(name, name, 'Knobs')] as const),
    ];

    return Object.fromEntries(entries);
};

const bitInput = (param: string) =>
    ({
        title: param,
        takes: 'bit',
        from: 'store',
        param,
        group: null,
        sources: [...GATE_SOURCES, ...CONVERTER_SOURCES.filter(({ makes }) => makes === 'bit')],
        initial: null,
    }) satisfies StoreInput;

export const particlesInputs = {
    in: { ...imageStoreInput('in'), title: 'picture' },
    force: driveInput('force', 'force', 'Motion', [0, 4]),
    life: driveInput('life', 'life', 'Motion', [0.02, 1]),
    fall: driveInput('fall', 'fall', 'Motion', [-2, 2]),
    size: driveInput('size', 'size', 'Look', [0.5, 12]),
    scale: driveInput('scale', 'scale', 'Field', [0.2, 8]),
    turns: driveInput('swirls', 'turns', 'Field', [0, 8]),
    spread: driveInput('spread', 'spread', 'Emitter', [0, 1]),
    spray: driveInput('spray', 'spray', 'Emitter', [0, 4]),
    shake: driveInput('shake', 'shake', 'Plate', [0, 2]),
    opacity: driveInput('opacity', 'opacity', 'Look', [0.02, 1]),
    streak: driveInput('streak', 'streak', 'Look', [0, 1]),
    m: driveInput('m', 'm', 'Plate', [1, 9]),
    n: driveInput('n', 'n', 'Plate', [1, 9]),
    burst: bitInput('burst'),
};

export const flockInputs = {
    in: { ...imageStoreInput('in'), title: 'picture' },
    separation: driveInput('separation', 'separation', 'Steering', [0, 4]),
    alignment: driveInput('alignment', 'alignment', 'Steering', [0, 4]),
    cohesion: driveInput('cohesion', 'cohesion', 'Steering', [0, 4]),
    speed: driveInput('speed', 'speed', 'Steering', [0.05, 2]),
    pull: driveInput('pull', 'pull', 'Steering', [-4, 4]),
    turn: driveInput('turn', 'turn', 'Steering', [0.1, 20]),
    wander: driveInput('wander', 'wander', 'Steering', [0, 2]),
    radius: driveInput('sight', 'radius', 'Steering', [0.02, 0.5]),
    size: driveInput('size', 'size', 'Look', [0.5, 12]),
    opacity: driveInput('opacity', 'opacity', 'Look', [0.05, 1]),
    streak: driveInput('streak', 'streak', 'Look', [0, 1]),
};

export const mouldInputs = {
    in: { ...imageStoreInput('in'), title: 'picture' },
    angle: driveInput('angle', 'angle', 'Sensing', [5, 90]),
    reach: driveInput('reach', 'reach', 'Sensing', [1, 40]),
    turn: driveInput('turn', 'turn', 'Sensing', [5, 90]),
    speed: driveInput('speed', 'speed', 'Sensing', [0.2, 4]),
    wander: driveInput('wander', 'wander', 'Sensing', [0, 1]),
    pull: driveInput('pull', 'pull', 'Sensing', [-4, 4]),
    deposit: driveInput('deposit', 'deposit', 'Trail', [0.1, 10]),
    decay: driveInput('decay', 'decay', 'Trail', [0.5, 0.995]),
    spread: driveInput('spread', 'spread', 'Trail', [0, 1]),
    exposure: driveInput('exposure', 'exposure', 'Trail', [0.05, 4]),
};

export const lifeInputs = {
    in: { ...imageStoreInput('in'), title: 'picture' },
    drop: bitInput('drop'),
    density: driveInput('density', 'density', 'Life', [0, 1]),
    feed: driveInput('feed', 'feed', 'Life', [0, 1]),
    threshold: driveInput('threshold', 'threshold', 'Life', [0, 1]),
    starve: driveInput('starve', 'starve', 'Life', [0, 1]),
    splash: driveInput('splash', 'splash', 'Life', [1, 16]),
    glow: driveInput('glow', 'glow', 'Look', [0, 1]),
    trail: driveInput('trail', 'trail', 'Look', [0, 1]),
};

export const gateInputs = (kind: GateKind): Readonly<Record<string, StoreInput>> => {
    const entries: readonly (readonly [string, StoreInput])[] = [
        ...GATES[kind].bits.map(param => [param, bitInput(param)] as const),
        ...GATES[kind].drives.map(param => [param, levelInput(param)] as const),
        ['time', timeInput] as const,
    ];

    return Object.fromEntries(entries);
};

export const converterInputs = (kind: ConverterKind): Readonly<Record<string, StoreInput>> => ({
    in: {
        title: 'in',
        takes: CONVERTERS[kind].takes,
        from: 'store',
        param: 'in',
        group: null,
        // Its exact type, no implicit conversion: no converter may reach a gate, or the circuit table that reads converter bits would wait on itself.
        sources: SOURCES.filter(
            ({ makes, kind: source }) => makes === CONVERTERS[kind].takes && !isSoundPedal(source),
        ),
        initial: null,
    },
    time: timeInput,
});

export const ownPlaybackInput = {
    title: 'Playback',
    takes: 'clock',
    from: 'own',
    kind: 'playback',
} as const satisfies OwnInput;

type BindingOf<D> = D extends {
    readonly from: 'followed';
    readonly sources: readonly { readonly kind: infer K }[];
}
    ? Extract<Follow, { readonly kind: K }>
    : never;

type Flat<T> = { [K in keyof T]: T[K] };

export type BindingsOf<I> = Flat<
    {
        readonly [N in keyof I as I[N] extends { readonly initial: Follow } ? N : never]: BindingOf<
            I[N]
        >;
    } & {
        readonly [
            N in keyof I as I[N] extends { readonly from: 'followed'; readonly initial: null }
                ? N
                : never
        ]?: BindingOf<I[N]>;
    }
>;

export type Bindings = { readonly [input: string]: Follow };

// Not inputs[name]: a name read from storage could be "constructor", which every object has.
export const definitionOf = (inputs: ProgramInputs, name: string) =>
    Object.entries(inputs).find(([key]) => key === name)?.[1];

export const storeInputOf = (inputs: ProgramInputs, param: string) =>
    Object.values(inputs).find(
        (definition): definition is StoreInput =>
            definition.from === 'store' && definition.param === param,
    );

export const followedBy = (follows: Bindings, name: string) =>
    Object.entries(follows).find(([key]) => key === name)?.[1] ?? null;

export const initialFollows = (inputs: ProgramInputs) =>
    Object.fromEntries(
        Object.entries(inputs).flatMap(([name, definition]) =>
            definition.from === 'followed' && definition.initial !== null
                ? [[name, definition.initial] as const]
                : [],
        ),
    );

export const accepts = (inputs: ProgramInputs, name: string, kind: Follow['kind']) => {
    const definition = definitionOf(inputs, name);

    return (
        definition?.from === 'followed' && definition.sources.some(source => source.kind === kind)
    );
};

export const fits = (inputs: ProgramInputs, follows: Bindings) =>
    Object.entries(follows).every(([name, binding]) => accepts(inputs, name, binding.kind)) &&
    Object.entries(inputs).every(
        ([name, definition]) =>
            definition.from === 'own' ||
            definition.initial === null ||
            followedBy(follows, name) !== null,
    );

export const sourceProgram = (kind: Follow['kind']) => {
    switch (kind) {
        case 'playback':
            return playbackSource.program;
        case 'focus':
            return focusSource.program;
        case 'agenda':
            return agendaSource.program;
        case 'tickets':
            return ticketsSource.program;
        case 'clocks':
            return clocksSource.program;
        case 'habits':
            return habitsSource.program;
        case 'signal':
            return signalSource.program;
        case 'script':
            return scriptSource.program;
        case 'paint':
            return paintSource.program;
        case 'pen':
            return penSource.program;
        case 'voice':
            return voiceSource.program;
        case 'drums':
            return drumsSource.program;
        case 'sketch':
            return sketchSource.program;
        case 'scene':
            return sceneSource.program;
        case 'particles':
            return particlesSource.program;
        case 'flock':
            return flockSource.program;
        case 'mould':
            return mouldSource.program;
        case 'life':
            return lifeSource.program;
        case 'tracker':
            return trackerSource.program;
        case 'colourmap':
        case 'kaleido':
        case 'feedback':
        case 'mix':
        case 'blur':
        case 'noise':
        case 'shader':
        case 'filter':
        case 'echo':
        case 'chorus':
        case 'drive':
        case 'crush':
        case 'tremolo':
        case 'pump':
            return kind;
        case 'nand':
        case 'delay':
        case 'switch':
        case 'pattern':
        case 'compare':
        case 'lamp':
        case 'pin-in':
        case 'pin-out':
        case 'schedule-level':
        case 'sound-level':
        case 'timer-level':
        case 'tasks-level':
        case 'level-level':
        case 'level-bit':
        case 'schedule-bit':
        case 'timer-bit':
        case 'tasks-bit':
        case 'sound-bit':
        case 'clock-level':
        case 'clock-bit':
        case 'zones-level':
        case 'zones-bit':
        case 'habits-level':
        case 'habits-bit':
        case 'picture-level':
            return kind;
    }
};

export const progressBinding = (kind: string, store: StoreId) => {
    switch (kind) {
        case 'playback':
            return { kind, store };
        case 'focus':
            return { kind, store };
        case 'agenda':
            return { kind, store };
        case 'tickets':
            return { kind, store };
        case 'clocks':
            return { kind, store };
        case 'habits':
            return { kind, store };
        case 'todo':
            return { kind: 'tickets' as const, store };
        case 'const':
            return { kind: 'switch' as const, store };
        case 'signal':
            return { kind, store };
        case 'paint':
            return { kind, store };
        case 'pen':
            return { kind, store };
        case 'voice':
            return { kind, store };
        case 'drums':
            return { kind, store };
        case 'sketch':
            return { kind, store };
        case 'scene':
            return { kind, store };
        case 'particles':
            return { kind, store };
        case 'flock':
            return { kind, store };
        case 'mould':
            return { kind, store };
        case 'life':
            return { kind, store };
        case 'tracker':
            return { kind, store };
        case 'script':
            return { kind, store };
        case 'colourmap':
        case 'kaleido':
        case 'feedback':
        case 'mix':
        case 'blur':
        case 'noise':
        case 'shader':
        case 'filter':
        case 'echo':
        case 'chorus':
        case 'drive':
        case 'crush':
        case 'tremolo':
        case 'pump':
            return { kind, store };
        case 'nand':
        case 'delay':
        case 'switch':
        case 'pattern':
        case 'compare':
        case 'lamp':
        case 'pin-in':
        case 'pin-out':
        case 'schedule-level':
        case 'sound-level':
        case 'timer-level':
        case 'tasks-level':
        case 'level-level':
        case 'level-bit':
        case 'schedule-bit':
        case 'timer-bit':
        case 'tasks-bit':
        case 'sound-bit':
        case 'clock-level':
        case 'clock-bit':
        case 'zones-level':
        case 'zones-bit':
        case 'habits-level':
        case 'habits-bit':
        case 'picture-level':
            return { kind, store };
        default:
            return null;
    }
};

export const followedStores = (follows: Bindings) =>
    Object.values(follows).map(({ store }) => store);

export const playbackBinding = (inputs: ProgramInputs, store: StoreId, follows: Bindings) => {
    if (Object.values(inputs).some(definition => definition.from === 'own')) {
        return { kind: 'playback' as const, store };
    }

    const scrubbed = Object.entries(follows).find(([name, binding]) => {
        const definition = definitionOf(inputs, name);

        return (
            definition?.from === 'followed' &&
            definition.sources.some(
                source => source.kind === binding.kind && source.access === 'scrub',
            )
        );
    })?.[1];

    return scrubbed?.kind === 'playback' ? scrubbed : null;
};

export const readingOf = (binding: Follow, sources: InputSources): Observable<Reading> | null => {
    switch (binding.kind) {
        case 'focus':
            return focusSource.read(binding.store, sources);
        case 'agenda':
            return agendaSource.read(binding.store, sources);
        case 'tickets':
            return ticketsSource.read(binding.store, sources);
        default:
            return null;
    }
};

export const voiceInputs = {
    pitch: storedSignalInput('pitch'),
    volume: storedSignalInput('volume'),
    filter: storedSignalInput('filter'),
    pan: storedSignalInput('pan', [-1, 1]),
    timbre: imageStoreInput('timbre'),
};

const laneInput = (param: string) =>
    ({
        title: param,
        takes: 'sound',
        from: 'store',
        param,
        group: null,
        sources: [voiceSource, drumsSource],
        initial: null,
    }) satisfies StoreInput;

export const trackerInputs = {
    a: laneInput('a'),
    b: laneInput('b'),
    c: laneInput('c'),
    d: laneInput('d'),
};
