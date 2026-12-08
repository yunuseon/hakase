import { curveOf, type Driver } from '../shared/curve.ts';
import type { Span } from '../shared/schedule.ts';
import { driverAt, sameDriver, type Signal, waveOf } from '../shared/signal.ts';

export const DRUMS = [
    'kick',
    'snare',
    'clap',
    'rim',
    'hat',
    'open',
    'shaker',
    'tom',
    'bell',
] as const;
export type Drum = (typeof DRUMS)[number];
export const isDrum = (value: string): value is Drum => DRUMS.some(drum => drum === value);

export const DRUM_LABELS: Readonly<Record<Drum, string>> = {
    kick: 'kick',
    snare: 'snare',
    clap: 'clap',
    rim: 'rim',
    hat: 'hat',
    open: 'open hat',
    shaker: 'shaker',
    tom: 'tom',
    bell: 'cowbell',
};

export const STEP_COUNTS = [8, 12, 16, 24, 32] as const;
type StepCount = (typeof STEP_COUNTS)[number];
export const isStepCount = (value: number): value is StepCount =>
    STEP_COUNTS.some(count => count === value);

export const REPEATS = [1, 2, 4] as const;
type Repeat = (typeof REPEATS)[number];
export const isRepeat = (value: number): value is Repeat =>
    REPEATS.some(repeat => repeat === value);

export const KITS = ['house', 'classic', 'chip'] as const;
export type KitName = (typeof KITS)[number];
export const isKitName = (value: string): value is KitName => KITS.some(kit => kit === value);

export const TUNES = { min: -12, max: 12 } as const;
export const LENGTHS = { min: 0.15, max: 1.5 } as const;

export const NORMAL = 0.6;
export const ACCENT = 1;
export const MAX_SWING = 0.5;

type Pattern = Readonly<Record<Drum, readonly number[]>>;

export type Drums = {
    readonly kit: KitName;
    readonly tune: number;
    readonly length: number;
    readonly steps: StepCount;
    readonly repeat: Repeat;
    readonly swing: number;
    readonly humanise: number;
    readonly send: number;
    readonly volume: number;
    readonly muted: boolean;
    readonly pattern: Pattern;
    readonly sources: { readonly volume: string | null };
};

const strip = (text: string) =>
    [...text].map(mark => (mark === 'X' ? ACCENT : mark === 'x' ? NORMAL : 0));

const empty = (steps: number): Pattern => ({
    kick: Array.from({ length: steps }, () => 0),
    snare: Array.from({ length: steps }, () => 0),
    clap: Array.from({ length: steps }, () => 0),
    rim: Array.from({ length: steps }, () => 0),
    hat: Array.from({ length: steps }, () => 0),
    open: Array.from({ length: steps }, () => 0),
    shaker: Array.from({ length: steps }, () => 0),
    tom: Array.from({ length: steps }, () => 0),
    bell: Array.from({ length: steps }, () => 0),
});

export const PRESETS = {
    'bass house': {
        ...empty(16),
        kick: strip('X...X...X...X...'),
        clap: strip('....X.......X...'),
        rim: strip('...x......x...x.'),
        hat: strip('x.x.x.x.x.x.x.x.'),
        open: strip('..X...X...X...X.'),
        shaker: strip('.xx..xx..xx..xx.'),
    },
    'deep house': {
        ...empty(16),
        kick: strip('X...X...X...X...'),
        clap: strip('....X.......X...'),
        open: strip('..x...x...x...x.'),
        shaker: strip('xxxxxxxxxxxxxxxx'),
        rim: strip('......x.......x.'),
    },
    chiptune: {
        ...empty(16),
        kick: strip('X.....X...X.....'),
        snare: strip('....X.......X..x'),
        hat: strip('x.x.x.x.x.x.x.x.'),
        open: strip('..............X.'),
    },
    'four on the floor': {
        ...empty(16),
        kick: strip('X...X...X...X...'),
        clap: strip('....X.......X...'),
        hat: strip('..x...x...x...x.'),
        open: strip('..............x.'),
    },
    backbeat: {
        ...empty(16),
        kick: strip('X.......X.x.....'),
        snare: strip('....X.......X...'),
        hat: strip('x.x.x.x.x.x.x.x.'),
    },
    breakbeat: {
        ...empty(16),
        kick: strip('X.........X.....'),
        snare: strip('....X..x.x..X..x'),
        hat: strip('x.x.x.x.x.x.x.X.'),
        tom: strip('..............x.'),
    },
    bossa: {
        ...empty(16),
        kick: strip('X..x..X.X..x..X.'),
        hat: strip('xxxxxxxxxxxxxxxx'),
        bell: strip('x..x..x...x..x..'),
        tom: strip('......x........x'),
    },
} as const satisfies Readonly<Record<string, Pattern>>;

type PresetName = keyof typeof PRESETS;
export const PRESET_NAMES = Object.keys(PRESETS).filter(isPresetName);

export function isPresetName(value: string): value is PresetName {
    return Object.keys(PRESETS).includes(value);
}

export const defaultDrums: Drums = {
    kit: 'house',
    tune: 0,
    length: 0.55,
    steps: 16,
    repeat: 1,
    swing: 0,
    humanise: 1,
    send: 0.3,
    volume: 0.8,
    muted: false,
    pattern: PRESETS.backbeat,
    sources: { volume: null },
};

export type DrumsCommand =
    | { readonly kind: 'tap'; readonly drum: Drum; readonly step: number }
    | {
          readonly kind: 'paint';
          readonly drum: Drum;
          readonly step: number;
          readonly like: { readonly drum: Drum; readonly step: number };
      }
    | { readonly kind: 'kit'; readonly kit: KitName }
    | { readonly kind: 'tune'; readonly tune: number }
    | { readonly kind: 'length'; readonly length: number }
    | { readonly kind: 'steps'; readonly steps: StepCount }
    | { readonly kind: 'repeat'; readonly repeat: Repeat }
    | { readonly kind: 'swing'; readonly swing: number }
    | { readonly kind: 'humanise'; readonly humanise: number }
    | { readonly kind: 'send'; readonly send: number }
    | { readonly kind: 'volume'; readonly volume: number }
    | { readonly kind: 'mute'; readonly muted: boolean }
    | { readonly kind: 'preset'; readonly preset: PresetName }
    | { readonly kind: 'clear' }
    | { readonly kind: 'row'; readonly drum: Drum; readonly text: string }
    | { readonly kind: 'source'; readonly param: 'volume'; readonly source: string | null };

export const rowText = (cells: readonly number[]): string =>
    cells.map(velocity => (velocity >= ACCENT ? 'X' : velocity > 0 ? 'x' : '.')).join('');

export const beatOf = (step: number, steps: number) => Math.floor(step / (steps / 4));

const cycled = (velocity: number) => (velocity === 0 ? NORMAL : velocity < ACCENT ? ACCENT : 0);

const withCell = (drums: Drums, drum: Drum, step: number, velocity: number): Drums =>
    step < 0 || step >= drums.steps || drums.pattern[drum][step] === velocity
        ? drums
        : {
              ...drums,
              pattern: {
                  ...drums.pattern,
                  [drum]: drums.pattern[drum].map((value, index) =>
                      index === step ? velocity : value,
                  ),
              },
          };

export const resampled = (pattern: Pattern, from: number, to: number): Pattern => {
    const row = (values: readonly number[]) =>
        values.reduce<readonly number[]>(
            (made, velocity, step) => {
                const into = Math.round((step * to) / from) % to;

                return velocity === 0
                    ? made
                    : made.map((value, index) =>
                          index === into ? Math.max(value, velocity) : value,
                      );
            },
            Array.from({ length: to }, () => 0),
        );

    return {
        kick: row(pattern.kick),
        snare: row(pattern.snare),
        clap: row(pattern.clap),
        rim: row(pattern.rim),
        hat: row(pattern.hat),
        open: row(pattern.open),
        shaker: row(pattern.shaker),
        tom: row(pattern.tom),
        bell: row(pattern.bell),
    };
};

const within = (value: number, low: number, high: number) =>
    Number.isFinite(value) ? Math.min(high, Math.max(low, value)) : null;

export const reduceDrums = (drums: Drums, command: DrumsCommand): Drums => {
    switch (command.kind) {
        case 'tap':
            return withCell(
                drums,
                command.drum,
                command.step,
                cycled(drums.pattern[command.drum][command.step] ?? 0),
            );
        case 'paint':
            return withCell(
                drums,
                command.drum,
                command.step,
                drums.pattern[command.like.drum][command.like.step] ?? 0,
            );
        case 'steps':
            return command.steps === drums.steps
                ? drums
                : {
                      ...drums,
                      steps: command.steps,
                      pattern: resampled(drums.pattern, drums.steps, command.steps),
                  };
        case 'repeat':
            return command.repeat === drums.repeat ? drums : { ...drums, repeat: command.repeat };
        case 'kit':
            return command.kit === drums.kit ? drums : { ...drums, kit: command.kit };
        case 'tune': {
            const tune = within(command.tune, TUNES.min, TUNES.max);

            return tune === null || tune === drums.tune ? drums : { ...drums, tune };
        }
        case 'length': {
            const length = within(command.length, LENGTHS.min, LENGTHS.max);

            return length === null || length === drums.length ? drums : { ...drums, length };
        }
        case 'humanise': {
            const humanise = within(command.humanise, 0, 2);

            return humanise === null || humanise === drums.humanise
                ? drums
                : { ...drums, humanise };
        }
        case 'send': {
            const send = within(command.send, 0, 1);

            return send === null || send === drums.send ? drums : { ...drums, send };
        }
        case 'swing': {
            const swing = within(command.swing, 0, MAX_SWING);

            return swing === null || swing === drums.swing ? drums : { ...drums, swing };
        }
        case 'volume': {
            const volume = within(command.volume, 0, 1);

            return volume === null || volume === drums.volume ? drums : { ...drums, volume };
        }
        case 'mute':
            return command.muted === drums.muted ? drums : { ...drums, muted: command.muted };
        case 'preset':
            return {
                ...drums,
                pattern: resampled(PRESETS[command.preset], 16, drums.steps),
            };
        case 'clear':
            return { ...drums, pattern: empty(drums.steps) };
        case 'row': {
            const cells = strip(command.text.padEnd(drums.steps, '.').slice(0, drums.steps));

            return rowText(cells) === rowText(drums.pattern[command.drum])
                ? drums
                : { ...drums, pattern: { ...drums.pattern, [command.drum]: cells } };
        }
        case 'source':
            return drums.sources.volume === command.source
                ? drums
                : { ...drums, sources: { volume: command.source } };
    }
};

export type Kit = { readonly drums: Drums; readonly volume: Driver | null };

export const kitOf = (drums: Drums, signals: ReadonlyMap<string, Signal>): Kit => ({
    drums,
    volume: drums.sources.volume === null ? null : waveOf(signals, drums.sources.volume),
});

export const sameKit = (a: Kit, b: Kit) => a.drums === b.drums && sameDriver(a.volume, b.volume);

export type Hit = Span & { readonly drum: Drum; readonly velocity: number };

export const hitsOf = ({ steps, repeat, swing, pattern }: Drums): readonly Hit[] =>
    Array.from({ length: repeat }, (_, round) =>
        Array.from({ length: steps }, (__, step) =>
            DRUMS.flatMap((drum): Hit[] => {
                const velocity = pattern[drum][step] ?? 0;
                const from = (round + (step + (step % 2 === 1 ? swing : 0)) / steps) / repeat;

                return velocity === 0
                    ? []
                    : [{ from, to: from + 1 / (steps * repeat), carried: false, drum, velocity }];
            }),
        ).flat(),
    ).flat();

export const swellOf = ({ drums, volume }: Kit, t: number) =>
    drums.volume * (volume === null ? 1 : Math.min(1, Math.max(0, driverAt(volume, t))));

export const DECAYS: Readonly<Record<KitName, Readonly<Record<Drum, number>>>> = {
    classic: {
        kick: 0.35,
        snare: 0.18,
        clap: 0.22,
        rim: 0.04,
        hat: 0.05,
        open: 0.35,
        shaker: 0.06,
        tom: 0.3,
        bell: 0.25,
    },
    house: {
        kick: 0.55,
        snare: 0.2,
        clap: 0.3,
        rim: 0.05,
        hat: 0.05,
        open: 0.32,
        shaker: 0.07,
        tom: 0.3,
        bell: 0.25,
    },
    chip: {
        kick: 0.18,
        snare: 0.14,
        clap: 0.2,
        rim: 0.03,
        hat: 0.035,
        open: 0.22,
        shaker: 0.05,
        tom: 0.2,
        bell: 0.18,
    },
};

export const decayOf = ({ kit, length }: Pick<Drums, 'kit' | 'length'>, drum: Drum) =>
    kit === 'house' && drum === 'kick' ? length : DECAYS[kit][drum];

export const kickHertz = (tune: number) => 55 * 2 ** (tune / 12);

const WEIGHTS: Readonly<Record<Drum, number>> = {
    kick: 1,
    snare: 0.8,
    clap: 0.7,
    rim: 0.4,
    hat: 0.25,
    open: 0.4,
    shaker: 0.2,
    tom: 0.7,
    bell: 0.5,
};

const lastOf = (hits: readonly Hit[], at: number) =>
    hits.filter(({ from }) => from <= at).at(-1) ?? hits.at(-1);

const drumLevelAt = (
    drums: Drums,
    hits: readonly Hit[],
    drum: Drum,
    t: number,
    seconds: number,
) => {
    const at = ((t % 1) + 1) % 1;
    const hit = lastOf(
        hits.filter(own => own.drum === drum),
        at,
    );

    if (hit === undefined) {
        return 0;
    }

    const since = (at - hit.from + (hit.from > at ? 1 : 0)) * seconds;

    return hit.velocity * Math.exp((-3 * since) / decayOf(drums, drum));
};

export const kitLevelAt = (kit: Kit, hits: readonly Hit[], t: number, seconds: number) =>
    swellOf(kit, t) *
    Math.min(
        1,
        DRUMS.reduce(
            (sum, drum) => sum + WEIGHTS[drum] * drumLevelAt(kit.drums, hits, drum, t, seconds),
            0,
        ),
    );

export const kitCurve = (kit: Kit, seconds: number) => {
    const hits = hitsOf(kit.drums);

    return curveOf(t => kitLevelAt(kit, hits, t, seconds));
};

export const drumCurve = (kit: Kit, drum: Drum, seconds: number) => {
    const hits = hitsOf(kit.drums);

    return curveOf(t => swellOf(kit, t) * drumLevelAt(kit.drums, hits, drum, t, seconds));
};

const field = (value: object, key: string): unknown =>
    Object.entries(value).find(([name]) => name === key)?.[1];

const rowFrom = (value: unknown, steps: number) =>
    Array.from({ length: steps }, (_, index) => {
        const read: unknown = Array.isArray(value) ? value[index] : undefined;

        return typeof read === 'number' && Number.isFinite(read)
            ? Math.min(1, Math.max(0, read))
            : 0;
    });

const numberOr = (value: unknown, low: number, high: number, fallback: number) =>
    typeof value === 'number' ? (within(value, low, high) ?? fallback) : fallback;

export const parseDrums = (value: unknown): Drums => {
    if (typeof value !== 'object' || value === null) {
        return defaultDrums;
    }

    const steps = field(value, 'steps');
    const repeat = field(value, 'repeat');
    const swing = field(value, 'swing');
    const volume = field(value, 'volume');
    const pattern = field(value, 'pattern');
    const sources = field(value, 'sources');
    const count = typeof steps === 'number' && isStepCount(steps) ? steps : defaultDrums.steps;
    const row = (drum: Drum) =>
        rowFrom(
            typeof pattern === 'object' && pattern !== null ? field(pattern, drum) : undefined,
            count,
        );
    const source =
        typeof sources === 'object' && sources !== null ? field(sources, 'volume') : null;

    const kit = field(value, 'kit');

    return {
        kit: typeof kit === 'string' && isKitName(kit) ? kit : 'classic',
        tune: numberOr(field(value, 'tune'), TUNES.min, TUNES.max, defaultDrums.tune),
        length: numberOr(field(value, 'length'), LENGTHS.min, LENGTHS.max, defaultDrums.length),
        steps: count,
        repeat: typeof repeat === 'number' && isRepeat(repeat) ? repeat : defaultDrums.repeat,
        swing: typeof swing === 'number' ? (within(swing, 0, MAX_SWING) ?? 0) : 0,
        humanise: numberOr(field(value, 'humanise'), 0, 2, defaultDrums.humanise),
        send: numberOr(field(value, 'send'), 0, 1, defaultDrums.send),
        volume:
            typeof volume === 'number'
                ? (within(volume, 0, 1) ?? defaultDrums.volume)
                : defaultDrums.volume,
        pattern:
            typeof pattern === 'object' && pattern !== null
                ? {
                      kick: row('kick'),
                      snare: row('snare'),
                      clap: row('clap'),
                      rim: row('rim'),
                      hat: row('hat'),
                      open: row('open'),
                      shaker: row('shaker'),
                      tom: row('tom'),
                      bell: row('bell'),
                  }
                : resampled(defaultDrums.pattern, 16, count),
        muted: field(value, 'muted') === true,
        sources: { volume: typeof source === 'string' ? source : null },
    };
};
