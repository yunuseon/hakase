import { describe, expect, it } from 'vitest';
import {
    closedTerminal,
    emptySession,
    namedIn,
    parseSession,
    reduceSession,
    reduceTerminal,
    type TerminalEvent,
} from './terminal.ts';

const run = (...events: readonly TerminalEvent[]) => events.reduce(reduceTerminal, closedTerminal);

const said = (text: string, ...lines: readonly string[]): TerminalEvent => ({
    kind: 'said',
    text,
    reply: { lines, error: false },
});

describe('the terminal', () => {
    it('logs each command and its reply', () => {
        const terminal = run(said('ls', 'sketch 1'), said('fit'), said('ls', 'sketch 1'));

        expect(terminal.log.slice(1)).toEqual([
            { kind: 'in', text: 'ls' },
            { kind: 'out', text: 'sketch 1' },
            { kind: 'in', text: 'fit' },
            { kind: 'in', text: 'ls' },
            { kind: 'out', text: 'sketch 1' },
        ]);
    });

    it('recalls older commands with up and comes back to an empty line with down', () => {
        const history = ['open sketch', 'fit'];
        const typed = run(said('open sketch'), said('fit'));
        const up = reduceTerminal(typed, { kind: 'recall', direction: 'up', history });
        const upAgain = reduceTerminal(up, { kind: 'recall', direction: 'up', history });
        const down = reduceTerminal(
            reduceTerminal(upAgain, { kind: 'recall', direction: 'down', history }),
            { kind: 'recall', direction: 'down', history },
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

describe("a terminal's session", () => {
    it('remembers the names it gave, and reads them back from storage', () => {
        const named = reduceSession(emptySession, {
            kind: 'name',
            name: 'Bass  Line',
            store: 'voice-7',
        });

        expect(named.names).toEqual({ 'bass line': 'voice-7' });
        expect(namedIn(named, 'BASS LINE')).toBe('voice-7');
        expect(parseSession(JSON.parse(JSON.stringify(named)))).toEqual(named);
        expect(parseSession({ at: null, history: [], names: { x: 3 } }).names).toEqual({});
    });

    it('remembers commands without repeats, and moves with cd', () => {
        const session = [
            { kind: 'remember', text: 'ls' },
            { kind: 'remember', text: 'fit' },
            { kind: 'remember', text: 'ls' },
            { kind: 'cd', at: 'sketch-4' },
        ] as const;
        const done = session.reduce(reduceSession, emptySession);

        expect(done).toEqual({ at: 'sketch-4', history: ['fit', 'ls'], names: {} });
        expect(reduceSession(done, { kind: 'cd', at: 'sketch-4' })).toBe(done);
        expect(reduceSession(done, { kind: 'remember', text: 'ls' })).toBe(done);
    });

    it('reads a saved session back, and anything else as a fresh one', () => {
        expect(parseSession({ at: 'sketch-4', history: ['ls', 3] })).toEqual({
            at: 'sketch-4',
            history: ['ls'],
            names: {},
        });
        expect(parseSession('nonsense')).toEqual(emptySession);
    });
});
