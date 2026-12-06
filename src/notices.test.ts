import { describe, expect, it } from 'vitest';
import { noticeOf } from './notices.ts';
import type { Step, Timeline } from './timeline.ts';

const step = (id: number, label: string): Step<number, string> => ({
    id,
    key: label,
    label,
    actions: [],
    after: id,
    takes: null,
});

const steps = [
    step(1, 'Opened sketch'),
    step(2, 'Placed blueprint Groovebox'),
    step(3, 'Set Tone cutoff'),
];

const at = (cursor: number, all = steps): Timeline<number, string> => ({
    base: 0,
    steps: all,
    cursor,
    present: cursor,
    seq: 3,
    joining: null,
});

describe('a notice', () => {
    it('names the step an undo took back, and how many more', () => {
        expect(noticeOf(at(3), at(2))).toBe('Undid: Set Tone cutoff');
        expect(noticeOf(at(3), at(1))).toBe('Undid: Set Tone cutoff and 1 more');
    });

    it('names the last step a redo brought back', () => {
        expect(noticeOf(at(1), at(2))).toBe('Redid: Placed blueprint Groovebox');
        expect(noticeOf(at(0), at(3))).toBe('Redid: Set Tone cutoff and 2 more');
    });

    it('is quiet for a new step and for nothing at all', () => {
        expect(noticeOf(at(2), at(3, [...steps]))).toBe(null);
        expect(noticeOf(at(2), at(2))).toBe(null);
    });
});
