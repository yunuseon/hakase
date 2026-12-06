import { describe, expect, it } from 'vitest';
import { closedTerminal, reduceTerminal, type TerminalEvent } from './terminal.ts';

const run = (...events: readonly TerminalEvent[]) => events.reduce(reduceTerminal, closedTerminal);

const said = (text: string, ...lines: readonly string[]): TerminalEvent => ({
    kind: 'said',
    text,
    reply: { lines, error: false },
});

describe('the terminal', () => {
    it('logs each command and its reply, and keeps the history without repeats', () => {
        const terminal = run(said('ls', 'sketch 1'), said('fit'), said('ls', 'sketch 1'));

        expect(terminal.log.slice(1)).toEqual([
            { kind: 'in', text: 'ls' },
            { kind: 'out', text: 'sketch 1' },
            { kind: 'in', text: 'fit' },
            { kind: 'in', text: 'ls' },
            { kind: 'out', text: 'sketch 1' },
        ]);
        expect(terminal.history).toEqual(['fit', 'ls']);
    });

    it('recalls older commands with up and comes back to an empty line with down', () => {
        const typed = run(said('open sketch'), said('fit'));
        const up = reduceTerminal(typed, { kind: 'recall', direction: 'up' });
        const upAgain = reduceTerminal(up, { kind: 'recall', direction: 'up' });
        const down = reduceTerminal(
            reduceTerminal(upAgain, { kind: 'recall', direction: 'down' }),
            {
                kind: 'recall',
                direction: 'down',
            },
        );

        expect(up.draft.text).toBe('fit');
        expect(upAgain.draft.text).toBe('open sketch');
        expect(down.draft.text).toBe('');
        expect(down.draft.version).toBeGreaterThan(upAgain.draft.version);
    });

    it('completes one candidate with a space, a shared start without, and lists the rest', () => {
        const one = reduceTerminal(closedTerminal, {
            kind: 'completed',
            text: 'open sk',
            from: 5,
            candidates: ['sketch'],
        });
        const many = reduceTerminal(closedTerminal, {
            kind: 'completed',
            text: 'pl',
            from: 0,
            candidates: ['place', 'play'],
        });

        expect(one.draft.text).toBe('open sketch ');
        expect(many.draft.text).toBe('pla');
        expect(
            reduceTerminal(many, {
                kind: 'completed',
                text: 'pla',
                from: 0,
                candidates: ['place', 'play'],
            }).log.at(-1),
        ).toEqual({ kind: 'out', text: 'place  play' });
    });

    it('leaves a link open after the state, so its input can follow', () => {
        expect(
            reduceTerminal(closedTerminal, {
                kind: 'completed',
                text: 'link to',
                from: 5,
                candidates: ['Tone.'],
            }).draft.text,
        ).toBe('link Tone.');
    });
});
