import { describe, expect, it } from 'vitest';
import {
    emptyRoll,
    HARD,
    noteAt,
    notesOfText,
    parseRoll,
    pitchOf,
    reduceRoll,
    rollText,
    SOFT,
    type Roll,
} from './roll.ts';

const C2 = 36;

const rollOf = (...notes: [number, number, number][]): Roll =>
    notes.reduce(
        (roll, [step, pitch, length]) =>
            reduceRoll(roll, { kind: 'add', step, pitch, length, velocity: SOFT }),
        emptyRoll,
    );

describe('a piano roll', () => {
    it('adds notes in order and refuses one that would overlap on its row', () => {
        const roll = rollOf([4, C2, 2], [0, C2, 2], [1, C2, 1], [1, C2 + 7, 1]);

        expect(roll.notes.map(({ step, pitch }) => [step, pitch])).toEqual([
            [0, C2],
            [1, C2 + 7],
            [4, C2],
        ]);
    });

    it('keeps a note inside the loop and the keyboard', () => {
        const roll = rollOf([14, C2, 8], [3, 200, 1], [16, C2, 1]);

        expect(roll.notes).toEqual([{ step: 14, pitch: C2, length: 2, velocity: SOFT }]);
    });

    it('removes the note covering a cell, wherever in it', () => {
        const roll = rollOf([2, C2, 3]);

        expect(noteAt(roll, { step: 4, pitch: C2 })?.step).toBe(2);
        expect(reduceRoll(roll, { kind: 'remove', step: 4, pitch: C2 }).notes).toEqual([]);
        expect(reduceRoll(roll, { kind: 'remove', step: 5, pitch: C2 })).toBe(roll);
    });

    it('moves and stretches a note, never onto another', () => {
        const roll = rollOf([0, C2, 1], [4, C2, 1]);
        const moved = reduceRoll(roll, {
            kind: 'move',
            step: 0,
            pitch: C2,
            to: { step: 2, pitch: C2 + 3 },
        });

        expect(moved.notes.map(({ step, pitch }) => [step, pitch])).toEqual([
            [2, C2 + 3],
            [4, C2],
        ]);
        expect(reduceRoll(roll, { kind: 'length', step: 0, pitch: C2, length: 6 })).toBe(roll);
        expect(
            reduceRoll(roll, { kind: 'length', step: 0, pitch: C2, length: 4 }).notes[0]?.length,
        ).toBe(4);
    });

    it('resamples to a new step count', () => {
        const roll = reduceRoll(rollOf([4, C2, 2], [8, C2, 1]), { kind: 'steps', steps: 32 });

        expect(roll.steps).toBe(32);
        expect(roll.notes.map(({ step, length }) => [step, length])).toEqual([
            [8, 4],
            [16, 2],
        ]);
    });

    it('reads and writes notes as words', () => {
        expect(pitchOf('C2')).toBe(C2);
        expect(pitchOf('Eb2')).toBe(C2 + 3);
        expect(pitchOf('H2')).toBe(null);

        const notes = notesOfText('C2@0+2 G2@6! D#3@10');
        const roll = reduceRoll(emptyRoll, { kind: 'notes', notes: notes ?? [] });

        expect(rollText(roll)).toBe('C2@0+2 G2@6! D#3@10');
        expect(roll.notes[1]?.velocity).toBe(HARD);
        expect(notesOfText('C2@0 nonsense')).toBe(null);
    });

    it('reads a stored roll, dropping what does not fit', () => {
        expect(
            parseRoll({
                steps: 32,
                notes: [
                    { step: 2, length: 3, pitch: C2, velocity: 0.7 },
                    { step: 3, length: 1, pitch: C2, velocity: 1 },
                    'x',
                ],
            }),
        ).toEqual({ steps: 32, notes: [{ step: 2, length: 3, pitch: C2, velocity: 0.7 }] });
        expect(parseRoll(null)).toBe(emptyRoll);
    });
});
