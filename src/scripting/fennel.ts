import type { LuaFactory } from 'wasmoon';
import { startLua } from './lua.ts';
import { failed, type Sampling, type ScriptRun } from './run.ts';

const COMPILE = `package.preload.fennel = load(__fennel, '=fennel')
local options = { filename = 'script', correlate = true, allowedGlobals = false }
local ok, out = pcall(require('fennel').compileString, __source, options)
return { ok = ok, out = tostring(out) }`;

// On the compiled code's first line, so its line numbers stay the script's own.
const ALIASES = 'local __fnl_global__set_21 = set; local __fnl_global__when_21 = when; ';

const compiledOf = (value: unknown): { readonly ok: boolean; readonly out: string } =>
    typeof value === 'object' &&
    value !== null &&
    'ok' in value &&
    typeof value.ok === 'boolean' &&
    'out' in value &&
    typeof value.out === 'string'
        ? { ok: value.ok, out: value.out }
        : { ok: false, out: 'the Fennel compiler gave nothing back' };

export const startFennel = async (
    factory: LuaFactory,
    compiler: string,
    source: string,
    commands: readonly string[],
    sampling: Sampling | null = null,
): Promise<ScriptRun> => {
    const engine = await factory.createEngine({ enableProxy: false, injectObjects: false });

    try {
        engine.global.set('__fennel', compiler);
        engine.global.set('__source', source);
        const compiled = compiledOf(engine.doStringSync(COMPILE));

        return compiled.ok
            ? startLua(factory, ALIASES + compiled.out, commands, sampling)
            : failed(compiled.out);
    } finally {
        engine.global.close();
    }
};
