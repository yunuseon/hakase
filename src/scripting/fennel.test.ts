import { LuaFactory } from 'wasmoon';
import { describe, expect, it } from 'vitest';
import compiler from './fennel.lua?raw';
import { startFennel } from './fennel.ts';
import { sampledBy, type ScriptAnswer, type ScriptAsk, type ScriptStep } from './run.ts';

const factory = new LuaFactory();

const played = async (source: string) => {
    const run = await startFennel(factory, compiler, source, ['play', 'pause']);
    const asks: ScriptAsk[] = [];
    const answer = (ask: ScriptAsk): ScriptAnswer =>
        ask.kind === 'say'
            ? { ok: true, text: `did ${ask.line}` }
            : ask.kind === 'windows'
              ? [{ name: 'signal 1' }, { name: 'signal 2' }]
              : ask.kind === 'when'
                ? 0.9
                : null;
    const go = async (step: ScriptStep, left: number): Promise<ScriptStep> =>
        step.kind !== 'ask' || left === 0
            ? step
            : (asks.push(step.ask), go(await run.step(answer(step.ask)), left - 1));
    const end = await go(await run.step(null), 200);

    run.close();
    return { asks, end };
};

const lines = (asks: readonly ScriptAsk[]) =>
    asks.flatMap(ask => (ask.kind === 'say' ? [ask.line] : []));

describe('a Fennel script', () => {
    it('makes eight signals with one loop, through the same calls as Lua', async () => {
        const { asks, end } = await played(
            `(for [i 1 8]
               (open :signal {:as (.. :S i)})
               (set! (.. :S i) :rate i))`,
        );

        expect(end).toEqual({ kind: 'done' });
        expect(lines(asks)).toEqual([
            'cd ..',
            ...Array.from({ length: 8 }, (_, index) => [
                `open signal as S${index + 1}`,
                `set S${index + 1}.rate ${index + 1}`,
            ]).flat(),
        ]);
    });

    it('reads the world and calls a command with no arguments', async () => {
        const { asks } = await played(
            `(each [_ w (ipairs (windows :signal))] (print w.name))
             (play)`,
        );

        expect(asks.slice(1)).toEqual([
            { kind: 'windows', program: 'signal' },
            { kind: 'print', text: 'signal 1' },
            { kind: 'print', text: 'signal 2' },
            { kind: 'say', line: 'play' },
        ]);
    });

    it('says where it does not compile, and where it fails, by its own line', async () => {
        const broken = await played(`(play)\n(open :signal`);
        const failing = await played(`(play)\n(play)\n(. nil :x)`);

        expect(broken.end.kind === 'error' && broken.end.message).toMatch(/script:\d+/);
        expect(failing.end.kind === 'error' && failing.end.message).toMatch(/^script:3:/);
    });

    it('waits on a reading with when!, since when is a macro', async () => {
        const { asks } = await played(`(print (when! :Tide "> 0.8"))`);

        expect(asks.slice(1)).toEqual([
            { kind: 'when', target: 'Tide', condition: '> 0.8', within: null },
            { kind: 'print', text: '0.9' },
        ]);
    });

    it('reaches nothing outside', async () => {
        const { end } = await played(`(io.open "x")`);

        expect(end.kind).toBe('error');
    });

    it('is sampled as a level through the same Lua', async () => {
        const run = await startFennel(
            factory,
            compiler,
            '(fn _G.level [t inputs] (+ (* t 2) inputs.a))',
            ['play'],
            { count: 2, inputs: { a: [1, 1] } },
        );

        expect(await sampledBy(run)).toEqual([1, 2]);
    });
});
