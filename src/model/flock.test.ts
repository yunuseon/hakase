import { describe, expect, it } from 'vitest';
import { defaultFlock, gridSide, FLOCK_EXAMPLES, parseFlock, reduceFlock } from './flock.ts';

describe('flock', () => {
    it('keeps every number in its range and whole where it must be', () => {
        const set = (field: 'count' | 'rate' | 'radius', value: number) =>
            reduceFlock(defaultFlock, { kind: 'set', field, value });

        expect(set('count', 100_000).count).toBe(8192);
        expect(set('count', 1000).count).toBe(1024);
        expect(set('rate', 59.6).rate).toBe(60);
        expect(set('radius', Number.NaN)).toBe(defaultFlock);
        expect(set('radius', defaultFlock.radius)).toBe(defaultFlock);
    });

    it('never lets the warm-up be shorter than the fade', () => {
        const short = reduceFlock(defaultFlock, { kind: 'set', field: 'warm', value: 0 });
        const long = reduceFlock(short, { kind: 'set', field: 'fade', value: 0.4 });

        expect(short.warm).toBeCloseTo(defaultFlock.fade);
        expect(long.warm).toBeCloseTo(0.4);
        expect(parseFlock({ warm: 0, fade: 0.3 }).warm).toBeCloseTo(0.3);
    });

    it('loads an example and keeps what it follows', () => {
        const linked = reduceFlock(defaultFlock, { kind: 'source', param: 'pull', source: 's-1' });
        const loaded = reduceFlock(linked, { kind: 'load', flock: FLOCK_EXAMPLES[2].flock });

        expect(loaded.pull).toBe(2);
        expect(loaded.sources.pull).toBe('s-1');
    });

    it('reads back what it saves, and falls back field by field', () => {
        const changed = reduceFlock(
            reduceFlock(defaultFlock, { kind: 'colouring', colouring: 'speed' }),
            { kind: 'source', param: 'in', source: 'store-2' },
        );

        expect(parseFlock(JSON.parse(JSON.stringify(changed)))).toEqual(changed);
        expect(parseFlock({ count: 'many', theme: 'nope' })).toEqual(defaultFlock);
        expect(parseFlock(null)).toBe(defaultFlock);
    });
});

describe('the sky', () => {
    it('cuts the sky into cells no narrower than a bird sees', () => {
        expect(gridSide(0.12)).toBe(16);
        expect(2 / gridSide(0.12)).toBeGreaterThanOrEqual(0.12);
        expect(gridSide(0.5)).toBe(4);
        expect(gridSide(1.5)).toBe(1);
    });
});
