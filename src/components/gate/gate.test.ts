import { describe, expect, it } from 'vitest';
import { GATE_DEFAULTS, reduceGate } from '../../gates.ts';
import { gateCommandOf, gateSections } from './gate.ts';

describe("a gate's settings, as words", () => {
    it('says only what its kind holds', () => {
        expect(gateSections('nand', GATE_DEFAULTS['nand'])).toEqual([]);
        expect(gateSections('pattern', GATE_DEFAULTS['pattern'])[0]?.properties[0]).toMatchObject({
            id: 'steps',
        });
    });

    it('sets a whole pattern and a switch in one command each', () => {
        const [pattern] = gateCommandOf({ id: 'steps', value: '1011 0010' });
        const [bit] = gateCommandOf({ id: 'bit', value: true });
        const gate = [pattern, bit].reduce(
            (each, command) => (command === undefined ? each : reduceGate(each, command)),
            GATE_DEFAULTS['switch'],
        );

        expect(gate.steps).toEqual([1, 0, 1, 1, 0, 0, 1, 0]);
        expect(gate.value).toBe(1);
        expect(gateCommandOf({ id: 'steps', value: '10x1' })).toEqual([]);
        expect(reduceGate(gate, { kind: 'value', value: 1 })).toBe(gate);
    });
});
