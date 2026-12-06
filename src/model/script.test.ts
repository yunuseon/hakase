import { describe, expect, it } from 'vitest';
import { emptyScript, linesOf, parseScript, ran, reduceScript, waitOf } from './script.ts';

describe('a script', () => {
    it('is its lines, without blanks or # comments', () => {
        expect(linesOf('# set up\nplace groovebox\n\n  wait 1  \ncd "filter 1"')).toEqual([
            'place groovebox',
            'wait 1',
            'cd "filter 1"',
        ]);
    });

    it('reads a wait in seconds, capped, and nothing else as one', () => {
        expect(waitOf('wait 0.5')).toBe(0.5);
        expect(waitOf('WAIT 2s')).toBe(2);
        expect(waitOf('wait 600')).toBe(60);
        expect(waitOf('wait a bit')).toBe(null);
        expect(waitOf('set wait 1')).toBe(null);
    });

    it('keeps itself on an edit that changes nothing, and reads anything else as empty', () => {
        const script = reduceScript(emptyScript, { kind: 'edit', text: 'ls' });

        expect(reduceScript(script, { kind: 'edit', text: 'ls' })).toBe(script);
        expect(parseScript({ text: 'ls' })).toEqual({ text: 'ls' });
        expect(parseScript(42)).toEqual(emptyScript);
    });

    it('runs from the top, steps one line at a time and wraps, and stops', () => {
        const lines = ['a', 'b'];

        expect(ran(1, lines, { kind: 'run' })).toEqual({
            cursor: 0,
            ran: { kind: 'lines', lines },
        });
        expect(ran(0, lines, { kind: 'step' })).toEqual({
            cursor: 1,
            ran: { kind: 'lines', lines: ['a'] },
        });
        expect(ran(2, lines, { kind: 'step' })).toEqual({
            cursor: 1,
            ran: { kind: 'lines', lines: ['a'] },
        });
        expect(ran(1, lines, { kind: 'stop' })).toEqual({ cursor: 1, ran: { kind: 'stop' } });
    });
});
