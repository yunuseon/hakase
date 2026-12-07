import { describe, expect, it } from 'vitest';
import { defaultSignal, reduceSignal } from '../../shared/signal.ts';
import { signalCommandOf, signalShapeSection, tableText } from './signal-controls.ts';

describe("a signal's form, as words", () => {
    it('says its shape, rate and table, and reads each back as the command a control sends', () => {
        const steps = { ...defaultSignal, shape: 'steps' as const };
        const ids = signalShapeSection(steps).properties.map(({ id }) => id);

        expect(ids).toEqual(['shape', 'rate', 'table']);
        expect(signalShapeSection(defaultSignal).properties.map(({ id }) => id)).toEqual([
            'shape',
            'rate',
        ]);
        expect(signalCommandOf({ id: 'shape', value: 'saw' })).toEqual([
            { kind: 'shape', shape: 'saw' },
        ]);
        expect(signalCommandOf({ id: 'rate', value: '4' })).toEqual([{ kind: 'rate', rate: 4 }]);
        expect(signalCommandOf({ id: 'rate', value: '5' })).toEqual([]);
        const [table] = signalCommandOf({ id: 'table', value: tableText(steps.steps) });

        expect(table === undefined ? steps : reduceSignal(steps, table)).toBe(steps);
    });

    it('takes a whole table in one command, and refuses a count it has no room for', () => {
        expect(
            reduceSignal(defaultSignal, { kind: 'table', steps: [0, 2, 0.5, -1] }).steps,
        ).toEqual([0, 1, 0.5, 0]);
        expect(reduceSignal(defaultSignal, { kind: 'table', steps: [0, 1, 0.5] })).toBe(
            defaultSignal,
        );
    });
});
