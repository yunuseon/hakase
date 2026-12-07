import { describe, expect, it } from 'vitest';
import {
    emptyScript,
    linesOf,
    MAX_SHARED,
    parseScript,
    parseScriptHash,
    ran,
    reduceScript,
    scriptHash,
    waitOf,
} from './script.ts';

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
            cursor: 2,
            ran: { kind: 'lines', lines, done: false },
        });
        expect(ran(0, lines, { kind: 'step' }).ran).toEqual({
            kind: 'lines',
            lines: ['a'],
            done: false,
        });
        expect(ran(2, lines, { kind: 'step' }).cursor).toBe(1);
        expect(ran(1, lines, { kind: 'stop' })).toEqual({ cursor: 1, ran: { kind: 'stop' } });
    });

    it('plays a tour up to each next, and says when there is nothing left', () => {
        const lines = ['say one', 'go Swirl', 'next', 'say two', 'next', 'say three'];
        const first = ran(0, lines, { kind: 'run' });
        const second = ran(first.cursor, lines, { kind: 'next' });
        const third = ran(second.cursor, lines, { kind: 'next' });

        expect(first.ran).toEqual({ kind: 'lines', lines: ['say one', 'go Swirl'], done: false });
        expect(second.ran).toEqual({ kind: 'lines', lines: ['say two'], done: false });
        expect(third.ran).toEqual({ kind: 'lines', lines: ['say three'], done: false });
        expect(ran(third.cursor, lines, { kind: 'next' }).ran).toEqual({
            kind: 'lines',
            lines: [],
            done: true,
        });
    });
});

describe('a shared script', () => {
    it('travels in a link and comes back as written, and nothing else reads as one', () => {
        const script = { text: 'open voice as "Bass — line"\nset Bass.volume 0.5\n# ünïcode' };

        expect(parseScriptHash(scriptHash(script))).toEqual(script);
        expect(parseScriptHash('#formula=abc')).toBeNull();
        expect(parseScriptHash('#script=%%%')).toBeNull();
        expect(parseScriptHash(scriptHash({ text: 'x'.repeat(MAX_SHARED + 1) }))).toBeNull();
    });
});
