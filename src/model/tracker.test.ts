import { describe, expect, it } from 'vitest';
import {
    cellsOf,
    cellText,
    defaultTracker,
    parseTracker,
    reduceTracker,
    type Lane,
} from './tracker.ts';

const lead: Lane = {
    kind: 'notes',
    notes: [
        { from: 0, to: 0.25, pitch: 60, velocity: 1 },
        { from: 0.5, to: 0.5625, pitch: 61, velocity: 0.6 },
    ],
};
const beat: Lane = {
    kind: 'hits',
    hits: [
        { from: 0, drum: 'kick', velocity: 1 },
        { from: 0, drum: 'hat', velocity: 0.4 },
        { from: 0.75, drum: 'snare', velocity: 0.6 },
        { from: 0.75, drum: 'clap', velocity: 0.6 },
    ],
};

const column = (cells: Uint32Array, channel: number) =>
    Array.from({ length: cells.length / 4 }, (_, row) => cellText(cells[row * 4 + channel] ?? 0));

describe('a tracker', () => {
    it('writes each row of each channel as a tracker would', () => {
        const cells = cellsOf([lead, beat, null], 16);

        expect(column(cells, 0).slice(0, 9)).toEqual([
            'C-4 F',
            ' |   ',
            ' |   ',
            ' |   ',
            '... .',
            '... .',
            '... .',
            '... .',
            'C#4 9',
        ]);
        expect(column(cells, 1)[0]).toBe('K H F');
        expect(column(cells, 1)[12]).toBe(' S  9');
        expect(column(cells, 2)[0]).toBe('... .');
        expect(cells).toHaveLength(64);
    });

    it('wraps a note struck just before the loop ends into the last row', () => {
        const cells = cellsOf(
            [{ kind: 'notes', notes: [{ from: 0.99, to: 1, pitch: 45, velocity: 1 }] }],
            16,
        );

        expect(column(cells, 0)[15]).toBe('A-2 F');
    });

    it('keeps its settings, and refuses what it does not know', () => {
        const tracker = reduceTracker(defaultTracker, { kind: 'rows', rows: 32 });

        expect(parseTracker(JSON.parse(JSON.stringify(tracker)))).toEqual(tracker);
        expect(parseTracker({ rows: 7, theme: 'nowhere', sources: { a: 'store-1' } })).toEqual({
            ...defaultTracker,
            sources: { ...defaultTracker.sources, a: 'store-1' },
        });
    });
});
