import {
    ARTICULATIONS,
    DECAY,
    GLIDE,
    isArticulation,
    isPlays,
    isScale,
    isShape,
    isTouchField,
    isVoiceInstrument,
    noteName,
    PLAYS,
    ROOTS,
    SCALES,
    scans,
    SHAPES,
    VOICE_INSTRUMENTS,
    type Shape,
    type TouchField,
    type Voice,
    type VoiceCommand,
} from '../../model/voice.ts';
import { INSTRUMENTS } from '../../model/instruments.ts';
import { isRollSteps, notesOfText, ROLL_STEPS, rollText } from '../../model/roll.ts';
import {
    numberOf,
    section,
    textOf,
    type PropertyChange,
    type Section,
} from '../../shared/properties.ts';

const GLYPHS: Readonly<Record<Shape, string>> = {
    sine: 'M2 12 C6 3 10 3 12 12 S18 21 22 12',
    triangle: 'M2 12 L7 5 L17 19 L22 12',
    sawtooth: 'M2 17 L12 6 V17 L22 6 V17',
    square: 'M2 17 V7 H12 V17 H22 V7',
};

const named = (values: readonly string[]) => values.map(value => ({ value, label: value }));

const seconds = (value: number) => `${value.toFixed(2)} s`;

const percent = (id: TouchField, label: string, value: number, max: number, hint: string) =>
    ({
        kind: 'range',
        id,
        label,
        value,
        min: 0,
        max,
        step: 0.01,
        text: `${Math.round(value * 100)}%`,
        hint,
    }) as const;

export const voiceSections = (voice: Voice): readonly Section[] => {
    const synth = voice.instrument === 'synth';

    return [
        section(
            'sound',
            null,
            [
                {
                    kind: 'choice',
                    id: 'instrument',
                    label: 'instrument',
                    value: voice.instrument,
                    options: named(VOICE_INSTRUMENTS),
                },
                {
                    kind: 'range',
                    id: 'volume',
                    label: 'volume',
                    value: voice.volume,
                    min: 0,
                    max: 1,
                    step: 0.01,
                    text: `${Math.round(voice.volume * 100)}%`,
                    hint: 'how loud; a volume signal swells it',
                },
                ...(voice.instrument !== 'synth' && scans(INSTRUMENTS[voice.instrument])
                    ? [
                          {
                              kind: 'range' as const,
                              id: 'scan',
                              label: 'ring',
                              value: voice.scan,
                              min: 0,
                              max: 1,
                              step: 0.01,
                              text:
                                  voice.scan < 0.34
                                      ? 'inner'
                                      : voice.scan < 0.67
                                        ? 'middle'
                                        : 'outer',
                              hint: 'which ring round the timbre picture is played as the wave',
                          },
                      ]
                    : []),
                {
                    kind: 'choice',
                    id: 'plays',
                    label: 'plays',
                    value: voice.plays,
                    options: named(PLAYS),
                    hint: 'levels: the pitch and volume inputs make the notes; roll: notes drawn on the roll',
                },
                ...(voice.plays === 'roll'
                    ? [
                          {
                              kind: 'choice' as const,
                              id: 'steps',
                              label: 'steps',
                              value: String(voice.roll.steps),
                              options: ROLL_STEPS.map(steps => ({
                                  value: String(steps),
                                  label: String(steps),
                              })),
                              hint: 'how many steps the roll has across the loop',
                          },
                      ]
                    : []),
            ],
            false,
        ),
        ...(synth
            ? [
                  section('synth', 'Synth', [
                      {
                          kind: 'choice',
                          id: 'shape',
                          label: 'shape',
                          value: voice.shape,
                          options: SHAPES.map(shape => ({
                              value: shape,
                              label: shape,
                              glyph: GLYPHS[shape],
                          })),
                      },
                      {
                          kind: 'choice',
                          id: 'articulation',
                          label: 'notes',
                          value: voice.articulation,
                          options: named(ARTICULATIONS),
                          hint: 'pluck: each new note strikes and fades; drone: one tone that follows the pitch',
                      },
                      ...(voice.articulation === 'pluck'
                          ? [
                                {
                                    kind: 'range' as const,
                                    id: 'decay',
                                    label: 'decay',
                                    value: voice.decay,
                                    min: DECAY.low,
                                    max: DECAY.high,
                                    step: 0.01,
                                    text: seconds(voice.decay),
                                    hint: 'how long a struck note takes to fade',
                                },
                            ]
                          : []),
                      {
                          kind: 'range',
                          id: 'glide',
                          label: 'glide',
                          value: voice.glide,
                          min: GLIDE.low,
                          max: GLIDE.high,
                          step: 0.01,
                          text: seconds(voice.glide),
                          hint: 'how long the pitch takes to slide to a new note',
                      },
                  ]),
              ]
            : []),
        section('touch', 'Touch', [
            ...(synth
                ? []
                : [
                      percent(
                          'dynamics',
                          'dynamics',
                          voice.dynamics,
                          1,
                          'how much a harder note brightens: none, or as a real mallet or hammer',
                      ),
                      percent(
                          'humanise',
                          'humanise',
                          voice.humanise,
                          2,
                          'how much each strike varies in pitch, time and level: exact to loose',
                      ),
                  ]),
            percent('send', 'room', voice.send, 1, 'how much of this voice is heard in the room'),
        ]),
        section('pitch', 'Pitch', [
            {
                kind: 'choice',
                id: 'root',
                label: 'root',
                value: String(voice.root),
                options: Array.from({ length: ROOTS.high - ROOTS.low + 1 }, (_, index) => ({
                    value: String(ROOTS.low + index),
                    label: noteName(ROOTS.low + index),
                })),
            },
            {
                kind: 'choice',
                id: 'scale',
                label: 'scale',
                value: voice.scale,
                options: named(SCALES),
            },
        ]),
    ];
};

export const rollSection = (voice: Voice): Section =>
    section('roll', 'Roll', [
        {
            kind: 'text',
            id: 'notes',
            label: 'notes',
            value: rollText(voice.roll),
            placeholder: 'C3@0+2 G3@4! — pitch@step, +length, ! struck hard',
        },
    ]);

export const voiceCommandOf = (change: PropertyChange): VoiceCommand[] => {
    const text = textOf(change) ?? '';
    const value = numberOf(change);

    switch (change.id) {
        case 'instrument':
            return isVoiceInstrument(text) ? [{ kind: 'instrument', instrument: text }] : [];
        case 'shape':
            return isShape(text) ? [{ kind: 'shape', shape: text }] : [];
        case 'articulation':
            return isArticulation(text) ? [{ kind: 'articulation', articulation: text }] : [];
        case 'notes': {
            const notes = notesOfText(text);

            return notes === null
                ? []
                : [{ kind: 'roll', command: { kind: 'notes', notes }, start: true }];
        }
        case 'plays':
            return isPlays(text) ? [{ kind: 'plays', plays: text }] : [];
        case 'steps':
            return isRollSteps(Number(text))
                ? [{ kind: 'roll', command: { kind: 'steps', steps: Number(text) }, start: true }]
                : [];
        case 'scale':
            return isScale(text) ? [{ kind: 'scale', scale: text }] : [];
        case 'root':
            return Number.isFinite(Number(text)) && text !== ''
                ? [{ kind: 'root', root: Number(text) }]
                : [];
        case 'decay':
            return value === null ? [] : [{ kind: 'decay', decay: value }];
        case 'glide':
            return value === null ? [] : [{ kind: 'glide', glide: value }];
        case 'volume':
            return value === null ? [] : [{ kind: 'volume', volume: value }];
        case 'scan':
            return value === null ? [] : [{ kind: 'scan', scan: value }];
        default:
            return value !== null && isTouchField(change.id)
                ? [{ kind: 'touch', field: change.id, value }]
                : [];
    }
};
