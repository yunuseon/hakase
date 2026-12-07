import { describe, expect, it } from 'vitest';
import {
    defaultMould,
    fittedMould,
    MOULD_EXAMPLES,
    MOULD_FIELDS,
    parseMould,
    reduceMould,
} from './mould.ts';

describe('mould', () => {
    it('keeps every number in its range and whole where it must be', () => {
        expect(fittedMould('count', 5000)).toBe(5120);
        expect(fittedMould('grain', 1000)).toBe(512);
        expect(fittedMould('decay', 2)).toBe(MOULD_FIELDS.decay.max);
        expect(reduceMould(defaultMould, { kind: 'set', field: 'speed', value: NaN })).toBe(
            defaultMould,
        );
    });

    it('never lets the warm-up be shorter than the fade', () => {
        const cold = reduceMould(defaultMould, { kind: 'set', field: 'warm', value: 0 });

        expect(cold.warm).toBeGreaterThanOrEqual(cold.fade);
    });

    it('loads an example and keeps what it follows', () => {
        const linked = reduceMould(defaultMould, { kind: 'source', param: 'turn', source: 's' });
        const loaded = reduceMould(linked, { kind: 'load', mould: MOULD_EXAMPLES[1].mould });

        expect(loaded.start).toBe('ring');
        expect(loaded.sources.turn).toBe('s');
    });

    it('reads back what it saves, and falls back field by field', () => {
        const edited = reduceMould(defaultMould, { kind: 'start', start: 'disc' });

        expect(parseMould(JSON.parse(JSON.stringify(edited)))).toEqual(edited);
        expect(parseMould({ start: 'square', angle: 'wide', sources: { in: 3 } })).toEqual(
            defaultMould,
        );
        expect(parseMould(null)).toBe(defaultMould);
    });
});
