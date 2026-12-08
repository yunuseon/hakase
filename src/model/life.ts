import { clamp } from '../lib/math.ts';
import { isThemeName, type ThemeName } from './sketch/themes/registry.ts';

export const LIFE_SEEDS = ['soup', 'picture', 'empty'] as const;
type LifeSeed = (typeof LIFE_SEEDS)[number];

type Rule = { readonly born: readonly number[]; readonly stays: readonly number[] };

export const LIFE_RULES = {
    life: { born: [3], stays: [2, 3] },
    highlife: { born: [3, 6], stays: [2, 3] },
    seeds: { born: [2], stays: [] },
    'day & night': { born: [3, 6, 7, 8], stays: [3, 4, 6, 7, 8] },
    morley: { born: [3, 6, 8], stays: [2, 4, 5] },
    maze: { born: [3], stays: [1, 2, 3, 4, 5] },
    coral: { born: [3], stays: [4, 5, 6, 7, 8] },
    amoeba: { born: [3, 5, 7], stays: [1, 3, 5, 8] },
} as const satisfies Record<string, Rule>;
export type LifeRule = keyof typeof LIFE_RULES;
const RULE_NAMES = [
    'life',
    'highlife',
    'seeds',
    'day & night',
    'morley',
    'maze',
    'coral',
    'amoeba',
] as const satisfies readonly LifeRule[];
export const LIFE_RULE_NAMES: readonly LifeRule[] = RULE_NAMES;
export const isLifeRule = (value: string): value is LifeRule =>
    RULE_NAMES.some(name => name === value);

const maskOf = (counts: readonly number[]) => counts.reduce((mask, n) => mask | (1 << n), 0);

export const ruleMasks = (rule: LifeRule): { readonly born: number; readonly stays: number } => ({
    born: maskOf(LIFE_RULES[rule].born),
    stays: maskOf(LIFE_RULES[rule].stays),
});

export const lifeStep = (cells: Uint8Array, side: number, rule: LifeRule): Uint8Array => {
    const { born, stays } = ruleMasks(rule);

    return cells.map((alive, index) => {
        const x = index % side;
        const y = Math.floor(index / side);
        let around = 0;

        for (let dy = -1; dy <= 1; dy++) {
            for (let dx = -1; dx <= 1; dx++) {
                if (dx !== 0 || dy !== 0) {
                    around +=
                        cells[((y + dy + side) % side) * side + ((x + dx + side) % side)] ?? 0;
                }
            }
        }

        return ((alive === 1 ? stays : born) >> around) & 1;
    });
};

type Range = { readonly min: number; readonly max: number; readonly step: number };

const range = (min: number, max: number, step: number): Range => ({ min, max, step });

export const LIFE_FIELDS = {
    grain: range(32, 256, 8),
    rate: range(2, 60, 1),
    warm: range(0, 4, 0.05),
    fade: range(0.02, 0.5, 0.01),
    density: range(0, 1, 0.01),
    feed: range(0, 1, 0.01),
    threshold: range(0, 1, 0.01),
    starve: range(0, 1, 0.01),
    splash: range(1, 16, 0.5),
    glow: range(0, 1, 0.01),
    trail: range(0, 1, 0.01),
    gap: range(0, 0.45, 0.01),
} as const satisfies Record<string, Range>;
export type LifeField = keyof typeof LIFE_FIELDS;
const LIFE_FIELD_NAMES = [
    'grain',
    'rate',
    'warm',
    'fade',
    'density',
    'feed',
    'threshold',
    'starve',
    'splash',
    'glow',
    'trail',
    'gap',
] as const satisfies readonly LifeField[];
export const isLifeField = (value: string): value is LifeField =>
    LIFE_FIELD_NAMES.some(name => name === value);

export const LIFE_STEERING = ['density', 'feed', 'threshold', 'splash', 'starve'] as const;
export const LIFE_DRIVES = [...LIFE_STEERING, 'glow', 'trail'] as const;
export type LifeDrive = (typeof LIFE_DRIVES)[number];

const LIFE_SOURCES = ['in', 'drop', ...LIFE_DRIVES] as const;
type LifeSource = (typeof LIFE_SOURCES)[number];
export const isLifeSource = (value: string): value is LifeSource =>
    LIFE_SOURCES.some(name => name === value);

export type Life = {
    readonly rule: LifeRule;
    readonly seed: LifeSeed;
    readonly theme: ThemeName;
    readonly sources: Readonly<Record<LifeSource, string | null>>;
} & Readonly<Record<LifeField, number>>;

const NO_SOURCES = {
    in: null,
    drop: null,
    density: null,
    feed: null,
    threshold: null,
    starve: null,
    splash: null,
    glow: null,
    trail: null,
} as const satisfies Record<LifeSource, null>;

export const defaultLife: Life = {
    rule: 'life',
    seed: 'soup',
    theme: 'phosphor',
    grain: 96,
    rate: 12,
    warm: 1,
    fade: 0.12,
    density: 0.3,
    feed: 0,
    threshold: 0.5,
    starve: 0,
    splash: 4,
    glow: 0.5,
    trail: 0.4,
    gap: 0.12,
    sources: NO_SOURCES,
};

type LifeExample = {
    readonly id: string;
    readonly label: string;
    readonly summary: string;
    readonly life: Omit<Life, 'sources'>;
};

const example = (
    id: string,
    label: string,
    summary: string,
    fields: Partial<Omit<Life, 'sources'>>,
): LifeExample => {
    const { sources: _, ...base } = defaultLife;

    return { id, label, summary, life: { ...base, ...fields } };
};

export const LIFE_EXAMPLES = [
    example('conway', 'Conway', 'The classic rule on a random soup, glowing green.', {}),
    example('highlife', 'Highlife', 'Conway with one more birth: replicators appear.', {
        rule: 'highlife',
        theme: 'dusk',
        density: 0.35,
    }),
    example('night', 'Day & night', 'A symmetric rule: islands of life and of death.', {
        rule: 'day & night',
        theme: 'ice',
        density: 0.5,
        grain: 128,
        trail: 0.2,
    }),
    example('coral', 'Coral', 'Slow growth that keeps what it builds.', {
        rule: 'coral',
        theme: 'ember',
        density: 0.08,
        rate: 8,
    }),
    example('fed', 'Fed', 'Born in the bright parts of the picture plugged into it.', {
        seed: 'picture',
        feed: 0.25,
        threshold: 0.4,
        starve: 0.4,
        density: 0.6,
    }),
] as const satisfies readonly LifeExample[];

export const lifeExampleOf = (id: string): Omit<Life, 'sources'> | null =>
    LIFE_EXAMPLES.find(each => each.id === id)?.life ?? null;

export type LifeCommand =
    | { readonly kind: 'set'; readonly field: LifeField; readonly value: number }
    | { readonly kind: 'rule'; readonly rule: LifeRule }
    | { readonly kind: 'seed'; readonly seed: LifeSeed }
    | { readonly kind: 'theme'; readonly theme: ThemeName }
    | { readonly kind: 'load'; readonly life: Omit<Life, 'sources'> }
    | { readonly kind: 'source'; readonly param: LifeSource; readonly source: string | null };

export const fittedLife = (field: LifeField, value: number): number => {
    const { min, max, step } = LIFE_FIELDS[field];
    const inside = clamp(value, min, max);

    return step >= 1 ? Math.round(inside / step) * step : inside;
};

const warmed = (life: Life): Life =>
    life.warm >= life.fade ? life : { ...life, warm: fittedLife('warm', life.fade) };

export const reduceLife = (life: Life, command: LifeCommand): Life => {
    switch (command.kind) {
        case 'set': {
            const value = fittedLife(command.field, command.value);

            return !Number.isFinite(command.value) || life[command.field] === value
                ? life
                : warmed({ ...life, [command.field]: value });
        }
        case 'rule':
            return command.rule === life.rule ? life : { ...life, rule: command.rule };
        case 'seed':
            return command.seed === life.seed ? life : { ...life, seed: command.seed };
        case 'theme':
            return command.theme === life.theme ? life : { ...life, theme: command.theme };
        case 'load':
            return warmed({ ...command.life, sources: life.sources });
        case 'source':
            return life.sources[command.param] === command.source
                ? life
                : { ...life, sources: { ...life.sources, [command.param]: command.source } };
    }
};

const field = (value: object, key: string): unknown =>
    Object.entries(value).find(([name]) => name === key)?.[1];

export const parseLife = (value: unknown): Life => {
    if (typeof value !== 'object' || value === null) {
        return defaultLife;
    }

    const number = (key: LifeField) => {
        const read = field(value, key);

        return typeof read === 'number' && Number.isFinite(read)
            ? fittedLife(key, read)
            : defaultLife[key];
    };
    const sources = field(value, 'sources');
    const source = (name: LifeSource) => {
        const read = typeof sources === 'object' && sources !== null ? field(sources, name) : null;

        return typeof read === 'string' ? read : null;
    };
    const theme = field(value, 'theme');
    const rule = field(value, 'rule');
    const seed = field(value, 'seed');

    return warmed({
        rule: typeof rule === 'string' && isLifeRule(rule) ? rule : defaultLife.rule,
        seed: LIFE_SEEDS.find(each => each === seed) ?? defaultLife.seed,
        theme: typeof theme === 'string' && isThemeName(theme) ? theme : defaultLife.theme,
        grain: number('grain'),
        rate: number('rate'),
        warm: number('warm'),
        fade: number('fade'),
        density: number('density'),
        feed: number('feed'),
        threshold: number('threshold'),
        starve: number('starve'),
        splash: number('splash'),
        glow: number('glow'),
        trail: number('trail'),
        gap: number('gap'),
        sources: {
            in: source('in'),
            drop: source('drop'),
            density: source('density'),
            feed: source('feed'),
            threshold: source('threshold'),
            starve: source('starve'),
            splash: source('splash'),
            glow: source('glow'),
            trail: source('trail'),
        },
    });
};
