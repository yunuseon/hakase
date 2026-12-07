import { bpmOf, secondsAtBpm } from '../../shared/playhead.ts';
import { section, type PropertyChange, type Section } from '../../shared/properties.ts';

type ClockShown = {
    readonly duration: number;
    readonly ticks: number;
    readonly looping: boolean;
    readonly day: boolean;
};

type ClockChange =
    | { readonly kind: 'duration'; readonly seconds: number }
    | { readonly kind: 'ticks'; readonly count: number }
    | { readonly kind: 'loop' }
    | { readonly kind: 'day' };

export const clockSections = ({
    duration,
    ticks,
    looping,
    day,
}: ClockShown): readonly Section[] => [
    section(
        'clock',
        null,
        [
            {
                kind: 'number',
                id: 'duration',
                label: 'loop',
                value: duration,
                step: 0.1,
                unit: 's',
            },
            {
                kind: 'number',
                id: 'bpm',
                label: 'tempo',
                value: bpmOf(duration, ticks),
                step: 0.1,
                unit: 'bpm',
            },
            { kind: 'number', id: 'ticks', label: 'ticks', value: ticks, step: 1 },
            { kind: 'toggle', id: 'looping', label: 'looping', value: looping },
            { kind: 'toggle', id: 'day', label: 'day', value: day },
        ],
        false,
    ),
];

export const clockChangeOf = (
    { id, value }: PropertyChange,
    { looping, day, ticks }: Pick<ClockShown, 'looping' | 'day' | 'ticks'>,
): ClockChange[] => {
    switch (id) {
        case 'duration':
            return typeof value === 'number' && value > 0
                ? [{ kind: 'duration', seconds: value }]
                : [];
        case 'bpm': {
            const seconds = typeof value === 'number' ? secondsAtBpm(ticks, value) : null;

            return seconds === null ? [] : [{ kind: 'duration', seconds }];
        }
        case 'ticks':
            return typeof value === 'number' ? [{ kind: 'ticks', count: Math.round(value) }] : [];
        case 'looping':
            return typeof value === 'boolean' && value !== looping ? [{ kind: 'loop' }] : [];
        case 'day':
            return typeof value === 'boolean' && value !== day ? [{ kind: 'day' }] : [];
        default:
            return [];
    }
};
