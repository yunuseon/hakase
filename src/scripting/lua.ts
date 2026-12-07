import type { LuaFactory } from 'wasmoon';
import prelude from './prelude.lua?raw';

export type LuaAsk =
    | { readonly kind: 'say'; readonly line: string }
    | { readonly kind: 'print'; readonly text: string }
    | { readonly kind: 'wait'; readonly seconds: number }
    | { readonly kind: 'sync'; readonly time: string }
    | { readonly kind: 'windows'; readonly program: string | null }
    | { readonly kind: 'states'; readonly program: string | null };

export type LuaStep =
    | { readonly kind: 'ask'; readonly ask: LuaAsk }
    | { readonly kind: 'done' }
    | { readonly kind: 'error'; readonly message: string };

export type LuaAnswer =
    | null
    | boolean
    | { readonly ok: boolean; readonly text: string }
    | readonly Readonly<Record<string, string>>[];

export type LuaRun = {
    readonly step: (answer: LuaAnswer) => LuaStep;
    readonly close: () => void;
};

const BUDGET = 50;

const MEMORY = 64 * 1024 * 1024;

const field = (value: unknown, key: string): unknown =>
    typeof value === 'object' && value !== null && key in value
        ? Object.entries(value).find(([name]) => name === key)?.[1]
        : undefined;

const text = (value: unknown): string | null => (typeof value === 'string' ? value : null);

const askOf = (value: unknown): LuaAsk | null => {
    const kind = field(value, 'kind');
    const line = text(field(value, 'line'));
    const said = text(field(value, 'text'));
    const time = text(field(value, 'time'));
    const seconds = field(value, 'seconds');
    const program = text(field(value, 'program'));

    switch (kind) {
        case 'say':
            return line === null ? null : { kind, line };
        case 'print':
            return said === null ? null : { kind, text: said };
        case 'wait':
            return typeof seconds === 'number' ? { kind, seconds } : null;
        case 'sync':
            return time === null ? null : { kind, time };
        case 'windows':
        case 'states':
            return { kind, program };
        default:
            return null;
    }
};

export const stepOf = (value: unknown): LuaStep => {
    const kind = field(value, 'kind');
    const ask = askOf(field(value, 'ask'));
    const message = text(field(value, 'message'));

    return kind === 'done'
        ? { kind }
        : kind === 'ask' && ask !== null
          ? { kind, ask }
          : { kind: 'error', message: message ?? 'the script asked for something unknown' };
};

export const startLua = async (
    factory: LuaFactory,
    source: string,
    commands: readonly string[],
): Promise<LuaRun> => {
    const engine = await factory.createEngine({
        enableProxy: false,
        injectObjects: false,
        traceAllocations: true,
    });

    engine.global.setMemoryMax(MEMORY);
    engine.global.set('__source', source);
    engine.global.set('__commands', [...commands]);
    engine.global.set('__budget', BUDGET);
    engine.doStringSync(prelude);

    return {
        step: answer => {
            try {
                // Not set('__answer', null): wasmoon reads a null as a promise and throws.
                if (answer !== null) engine.global.set('__answer', answer);
                const result: unknown = engine.doStringSync(
                    answer === null ? 'return __step(nil)' : 'return __step(__answer)',
                );

                return stepOf(result);
            } catch (error) {
                return { kind: 'error', message: String(error) };
            }
        },
        close: () => {
            engine.global.close();
        },
    };
};
