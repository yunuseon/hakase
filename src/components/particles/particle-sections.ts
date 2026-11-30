import { readout } from '../pedal/pedal.ts';
import {
    COLOURINGS,
    EMITTERS,
    FIELDS,
    FLOWS,
    isParticleField,
    PARTICLE_EXAMPLES,
    PARTICLE_FIELDS,
    particleExampleOf,
    type ParticleDrive,
    type ParticleMode,
    type ParticleField,
    type Particles,
    type ParticlesCommand,
} from '../../model/particles.ts';
import { isThemeName, themes } from '../../model/sketch/themes/registry.ts';
import type { MenuGroup } from '../../shared/menu.ts';
import {
    section,
    type Property,
    type PropertyChange,
    type Section,
} from '../../shared/properties.ts';

export type ParticlesView = {
    readonly particles: Particles;
    readonly driven: Readonly<Record<ParticleDrive | ParticleMode, string | null>>;
};

const choice = (id: string, value: string, options: readonly string[]): Property => ({
    kind: 'choice',
    id,
    label: id,
    value,
    options: options.map(each => ({ value: each, label: each })),
});

const ranged = (
    { particles, driven }: ParticlesView,
    field: ParticleField,
    label: string = field,
): Property => {
    const { min, max, step } = PARTICLE_FIELDS[field];
    const value = particles[field];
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

export const particleSections = (view: ParticlesView): readonly Section[] => {
    const { particles } = view;
    const pictured = particles.field === 'picture';
    const plated = particles.field === 'plate';
    const placed = particles.emitter !== 'everywhere' && particles.emitter !== 'bright';

    return [
        section('field', 'Field', [
            choice('field', particles.field, FIELDS),
            ...(pictured
                ? [choice('flow', particles.flow, FLOWS)]
                : plated
                  ? [ranged(view, 'm'), ranged(view, 'n'), ranged(view, 'shake')]
                  : [ranged(view, 'scale'), ranged(view, 'turns', 'swirls')]),
            ranged(view, 'force'),
            ranged(view, 'fall'),
        ]),
        section('emitter', 'Emitter', [
            choice('emitter', particles.emitter, EMITTERS),
            ...(placed ? [ranged(view, 'spread')] : []),
            ranged(view, 'spray'),
            { kind: 'number', id: 'count', label: 'count', value: particles.count, step: 1000 },
            ranged(view, 'life'),
            ranged(view, 'steps'),
        ]),
        section('look', 'Look', [
            choice('theme', particles.theme, Object.keys(themes)),
            choice('colouring', particles.colouring, COLOURINGS),
            ranged(view, 'size'),
            ranged(view, 'opacity'),
            ranged(view, 'streak'),
        ]),
    ];
};

export const particleCommandOf = ({ id, value }: PropertyChange): ParticlesCommand[] => {
    if (typeof value === 'number') {
        return isParticleField(id) ? [{ kind: 'set', field: id, value }] : [];
    }

    if (typeof value !== 'string') {
        return [];
    }

    switch (id) {
        case 'field': {
            const field = FIELDS.find(each => each === value);

            return field === undefined ? [] : [{ kind: 'field', field }];
        }
        case 'flow': {
            const flow = FLOWS.find(each => each === value);

            return flow === undefined ? [] : [{ kind: 'flow', flow }];
        }
        case 'emitter': {
            const emitter = EMITTERS.find(each => each === value);

            return emitter === undefined ? [] : [{ kind: 'emitter', emitter }];
        }
        case 'colouring': {
            const colouring = COLOURINGS.find(each => each === value);

            return colouring === undefined ? [] : [{ kind: 'colouring', colouring }];
        }
        case 'theme':
            return isThemeName(value) ? [{ kind: 'theme', theme: value }] : [];
        default:
            return [];
    }
};

const EXAMPLE = 'example.';

export const particlesMenu = (glyph: string): readonly MenuGroup[] => [
    {
        id: 'examples',
        items: PARTICLE_EXAMPLES.map(({ id, label, summary }) => ({
            id: `${EXAMPLE}${id}`,
            label: `Start from ${label}`,
            hint: summary,
            glyph,
        })),
    },
];

export const particleExampleIn = (id: string) =>
    id.startsWith(EXAMPLE) ? particleExampleOf(id.slice(EXAMPLE.length)) : null;
