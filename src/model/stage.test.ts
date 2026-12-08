import { describe, expect, it } from 'vitest';
import type { Section } from '../shared/properties.ts';
import {
    MAX_PINS,
    parsePins,
    pinChangeOf,
    pinDropOf,
    pinRowsOf,
    pinSections,
    pinned,
    unpinDropOf,
    unpinned,
} from './stage.ts';

const glow = { store: 'cells', part: 'glow' };
const strength = { store: 'bloom', part: 'knob.k2' };
const surface: readonly Section[] = [
    {
        id: 'look',
        title: 'Look',
        fold: false,
        properties: [
            {
                kind: 'range',
                id: 'glow',
                label: 'glow',
                value: 0.5,
                min: 0,
                max: 1,
                step: 0.01,
                text: '0.50',
                aside: { id: 'cycles.glow', label: 'motion', value: 'still', options: [] },
            },
        ],
    },
];
const windows = [
    { id: 'life-1', program: 'life', store: 'cells' },
    { id: 'output-2', program: 'output', store: 'output' },
];

describe('pins on a stage', () => {
    it('keeps each pin once, in the order pinned, up to a limit', () => {
        expect(pinned(pinned([], glow), glow)).toEqual([glow]);
        expect(unpinned(pinned([glow], strength), glow)).toEqual([strength]);
        const full = Array.from({ length: MAX_PINS }, (_, index) => ({
            store: 's',
            part: String(index),
        }));
        expect(pinned(full, glow)).toBe(full);
    });

    it('reads stored pins field by field and drops the rest', () => {
        expect(parsePins([glow, { store: 1 }, 'x', glow, strength])).toEqual([glow, strength]);
        expect(parsePins('nothing')).toEqual([]);
    });

    it('finds a pin in the surface of a window on its state', () => {
        const rows = pinRowsOf([glow, strength], windows, new Map([['life-1', surface]]), store =>
            store === 'cells' ? 'Cells' : 'Bloom',
        );

        expect(rows[0]).toMatchObject({ window: 'life-1', name: 'Cells' });
        expect(rows[0]?.property?.id).toBe('glow');
        expect(rows[1]).toMatchObject({ window: null, property: null, name: 'Bloom' });
    });

    it('draws pins under their state, with ids that cannot meet another pin', () => {
        const rows = pinRowsOf([glow], windows, new Map([['life-1', surface]]), () => 'Cells');
        const [section] = pinSections(rows);
        const [property] = section?.properties ?? [];

        expect(section?.title).toBe('Cells');
        expect(property?.id).toBe('pin0/glow');
        expect(property?.kind === 'range' && property.aside?.id).toBe('pin0/cycles.glow');
        expect(pinChangeOf(rows, { id: 'pin0/cycles.glow', value: '2' })).toEqual({
            to: 'life-1',
            change: { id: 'cycles.glow', value: '2' },
        });
        expect(pinChangeOf(rows, { id: 'glow', value: 1 })).toBeNull();
    });

    it('takes a drop on an Output from any other window, and a drag off a stage unpins', () => {
        expect(pinDropOf(windows, { from: 'life-1', part: 'glow', over: 'output-2' })).toEqual({
            stage: 'output-2',
            pin: glow,
        });
        expect(pinDropOf(windows, { from: 'life-1', part: 'glow', over: 'life-1' })).toBeNull();
        expect(
            pinDropOf(windows, { from: 'output-2', part: 'pin0/glow', over: 'output-2' }),
        ).toBeNull();
        expect(unpinDropOf([glow], { from: 'output-2', part: 'pin0/glow', over: null })).toEqual(
            glow,
        );
        expect(
            unpinDropOf([glow], { from: 'output-2', part: 'pin0/glow', over: 'output-2' }),
        ).toBeNull();
    });
});
