import { clamp } from '../lib/math.ts';
import { isThemeName, type ThemeName } from './sketch/themes/registry.ts';

export const MOULD_STARTS = ['scatter', 'disc', 'ring'] as const;
type MouldStart = (typeof MOULD_STARTS)[number];

type Range = { readonly min: number; readonly max: number; readonly step: number };

const range = (min: number, max: number, step: number): Range => ({ min, max, step });

export const MOULD_FIELDS = {
    count: range(1024, 262144, 1024),
    grain: range(128, 512, 64),
    angle: range(5, 90, 0.5),
    reach: range(1, 40, 0.5),
    turn: range(5, 90, 0.5),
    speed: range(0.2, 4, 0.05),
    deposit: range(0.1, 10, 0.1),
    decay: range(0.5, 0.995, 0.005),
    spread: range(0, 1, 0.01),
    wander: range(0, 1, 0.01),
    pull: range(-4, 4, 0.01),
    rate: range(15, 120, 1),
    warm: range(0, 4, 0.05),
    fade: range(0.02, 0.5, 0.01),
    exposure: range(0.05, 4, 0.01),
} as const satisfies Record<string, Range>;
export type MouldField = keyof typeof MOULD_FIELDS;
const MOULD_FIELD_NAMES = [
    'count',
    'grain',
    'angle',
    'reach',
    'turn',
    'speed',
    'deposit',
    'decay',
    'spread',
    'wander',
    'pull',
    'rate',
    'warm',
    'fade',
    'exposure',
] as const satisfies readonly MouldField[];
export const isMouldField = (value: string): value is MouldField =>
    MOULD_FIELD_NAMES.some(name => name === value);

export const MOULD_STEERING = [
    'angle',
    'reach',
    'turn',
    'speed',
    'deposit',
    'decay',
    'spread',
    'wander',
    'pull',
] as const;
export const MOULD_DRIVES = [...MOULD_STEERING, 'exposure'] as const;
export type MouldDrive = (typeof MOULD_DRIVES)[number];

const MOULD_SOURCES = ['in', ...MOULD_DRIVES] as const;
type MouldSource = (typeof MOULD_SOURCES)[number];
export const isMouldSource = (value: string): value is MouldSource =>
    MOULD_SOURCES.some(name => name === value);

export type Mould = {
    readonly start: MouldStart;
    readonly theme: ThemeName;
    readonly sources: Readonly<Record<MouldSource, string | null>>;
} & Readonly<Record<MouldField, number>>;

const NO_SOURCES = {
    in: null,
    angle: null,
    reach: null,
    turn: null,
    speed: null,
    deposit: null,
    decay: null,
    spread: null,
    wander: null,
    pull: null,
    exposure: null,
} as const satisfies Record<MouldSource, null>;

export const defaultMould: Mould = {
    start: 'scatter',
    theme: 'ember',
    count: 131072,
    grain: 512,
    angle: 22.5,
    reach: 9,
    turn: 45,
    speed: 1,
    deposit: 5,
    decay: 0.9,
    spread: 1,
    wander: 0.05,
    pull: 0,
    rate: 60,
    warm: 1,
    fade: 0.15,
    exposure: 0.6,
    sources: NO_SOURCES,
};

type MouldExample = {
    readonly id: string;
    readonly label: string;
    readonly summary: string;
    readonly mould: Omit<Mould, 'sources'>;
};

const example = (
    id: string,
    label: string,
    summary: string,
    fields: Partial<Omit<Mould, 'sources'>>,
): MouldExample => {
    const { sources: _, ...base } = defaultMould;

    return { id, label, summary, mould: { ...base, ...fields } };
};

export const MOULD_EXAMPLES = [
    example('network', 'Network', 'The classic: veins that find each other and thicken.', {}),
    example('rings', 'Rings', 'Started on a ring, heading inwards: it closes like an iris.', {
        start: 'ring',
        theme: 'dusk',
        angle: 30,
        reach: 14,
        turn: 30,
        decay: 0.92,
    }),
    example('lace', 'Lace', 'Short sight and sharp turns: a fine, restless lace.', {
        theme: 'ice',
        count: 262144,
        angle: 45,
        reach: 4,
        turn: 60,
        speed: 0.6,
        deposit: 2,
        decay: 0.85,
        exposure: 0.9,
    }),
    example('follow', 'Follow', 'Drawn to the bright parts of the picture plugged into it.', {
        theme: 'paper',
        start: 'disc',
        pull: 2,
        wander: 0.1,
    }),
] as const satisfies readonly MouldExample[];

export const mouldExampleOf = (id: string): Omit<Mould, 'sources'> | null =>
    MOULD_EXAMPLES.find(each => each.id === id)?.mould ?? null;

export type MouldCommand =
    | { readonly kind: 'set'; readonly field: MouldField; readonly value: number }
    | { readonly kind: 'start'; readonly start: MouldStart }
    | { readonly kind: 'theme'; readonly theme: ThemeName }
    | { readonly kind: 'load'; readonly mould: Omit<Mould, 'sources'> }
    | { readonly kind: 'source'; readonly param: MouldSource; readonly source: string | null };

export const fittedMould = (field: MouldField, value: number): number => {
    const { min, max, step } = MOULD_FIELDS[field];
    const inside = clamp(value, min, max);

    return step >= 1 ? Math.round(inside / step) * step : inside;
};

const warmed = (mould: Mould): Mould =>
    mould.warm >= mould.fade ? mould : { ...mould, warm: fittedMould('warm', mould.fade) };

export const reduceMould = (mould: Mould, command: MouldCommand): Mould => {
    switch (command.kind) {
        case 'set': {
            const value = fittedMould(command.field, command.value);

            return !Number.isFinite(command.value) || mould[command.field] === value
                ? mould
                : warmed({ ...mould, [command.field]: value });
        }
        case 'start':
            return command.start === mould.start ? mould : { ...mould, start: command.start };
        case 'theme':
            return command.theme === mould.theme ? mould : { ...mould, theme: command.theme };
        case 'load':
            return warmed({ ...command.mould, sources: mould.sources });
        case 'source':
            return mould.sources[command.param] === command.source
                ? mould
                : { ...mould, sources: { ...mould.sources, [command.param]: command.source } };
    }
};

const field = (value: object, key: string): unknown =>
    Object.entries(value).find(([name]) => name === key)?.[1];

export const parseMould = (value: unknown): Mould => {
    if (typeof value !== 'object' || value === null) {
        return defaultMould;
    }

    const number = (key: MouldField) => {
        const read = field(value, key);

        return typeof read === 'number' && Number.isFinite(read)
            ? fittedMould(key, read)
            : defaultMould[key];
    };
    const sources = field(value, 'sources');
    const source = (name: MouldSource) => {
        const read = typeof sources === 'object' && sources !== null ? field(sources, name) : null;

        return typeof read === 'string' ? read : null;
    };
    const theme = field(value, 'theme');
    const start = field(value, 'start');

    return warmed({
        start: MOULD_STARTS.find(each => each === start) ?? defaultMould.start,
        theme: typeof theme === 'string' && isThemeName(theme) ? theme : defaultMould.theme,
        count: number('count'),
        grain: number('grain'),
        angle: number('angle'),
        reach: number('reach'),
        turn: number('turn'),
        speed: number('speed'),
        deposit: number('deposit'),
        decay: number('decay'),
        spread: number('spread'),
        wander: number('wander'),
        pull: number('pull'),
        rate: number('rate'),
        warm: number('warm'),
        fade: number('fade'),
        exposure: number('exposure'),
        sources: {
            in: source('in'),
            angle: source('angle'),
            reach: source('reach'),
            turn: source('turn'),
            speed: source('speed'),
            deposit: source('deposit'),
            decay: source('decay'),
            spread: source('spread'),
            wander: source('wander'),
            pull: source('pull'),
            exposure: source('exposure'),
        },
    });
};
