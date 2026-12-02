import { clamp, wrap01 } from '../lib/math.ts';
import { isThemeName, type ThemeName } from './sketch/themes/registry.ts';

export const FLOCK_COLOURINGS = ['heading', 'speed'] as const;
export type FlockColouring = (typeof FLOCK_COLOURINGS)[number];

type Range = { readonly min: number; readonly max: number; readonly step: number };

const range = (min: number, max: number, step: number): Range => ({ min, max, step });

export const FLOCK_FIELDS = {
    count: range(256, 8192, 256),
    radius: range(0.02, 0.5, 0.01),
    separation: range(0, 4, 0.01),
    alignment: range(0, 4, 0.01),
    cohesion: range(0, 4, 0.01),
    speed: range(0.05, 2, 0.01),
    turn: range(0.1, 20, 0.1),
    wander: range(0, 2, 0.01),
    pull: range(-4, 4, 0.01),
    rate: range(15, 120, 1),
    warm: range(0, 4, 0.05),
    fade: range(0.02, 0.5, 0.01),
    size: range(0.5, 12, 0.1),
    streak: range(0, 1, 0.01),
    opacity: range(0.05, 1, 0.01),
} as const satisfies Record<string, Range>;
export type FlockField = keyof typeof FLOCK_FIELDS;
export const FLOCK_FIELD_NAMES = [
    'count',
    'radius',
    'separation',
    'alignment',
    'cohesion',
    'speed',
    'turn',
    'wander',
    'pull',
    'rate',
    'warm',
    'fade',
    'size',
    'streak',
    'opacity',
] as const satisfies readonly FlockField[];
export const isFlockField = (value: string): value is FlockField =>
    FLOCK_FIELD_NAMES.some(name => name === value);

export const FLOCK_STEERING = [
    'separation',
    'alignment',
    'cohesion',
    'speed',
    'pull',
    'turn',
    'wander',
    'radius',
] as const;
export const FLOCK_LOOKS = ['size', 'opacity', 'streak'] as const;
export const FLOCK_DRIVES = [...FLOCK_STEERING, ...FLOCK_LOOKS] as const;
export type FlockDrive = (typeof FLOCK_DRIVES)[number];

export const FLOCK_SOURCES = ['in', ...FLOCK_DRIVES] as const;
export type FlockSource = (typeof FLOCK_SOURCES)[number];
export const isFlockSource = (value: string): value is FlockSource =>
    FLOCK_SOURCES.some(name => name === value);

export type Flock = {
    readonly colouring: FlockColouring;
    readonly theme: ThemeName;
    readonly sources: Readonly<Record<FlockSource, string | null>>;
} & Readonly<Record<FlockField, number>>;

const NO_SOURCES = {
    in: null,
    separation: null,
    alignment: null,
    cohesion: null,
    speed: null,
    pull: null,
    turn: null,
    wander: null,
    radius: null,
    size: null,
    opacity: null,
    streak: null,
} as const satisfies Record<FlockSource, null>;

export const defaultFlock: Flock = {
    colouring: 'heading',
    theme: 'dusk',
    count: 2048,
    radius: 0.12,
    separation: 1.5,
    alignment: 1,
    cohesion: 0.8,
    speed: 0.5,
    turn: 4,
    wander: 0.3,
    pull: 0,
    rate: 60,
    warm: 1,
    fade: 0.15,
    size: 2,
    streak: 0.5,
    opacity: 0.8,
    sources: NO_SOURCES,
};

export type FlockExample = {
    readonly id: string;
    readonly label: string;
    readonly summary: string;
    readonly flock: Omit<Flock, 'sources'>;
};

const example = (
    id: string,
    label: string,
    summary: string,
    fields: Partial<Omit<Flock, 'sources'>>,
): FlockExample => {
    const { sources: _, ...base } = defaultFlock;

    return { id, label, summary, flock: { ...base, ...fields } };
};

export const FLOCK_EXAMPLES = [
    example('starlings', 'Starlings', 'A murmuration: loose, wheeling, folding over itself.', {}),
    example('school', 'School', 'Fish that hold their line: strong alignment, little room.', {
        colouring: 'speed',
        theme: 'ice',
        count: 4096,
        radius: 0.08,
        separation: 2,
        alignment: 3,
        cohesion: 0.4,
        speed: 0.7,
        turn: 6,
        wander: 0.1,
        size: 1.6,
        streak: 0.7,
    }),
    example('gather', 'Gather', 'Pulled into the bright parts of the picture plugged into it.', {
        theme: 'ember',
        count: 3072,
        radius: 0.1,
        cohesion: 0.5,
        pull: 2,
        wander: 0.5,
        streak: 0.3,
    }),
] as const satisfies readonly FlockExample[];

export const flockExampleOf = (id: string): Omit<Flock, 'sources'> | null =>
    FLOCK_EXAMPLES.find(each => each.id === id)?.flock ?? null;

export type FlockCommand =
    | { readonly kind: 'set'; readonly field: FlockField; readonly value: number }
    | { readonly kind: 'colouring'; readonly colouring: FlockColouring }
    | { readonly kind: 'theme'; readonly theme: ThemeName }
    | { readonly kind: 'load'; readonly flock: Omit<Flock, 'sources'> }
    | { readonly kind: 'source'; readonly param: FlockSource; readonly source: string | null };

export const fittedFlock = (field: FlockField, value: number): number => {
    const { min, max, step } = FLOCK_FIELDS[field];
    const inside = clamp(value, min, max);

    return step >= 1 ? Math.round(inside / step) * step : inside;
};

// The ghost replays the warm-up, so a warm-up shorter than the fade would ask it for steps before the seed.
const warmed = (flock: Flock): Flock =>
    flock.warm >= flock.fade ? flock : { ...flock, warm: fittedFlock('warm', flock.fade) };

export const reduceFlock = (flock: Flock, command: FlockCommand): Flock => {
    switch (command.kind) {
        case 'set': {
            const value = fittedFlock(command.field, command.value);

            return !Number.isFinite(command.value) || flock[command.field] === value
                ? flock
                : warmed({ ...flock, [command.field]: value });
        }
        case 'colouring':
            return command.colouring === flock.colouring
                ? flock
                : { ...flock, colouring: command.colouring };
        case 'theme':
            return command.theme === flock.theme ? flock : { ...flock, theme: command.theme };
        case 'load':
            return warmed({ ...command.flock, sources: flock.sources });
        case 'source':
            return flock.sources[command.param] === command.source
                ? flock
                : { ...flock, sources: { ...flock.sources, [command.param]: command.source } };
    }
};

const field = (value: object, key: string): unknown =>
    Object.entries(value).find(([name]) => name === key)?.[1];

export const parseFlock = (value: unknown): Flock => {
    if (typeof value !== 'object' || value === null) {
        return defaultFlock;
    }

    const number = (key: FlockField) => {
        const read = field(value, key);

        return typeof read === 'number' && Number.isFinite(read)
            ? fittedFlock(key, read)
            : defaultFlock[key];
    };
    const sources = field(value, 'sources');
    const source = (name: FlockSource) => {
        const read = typeof sources === 'object' && sources !== null ? field(sources, name) : null;

        return typeof read === 'string' ? read : null;
    };
    const theme = field(value, 'theme');
    const colouring = field(value, 'colouring');

    return warmed({
        colouring: FLOCK_COLOURINGS.find(each => each === colouring) ?? defaultFlock.colouring,
        theme: typeof theme === 'string' && isThemeName(theme) ? theme : defaultFlock.theme,
        count: number('count'),
        radius: number('radius'),
        separation: number('separation'),
        alignment: number('alignment'),
        cohesion: number('cohesion'),
        speed: number('speed'),
        turn: number('turn'),
        wander: number('wander'),
        pull: number('pull'),
        rate: number('rate'),
        warm: number('warm'),
        fade: number('fade'),
        size: number('size'),
        streak: number('streak'),
        opacity: number('opacity'),
        sources: {
            in: source('in'),
            separation: source('separation'),
            alignment: source('alignment'),
            cohesion: source('cohesion'),
            speed: source('speed'),
            pull: source('pull'),
            turn: source('turn'),
            wander: source('wander'),
            radius: source('radius'),
            size: source('size'),
            opacity: source('opacity'),
            streak: source('streak'),
        },
    });
};

export type FlockMoment = {
    readonly step: number;
    readonly ghost: number | null;
    readonly weight: number;
};

const stepsPerLoop = (seconds: number, rate: number) => Math.max(1, seconds * rate);

// One floor for both sides of zero, or the ghost would reach the loop's start a step early or late.
const stepOf = (t: number, perLoop: number) => Math.floor(t * perLoop + 1e-6);

export const flockMoment = (
    t: number,
    seconds: number,
    { rate, warm, fade }: Pick<Flock, 'rate' | 'warm' | 'fade'>,
): FlockMoment => {
    const perLoop = stepsPerLoop(seconds, rate);
    const warmSteps = Math.round(warm * perLoop);
    const at = clamp(t, 0, 1);
    const step = warmSteps + Math.max(0, stepOf(at, perLoop));
    const weight = fade <= 0 ? 0 : clamp((at - (1 - fade)) / fade, 0, 1);

    return {
        step,
        ghost: weight > 0 ? Math.max(0, warmSteps + stepOf(at - 1, perLoop)) : null,
        weight,
    };
};

export const momentOfStep = (
    step: number,
    seconds: number,
    { rate, warm }: Pick<Flock, 'rate' | 'warm'>,
): number => {
    const perLoop = stepsPerLoop(seconds, rate);

    return wrap01(step / perLoop - Math.round(warm * perLoop) / perLoop);
};

export type FlightStart =
    | { readonly kind: 'seed' }
    | { readonly kind: 'own'; readonly step: number }
    | { readonly kind: 'saved'; readonly step: number };

export const flightStart = (
    own: number | null,
    saved: Iterable<number>,
    target: number,
): FlightStart => {
    const best = Math.max(-1, ...[...saved].filter(step => step <= target));
    const mine = own !== null && own <= target ? own : -1;

    return mine >= 0 && mine >= best
        ? { kind: 'own', step: mine }
        : best >= 0
          ? { kind: 'saved', step: best }
          : { kind: 'seed' };
};

const CHECKPOINTS = 24;

export const checkpointEvery = (
    seconds: number,
    { rate, warm }: Pick<Flock, 'rate' | 'warm'>,
): number => Math.max(60, Math.ceil(((warm + 1) * stepsPerLoop(seconds, rate)) / CHECKPOINTS));

export const chunksOf = (
    steps: readonly number[],
    every: number,
    longest: number,
): readonly (readonly number[])[] =>
    steps.reduce<(readonly number[])[]>((chunks, step) => {
        const last = chunks[chunks.length - 1];
        const open =
            last !== undefined &&
            last.length < longest &&
            (last[last.length - 1] ?? 0) % every !== 0;

        return open ? [...chunks.slice(0, -1), [...last, step]] : [...chunks, [step]];
    }, []);

export const gridSide = (radius: number): number => Math.max(1, Math.floor(2 / radius));
