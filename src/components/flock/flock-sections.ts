import { readout } from '../pedal/pedal.ts';
import {
    FLOCK_COLOURINGS,
    FLOCK_EXAMPLES,
    FLOCK_FIELDS,
    flockExampleOf,
    isFlockField,
    type Flock,
    type FlockCommand,
    type FlockDrive,
    type FlockField,
} from '../../model/flock.ts';
import { isThemeName, themes } from '../../model/sketch/themes/registry.ts';
import type { MenuGroup } from '../../shared/menu.ts';
import {
    section,
    type Property,
    type PropertyChange,
    type Section,
} from '../../shared/properties.ts';

export type FlockView = {
    readonly flock: Flock;
    readonly pictured: boolean;
    readonly driven: Readonly<Record<FlockDrive, string | null>>;
};

const choice = (id: string, value: string, options: readonly string[]): Property => ({
    kind: 'choice',
    id,
    label: id,
    value,
    options: options.map(each => ({ value: each, label: each })),
});

const ranged = (
    { flock, driven }: FlockView,
    field: FlockField,
    label: string = field,
): Property => {
    const { min, max, step } = FLOCK_FIELDS[field];
    const value = flock[field];
    const chain = Object.entries(driven).find(([drive]) => drive === field)?.[1] ?? null;

    return {
        kind: 'range',
        id: field,
        label,
        value,
        min,
        max,
        step,
        text: readout(value, step),
        ...(chain === null ? {} : { driven: { why: field, chain } }),
    };
};

export const flockSections = (view: FlockView): readonly Section[] => {
    const { flock } = view;

    return [
        section('steering', 'Steering', [
            ranged(view, 'separation'),
            ranged(view, 'alignment'),
            ranged(view, 'cohesion'),
            ranged(view, 'radius', 'sight'),
            ranged(view, 'speed'),
            ranged(view, 'turn'),
            ranged(view, 'wander'),
            ...(view.pictured ? [ranged(view, 'pull')] : []),
        ]),
        section('time', 'Time', [
            { kind: 'number', id: 'count', label: 'birds', value: flock.count, step: 256 },
            ranged(view, 'rate', 'steps/s'),
            ranged(view, 'warm', 'warm-up'),
            ranged(view, 'fade'),
        ]),
        section('look', 'Look', [
            choice('theme', flock.theme, Object.keys(themes)),
            choice('colouring', flock.colouring, FLOCK_COLOURINGS),
            ranged(view, 'size'),
            ranged(view, 'opacity'),
            ranged(view, 'streak'),
        ]),
    ];
};

export const flockCommandOf = ({ id, value }: PropertyChange): FlockCommand[] => {
    if (typeof value === 'number') {
        return isFlockField(id) ? [{ kind: 'set', field: id, value }] : [];
    }

    if (typeof value !== 'string') {
        return [];
    }

    switch (id) {
        case 'colouring': {
            const colouring = FLOCK_COLOURINGS.find(each => each === value);

            return colouring === undefined ? [] : [{ kind: 'colouring', colouring }];
        }
        case 'theme':
            return isThemeName(value) ? [{ kind: 'theme', theme: value }] : [];
        default:
            return [];
    }
};

const EXAMPLE = 'example.';

export const flockMenu = (glyph: string): readonly MenuGroup[] => [
    {
        id: 'examples',
        items: FLOCK_EXAMPLES.map(({ id, label, summary }) => ({
            id: `${EXAMPLE}${id}`,
            label: `Start from ${label}`,
            hint: summary,
            glyph,
        })),
    },
];

export const flockExampleIn = (id: string) =>
    id.startsWith(EXAMPLE) ? flockExampleOf(id.slice(EXAMPLE.length)) : null;
