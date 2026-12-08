import { readout } from '../pedal/pedal.ts';
import {
    isLifeField,
    isLifeRule,
    LIFE_EXAMPLES,
    LIFE_FIELDS,
    LIFE_RULE_NAMES,
    LIFE_SEEDS,
    lifeExampleOf,
    type Life,
    type LifeCommand,
    type LifeDrive,
    type LifeField,
} from '../../model/life.ts';
import { isThemeName, themes } from '../../model/sketch/themes/registry.ts';
import type { MenuGroup } from '../../shared/menu.ts';
import {
    section,
    type Property,
    type PropertyChange,
    type Section,
} from '../../shared/properties.ts';

export type LifeView = {
    readonly life: Life;
    readonly pictured: boolean;
    readonly driven: Readonly<Record<LifeDrive, string | null>>;
};

const choice = (id: string, value: string, options: readonly string[]): Property => ({
    kind: 'choice',
    id,
    label: id,
    value,
    options: options.map(each => ({ value: each, label: each })),
});

const ranged = ({ life, driven }: LifeView, field: LifeField, label: string = field): Property => {
    const { min, max, step } = LIFE_FIELDS[field];
    const value = life[field];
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

export const lifeSections = (view: LifeView): readonly Section[] => {
    const { life } = view;

    return [
        section('life', 'Life', [
            choice('rule', life.rule, LIFE_RULE_NAMES),
            choice('seed', life.seed, LIFE_SEEDS),
            ...(life.seed === 'empty' ? [] : [ranged(view, 'density')]),
            ranged(view, 'splash', 'drop size'),
            ...(view.pictured
                ? [ranged(view, 'feed'), ranged(view, 'starve'), ranged(view, 'threshold')]
                : []),
        ]),
        section('time', 'Time', [
            ranged(view, 'grain', 'cells'),
            ranged(view, 'rate', 'steps/s'),
            ranged(view, 'warm', 'warm-up'),
            ranged(view, 'fade'),
        ]),
        section('look', 'Look', [
            choice('theme', life.theme, Object.keys(themes)),
            ranged(view, 'glow'),
            ranged(view, 'trail'),
            ranged(view, 'gap'),
        ]),
    ];
};

export const lifeCommandOf = ({ id, value }: PropertyChange): LifeCommand[] => {
    if (typeof value === 'number') {
        return isLifeField(id) ? [{ kind: 'set', field: id, value }] : [];
    }

    if (typeof value !== 'string') {
        return [];
    }

    switch (id) {
        case 'rule':
            return isLifeRule(value) ? [{ kind: 'rule', rule: value }] : [];
        case 'seed': {
            const seed = LIFE_SEEDS.find(each => each === value);

            return seed === undefined ? [] : [{ kind: 'seed', seed }];
        }
        case 'theme':
            return isThemeName(value) ? [{ kind: 'theme', theme: value }] : [];
        default:
            return [];
    }
};

const EXAMPLE = 'example.';

export const lifeMenu = (glyph: string): readonly MenuGroup[] => [
    {
        id: 'examples',
        items: LIFE_EXAMPLES.map(({ id, label, summary }) => ({
            id: `${EXAMPLE}${id}`,
            label: `Start from ${label}`,
            hint: summary,
            glyph,
        })),
    },
];

export const lifeExampleIn = (id: string) =>
    id.startsWith(EXAMPLE) ? lifeExampleOf(id.slice(EXAMPLE.length)) : null;
