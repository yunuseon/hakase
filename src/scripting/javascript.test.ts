import { newQuickJSAsyncWASMModuleFromVariant } from 'quickjs-emscripten-core';
import variant from '@jitl/quickjs-wasmfile-release-asyncify';
import { describe, expect, it } from 'vitest';
import { startJavaScript } from './javascript.ts';
import { sampledBy, type ScriptAnswer, type ScriptAsk, type ScriptStep } from './run.ts';

const played = async (source: string) => {
    const run = await startJavaScript(() => newQuickJSAsyncWASMModuleFromVariant(variant), source, [
        'play',
        'pause',
        'show',
    ]);
    const asks: ScriptAsk[] = [];
    const answer = (ask: ScriptAsk): ScriptAnswer =>
        ask.kind === 'say'
            ? { ok: !ask.line.startsWith('nope'), text: `did ${ask.line}` }
            : ask.kind === 'windows'
              ? [{ name: 'sketch 1' }, { name: 'sketch 2' }]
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

describe('a JavaScript script', () => {
    it('makes eight signals at eight rates with one loop, each act one line', async () => {
        const { asks, end } = await played(
            `for (let i = 1; i <= 8; i++) {
                open('signal', { as: 'S' + i });
                set('S' + i, 'rate', i);
            }`,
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

    it('reads the world functionally, quotes names, and says booleans as on or off', async () => {
        const { asks } = await played(
            `windows('sketch')
                .map(({ name }) => name)
                .forEach(name => set(name, 'dot size', 4));
            set('sketch 1', 'axes', true);`,
        );

        expect(lines(asks).slice(1)).toEqual([
            'set "sketch 1"."dot size" 4',
            'set "sketch 2"."dot size" 4',
            'set "sketch 1".axes on',
        ]);
    });

    it('gets each reply back as ok and its text', async () => {
        const { asks } = await played(
            `const done = play();
            const refused = cmd('nope');
            console.log(done.text, refused.ok, refused.text);`,
        );

        expect(asks.at(-1)).toEqual({ kind: 'print', text: 'did play  false  did nope' });
    });

    it('waits and syncs by asking, so the stream owns the time', async () => {
        const { asks } = await played(`wait(2); sync('0:08'); pause();`);

        expect(asks.slice(1)).toEqual([
            { kind: 'wait', seconds: 2 },
            { kind: 'sync', time: '0:08' },
            { kind: 'say', line: 'pause' },
        ]);
    });

    it('waits on a reading by asking, and gets the reading that fired back', async () => {
        const { asks } = await played(
            `const level = when('Tide', '> 0.8', 5); console.log(level);`,
        );

        expect(asks.slice(1)).toEqual([
            { kind: 'when', target: 'Tide', condition: '> 0.8', within: 5 },
            { kind: 'print', text: '0.9' },
        ]);
    });

    it('says where it failed, by its own line, and where it does not parse', async () => {
        const failing = await played(`play();\nconst x = null;\nx.field;`);
        const broken = await played(`play(;`);

        expect(failing.end.kind === 'error' && failing.end.message).toMatch(/^script:3: TypeError/);
        expect(broken.end.kind === 'error' && broken.end.message).toMatch(/SyntaxError/);
    });

    it('lets go of a run stopped mid-call, and a new run starts clean', async () => {
        const start = () =>
            startJavaScript(
                () => newQuickJSAsyncWASMModuleFromVariant(variant),
                `play(); pause();`,
                ['play', 'pause'],
            );
        const stopped = await start();

        expect(await stopped.step(null)).toEqual({
            kind: 'ask',
            ask: { kind: 'say', line: 'cd ..' },
        });
        stopped.close();

        const again = await start();
        const first = await again.step(null);
        const second = await again.step({ ok: true, text: '' });

        expect([first, second]).toEqual([
            { kind: 'ask', ask: { kind: 'say', line: 'cd ..' } },
            { kind: 'ask', ask: { kind: 'say', line: 'play' } },
        ]);
    });

    it('reaches nothing outside and stops a loop that never asks', async () => {
        const reach = await played(`fetch('http://example.com')`);
        const loop = await played(`while (true) {}`);

        expect(reach.end.kind).toBe('error');
        expect(loop.end).toEqual({
            kind: 'error',
            message: 'ran too long without asking hakase for anything',
        });
    }, 20_000);

    describe('sampled as a level', () => {
        const sampled = async (source: string, inputs: Record<string, number[]> = {}) =>
            sampledBy(
                await startJavaScript(
                    () => newQuickJSAsyncWASMModuleFromVariant(variant),
                    source,
                    ['play'],
                    { count: 4, inputs },
                ),
            );

        it('reads level(t, inputs), declared any way, with nothing done', async () => {
            expect(
                await sampled(`play();\nconst level = (t, { a }) => t * 2 + a;`, {
                    a: [1, 1, 1, 1],
                }),
            ).toEqual([1, 1.5, 2, 2.5]);
            expect(await sampled('function level(t) { return t > 0.4; }')).toEqual([0, 0, 1, 1]);
        });

        it('is the same every time, random numbers included', async () => {
            const source = 'const level = () => Math.random();';

            expect(await sampled(source)).toEqual(await sampled(source));
        });

        it('says what is wrong instead of a level', async () => {
            expect(await sampled('play();')).toMatch(/defines no level/);
            expect(await sampled('const level = () => "x";')).toMatch(/gave no number/);
        });
    });
});
