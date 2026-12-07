import { describe, expect, it } from 'vitest';
import {
    conditionOf,
    crossed,
    fires,
    whenOf,
    cueFraction,
    cueOf,
    cuesOf,
    emptyScript,
    followedCode,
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
        expect(parseScript({ text: 'ls' })).toEqual({ ...emptyScript, text: 'ls' });
        expect(parseScript({ text: 'play()', mode: 'lua' })).toEqual({
            ...emptyScript,
            text: 'play()',
            mode: 'lua',
        });
        expect(parseScript({ text: 'ls', mode: 'basic' }).mode).toBe('commands');
        expect(parseScript(42)).toEqual(emptyScript);
    });

    it('switches its mode and keeps its text, and a load replaces both', () => {
        const lua = reduceScript(reduceScript(emptyScript, { kind: 'edit', text: 'play()' }), {
            kind: 'mode',
            mode: 'lua',
        });

        expect(lua).toEqual({ ...emptyScript, text: 'play()', mode: 'lua' });
        expect(reduceScript(lua, { kind: 'mode', mode: 'lua' })).toBe(lua);
        expect(reduceScript(lua, { kind: 'load', script: { text: 'play()', mode: 'lua' } })).toBe(
            lua,
        );
        expect(reduceScript(lua, { kind: 'load', script: emptyScript })).toEqual(emptyScript);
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
        const script = {
            text: 'open voice as "Bass — line"\nset Bass.volume 0.5\n# ünïcode',
            mode: 'commands' as const,
        };
        const lua = { text: 'for i = 1, 8 do play() end', mode: 'lua' as const };

        expect(parseScriptHash(scriptHash(script))).toEqual(script);
        expect(scriptHash(lua)).toMatch(/^#lua=/);
        expect(parseScriptHash(scriptHash(lua))).toEqual(lua);
        expect(scriptHash({ text: 'play()', mode: 'javascript' })).toMatch(/^#js=/);
        expect(parseScriptHash(scriptHash({ text: '(play)', mode: 'fennel' }))).toEqual({
            text: '(play)',
            mode: 'fennel',
        });
        expect(parseScriptHash('#formula=abc')).toBeNull();
        expect(parseScriptHash('#script=%%%')).toBeNull();
        expect(
            parseScriptHash(scriptHash({ text: 'x'.repeat(MAX_SHARED + 1), mode: 'commands' })),
        ).toBeNull();
    });
});

describe('cues', () => {
    it('reads a time in seconds, minutes and seconds, or ticks, and leaves cues out of a run', () => {
        expect(cueOf('@0:08 set Kit.swing 0.2')).toEqual({
            time: { unit: 'seconds', value: 8 },
            text: 'set Kit.swing 0.2',
        });
        expect(cueOf('@1:02.5 play')?.time).toEqual({ unit: 'seconds', value: 62.5 });
        expect(cueOf('@4s play')?.time).toEqual({ unit: 'seconds', value: 4 });
        expect(cueOf('@12t play')?.time).toEqual({ unit: 'ticks', value: 12 });
        expect(cueOf('@4')).toBeNull();
        expect(cueOf('@soon play')).toBeNull();
        expect(cuesOf('open voice\n@0 play\n# @2 not a cue')).toHaveLength(1);
        expect(linesOf('open voice\n@0 play')).toEqual(['open voice']);
    });

    it('places a cue in the loop, and never past its end', () => {
        const loop = { seconds: 8, ticks: 16 };

        expect(cueFraction({ unit: 'seconds', value: 2 }, loop)).toBe(0.25);
        expect(cueFraction({ unit: 'ticks', value: 4 }, loop)).toBe(0.25);
        expect(cueFraction({ unit: 'seconds', value: 8 }, loop)).toBeNull();
    });

    it('fires once as the playhead crosses, through the wrap too, and not while it stands', () => {
        const frames = [0, 0.1, 0.2, 0.3, 0.9, 0.05, 0.25];
        const fired = (at: number) =>
            frames.slice(1).filter((to, index) => crossed(at, frames[index] ?? 0, to)).length;

        expect(fired(0.2)).toBe(2);
        expect(fired(0)).toBe(2);
        expect(fired(0.95)).toBe(1);
        expect(crossed(0.5, 0.5, 0.5)).toBe(false);
    });
});

describe('when', () => {
    it('reads a condition', () => {
        expect(conditionOf('> 0.8')).toEqual({ kind: 'above', at: 0.8 });
        expect(conditionOf('<-1')).toEqual({ kind: 'below', at: -1 });
        expect(conditionOf('above .5')).toEqual({ kind: 'above', at: 0.5 });
        expect(conditionOf('ON')).toEqual({ kind: 'on' });
        expect(conditionOf('changes')).toEqual({ kind: 'changes' });
        expect(conditionOf('soon')).toBeNull();
    });

    it('fires only on the way in, so a held condition fires once', () => {
        const above = { kind: 'above', at: 0.5 } as const;

        expect(fires(above, 0.4, 0.6)).toBe(true);
        expect(fires(above, 0.6, 0.7)).toBe(false);
        expect(fires(above, 0.6, 0.4)).toBe(false);
        expect(fires({ kind: 'on' }, 0, 1)).toBe(true);
        expect(fires({ kind: 'on' }, 1, 1)).toBe(false);
        expect(fires({ kind: 'off' }, 1, 0)).toBe(true);
        expect(fires({ kind: 'changes' }, 'dots', 'lines')).toBe(true);
        expect(fires({ kind: 'changes' }, 3, 3)).toBe(false);
    });

    it('reads a when line, its target quoted or dotted, and a time limit', () => {
        expect(whenOf('when Tide > 0.8')).toEqual({
            target: 'Tide',
            condition: { kind: 'above', at: 0.8 },
            within: null,
        });
        expect(whenOf('when "filter 1".cutoff changes within 30')).toEqual({
            target: 'filter 1.cutoff',
            condition: { kind: 'changes' },
            within: 30,
        });
        expect(whenOf('when "sketch 3".dot size < -2')).toEqual({
            target: 'sketch 3.dot size',
            condition: { kind: 'below', at: -2 },
            within: null,
        });
        expect(whenOf('when Kick on within 9000s')?.within).toBe(3600);
        expect(whenOf('when Kick')).toBeNull();
        expect(whenOf('when Kick sometime')).toBeNull();
    });
});

describe('the code a Shader reads from a script', () => {
    it('is the text of a WGSL script, and a note for any other', () => {
        expect(followedCode({ text: 'fn picture', mode: 'wgsl' })).toBe('fn picture');
        expect(followedCode({ text: 'print(1)', mode: 'lua' })).toContain('written in lua');
    });
});
