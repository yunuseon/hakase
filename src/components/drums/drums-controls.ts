import {
    DRUM_LABELS,
    DRUMS,
    isDrum,
    isKitName,
    isPresetName,
    kickHertz,
    KITS,
    LENGTHS,
    TUNES,
    isRepeat,
    isStepCount,
    MAX_SWING,
    PRESET_NAMES,
    REPEATS,
    rowText,
    STEP_COUNTS,
    type Drums,
    type DrumsCommand,
} from '../../model/drums.ts';
import type { MenuGroup, MenuPick } from '../../shared/menu.ts';
import {
    fieldOf,
    numberOf,
    section,
    textOf,
    type PropertyChange,
    type Section,
} from '../../shared/properties.ts';
import { ICONS } from '../../shared/ui/icons.ts';

const percent = (value: number) => `${Math.round(value * 100)}%`;

export const drumsSections = (drums: Drums): readonly Section[] => [
    section(
        'pattern',
        null,
        [
            {
                kind: 'choice',
                id: 'steps',
                label: 'steps',
                value: String(drums.steps),
                options: STEP_COUNTS.map(steps => ({ value: String(steps), label: String(steps) })),
            },
            {
                kind: 'choice',
                id: 'repeat',
                label: 'plays',
                value: String(drums.repeat),
                options: REPEATS.map(repeat => ({ value: String(repeat), label: `×${repeat}` })),
                hint: 'how many times the pattern plays per loop',
            },
            {
                kind: 'range',
                id: 'swing',
                label: 'swing',
                value: drums.swing,
                min: 0,
                max: MAX_SWING,
                step: 0.01,
                text: percent(drums.swing / MAX_SWING),
                hint: 'holds back every second step, for a shuffle',
            },
            {
                kind: 'range',
                id: 'volume',
                label: 'volume',
                value: drums.volume,
                min: 0,
                max: 1,
                step: 0.01,
                text: percent(drums.volume),
                hint: 'how loud; a volume signal swells it',
            },
        ],
        false,
    ),
    section('sound', 'Sound', [
        {
            kind: 'choice',
            id: 'kit',
            label: 'kit',
            value: drums.kit,
            options: KITS.map(kit => ({ value: kit, label: kit })),
            hint: 'house is punchy and saturated; classic is the old drum machine',
        },
        ...(drums.kit === 'house'
            ? [
                  {
                      kind: 'range' as const,
                      id: 'tune',
                      label: 'kick tune',
                      value: drums.tune,
                      min: TUNES.min,
                      max: TUNES.max,
                      step: 1,
                      text: `${Math.round(kickHertz(drums.tune))} Hz`,
                      hint: 'the note of the kick, in semitones from A: tune it to the key of the song',
                  },
                  {
                      kind: 'range' as const,
                      id: 'length',
                      label: 'kick length',
                      value: drums.length,
                      min: LENGTHS.min,
                      max: LENGTHS.max,
                      step: 0.01,
                      text: `${drums.length.toFixed(2)} s`,
                      hint: 'how long the low end of the kick rings: short and tight to long and booming',
                  },
              ]
            : []),
    ]),
    section('touch', 'Touch', [
        {
            kind: 'range',
            id: 'humanise',
            label: 'humanise',
            value: drums.humanise,
            min: 0,
            max: 2,
            step: 0.01,
            text: percent(drums.humanise),
            hint: 'how much each hit varies in time and level: exact to loose',
        },
        {
            kind: 'range',
            id: 'send',
            label: 'room',
            value: drums.send,
            min: 0,
            max: 1,
            step: 0.01,
            text: percent(drums.send),
            hint: 'how much of the kit is heard in the room',
        },
    ]),
];

export const patternSection = (drums: Drums): Section =>
    section(
        'rows',
        'Pattern',
        DRUMS.map(drum => ({
            kind: 'text',
            id: `row.${drum}`,
            label: DRUM_LABELS[drum],
            value: rowText(drums.pattern[drum]),
            placeholder: 'X accent, x hit, . rest',
        })),
    );

export const drumsCommandOf = (change: PropertyChange): DrumsCommand[] => {
    const count = Number(textOf(change));
    const value = numberOf(change);
    const drum = fieldOf(change.id, 'row');
    const text = textOf(change);

    if (drum !== null) return isDrum(drum) && text !== null ? [{ kind: 'row', drum, text }] : [];

    switch (change.id) {
        case 'steps':
            return isStepCount(count) ? [{ kind: 'steps', steps: count }] : [];
        case 'repeat':
            return isRepeat(count) ? [{ kind: 'repeat', repeat: count }] : [];
        case 'kit': {
            const kit = textOf(change) ?? '';

            return isKitName(kit) ? [{ kind: 'kit', kit }] : [];
        }
        case 'tune':
            return value === null ? [] : [{ kind: 'tune', tune: value }];
        case 'length':
            return value === null ? [] : [{ kind: 'length', length: value }];
        case 'swing':
            return value === null ? [] : [{ kind: 'swing', swing: value }];
        case 'volume':
            return value === null ? [] : [{ kind: 'volume', volume: value }];
        case 'humanise':
            return value === null ? [] : [{ kind: 'humanise', humanise: value }];
        case 'send':
            return value === null ? [] : [{ kind: 'send', send: value }];
        default:
            return [];
    }
};

export const drumsMenu: readonly MenuGroup[] = [
    {
        id: 'presets',
        items: PRESET_NAMES.map(preset => ({
            id: `preset.${preset}`,
            label: `Load ${preset}`,
            glyph: ICONS.play,
        })),
    },
    {
        id: 'clear',
        items: [
            { id: 'clear', label: 'Clear the pattern', glyph: ICONS.remove, destructive: true },
        ],
    },
];

export const drumsMenuCommandOf = ({ id }: MenuPick): DrumsCommand[] => {
    const preset = id.startsWith('preset.') ? id.slice('preset.'.length) : '';

    return id === 'clear'
        ? [{ kind: 'clear' }]
        : isPresetName(preset)
          ? [{ kind: 'preset', preset }]
          : [];
};
