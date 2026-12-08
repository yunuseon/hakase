import { isShaderExample, SHADER_EXAMPLES, type ShaderExample } from './shader-examples.ts';
import { themes } from './model/sketch/themes/registry.ts';

const PICTURE_PEDAL_KINDS = [
    'colourmap',
    'kaleido',
    'feedback',
    'mix',
    'blur',
    'noise',
    'shader',
] as const;
export type PicturePedalKind = (typeof PICTURE_PEDAL_KINDS)[number];

const SOUND_PEDAL_KINDS = [
    'filter',
    'echo',
    'chorus',
    'drive',
    'crush',
    'tremolo',
    'pump',
] as const;
export type SoundPedalKind = (typeof SOUND_PEDAL_KINDS)[number];

export const PEDAL_KINDS = [...PICTURE_PEDAL_KINDS, ...SOUND_PEDAL_KINDS] as const;
export type PedalKind = (typeof PEDAL_KINDS)[number];

export const isPicturePedal = (value: string): value is PicturePedalKind =>
    PICTURE_PEDAL_KINDS.some(kind => kind === value);

export const isSoundPedal = (value: string): value is SoundPedalKind =>
    SOUND_PEDAL_KINDS.some(kind => kind === value);

export const isPedalKind = (value: string): value is PedalKind =>
    PEDAL_KINDS.some(kind => kind === value);

type KnobSpec = {
    readonly name: string;
    readonly min: number;
    readonly max: number;
    readonly step: number;
    readonly initial: number;
};

type PedalSpec = {
    readonly medium: 'picture' | 'sound';
    readonly title: string;
    readonly summary: string;
    readonly inputs: readonly string[];
    readonly knobs: readonly KnobSpec[];
    readonly choices: readonly string[];
    readonly icon: string;
};

const knob = (name: string, min: number, max: number, initial: number, step = 0.01): KnobSpec => ({
    name,
    min,
    max,
    step,
    initial,
});

const MIX_MODES = ['over', 'add', 'screen', 'multiply', 'difference'] as const;

const NOISES = ['perlin', 'simplex', 'value', 'worley'] as const;

// The index of a choice is what its shader reads, so the order of each list is load-bearing.
export const PEDALS = {
    colourmap: {
        medium: 'picture',
        title: 'Colour map',
        summary: 'Repaints the picture through a theme: its brightness picks the colour.',
        inputs: ['in'],
        knobs: [knob('amount', 0, 1, 1), knob('offset', -1, 1, 0)],
        choices: Object.keys(themes),
        icon: 'M4 18a8 8 0 0 1 16 0M7 18a5 5 0 0 1 10 0M10 18a2 2 0 0 1 4 0',
    },
    shader: {
        medium: 'picture',
        title: 'Shader',
        summary: 'A pedal you write: WGSL that reads its two pictures, four knobs and the moment.',
        inputs: ['a', 'b'],
        knobs: [
            knob('k1', 0, 1, 0.5),
            knob('k2', 0, 1, 0.5),
            knob('k3', 0, 1, 0.5),
            knob('k4', 0, 1, 0.5),
        ],
        choices: Object.keys(themes),
        icon: 'M8 7l-5 5 5 5M16 7l5 5-5 5M14 5l-4 14',
    },
    kaleido: {
        medium: 'picture',
        title: 'Kaleidoscope',
        summary: 'Folds the picture into mirrored slices around a centre.',
        inputs: ['in'],
        knobs: [
            knob('segments', 2, 12, 6, 1),
            knob('rotate', 0, 1, 0),
            knob('x', -1, 1, 0),
            knob('y', -1, 1, 0),
        ],
        choices: ['mirror', 'turn'],
        icon: 'M12 3v18M4.2 7.5l15.6 9M4.2 16.5l15.6-9',
    },
    feedback: {
        medium: 'picture',
        title: 'Feedback',
        summary: 'Lays the picture over its own last frame, zoomed, turned and fading.',
        inputs: ['in'],
        knobs: [
            knob('decay', 0, 0.99, 0.9),
            knob('zoom', 0.9, 1.1, 1.02, 0.001),
            knob('rotate', -0.1, 0.1, 0.01, 0.001),
            knob('x', -0.05, 0.05, 0, 0.001),
            knob('y', -0.05, 0.05, 0, 0.001),
        ],
        choices: [],
        icon: 'M12 4a8 8 0 1 0 8 8M12 8a4 4 0 1 0 4 4M20 4v4h-4',
    },
    mix: {
        medium: 'picture',
        title: 'Mix',
        summary: 'Blends two pictures, the second over the first.',
        inputs: ['a', 'b'],
        knobs: [knob('amount', 0, 1, 0.5)],
        choices: MIX_MODES,
        icon: 'M9 12a5 5 0 1 0 0 0.01M15 12a5 5 0 1 0 0 0.01',
    },
    blur: {
        medium: 'picture',
        title: 'Blur',
        summary: 'Softens the picture.',
        inputs: ['in'],
        knobs: [knob('radius', 0, 1, 0.2)],
        choices: [],
        icon: 'M12 3c4 5 6 8 6 11a6 6 0 0 1-12 0c0-3 2-6 6-11z',
    },
    noise: {
        medium: 'picture',
        title: 'Noise',
        summary:
            'Makes a picture of noise, its brightness the height: fold turns clouds into turbulence and then ridges, warp marbles it.',
        inputs: [],
        knobs: [
            knob('scale', 0.5, 16, 3),
            knob('octaves', 1, 8, 4, 1),
            knob('roughness', 0.2, 0.8, 0.5),
            knob('fold', 0, 1, 0),
            knob('warp', 0, 2, 0),
            knob('speed', 0, 8, 1, 1),
            knob('seed', 0, 99, 0, 1),
        ],
        choices: NOISES,
        icon: 'M3 14c2-4 3 2 5-2s3-6 5-2 2 5 4 1 2-3 4-1M3 19c3-2 4 1 7-1s4-3 7 0 3 1 4 0',
    },
    filter: {
        medium: 'sound',
        title: 'Filter',
        summary:
            'Lets through the lows, the highs or a band; resonance makes it sing at the cutoff.',
        inputs: ['in'],
        knobs: [knob('cutoff', 0, 1, 0.6), knob('resonance', 0, 1, 0.2), knob('mix', 0, 1, 1)],
        choices: ['lowpass', 'highpass', 'bandpass'],
        icon: 'M3 8h8c3 0 4 2 5 5s2 5 5 5',
    },
    echo: {
        medium: 'sound',
        title: 'Echo',
        summary:
            "Echoes the sound a number of the clock's ticks later, each echo darker and fainter.",
        inputs: ['in'],
        knobs: [
            knob('ticks', 1, 16, 3, 1),
            knob('feedback', 0, 0.95, 0.4),
            knob('tone', 0, 1, 0.6),
            knob('mix', 0, 1, 0.35),
        ],
        choices: ['mono', 'ping-pong'],
        icon: 'M4 12h3M10 12h3M16 12h2M20 12h1M4 8v8M10 9v6M16 10v4M20 11v2',
    },
    chorus: {
        medium: 'sound',
        title: 'Chorus',
        summary:
            'Doubles the sound with a copy whose delay wavers, so it shimmers; flanger feeds it back.',
        inputs: ['in'],
        knobs: [knob('rate', 0.05, 5, 0.6), knob('depth', 0, 1, 0.5), knob('mix', 0, 1, 0.5)],
        choices: ['chorus', 'flanger'],
        icon: 'M3 10c3-4 6 4 9 0s6 4 9 0M3 15c3-4 6 4 9 0s6 4 9 0',
    },
    drive: {
        medium: 'sound',
        title: 'Drive',
        summary: 'Pushes the sound into a curve that rounds, clips or folds it, for grit.',
        inputs: ['in'],
        knobs: [knob('amount', 0, 1, 0.4), knob('tone', 0, 1, 0.6), knob('mix', 0, 1, 1)],
        choices: ['soft', 'hard', 'fold'],
        icon: 'M3 16c3 0 4-8 6-8h6c2 0 3 8 6 8',
    },
    crush: {
        medium: 'sound',
        title: 'Crush',
        summary: 'Rounds the sound to a few levels, the lo-fi grit of old samplers.',
        inputs: ['in'],
        knobs: [knob('bits', 1, 16, 6, 1), knob('mix', 0, 1, 1)],
        choices: [],
        icon: 'M3 17h4v-4h4V9h4V5h6',
    },
    tremolo: {
        medium: 'sound',
        title: 'Tremolo',
        summary: 'Swells the sound up and down, and with pan swings it from side to side.',
        inputs: ['in'],
        knobs: [knob('rate', 0.1, 16, 4), knob('depth', 0, 1, 0.5), knob('pan', 0, 1, 0)],
        choices: [],
        icon: 'M3 12c2-6 4-6 6 0s4 6 6 0 4-6 6 0',
    },
    pump: {
        medium: 'sound',
        title: 'Pump',
        summary:
            'Ducks the sound on every kick of its key and lets it swell back, the breathing of a sidechain.',
        inputs: ['in', 'key'],
        knobs: [knob('depth', 0, 1, 0.75), knob('release', 0.05, 0.6, 0.22)],
        choices: [],
        icon: 'M3 6v12c3-10 5-12 6-12v12c3-10 5-12 6-12v12c3-10 4-12 6-12',
    },
} satisfies Record<PedalKind, PedalSpec>;

type PedalCore = {
    readonly values: Readonly<Record<string, number>>;
    readonly choice: string;
    readonly sources: Readonly<Record<string, string | null>>;
};

export type Pedal =
    | (PedalCore & { readonly kind: Exclude<PedalKind, 'shader'> })
    | (PedalCore & {
          readonly kind: 'shader';
          readonly code: string;
          readonly example: ShaderExample | null;
      });

export const DEFAULT_PEDAL_CODE = SHADER_EXAMPLES.swirl.code;

export const codeOf = (pedal: Pedal): string =>
    pedal.kind !== 'shader'
        ? ''
        : pedal.example === null
          ? pedal.code
          : SHADER_EXAMPLES[pedal.example].code;

export const exampleOf = (pedal: Pedal): ShaderExample | null =>
    pedal.kind === 'shader' ? pedal.example : null;

export const SHADER_CODE = 'code';

const paramsOf = (kind: PedalKind): readonly string[] => [
    ...PEDALS[kind].inputs,
    ...(kind === 'shader' ? [SHADER_CODE] : []),
    ...PEDALS[kind].knobs.map(({ name }) => name),
];

const coreOf = (kind: PedalKind): PedalCore => ({
    values: Object.fromEntries(PEDALS[kind].knobs.map(({ name, initial }) => [name, initial])),
    choice: PEDALS[kind].choices[0] ?? '',
    sources: Object.fromEntries(paramsOf(kind).map(param => [param, null])),
});

export const defaultPedal = (kind: PedalKind): Pedal =>
    kind === 'shader'
        ? { kind, ...coreOf(kind), code: DEFAULT_PEDAL_CODE, example: null }
        : { kind, ...coreOf(kind) };

// Read by entry, never record[name]: a name from storage could be "constructor", which every object has.
const entry = (record: object, key: string): unknown =>
    Object.entries(record).find(([name]) => name === key)?.[1];

const specOf = (kind: PedalKind, name: string) =>
    PEDALS[kind].knobs.find(spec => spec.name === name);

const clamped = ({ min, max, step }: KnobSpec, value: number) => {
    const inside = Math.min(max, Math.max(min, value));

    return step >= 1 ? Math.round(inside) : inside;
};

export const valueOf = (pedal: Pedal, name: string): number => {
    const value = entry(pedal.values, name);
    const spec = specOf(pedal.kind, name);

    return typeof value === 'number' && spec !== undefined ? value : (spec?.initial ?? 0);
};

export const sourceOf = (pedal: Pedal, param: string): string | null => {
    const source = entry(pedal.sources, param);

    return typeof source === 'string' ? source : null;
};

export type PedalCommand =
    | { readonly kind: 'value'; readonly name: string; readonly value: number }
    | { readonly kind: 'choice'; readonly choice: string }
    | { readonly kind: 'source'; readonly param: string; readonly source: string | null }
    | { readonly kind: 'code'; readonly code: string }
    | { readonly kind: 'example'; readonly example: ShaderExample | null }
    | { readonly kind: 'own'; readonly code: string };

export const reducePedal = (pedal: Pedal, command: PedalCommand): Pedal => {
    switch (command.kind) {
        case 'value': {
            const spec = specOf(pedal.kind, command.name);

            if (spec === undefined || !Number.isFinite(command.value)) {
                return pedal;
            }

            const value = clamped(spec, command.value);

            return value === valueOf(pedal, command.name)
                ? pedal
                : { ...pedal, values: { ...pedal.values, [command.name]: value } };
        }
        case 'choice':
            return command.choice === pedal.choice ||
                !PEDALS[pedal.kind].choices.some(choice => choice === command.choice)
                ? pedal
                : { ...pedal, choice: command.choice };
        case 'source': {
            if (
                !paramsOf(pedal.kind).includes(command.param) ||
                sourceOf(pedal, command.param) === command.source
            ) {
                return pedal;
            }

            const sources = { ...pedal.sources, [command.param]: command.source };

            return pedal.kind === 'shader' &&
                command.param === SHADER_CODE &&
                command.source !== null
                ? { ...pedal, sources, example: null }
                : { ...pedal, sources };
        }
        case 'code':
            return pedal.kind !== 'shader' || pedal.example !== null || pedal.code === command.code
                ? pedal
                : { ...pedal, code: command.code };
        case 'example':
            return pedal.kind !== 'shader' ||
                (pedal.example === command.example && sourceOf(pedal, SHADER_CODE) === null)
                ? pedal
                : {
                      ...pedal,
                      example: command.example,
                      sources: { ...pedal.sources, [SHADER_CODE]: null },
                  };
        case 'own':
            return pedal.kind !== 'shader' ||
                (pedal.example === null &&
                    sourceOf(pedal, SHADER_CODE) === null &&
                    pedal.code === command.code)
                ? pedal
                : {
                      ...pedal,
                      code: command.code,
                      example: null,
                      sources: { ...pedal.sources, [SHADER_CODE]: null },
                  };
    }
};

export const parsePedal = (kind: PedalKind, value: unknown): Pedal => {
    const empty = defaultPedal(kind);

    if (typeof value !== 'object' || value === null) {
        return empty;
    }

    const values = entry(value, 'values');
    const choice = entry(value, 'choice');
    const sources = entry(value, 'sources');
    const code = entry(value, 'code');
    const example = entry(value, 'example');
    const core: PedalCore = {
        values: Object.fromEntries(
            PEDALS[kind].knobs.map(spec => {
                const saved =
                    typeof values === 'object' && values !== null
                        ? entry(values, spec.name)
                        : undefined;

                return [
                    spec.name,
                    typeof saved === 'number' && Number.isFinite(saved)
                        ? clamped(spec, saved)
                        : spec.initial,
                ];
            }),
        ),
        choice:
            typeof choice === 'string' && PEDALS[kind].choices.some(option => option === choice)
                ? choice
                : empty.choice,
        sources: Object.fromEntries(
            paramsOf(kind).map(param => {
                const saved =
                    typeof sources === 'object' && sources !== null
                        ? entry(sources, param)
                        : undefined;

                return [param, typeof saved === 'string' ? saved : null];
            }),
        ),
    };

    return kind === 'shader'
        ? {
              kind,
              ...core,
              code: typeof code === 'string' ? code : DEFAULT_PEDAL_CODE,
              example: isShaderExample(example) ? example : null,
          }
        : { kind, ...core };
};

export const parseStoredPedal = (value: unknown): Pedal | null => {
    const kind = typeof value === 'object' && value !== null ? entry(value, 'kind') : undefined;

    return typeof kind === 'string' && isPedalKind(kind) ? parsePedal(kind, value) : null;
};
