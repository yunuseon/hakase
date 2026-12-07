import { readout } from '../pedal/pedal.ts';
import {
    isMouldField,
    MOULD_EXAMPLES,
    MOULD_FIELDS,
    MOULD_STARTS,
    mouldExampleOf,
    type Mould,
    type MouldCommand,
    type MouldDrive,
    type MouldField,
} from '../../model/mould.ts';
import { isThemeName, themes } from '../../model/sketch/themes/registry.ts';
import type { MenuGroup } from '../../shared/menu.ts';
import {
    section,
    type Property,
    type PropertyChange,
    type Section,
} from '../../shared/properties.ts';

export type MouldView = {
    readonly mould: Mould;
    readonly pictured: boolean;
    readonly driven: Readonly<Record<MouldDrive, string | null>>;
};

const choice = (id: string, value: string, options: readonly string[]): Property => ({
    kind: 'choice',
    id,
    label: id,
    value,
    options: options.map(each => ({ value: each, label: each })),
});

const ranged = (
    { mould, driven }: MouldView,
    field: MouldField,
    label: string = field,
): Property => {
    const { min, max, step } = MOULD_FIELDS[field];
    const value = mould[field];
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

export const mouldSections = (view: MouldView): readonly Section[] => {
    const { mould } = view;

    return [
        section('sensing', 'Sensing', [
            ranged(view, 'angle', 'sensor angle'),
            ranged(view, 'reach', 'sensor reach'),
            ranged(view, 'turn'),
            ranged(view, 'speed'),
            ranged(view, 'wander'),
            ...(view.pictured ? [ranged(view, 'pull')] : []),
        ]),
        section('trail', 'Trail', [
            ranged(view, 'deposit'),
            ranged(view, 'decay'),
            ranged(view, 'spread'),
        ]),
        section('time', 'Time', [
            choice('start', mould.start, MOULD_STARTS),
            { kind: 'number', id: 'count', label: 'agents', value: mould.count, step: 1024 },
            ranged(view, 'grain'),
            ranged(view, 'rate', 'steps/s'),
            ranged(view, 'warm', 'warm-up'),
            ranged(view, 'fade'),
        ]),
        section('look', 'Look', [
            choice('theme', mould.theme, Object.keys(themes)),
            ranged(view, 'exposure'),
        ]),
    ];
};

export const mouldCommandOf = ({ id, value }: PropertyChange): MouldCommand[] => {
    if (typeof value === 'number') {
        return isMouldField(id) ? [{ kind: 'set', field: id, value }] : [];
    }

    if (typeof value !== 'string') {
        return [];
    }

    switch (id) {
        case 'start': {
            const start = MOULD_STARTS.find(each => each === value);

            return start === undefined ? [] : [{ kind: 'start', start }];
        }
        case 'theme':
            return isThemeName(value) ? [{ kind: 'theme', theme: value }] : [];
        default:
            return [];
    }
};

const EXAMPLE = 'example.';

export const mouldMenu = (glyph: string): readonly MenuGroup[] => [
    {
        id: 'examples',
        items: MOULD_EXAMPLES.map(({ id, label, summary }) => ({
            id: `${EXAMPLE}${id}`,
            label: `Start from ${label}`,
            hint: summary,
            glyph,
        })),
    },
];

export const mouldExampleIn = (id: string) =>
    id.startsWith(EXAMPLE) ? mouldExampleOf(id.slice(EXAMPLE.length)) : null;
