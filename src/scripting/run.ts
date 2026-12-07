import type { Sampling } from '../model/script.ts';

export type { Sampling };
export type ScriptAsk =
    | { readonly kind: 'say'; readonly line: string }
    | { readonly kind: 'print'; readonly text: string }
    | { readonly kind: 'wait'; readonly seconds: number }
    | { readonly kind: 'sync'; readonly time: string }
    | {
          readonly kind: 'when';
          readonly target: string;
          readonly condition: string;
          readonly within: number | null;
      }
    | { readonly kind: 'windows'; readonly program: string | null }
    | { readonly kind: 'states'; readonly program: string | null };

export type ScriptStep =
    | { readonly kind: 'ask'; readonly ask: ScriptAsk }
    | { readonly kind: 'done' }
    | { readonly kind: 'levels'; readonly values: readonly number[] }
    | { readonly kind: 'error'; readonly message: string };

export type ScriptAnswer =
    | null
    | boolean
    | number
    | string
    | { readonly ok: boolean; readonly text: string }
    | readonly Readonly<Record<string, string>>[];

export type ScriptRun = {
    readonly step: (answer: ScriptAnswer) => Promise<ScriptStep>;
    readonly close: () => void;
};

const field = (value: unknown, key: string): unknown =>
    typeof value === 'object' && value !== null && key in value
        ? Object.entries(value).find(([name]) => name === key)?.[1]
        : undefined;

const text = (value: unknown): string | null => (typeof value === 'string' ? value : null);

const askOf = (value: unknown): ScriptAsk | null => {
    const kind = field(value, 'kind');
    const line = text(field(value, 'line'));
    const said = text(field(value, 'text'));
    const time = text(field(value, 'time'));
    const seconds = field(value, 'seconds');
    const program = text(field(value, 'program'));
    const target = text(field(value, 'target'));
    const condition = text(field(value, 'condition'));
    const within = field(value, 'within');

    switch (kind) {
        case 'say':
            return line === null ? null : { kind, line };
        case 'print':
            return said === null ? null : { kind, text: said };
        case 'wait':
            return typeof seconds === 'number' ? { kind, seconds } : null;
        case 'sync':
            return time === null ? null : { kind, time };
        case 'when':
            return target === null || condition === null
                ? null
                : {
                      kind,
                      target,
                      condition,
                      within: typeof within === 'number' && Number.isFinite(within) ? within : null,
                  };
        case 'windows':
        case 'states':
            return { kind, program };
        default:
            return null;
    }
};

const numbersOf = (value: unknown): readonly number[] | null => {
    const values = Array.isArray(value)
        ? value
        : typeof value === 'object' && value !== null
          ? Object.values(value)
          : null;

    return values !== null && values.every(each => typeof each === 'number')
        ? values.map(Number)
        : null;
};

export const stepOf = (value: unknown): ScriptStep => {
    const kind = field(value, 'kind');
    const ask = askOf(field(value, 'ask'));
    const message = text(field(value, 'message'));
    const values = numbersOf(field(value, 'values'));

    return kind === 'done'
        ? { kind }
        : kind === 'levels' && values !== null
          ? { kind, values }
          : kind === 'ask' && ask !== null
            ? { kind, ask }
            : { kind: 'error', message: message ?? 'the script asked for something unknown' };
};

export const failed = (message: string): ScriptRun => ({
    step: () => Promise.resolve({ kind: 'error', message }),
    close: () => undefined,
});

const MOST_ASKS = 10_000;

const neutral = (ask: ScriptAsk): ScriptAnswer =>
    ask.kind === 'say'
        ? { ok: false, text: 'nothing is done while a level is sampled' }
        : ask.kind === 'windows' || ask.kind === 'states'
          ? []
          : null;

export const sampledBy = async (run: ScriptRun): Promise<readonly number[] | string> => {
    const go = async (step: ScriptStep, left: number): Promise<readonly number[] | string> =>
        step.kind === 'levels'
            ? step.values
            : step.kind === 'error'
              ? step.message
              : step.kind === 'done'
                ? 'this script defines no level(t, inputs)'
                : left === 0
                  ? 'the script kept asking for things and never reached level'
                  : go(await run.step(neutral(step.ask)), left - 1);

    try {
        return await go(await run.step(null), MOST_ASKS);
    } finally {
        run.close();
    }
};
