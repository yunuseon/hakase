import { defaultSignal, type Signal } from './shared/signal.ts';
import { defaultVoice, type Voice } from './model/voice.ts';
import { ACCENT, NORMAL } from './model/drums.ts';
import { defaultPedal, type Pedal, type PedalKind } from './pedals.ts';
import { GATE_DEFAULTS, type Bit, type Gate, type GateKind } from './gates.ts';
import { CONVERTER_DEFAULTS, UNSHAPED, type Converter, type Shape } from './converters.ts';
import type { Size } from './layout/frame.ts';
import type { Bindings } from './inputs.ts';
import type { Blueprint, BlueprintWindow } from './blueprints.ts';
import type { ProgramId } from './protocol.ts';
import { defaultOutput, type Settings } from './settings.ts';
import type { Pin } from './model/stage.ts';
import type { StoreEntry, StoreId } from './stores.ts';

export const playing = (store: StoreId) => ({ playback: { kind: 'playback', store } }) as const;

export const held = {
    tickets: [],
    notes: [],
    scripts: [],
    agendas: [],
    habits: [],
    clocks: [],
    bookmarks: [],
    signals: [],
    paintings: [],
    pens: [],
    scenes: [],
    particles: [],
    flocks: [],
    trackers: [],
    moulds: [],
    lives: [],
    voices: [],
    drums: [],
    pedals: [],
    gates: [],
    converters: [],
    boxes: [],
    sketchLinks: [],
} satisfies Blueprint['held'];

export const opened = (
    id: string,
    program: ProgramId,
    store: StoreId,
    { x, y, width, height }: { readonly x: number; readonly y: number } & Size,
    follows: Bindings = {},
    settings: Settings | null = null,
): BlueprintWindow => ({
    id,
    program,
    store,
    follows,
    frame: { x, y, z: 0, width, height },
    measured: { width, height },
    settings,
});

export const envelope = (sound: StoreId): Converter => ({
    ...CONVERTER_DEFAULTS['sound-level'],
    sources: { in: sound, time: null },
});

export const own = (id: StoreId, program: ProgramId, name: string): StoreEntry => ({
    id,
    program,
    name,
    kept: true,
    copy: null,
    clock: null,
});

export const tune = (
    semitones: readonly number[],
    rate: Signal['rate'],
    rest: Partial<Signal> = {},
): Signal => {
    const low = Math.min(...semitones);
    const high = Math.max(...semitones);

    return {
        ...defaultSignal,
        shape: 'steps',
        rate,
        offset: (low + high) / 24,
        depth: (high - low) / 24,
        steps: semitones.map(note => (note - low) / (high - low)),
        ...rest,
    };
};

export const hits = (marks: string) =>
    [...marks].map(mark => (mark === 'X' ? ACCENT : mark === 'x' ? NORMAL : 0));

export const voice = (rest: Partial<Voice>): Voice => ({
    ...defaultVoice,
    scale: 'major',
    ...rest,
});

export const sources = (rest: Partial<Voice['sources']>): Voice['sources'] => ({
    ...defaultVoice.sources,
    ...rest,
});

export const reading = (picture: StoreId, choice: string, shape: Partial<Shape>): Converter => ({
    ...CONVERTER_DEFAULTS['picture-level'],
    choice,
    shape: { ...UNSHAPED, ...shape },
    sources: { in: picture, time: null },
});

export const mode = (line: StoreId, low: number, high: number): Converter => ({
    ...CONVERTER_DEFAULTS['level-level'],
    shape: { ...UNSHAPED, low, high, fit: true },
    sources: { in: line, time: null },
});

export const shaping = (source: StoreId, shape: Partial<Shape>): Converter => ({
    ...CONVERTER_DEFAULTS['level-level'],
    shape: { ...UNSHAPED, ...shape },
    sources: { in: source, time: null },
});

export const bits = (marks: string): readonly Bit[] =>
    [...marks].map(mark => (mark === '1' ? 1 : 0));

export const pedal = (
    kind: PedalKind,
    values: Readonly<Record<string, number>>,
    sources: Readonly<Record<string, string>>,
    choice?: string,
): Pedal => ({
    ...defaultPedal(kind),
    values: { ...defaultPedal(kind).values, ...values },
    sources: { ...defaultPedal(kind).sources, ...sources },
    choice: choice ?? defaultPedal(kind).choice,
});

export const gate = (
    kind: GateKind,
    sources: Gate['sources'] = {},
    rest: Partial<Gate> = {},
): Gate => ({
    ...GATE_DEFAULTS[kind],
    sources: { ...GATE_DEFAULTS[kind].sources, ...sources },
    ...rest,
});

export const STAGE = { width: 552, height: 860 } as const;

const GAP = 16;
const MARGIN = 24;

export const staged = <B extends Blueprint>(
    blueprint: B,
    pins: readonly Pin[],
    feed: Bindings = {},
    under: readonly string[] = [],
): B => {
    const existing = blueprint.windows.find(({ program }) => program === 'output');
    const rest = blueprint.windows.filter(
        window => window !== existing && !under.includes(window.id),
    );
    const x =
        Math.max(...rest.map(({ frame, measured }) => frame.x + (measured?.width ?? frame.width))) +
        GAP;
    const y = Math.min(...rest.map(({ frame }) => frame.y));
    const stage = opened(
        existing?.id ?? 'stage',
        'output',
        existing?.store ?? 'output',
        { x, y, ...STAGE },
        existing?.follows ?? feed,
        { ...defaultOutput, pins },
    );

    const stacked = blueprint.windows
        .filter(window => under.includes(window.id))
        .reduce<{ readonly windows: readonly BlueprintWindow[]; readonly top: number }>(
            ({ windows, top }, window) => ({
                windows: [...windows, { ...window, frame: { ...window.frame, x, y: top } }],
                top: top + window.frame.height + GAP,
            }),
            { windows: [], top: y + STAGE.height + GAP },
        );

    return {
        ...blueprint,
        windows: [...rest, stage, ...stacked.windows],
        size: {
            width: x + STAGE.width + MARGIN,
            height: Math.max(blueprint.size.height, stacked.top - GAP + MARGIN),
        },
    };
};
