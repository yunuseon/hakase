import { describe, expect, it } from 'vitest';
import { HARD, SOFT } from '../../model/roll.ts';
import {
    cellAt,
    focusOf,
    lanesOf,
    ROWS,
    strokeOf,
    stroked,
    type Grab,
    type Stroke,
} from './roll.ts';

const box = { left: 100, top: 0, width: 160, height: ROWS * 10 };
const note = { step: 4, pitch: 48, length: 2, velocity: SOFT };

const run = (grab: Grab, cells: readonly { step: number; pitch: number }[]) =>
    cells
        .reduce(
            (strokes: readonly Stroke[], cell, index) => [
                ...strokes,
                stroked(strokes.at(-1) ?? strokeOf(grab), cell, index === cells.length - 1),
            ],
            [],
        )
        .flatMap(({ edits }) => edits);

describe('drawing on the roll', () => {
    it('finds the cell under the pointer, the top row the highest pitch', () => {
        expect(cellAt(100, 0, box, 16)).toEqual({ step: 0, pitch: 96 });
        expect(cellAt(255, ROWS * 10 - 1, box, 16)).toEqual({ step: 15, pitch: 24 });
        expect(cellAt(500, -40, box, 16)).toEqual({ step: 15, pitch: 96 });
    });

    it('draws a note on release, as long as the drag went', () => {
        const at = { step: 2, pitch: 40 };

        expect(run({ kind: 'draw', at, hard: false }, [at])).toEqual([
            { command: { kind: 'add', ...at, length: 1, velocity: SOFT }, start: true },
        ]);
        expect(
            run({ kind: 'draw', at, hard: true }, [
                { step: 3, pitch: 40 },
                { step: 5, pitch: 41 },
                { step: 5, pitch: 41 },
            ]),
        ).toEqual([
            { command: { kind: 'add', ...at, length: 2, velocity: HARD }, start: true },
            { command: { kind: 'length', ...at, length: 4 }, start: false },
            { command: { kind: 'length', ...at, length: 4 }, start: false },
        ]);
    });

    it('deletes a note clicked without moving, and moves one that was dragged', () => {
        expect(run({ kind: 'move', note, offset: 1 }, [{ step: 5, pitch: 48 }])).toEqual([
            { command: { kind: 'remove', step: 4, pitch: 48 }, start: true },
        ]);
        expect(
            run({ kind: 'move', note, offset: 1 }, [
                { step: 7, pitch: 50 },
                { step: 8, pitch: 50 },
                { step: 8, pitch: 50 },
            ]),
        ).toEqual([
            {
                command: { kind: 'move', step: 4, pitch: 48, to: { step: 6, pitch: 50 } },
                start: true,
            },
            {
                command: { kind: 'move', step: 6, pitch: 50, to: { step: 7, pitch: 50 } },
                start: false,
            },
        ]);
    });

    it('stretches a note by its end', () => {
        expect(run({ kind: 'stretch', note }, [{ step: 8, pitch: 48 }])).toEqual([
            { command: { kind: 'length', step: 4, pitch: 48, length: 5 }, start: true },
        ]);
    });

    it('lays out the keyboard and finds where to look', () => {
        const lanes = lanesOf(36);

        expect(lanes).toHaveLength(ROWS);
        expect(lanes[0]).toMatchObject({ pitch: 96, c: true, label: 'C7' });
        expect(lanes.find(({ pitch }) => pitch === 37)?.black).toBe(true);
        expect(lanes.find(({ pitch }) => pitch === 36)?.root).toBe(true);
        expect(focusOf([], 36)).toBe(42);
        expect(focusOf([note, { ...note, pitch: 52 }], 36)).toBe(50);
    });
});
