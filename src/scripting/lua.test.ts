import { LuaFactory } from 'wasmoon';
import { describe, expect, it } from 'vitest';
import { startLua } from './lua.ts';
import { sampledBy, type ScriptAnswer, type ScriptAsk, type ScriptStep } from './run.ts';

const factory = new LuaFactory();

const COMMANDS = ['play', 'pause', 'show', 'say', 'stop'];

const played = async (source: string, answer: (ask: ScriptAsk) => ScriptAnswer = () => null) => {
    const run = await startLua(factory, source, COMMANDS);
    const asks: ScriptAsk[] = [];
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

const ok = (ask: ScriptAsk): ScriptAnswer =>
    ask.kind === 'say' ? { ok: !ask.line.startsWith('nope'), text: `did ${ask.line}` } : null;

describe('a Lua script', () => {
    it('makes eight signals at eight rates with one loop, each act one line', async () => {
        const { asks, end } = await played(
            `for i = 1, 8 do
                open("signal", { as = "S" .. i })
                set("S" .. i, "rate", i)
            end`,
            ok,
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

    it('quotes a name with spaces, and says a boolean as on or off', async () => {
        const { asks } = await played(
            `set("sketch 1", "dot size", 4)
            set("sketch 1", "axes", true)
            show("voice 2")`,
            ok,
        );

        expect(lines(asks).slice(1)).toEqual([
            'set "sketch 1"."dot size" 4',
            'set "sketch 1".axes on',
            'show "voice 2"',
        ]);
    });

    it('gets each reply back, nil and the reason when it was refused', async () => {
        const { asks } = await played(
            `local done = cmd("play")
            local nothing, why = cmd("nope")
            print(done, nothing, why)`,
            ok,
        );

        expect(asks.at(-1)).toEqual({ kind: 'print', text: 'did play  nil  did nope' });
    });

    it('reads the world it is answered with', async () => {
        const { asks } = await played(
            `for _, w in ipairs(windows("sketch")) do set(w.name, "trails", 0.5) end`,
            ask =>
                ask.kind === 'windows' ? [{ name: 'sketch 1' }, { name: 'sketch 2' }] : ok(ask),
        );

        expect(lines(asks).slice(1)).toEqual([
            'set "sketch 1".trails 0.5',
            'set "sketch 2".trails 0.5',
        ]);
    });

    it('waits and syncs by asking, so the stream owns the time', async () => {
        const { asks } = await played(`wait(2) sync("0:08") pause()`, ok);

        expect(asks.slice(1)).toEqual([
            { kind: 'wait', seconds: 2 },
            { kind: 'sync', time: '0:08' },
            { kind: 'say', line: 'pause' },
        ]);
    });

    it('waits on a reading by asking, and gets the reading that fired back', async () => {
        const { asks } = await played(
            `local level = when("Tide", "> 0.8", 5)
            print(level)
            when("dial.k1", "changes")`,
            ask => (ask.kind === 'when' ? 0.9 : ok(ask)),
        );

        expect(asks).toEqual([
            { kind: 'say', line: 'cd ..' },
            { kind: 'when', target: 'Tide', condition: '> 0.8', within: 5 },
            { kind: 'print', text: '0.9' },
            { kind: 'when', target: 'dial.k1', condition: 'changes', within: null },
        ]);
    });

    it('reaches nothing outside: no files, no os, no loading code', async () => {
        const { end } = await played(`return io.open("x")`, ok);
        const loading = await played(`return load("return 1")`, ok);
        const os = await played(`return os.exit()`, ok);

        expect(end.kind).toBe('error');
        expect(loading.end.kind).toBe('error');
        expect(os.end.kind).toBe('error');
    });

    it('stops a loop that never asks for anything', async () => {
        const { end } = await played(`while true do end`, ok);

        expect(end).toMatchObject({ kind: 'error' });
        expect(end.kind === 'error' && end.message).toContain('ran too long');
    }, 20_000);

    it('says where a script is broken, by its own line', async () => {
        const { end } = await played(`play()\nthis is not lua`, ok);

        expect(end.kind === 'error' && end.message).toMatch(/^script:2:/);
    });

    describe('sampled as a level', () => {
        const sampled = async (source: string, inputs: Record<string, number[]> = {}) =>
            sampledBy(await startLua(factory, source, COMMANDS, { count: 4, inputs }));

        it('reads level(t, inputs) over the loop, the body run with nothing done', async () => {
            expect(
                await sampled(`play()\nfunction level(t, inp) return t * 2 + inp.a end`, {
                    a: [1, 1, 1, 1],
                }),
            ).toEqual([1, 1.5, 2, 2.5]);
            expect(await sampled('function level(t) return t > 0.4 end')).toEqual([0, 0, 1, 1]);
        });

        it('is the same every time, random numbers included', async () => {
            const source = 'function level() return math.random() end';

            expect(await sampled(source)).toEqual(await sampled(source));
        });

        it('says what is wrong instead of a level', async () => {
            expect(await sampled('play()')).toBe('this script defines no level(t, inputs)');
            expect(await sampled('function level() return "x" end')).toMatch(/gave no number/);
            expect(await sampled('while true do sync("0:00") end')).toMatch(/never reached level/);
        });
    });
});
