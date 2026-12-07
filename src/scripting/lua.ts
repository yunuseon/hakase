import type { LuaFactory } from 'wasmoon';
import prelude from './prelude.lua?raw';
import { stepOf, type Sampling, type ScriptRun } from './run.ts';

const BUDGET = 50;

const MEMORY = 64 * 1024 * 1024;

export const startLua = async (
    factory: LuaFactory,
    source: string,
    commands: readonly string[],
    sampling: Sampling | null = null,
): Promise<ScriptRun> => {
    const engine = await factory.createEngine({
        enableProxy: false,
        injectObjects: false,
        traceAllocations: true,
    });

    engine.global.setMemoryMax(MEMORY);
    engine.global.set('__source', source);
    engine.global.set('__commands', [...commands]);
    engine.global.set('__budget', BUDGET);
    if (sampling !== null) engine.global.set('__sample', sampling);
    engine.doStringSync(prelude);

    return {
        step: answer => {
            try {
                // Not set('__answer', null): wasmoon reads a null as a promise and throws.
                if (answer !== null) engine.global.set('__answer', answer);
                const result: unknown = engine.doStringSync(
                    answer === null ? 'return __step(nil)' : 'return __step(__answer)',
                );

                return Promise.resolve(stepOf(result));
            } catch (error) {
                return Promise.resolve({ kind: 'error', message: String(error) });
            }
        },
        close: () => {
            engine.global.close();
        },
    };
};
