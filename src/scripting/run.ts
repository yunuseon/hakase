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

export const stepOf = (value: unknown): ScriptStep => {
    const kind = field(value, 'kind');
    const ask = askOf(field(value, 'ask'));
    const message = text(field(value, 'message'));

    return kind === 'done'
        ? { kind }
        : kind === 'ask' && ask !== null
          ? { kind, ask }
          : { kind: 'error', message: message ?? 'the script asked for something unknown' };
};

export const failed = (message: string): ScriptRun => ({
    step: () => Promise.resolve({ kind: 'error', message }),
    close: () => undefined,
});
