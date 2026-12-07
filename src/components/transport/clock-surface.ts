import { section, type PropertyChange, type Section } from '../../shared/properties.ts';

export type ClockShown = {
    readonly duration: number;
    readonly ticks: number;
    readonly looping: boolean;
    readonly day: boolean;
};

export type ClockChange =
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
            { kind: 'number', id: 'ticks', label: 'ticks', value: ticks, step: 1 },
            { kind: 'toggle', id: 'looping', label: 'looping', value: looping },
            { kind: 'toggle', id: 'day', label: 'day', value: day },
        ],
        false,
    ),
];

export const clockChangeOf = (
    { id, value }: PropertyChange,
    { looping, day }: Pick<ClockShown, 'looping' | 'day'>,
): ClockChange[] => {
    switch (id) {
        case 'duration':
            return typeof value === 'number' && value > 0
                ? [{ kind: 'duration', seconds: value }]
                : [];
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
