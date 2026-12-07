import { fromBase64Url, toBase64Url } from '../lib/base64url.ts';

const SCRIPT_MODES = ['commands', 'lua', 'fennel', 'javascript', 'wgsl'] as const;

export type ScriptMode = (typeof SCRIPT_MODES)[number];

export const isScriptMode = (value: unknown): value is ScriptMode =>
    SCRIPT_MODES.some(mode => mode === value);

export const SCRIPT_INPUTS = ['a', 'b', 'c', 'd'] as const;

export type ScriptInput = (typeof SCRIPT_INPUTS)[number];

export const isScriptInput = (value: string): value is ScriptInput =>
    SCRIPT_INPUTS.some(each => each === value);

type ScriptSources = Readonly<Record<ScriptInput, string | null>>;

export type Script = {
    readonly text: string;
    readonly mode: ScriptMode;
    readonly sources: ScriptSources;
};

export type ScriptCommand =
    | { readonly kind: 'edit'; readonly text: string }
    | { readonly kind: 'mode'; readonly mode: ScriptMode }
    | { readonly kind: 'load'; readonly script: Pick<Script, 'text' | 'mode'> }
    | { readonly kind: 'source'; readonly param: ScriptInput; readonly source: string | null };

export type Sampling = {
    readonly count: number;
    readonly inputs: Readonly<Record<string, readonly number[]>>;
};

const unsourced: ScriptSources = { a: null, b: null, c: null, d: null };

export const emptyScript: Script = { text: '', mode: 'commands', sources: unsourced };

export const reduceScript = (script: Script, command: ScriptCommand): Script => {
    switch (command.kind) {
        case 'edit':
            return command.text === script.text ? script : { ...script, text: command.text };
        case 'mode':
            return command.mode === script.mode ? script : { ...script, mode: command.mode };
        case 'load':
            return command.script.text === script.text && command.script.mode === script.mode
                ? script
                : { ...script, text: command.script.text, mode: command.script.mode };
        case 'source':
            return script.sources[command.param] === command.source
                ? script
                : { ...script, sources: { ...script.sources, [command.param]: command.source } };
    }
};

const sourcesOf = (value: unknown): ScriptSources =>
    typeof value === 'object' && value !== null
        ? {
              a: 'a' in value && typeof value.a === 'string' ? value.a : null,
              b: 'b' in value && typeof value.b === 'string' ? value.b : null,
              c: 'c' in value && typeof value.c === 'string' ? value.c : null,
              d: 'd' in value && typeof value.d === 'string' ? value.d : null,
          }
        : unsourced;

export const parseScript = (value: unknown): Script =>
    typeof value === 'object' && value !== null && 'text' in value && typeof value.text === 'string'
        ? {
              text: value.text,
              mode: 'mode' in value && isScriptMode(value.mode) ? value.mode : 'commands',
              sources: sourcesOf('sources' in value ? value.sources : null),
          }
        : emptyScript;

const SHARE_KEYS: Readonly<Record<ScriptMode, string>> = {
    commands: 'script=',
    lua: 'lua=',
    fennel: 'fennel=',
    javascript: 'js=',
    wgsl: 'wgsl=',
};

export const MAX_SHARED = 64_000;

export const scriptHash = ({ text, mode }: Pick<Script, 'text' | 'mode'>): string =>
    `#${SHARE_KEYS[mode]}${toBase64Url(text)}`;

export const parseScriptHash = (hash: string): Pick<Script, 'text' | 'mode'> | null =>
    SCRIPT_MODES.reduce<Pick<Script, 'text' | 'mode'> | null>((found, mode) => {
        const key = `#${SHARE_KEYS[mode]}`;
        const text =
            found === null && hash.startsWith(key) ? fromBase64Url(hash.slice(key.length)) : null;

        return text === null || text.length > MAX_SHARED ? found : { text, mode };
    }, null);

export const linesOf = (text: string): readonly string[] =>
    text
        .split('\n')
        .map(line => line.trim())
        .filter(line => line !== '' && !line.startsWith('#') && !line.startsWith(CUE_MARK));

const CUE_MARK = '@';

type CueTime = { readonly unit: 'seconds' | 'ticks'; readonly value: number };

type Cue = { readonly time: CueTime; readonly text: string };

const CUE = /^@(?:(\d+):(\d+(?:\.\d+)?)|(\d+(?:\.\d+)?)s?|(\d+)t)\s+(\S.*)$/i;

export const cueOf = (line: string): Cue | null => {
    const match = CUE.exec(line.trim());

    if (match === null) return null;
    const [, minutes, seconds, plain, ticks, text = ''] = match;
    const time: CueTime =
        ticks !== undefined
            ? { unit: 'ticks', value: Number(ticks) }
            : {
                  unit: 'seconds',
                  value:
                      minutes === undefined
                          ? Number(plain)
                          : Number(minutes) * 60 + Number(seconds),
              };

    return { time, text: text.trim() };
};

export const cuesOf = (text: string): readonly Cue[] =>
    text.split('\n').flatMap(line => {
        const cue = cueOf(line);

        return cue === null ? [] : [cue];
    });

export const cueFraction = (
    { unit, value }: CueTime,
    loop: { readonly seconds: number; readonly ticks: number },
): number | null => {
    const fraction = unit === 'ticks' ? value / loop.ticks : value / loop.seconds;

    return Number.isFinite(fraction) && fraction >= 0 && fraction < 1 ? fraction : null;
};

export const crossed = (fraction: number, from: number, to: number): boolean =>
    to >= from ? from <= fraction && fraction < to : fraction >= from || fraction < to;

const MAX_WAIT = 60;

export const waitOf = (line: string): number | null => {
    const match = /^wait\s+(\d+(?:\.\d+)?)\s*s?$/i.exec(line.trim());
    const seconds = Number(match?.[1]);

    return match === null || !Number.isFinite(seconds) ? null : Math.min(MAX_WAIT, seconds);
};

export type Condition =
    | { readonly kind: 'above' | 'below'; readonly at: number }
    | { readonly kind: 'on' | 'off' | 'changes' };

export const conditionOf = (text: string): Condition | null => {
    const words = text.trim().toLowerCase();
    const compared = /^(>|<|above|below)\s*(-?\d*\.?\d+)$/.exec(words);
    const at = Number(compared?.[2]);

    return compared !== null && Number.isFinite(at)
        ? { kind: compared[1] === '>' || compared[1] === 'above' ? 'above' : 'below', at }
        : words === 'on' || words === 'off' || words === 'changes'
          ? { kind: words }
          : null;
};

export const conditionText = (condition: Condition): string =>
    condition.kind === 'above'
        ? `> ${condition.at}`
        : condition.kind === 'below'
          ? `< ${condition.at}`
          : condition.kind;

export type Reading = number | string;

const holds = (condition: Condition, value: Reading): boolean => {
    const level = typeof value === 'number' ? value : Number(value);

    switch (condition.kind) {
        case 'above':
            return level > condition.at;
        case 'below':
            return level < condition.at;
        case 'on':
            return level > 0.5;
        case 'off':
            return !(level > 0.5);
        case 'changes':
            return false;
    }
};

export const fires = (condition: Condition, before: Reading, after: Reading): boolean =>
    condition.kind === 'changes'
        ? before !== after
        : !holds(condition, before) && holds(condition, after);

export type When = {
    readonly target: string;
    readonly condition: Condition;
    readonly within: number | null;
};

export const LONGEST_WHEN = 3600;

export const whenOf = (line: string): When | null => {
    const match =
        /^when\s+(.+?)\s+((?:>|<|above|below)\s*-?\d*\.?\d+|on|off|changes)(?:\s+within\s+(\d+(?:\.\d+)?)\s*s?)?\s*$/i.exec(
            line.trim(),
        );
    const condition = match === null ? null : conditionOf(match[2] ?? '');
    const within = match?.[3] === undefined ? null : Number(match[3]);

    return match === null || condition === null
        ? null
        : {
              target: (match[1] ?? '').replace(/^(["'])(.*)\1/, '$2'),
              condition,
              within: within === null ? null : Math.min(within, LONGEST_WHEN),
          };
};

export type Run = { readonly kind: 'run' | 'step' | 'next' | 'stop' };

type Ran =
    | { readonly kind: 'lines'; readonly lines: readonly string[]; readonly done: boolean }
    | { readonly kind: 'stop' };

const NEXT = 'next';

const isNext = (line: string) => line.trim().toLowerCase() === NEXT;

const segmentFrom = (lines: readonly string[], at: number) => {
    const stop = lines.findIndex((line, index) => index >= at && isNext(line));
    const end = stop < 0 ? lines.length : stop;

    return { lines: lines.slice(at, end), cursor: stop < 0 ? lines.length : stop + 1 };
};

export const ran = (
    cursor: number,
    lines: readonly string[],
    run: Run,
): { readonly cursor: number; readonly ran: Ran } => {
    switch (run.kind) {
        case 'run':
        case 'next': {
            const at = run.kind === 'run' ? 0 : cursor;
            const segment = segmentFrom(lines, at);

            return {
                cursor: segment.cursor,
                ran: {
                    kind: 'lines',
                    lines: segment.lines,
                    done: run.kind === 'next' && at >= lines.length,
                },
            };
        }
        case 'step': {
            const at = cursor < lines.length ? cursor : 0;
            const line = lines[at];

            return {
                cursor: at + 1,
                ran: {
                    kind: 'lines',
                    lines: line === undefined || isNext(line) ? [] : [line],
                    done: false,
                },
            };
        }
        case 'stop':
            return { cursor, ran: { kind: 'stop' } };
    }
};

export const followedCode = ({ text, mode }: Pick<Script, 'text' | 'mode'>): string =>
    mode === 'wgsl' ? text : `// The script this Shader follows is written in ${mode}, not WGSL.\n`;
