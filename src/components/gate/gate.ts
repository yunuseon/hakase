import { GATES, type Bit, type Gate, type GateCommand, type GateKind } from '../../gates.ts';
import {
    section,
    type Property,
    type PropertyChange,
    type Section,
} from '../../shared/properties.ts';

export type GateView = {
    readonly summary: string;
    readonly bit: Bit;
    readonly tick: number;
    readonly row: readonly Bit[];
    readonly toggle: boolean;
    readonly steps: readonly Bit[] | null;
    readonly step: number;
    readonly threshold: number | null;
    readonly name: string | null;
};

export type GateChange =
    | { readonly kind: 'toggle' }
    | { readonly kind: 'step'; readonly index: number; readonly value: Bit }
    | { readonly kind: 'steps'; readonly count: number }
    | { readonly kind: 'threshold'; readonly threshold: number }
    | { readonly kind: 'rename'; readonly name: string };

export const gateView = (
    kind: GateKind,
    gate: Gate,
    bits: ArrayLike<number>,
    tick: number,
): GateView => ({
    summary: GATES[kind].summary,
    bit: bits[tick] === 1 ? 1 : 0,
    tick,
    row: bits.length < 2 ? [] : Array.from(bits, (bit): Bit => (bit === 1 ? 1 : 0)),
    toggle: kind === 'switch',
    steps: kind === 'pattern' ? gate.steps : null,
    step: bits.length < 2 ? -1 : Math.floor((tick * gate.steps.length) / bits.length),
    threshold: kind === 'compare' ? gate.threshold : null,
    name: kind === 'pin-in' || kind === 'pin-out' ? gate.name : null,
});

const propertiesOf = (kind: GateKind, gate: Gate): readonly Property[] => {
    switch (kind) {
        case 'switch':
            return [{ kind: 'toggle', id: 'bit', label: 'bit', value: gate.value === 1 }];
        case 'pattern':
            return [
                {
                    kind: 'text',
                    id: 'steps',
                    label: 'steps',
                    hint: '2 to 32 of 1 and 0, one a step',
                    value: gate.steps.join(''),
                    placeholder: '10101010',
                },
            ];
        case 'compare':
            return [
                {
                    kind: 'number',
                    id: 'threshold',
                    label: 'threshold',
                    value: gate.threshold,
                    step: 0.01,
                },
            ];
        case 'pin-in':
        case 'pin-out':
            return [
                {
                    kind: 'text',
                    id: 'name',
                    label: 'name',
                    value: gate.name,
                    placeholder: 'in',
                },
            ];
        default:
            return [];
    }
};

export const gateSections = (kind: GateKind, gate: Gate): readonly Section[] => {
    const properties = propertiesOf(kind, gate);

    return properties.length === 0 ? [] : [section('gate', null, properties, false)];
};

export const gateCommandOf = ({ id, value }: PropertyChange): GateCommand[] => {
    switch (id) {
        case 'bit':
            return typeof value === 'boolean' ? [{ kind: 'value', value: value ? 1 : 0 }] : [];
        case 'steps': {
            const text = typeof value === 'string' ? value.replace(/\s+/g, '') : '';

            return /^[01]+$/.test(text)
                ? [{ kind: 'pattern', steps: [...text].map((bit): Bit => (bit === '1' ? 1 : 0)) }]
                : [];
        }
        case 'threshold':
            return typeof value === 'number' ? [{ kind: 'threshold', threshold: value }] : [];
        case 'name':
            return typeof value === 'string' ? [{ kind: 'rename', name: value }] : [];
        default:
            return [];
    }
};
