import type { QuickJSAsyncWASMModule } from 'quickjs-emscripten-core';
import prelude from './prelude.js?raw';
import { stepOf, type Sampling, type ScriptRun, type ScriptStep } from './run.ts';

const BUDGET = 3000;

const MEMORY = 64 * 1024 * 1024;

const STACK = 1024 * 1024;

const FILE = 'script.js';

const messageOf = (error: unknown): string => {
    const name =
        typeof error === 'object' && error !== null && 'name' in error
            ? String(error.name)
            : 'Error';
    const message =
        typeof error === 'object' && error !== null && 'message' in error
            ? String(error.message)
            : String(error);
    const stack =
        typeof error === 'object' && error !== null && 'stack' in error ? String(error.stack) : '';
    const at = new RegExp(`${FILE.replace('.', '\\.')}:(\\d+)`).exec(stack)?.[1];

    return message === 'interrupted'
        ? 'ran too long without asking hakase for anything'
        : `${at === undefined ? 'script' : `script:${at}`}: ${name}: ${message}`;
};

export const startJavaScript = async (
    newModule: () => Promise<QuickJSAsyncWASMModule>,
    source: string,
    commands: readonly string[],
    sampling: Sampling | null = null,
): Promise<ScriptRun> => {
    // A module of its own per run: disposing a runtime with a host function in it throws, so a run is dropped, never disposed.
    const runtime = (await newModule()).newRuntime();
    const context = runtime.newContext();
    let interrupts = 0;
    let settle: ((step: ScriptStep) => void) | null = null;
    let reply: ((answer: string) => void) | null = null;
    let started = false;
    const settled = (step: ScriptStep) => {
        const waiting = settle;

        settle = null;
        waiting?.(step);
    };

    runtime.setMemoryLimit(MEMORY);
    runtime.setMaxStackSize(STACK);
    runtime.setInterruptHandler(() => {
        interrupts += 1;
        return interrupts > BUDGET;
    });
    context
        .newAsyncifiedFunction('__ask', async handle => {
            const asked: unknown = JSON.parse(context.getString(handle));
            const answer = await new Promise<string>(resolve => {
                reply = resolve;
                settled(stepOf({ kind: 'ask', ask: asked }));
            });

            interrupts = 0;
            return context.newString(answer);
        })
        .consume(ask => {
            context.setProp(context.global, '__ask', ask);
        });
    context.newString(JSON.stringify(commands)).consume(names => {
        context.setProp(context.global, '__commands', names);
    });
    context.unwrapResult(context.evalCode(prelude, 'prelude.js')).dispose();

    return {
        step: answer =>
            new Promise<ScriptStep>(resolve => {
                settle = resolve;
                if (started) {
                    const waiting = reply;

                    reply = null;
                    waiting?.(JSON.stringify(answer));
                    return;
                }
                started = true;
                const sampled =
                    sampling === null
                        ? null
                        : `; __levels = __sampled(typeof level === 'function' ? level : null, ${JSON.stringify(sampling)});`;
                // On the first line, so the script's line numbers stay its own.
                const opening = sampling === null ? "cmd('cd ..'); " : '__seed(); ';

                void context
                    .evalCodeAsync(`${opening}${source}${sampled ?? ''}`, FILE)
                    .then(result => {
                        if (result.error === undefined) {
                            result.value.dispose();
                            const levels: unknown =
                                sampled === null
                                    ? null
                                    : context.dump(context.getProp(context.global, '__levels'));

                            settled(
                                sampled === null
                                    ? { kind: 'done' }
                                    : stepOf({ kind: 'levels', values: levels }),
                            );
                            return;
                        }
                        const error: unknown = context.dump(result.error);

                        result.error.dispose();
                        settled({ kind: 'error', message: messageOf(error) });
                    });
            }),
        close: () => {
            settle = null;
            reply = null;
        },
    };
};
