import { describe, expect, it } from 'vitest';
import {
    defaultLife,
    fittedLife,
    LIFE_EXAMPLES,
    lifeStep,
    parseLife,
    reduceLife,
    ruleMasks,
} from './life.ts';

const board = (side: number, alive: readonly (readonly [number, number])[]) => {
    const cells = new Uint8Array(side * side);
    alive.forEach(([x, y]) => {
        cells[y * side + x] = 1;
    });

    return cells;
};

const aliveIn = (cells: Uint8Array, side: number) =>
    [...cells].flatMap((alive, index) =>
        alive === 1 ? [[index % side, Math.floor(index / side)]] : [],
    );

describe('life', () => {
    it('spells its rules as masks of neighbour counts', () => {
        expect(ruleMasks('life')).toEqual({ born: 0b1000, stays: 0b1100 });
        expect(ruleMasks('seeds').stays).toBe(0);
    });

    it('turns a blinker and carries a glider round the torus', () => {
        const blinker = board(5, [
            [1, 2],
            [2, 2],
            [3, 2],
        ]);
        expect(aliveIn(lifeStep(blinker, 5, 'life'), 5)).toEqual([
            [2, 1],
            [2, 2],
            [2, 3],
        ]);

        const glider = board(8, [
            [1, 0],
            [2, 1],
            [0, 2],
            [1, 2],
            [2, 2],
        ]);
        const lapped = Array.from({ length: 32 }).reduce<Uint8Array>(
            cells => lifeStep(cells, 8, 'life'),
            glider,
        );

        expect(lapped).toEqual(glider);
    });

    it('keeps numbers in range and the warm-up at least the fade', () => {
        expect(fittedLife('grain', 1000)).toBe(256);
        expect(fittedLife('grain', 99)).toBe(96);
        expect(reduceLife(defaultLife, { kind: 'set', field: 'feed', value: NaN })).toBe(
            defaultLife,
        );
        expect(
            reduceLife(defaultLife, { kind: 'set', field: 'warm', value: 0 }).warm,
        ).toBeGreaterThanOrEqual(defaultLife.fade);
    });

    it('loads an example and keeps what it follows', () => {
        const linked = reduceLife(defaultLife, { kind: 'source', param: 'drop', source: 'hit' });
        const loaded = reduceLife(linked, { kind: 'load', life: LIFE_EXAMPLES[1].life });

        expect(loaded.rule).toBe('highlife');
        expect(loaded.sources.drop).toBe('hit');
    });

    it('reads back what it saves, and falls back field by field', () => {
        const edited = reduceLife(defaultLife, { kind: 'rule', rule: 'maze' });

        expect(parseLife(JSON.parse(JSON.stringify(edited)))).toEqual(edited);
        expect(parseLife({ rule: 'chess', seed: 3, sources: { in: 4 } })).toEqual(defaultLife);
    });
});
