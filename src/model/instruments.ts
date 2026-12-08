import type { ChipWave } from './chip.ts';

type Envelope = {
    readonly attack: number;
    readonly decay: number;
    readonly sustain: number;
    readonly release: number;
};

type Partial = {
    readonly shape: 'sine' | 'triangle' | 'sawtooth' | 'square';
    readonly ratio: number;
    readonly level: number;
    readonly detune: number;
    readonly fade: number | null;
};

export type Source =
    | { readonly kind: 'partials'; readonly partials: readonly Partial[] }
    | {
          readonly kind: 'chip';
          readonly wave: ChipWave;
          readonly ratio: number;
          readonly level: number;
          readonly detune: number;
      }
    | {
          readonly kind: 'scan';
          readonly ratio: number;
          readonly level: number;
          readonly detune: number;
      }
    | {
          readonly kind: 'fm';
          readonly ratio: number;
          readonly index: number;
          readonly fade: number;
          readonly level: number;
      }
    | {
          readonly kind: 'string';
          readonly sustain: number;
          readonly brightness: number;
          readonly position: number;
          readonly level: number;
      }
    | {
          readonly kind: 'noise';
          readonly band: number;
          readonly q: number;
          readonly fade: number;
          readonly level: number;
      };

export type Instrument = {
    readonly label: string;
    // Calibrated so instruments sit at one loudness: measured, not guessed, from offline renders.
    readonly gain: number;
    readonly sources: readonly Source[];
    readonly amp: Envelope;
    readonly filter: {
        readonly cutoff: number;
        readonly sweep: number;
        readonly fade: number;
        readonly q?: number;
    } | null;
    readonly drive?: number;
    readonly vibrato: {
        readonly rate: number;
        readonly cents: number;
        readonly delay: number;
    } | null;
    readonly tremolo: { readonly rate: number; readonly depth: number } | null;
    readonly body: readonly Resonance[];
    readonly arp?: { readonly semitones: readonly number[]; readonly rate: number };
};

type Resonance = { readonly frequency: number; readonly q: number; readonly gain: number };

const partial = (
    ratio: number,
    level: number,
    shape: Partial['shape'] = 'sine',
    fade: number | null = null,
    detune = 0,
): Partial => ({ shape, ratio, level, detune, fade });

const stretched = (
    count: number,
    stiffness: number,
    tilt: number,
    ring: number,
): readonly Partial[] =>
    Array.from({ length: count }, (_, index) => {
        const n = index + 1;

        return partial(
            n * Math.sqrt(1 + stiffness * n * n),
            1 / n ** tilt,
            'sine',
            ring / (1 + 0.35 * n),
        );
    });

const strings = (partials: readonly Partial[], cents: number): readonly Partial[] =>
    [-cents, cents].flatMap(detune =>
        partials.map(each => ({ ...each, level: each.level / 2, detune: each.detune + detune })),
    );

export const INSTRUMENTS = {
    piano: {
        label: 'piano',
        gain: 0.6,
        sources: [
            { kind: 'partials', partials: strings(stretched(10, 0.0008, 1.2, 3.2), 1.2) },
            { kind: 'noise', band: 6, q: 0.8, fade: 0.02, level: 0.1 },
        ],
        amp: { attack: 0.003, decay: 3.2, sustain: 0, release: 0.3 },
        filter: null,
        vibrato: null,
        tremolo: null,
        body: [],
    },
    guitar: {
        label: 'guitar',
        gain: 1.42,
        sources: [{ kind: 'string', sustain: 3, brightness: 0.7, position: 0.2, level: 1 }],
        amp: { attack: 0, decay: 2.5, sustain: 0, release: 0.08 },
        filter: null,
        vibrato: null,
        tremolo: null,
        body: [
            { frequency: 102, q: 3, gain: 6 },
            { frequency: 210, q: 2.5, gain: 4 },
            { frequency: 420, q: 2, gain: 3 },
        ],
    },
    harp: {
        label: 'harp',
        gain: 1.36,
        sources: [{ kind: 'string', sustain: 6, brightness: 0.35, position: 0.35, level: 1 }],
        amp: { attack: 0, decay: 4, sustain: 0, release: 0.4 },
        filter: null,
        vibrato: null,
        tremolo: null,
        body: [{ frequency: 150, q: 2, gain: 4 }],
    },
    marimba: {
        label: 'marimba',
        gain: 0.99,
        sources: [
            {
                kind: 'partials',
                partials: [
                    partial(1, 1, 'sine', 1.1),
                    partial(3.99, 0.45, 'sine', 0.3),
                    partial(9.9, 0.22, 'sine', 0.08),
                ],
            },
            { kind: 'noise', band: 4, q: 1.5, fade: 0.01, level: 0.12 },
        ],
        amp: { attack: 0.002, decay: 1.2, sustain: 0, release: 0.15 },
        filter: null,
        vibrato: null,
        tremolo: null,
        body: [],
    },
    vibraphone: {
        label: 'vibraphone',
        gain: 0.66,
        sources: [
            {
                kind: 'partials',
                partials: [
                    partial(1, 1, 'sine', 4),
                    partial(4, 0.3, 'sine', 1),
                    partial(10, 0.1, 'sine', 0.25),
                ],
            },
            { kind: 'noise', band: 5, q: 2, fade: 0.008, level: 0.06 },
        ],
        amp: { attack: 0.002, decay: 4.5, sustain: 0, release: 0.6 },
        filter: null,
        vibrato: null,
        tremolo: { rate: 5.2, depth: 0.35 },
        body: [],
    },
    glockenspiel: {
        label: 'glockenspiel',
        gain: 0.66,
        sources: [
            {
                kind: 'partials',
                partials: [
                    partial(1, 1, 'sine', 2.2),
                    partial(2.76, 0.4, 'sine', 0.9),
                    partial(5.4, 0.2, 'sine', 0.4),
                    partial(8.93, 0.1, 'sine', 0.2),
                ],
            },
            { kind: 'noise', band: 8, q: 1.2, fade: 0.005, level: 0.08 },
        ],
        amp: { attack: 0.001, decay: 2.4, sustain: 0, release: 0.5 },
        filter: null,
        vibrato: null,
        tremolo: null,
        body: [],
    },
    bell: {
        label: 'bell',
        gain: 0.61,
        sources: [
            { kind: 'fm', ratio: 1.4, index: 2.6, fade: 2.4, level: 0.8 },
            {
                kind: 'partials',
                partials: [partial(2.76, 0.25, 'sine', 1.4), partial(5.4, 0.1, 'sine', 0.5)],
            },
        ],
        amp: { attack: 0.002, decay: 5, sustain: 0, release: 1.2 },
        filter: null,
        vibrato: null,
        tremolo: null,
        body: [],
    },
    organ: {
        label: 'organ',
        gain: 0.43,
        sources: [
            {
                kind: 'partials',
                partials: [
                    partial(0.5, 0.35),
                    partial(1, 0.8),
                    partial(1.5, 0.3),
                    partial(2, 0.45),
                    partial(3, 0.25),
                    partial(4, 0.2),
                    partial(8, 0.1),
                ],
            },
        ],
        amp: { attack: 0.012, decay: 0.1, sustain: 0.9, release: 0.07 },
        filter: null,
        vibrato: { rate: 6.2, cents: 6, delay: 0 },
        tremolo: null,
        body: [],
    },
    pad: {
        label: 'pad',
        gain: 1.23,
        sources: [
            {
                kind: 'partials',
                partials: [
                    partial(1, 0.45, 'sawtooth', null, -9),
                    partial(1, 0.45, 'sawtooth', null, 9),
                    partial(0.5, 0.3, 'sawtooth'),
                ],
            },
        ],
        amp: { attack: 0.45, decay: 0.6, sustain: 0.8, release: 1.1 },
        filter: { cutoff: 2.5, sweep: 1.5, fade: 1.2 },
        vibrato: null,
        tremolo: null,
        body: [],
    },
    bass: {
        label: 'bass',
        gain: 0.76,
        sources: [
            {
                kind: 'partials',
                partials: [partial(1, 0.8, 'sawtooth'), partial(0.5, 0.5, 'square')],
            },
        ],
        amp: { attack: 0.004, decay: 0.35, sustain: 0.6, release: 0.08 },
        filter: { cutoff: 1.5, sweep: 3, fade: 0.25 },
        vibrato: null,
        tremolo: null,
        body: [],
    },
    reese: {
        label: 'reese',
        gain: 0.36,
        sources: [
            {
                kind: 'partials',
                partials: [
                    ...[-14, -5, 5, 14].map(cents => partial(1, 0.3, 'sawtooth', null, cents)),
                    partial(1, 0.6),
                ],
            },
        ],
        amp: { attack: 0.005, decay: 0.3, sustain: 0.9, release: 0.1 },
        filter: { cutoff: 4, sweep: 1, fade: 0.4, q: 2 },
        drive: 0.5,
        vibrato: null,
        tremolo: null,
        body: [],
    },
    growl: {
        label: 'growl',
        gain: 0.355,
        sources: [
            { kind: 'fm', ratio: 1, index: 3, fade: 0.25, level: 0.5 },
            {
                kind: 'partials',
                partials: [
                    partial(1, 0.35, 'sawtooth', null, -8),
                    partial(1, 0.35, 'sawtooth', null, 8),
                    partial(1, 0.5),
                ],
            },
        ],
        amp: { attack: 0.003, decay: 0.2, sustain: 0.75, release: 0.06 },
        filter: { cutoff: 2, sweep: 4, fade: 0.15, q: 7 },
        drive: 0.85,
        vibrato: null,
        tremolo: null,
        body: [],
    },
    'organ bass': {
        label: 'organ bass',
        gain: 0.47,
        sources: [
            {
                kind: 'partials',
                partials: [partial(1, 0.8), partial(2, 0.45), partial(3, 0.25), partial(4, 0.12)],
            },
        ],
        amp: { attack: 0.002, decay: 0.25, sustain: 0.35, release: 0.05 },
        filter: null,
        drive: 0.3,
        vibrato: null,
        tremolo: null,
        body: [],
    },
    stab: {
        label: 'stab',
        gain: 0.76,
        sources: [
            {
                kind: 'partials',
                partials: [1, 1.1892, 1.4983, 2].flatMap(ratio => [
                    partial(ratio, 0.22, 'sawtooth', null, -6),
                    partial(ratio, 0.22, 'sawtooth', null, 6),
                ]),
            },
        ],
        amp: { attack: 0.002, decay: 0.18, sustain: 0.15, release: 0.08 },
        filter: { cutoff: 3, sweep: 3, fade: 0.12, q: 4 },
        drive: 0.25,
        vibrato: null,
        tremolo: null,
        body: [],
    },
    'chip lead': {
        label: 'chip lead',
        gain: 0.82,
        sources: [{ kind: 'chip', wave: 'pulse25', ratio: 1, level: 1, detune: 0 }],
        amp: { attack: 0, decay: 0.35, sustain: 0.65, release: 0.03 },
        filter: null,
        vibrato: { rate: 6, cents: 14, delay: 0.22 },
        tremolo: null,
        body: [],
    },
    'chip arp': {
        label: 'chip arp',
        gain: 1.47,
        sources: [{ kind: 'chip', wave: 'pulse12', ratio: 1, level: 1, detune: 0 }],
        amp: { attack: 0, decay: 0.5, sustain: 0.45, release: 0.03 },
        filter: null,
        vibrato: null,
        tremolo: null,
        body: [],
        arp: { semitones: [0, 7, 12], rate: 24 },
    },
    'chip bass': {
        label: 'chip bass',
        gain: 0.5,
        sources: [{ kind: 'chip', wave: 'triangle', ratio: 1, level: 1, detune: 0 }],
        amp: { attack: 0, decay: 1, sustain: 1, release: 0.02 },
        filter: null,
        vibrato: null,
        tremolo: null,
        body: [],
    },
    scan: {
        label: 'scan',
        gain: 0.75,
        sources: [
            { kind: 'scan', ratio: 1, level: 0.7, detune: -6 },
            { kind: 'scan', ratio: 1, level: 0.7, detune: 6 },
        ],
        amp: { attack: 0.02, decay: 0.4, sustain: 0.8, release: 0.12 },
        filter: null,
        vibrato: { rate: 5, cents: 8, delay: 0.3 },
        tremolo: null,
        body: [],
    },
    'scan pluck': {
        label: 'scan pluck',
        gain: 1.75,
        sources: [{ kind: 'scan', ratio: 1, level: 1, detune: 0 }],
        amp: { attack: 0, decay: 0.3, sustain: 0.15, release: 0.08 },
        filter: null,
        vibrato: null,
        tremolo: null,
        body: [],
    },
    flute: {
        label: 'flute',
        gain: 0.54,
        sources: [
            { kind: 'partials', partials: [partial(1, 0.9), partial(2, 0.1), partial(3, 0.04)] },
            { kind: 'noise', band: 2, q: 2, fade: 10, level: 0.06 },
        ],
        amp: { attack: 0.07, decay: 0.15, sustain: 0.85, release: 0.12 },
        filter: null,
        vibrato: { rate: 5, cents: 12, delay: 0.25 },
        tremolo: null,
        body: [],
    },
} as const satisfies Readonly<Record<string, Instrument>>;

export type InstrumentName = keyof typeof INSTRUMENTS;

export const INSTRUMENT_NAMES = Object.keys(INSTRUMENTS).filter(isInstrumentName);

export function isInstrumentName(value: string): value is InstrumentName {
    return Object.keys(INSTRUMENTS).includes(value);
}

// One of setTargetAtTime's time constants: after three of them a stage is within 5% of where it is going.
export const STAGE = 3;

const approach = (from: number, to: number, elapsed: number, length: number) =>
    length <= 0 ? to : to + (from - to) * Math.exp((-elapsed * STAGE) / length);

// How loud a note is, `since` seconds after its strike, held for `held` seconds: the audio draws the same curve.
export const envelopeAt = (
    { attack, decay, sustain, release }: Envelope,
    since: number,
    held: number,
) => {
    const holding = (time: number) =>
        time < 0 ? 0 : time < attack ? time / attack : approach(1, sustain, time - attack, decay);

    return since < held ? holding(since) : approach(holding(held), 0, since - held, release);
};

export const ringOf = ({ amp, sources }: Instrument, held: number) => {
    const string = sources.some(({ kind }) => kind === 'string');
    const fading = amp.sustain === 0 ? amp.attack + amp.decay * 2 : Number.POSITIVE_INFINITY;

    return Math.min(held + amp.release * 2, fading, string ? 4 : Number.POSITIVE_INFINITY);
};

export type Touch = {
    readonly cents: number;
    readonly delay: number;
    readonly level: number;
    readonly tone: number;
    readonly attack: number;
    readonly decay: number;
    readonly index: number;
    readonly overtones: number;
    readonly vibrato: number;
};

const varied = (seed: number, salt: number) => {
    const value = Math.sin(seed * 12.9898 + salt * 78.233) * 43758.5453;

    return 2 * (value - Math.floor(value)) - 1;
};

// Hashed from where the note is, never random: the same moment of a loop always sounds the same.
export const touchOf = (velocity: number, seed: number, dynamics = 1, humanise = 1): Touch => {
    const hard = 1 - dynamics * (1 - Math.min(1, Math.max(0, velocity)));
    const unit = (salt: number) => humanise * varied(seed, salt);

    return {
        cents: 4 * unit(1),
        delay: 0.003 * (unit(2) + humanise),
        level: 1 + 0.06 * unit(3),
        tone: 2 ** (3 + 3 * hard) * (1 + 0.1 * unit(4)),
        attack: 1.5 - 0.5 * hard,
        decay: 1 + 0.08 * unit(5),
        index: (0.35 + 0.65 * hard) * (1 + 0.06 * unit(6)),
        overtones: 0.55 + 0.45 * hard,
        vibrato: 1 + 0.05 * unit(7),
    };
};

export const seedOf = (from: number, semitones: number): number =>
    Math.round(from * 960) * 131 + semitones * 7;
