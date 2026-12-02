import { clamp } from '../lib/math.ts';
import { isThemeName, type ThemeName } from './sketch/themes/registry.ts';

export const FIELDS = ['noise', 'picture', 'plate'] as const;
export type Field = (typeof FIELDS)[number];

export const FLOWS = ['downhill', 'uphill', 'along'] as const;
export type Flow = (typeof FLOWS)[number];

export const EMITTERS = ['everywhere', 'centre', 'ring', 'top', 'bottom', 'bright'] as const;
export type Emitter = (typeof EMITTERS)[number];

export const COLOURINGS = ['age', 'speed'] as const;
export type Colouring = (typeof COLOURINGS)[number];

export const PARTICLE_CHOICES = {
    field: FIELDS,
    flow: FLOWS,
    emitter: EMITTERS,
    colouring: COLOURINGS,
} as const;
export type ParticleChoice = keyof typeof PARTICLE_CHOICES;
export const PARTICLE_CHOICE_NAMES = [
    'field',
    'flow',
    'emitter',
    'colouring',
] as const satisfies readonly ParticleChoice[];
export const isParticleChoice = (value: string): value is ParticleChoice =>
    PARTICLE_CHOICE_NAMES.some(name => name === value);

type Range = { readonly min: number; readonly max: number; readonly step: number };

const range = (min: number, max: number, step: number): Range => ({ min, max, step });

export const PARTICLE_FIELDS = {
    count: range(1000, 200_000, 1000),
    life: range(0.02, 1, 0.01),
    force: range(0, 4, 0.01),
    scale: range(0.2, 8, 0.01),
    turns: range(0, 8, 1),
    fall: range(-2, 2, 0.01),
    spread: range(0, 1, 0.01),
    spray: range(0, 4, 0.01),
    m: range(1, 9, 1),
    n: range(1, 9, 1),
    shake: range(0, 2, 0.01),
    size: range(0.5, 12, 0.1),
    opacity: range(0.02, 1, 0.01),
    streak: range(0, 1, 0.01),
    steps: range(8, 256, 1),
} as const satisfies Record<string, Range>;
export type ParticleField = keyof typeof PARTICLE_FIELDS;
export const PARTICLE_FIELD_NAMES = [
    'count',
    'life',
    'force',
    'scale',
    'turns',
    'fall',
    'spread',
    'spray',
    'm',
    'n',
    'shake',
    'size',
    'opacity',
    'streak',
    'steps',
] as const satisfies readonly ParticleField[];
export const isParticleField = (value: string): value is ParticleField =>
    PARTICLE_FIELD_NAMES.some(name => name === value);

export const PARTICLE_DRIVES = [
    'force',
    'life',
    'size',
    'fall',
    'scale',
    'turns',
    'spread',
    'spray',
    'shake',
    'opacity',
    'streak',
] as const;
export type ParticleDrive = (typeof PARTICLE_DRIVES)[number];

export const PARTICLE_MODES = ['m', 'n'] as const;
export type ParticleMode = (typeof PARTICLE_MODES)[number];

export const PARTICLE_SOURCES = ['in', ...PARTICLE_DRIVES, ...PARTICLE_MODES, 'burst'] as const;
export type ParticleSource = (typeof PARTICLE_SOURCES)[number];
export const isParticleSource = (value: string): value is ParticleSource =>
    PARTICLE_SOURCES.some(name => name === value);

export type Particles = {
    readonly field: Field;
    readonly flow: Flow;
    readonly emitter: Emitter;
    readonly colouring: Colouring;
    readonly theme: ThemeName;
    readonly sources: Readonly<Record<ParticleSource, string | null>>;
} & Readonly<Record<ParticleField, number>>;

const NO_SOURCES = {
    in: null,
    force: null,
    life: null,
    size: null,
    fall: null,
    scale: null,
    turns: null,
    spread: null,
    spray: null,
    shake: null,
    opacity: null,
    streak: null,
    m: null,
    n: null,
    burst: null,
} as const satisfies Record<ParticleSource, null>;

export const defaultParticles: Particles = {
    field: 'noise',
    flow: 'downhill',
    emitter: 'bottom',
    colouring: 'age',
    theme: 'ember',
    count: 60_000,
    life: 0.35,
    force: 1,
    scale: 1.6,
    turns: 1,
    fall: -0.5,
    spread: 0.4,
    spray: 0,
    m: 3,
    n: 5,
    shake: 0.6,
    size: 1.6,
    opacity: 0.35,
    streak: 0.2,
    steps: 64,
    sources: NO_SOURCES,
};

export type ParticleExample = {
    readonly id: string;
    readonly label: string;
    readonly summary: string;
    readonly particles: Omit<Particles, 'sources'>;
};

const example = (
    id: string,
    label: string,
    summary: string,
    fields: Partial<Omit<Particles, 'sources'>>,
): ParticleExample => {
    const { sources: _, ...base } = defaultParticles;

    return { id, label, summary, particles: { ...base, ...fields } };
};

export const PARTICLE_EXAMPLES = [
    example('smoke', 'Smoke', 'Rising from the bottom edge through swirling noise.', {}),
    example(
        'sand',
        'Sand',
        'Poured everywhere, settling downhill into the dark of the picture it reads.',
        {
            field: 'picture',
            flow: 'downhill',
            emitter: 'everywhere',
            colouring: 'speed',
            theme: 'dusk',
            count: 100_000,
            life: 0.5,
            force: 1.2,
            fall: 0,
            size: 1.2,
            opacity: 0.5,
            streak: 0.05,
        },
    ),
    example('sparks', 'Sparks', 'Thrown from the centre, falling; a bit on burst times them.', {
        emitter: 'centre',
        colouring: 'age',
        count: 20_000,
        life: 0.2,
        force: 0.4,
        scale: 3,
        turns: 2,
        fall: 1.4,
        spread: 0.05,
        spray: 2.6,
        size: 2,
        opacity: 0.8,
        streak: 0.4,
        steps: 32,
    }),
    example(
        'plate',
        'Plate',
        'Sand on a vibrating plate, thrown off what moves and gathered on the lines that stay still; m and n pick the figure.',
        {
            field: 'plate',
            emitter: 'everywhere',
            colouring: 'age',
            theme: 'ice',
            shake: 0.4,
            count: 120_000,
            life: 1,
            force: 1,
            fall: 0,
            size: 1.6,
            opacity: 0.8,
            streak: 0,
            steps: 64,
        },
    ),
    example('contours', 'Contours', 'Flowing along the contour lines of a picture.', {
        field: 'picture',
        flow: 'along',
        emitter: 'bright',
        colouring: 'speed',
        theme: 'ice',
        count: 80_000,
        life: 0.4,
        force: 1.5,
        fall: 0,
        size: 1.2,
        opacity: 0.4,
        streak: 0.3,
    }),
] as const satisfies readonly ParticleExample[];

export const particleExampleOf = (id: string): Omit<Particles, 'sources'> | null =>
    PARTICLE_EXAMPLES.find(each => each.id === id)?.particles ?? null;

export type ParticlesCommand =
    | { readonly kind: 'set'; readonly field: ParticleField; readonly value: number }
    | { readonly kind: 'field'; readonly field: Field }
    | { readonly kind: 'flow'; readonly flow: Flow }
    | { readonly kind: 'emitter'; readonly emitter: Emitter }
    | { readonly kind: 'colouring'; readonly colouring: Colouring }
    | { readonly kind: 'theme'; readonly theme: ThemeName }
    | { readonly kind: 'load'; readonly particles: Omit<Particles, 'sources'> }
    | { readonly kind: 'source'; readonly param: ParticleSource; readonly source: string | null };

export const fittedParticle = (field: ParticleField, value: number): number => {
    const { min, max, step } = PARTICLE_FIELDS[field];
    const inside = clamp(value, min, max);

    return step >= 1 ? Math.round(inside / step) * step : inside;
};

export const reduceParticles = (particles: Particles, command: ParticlesCommand): Particles => {
    switch (command.kind) {
        case 'set': {
            const value = fittedParticle(command.field, command.value);

            return !Number.isFinite(command.value) || particles[command.field] === value
                ? particles
                : { ...particles, [command.field]: value };
        }
        case 'field':
            return command.field === particles.field
                ? particles
                : { ...particles, field: command.field };
        case 'flow':
            return command.flow === particles.flow
                ? particles
                : { ...particles, flow: command.flow };
        case 'emitter':
            return command.emitter === particles.emitter
                ? particles
                : { ...particles, emitter: command.emitter };
        case 'colouring':
            return command.colouring === particles.colouring
                ? particles
                : { ...particles, colouring: command.colouring };
        case 'theme':
            return command.theme === particles.theme
                ? particles
                : { ...particles, theme: command.theme };
        case 'load':
            return { ...command.particles, sources: particles.sources };
        case 'source':
            return particles.sources[command.param] === command.source
                ? particles
                : {
                      ...particles,
                      sources: { ...particles.sources, [command.param]: command.source },
                  };
    }
};

const field = (value: object, key: string): unknown =>
    Object.entries(value).find(([name]) => name === key)?.[1];

const chosen = <T extends string>(options: readonly T[], read: unknown, fallback: T): T =>
    options.find(option => option === read) ?? fallback;

export const parseParticles = (value: unknown): Particles => {
    if (typeof value !== 'object' || value === null) {
        return defaultParticles;
    }

    const number = (key: ParticleField) => {
        const read = field(value, key);

        return typeof read === 'number' && Number.isFinite(read)
            ? fittedParticle(key, read)
            : defaultParticles[key];
    };
    const sources = field(value, 'sources');
    const source = (name: ParticleSource) => {
        const read = typeof sources === 'object' && sources !== null ? field(sources, name) : null;

        return typeof read === 'string' ? read : null;
    };
    const theme = field(value, 'theme');

    return {
        field: chosen(FIELDS, field(value, 'field'), defaultParticles.field),
        flow: chosen(FLOWS, field(value, 'flow'), defaultParticles.flow),
        emitter: chosen(EMITTERS, field(value, 'emitter'), defaultParticles.emitter),
        colouring: chosen(COLOURINGS, field(value, 'colouring'), defaultParticles.colouring),
        theme: typeof theme === 'string' && isThemeName(theme) ? theme : defaultParticles.theme,
        count: number('count'),
        life: number('life'),
        force: number('force'),
        scale: number('scale'),
        turns: number('turns'),
        fall: number('fall'),
        spread: number('spread'),
        spray: number('spray'),
        m: number('m'),
        n: number('n'),
        shake: number('shake'),
        size: number('size'),
        opacity: number('opacity'),
        streak: number('streak'),
        steps: number('steps'),
        sources: {
            in: source('in'),
            force: source('force'),
            life: source('life'),
            size: source('size'),
            fall: source('fall'),
            scale: source('scale'),
            turns: source('turns'),
            spread: source('spread'),
            spray: source('spray'),
            shake: source('shake'),
            opacity: source('opacity'),
            streak: source('streak'),
            m: source('m'),
            n: source('n'),
            burst: source('burst'),
        },
    };
};
