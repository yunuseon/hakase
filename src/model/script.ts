import { fromBase64Url, toBase64Url } from '../lib/base64url.ts';

export type Script = { readonly text: string };

export type ScriptCommand = { readonly kind: 'edit'; readonly text: string };

export const emptyScript: Script = { text: '' };

export const reduceScript = (script: Script, command: ScriptCommand): Script =>
    command.text === script.text ? script : { text: command.text };

export const parseScript = (value: unknown): Script =>
    typeof value === 'object' && value !== null && 'text' in value && typeof value.text === 'string'
        ? { text: value.text }
        : emptyScript;

const SHARE_KEY = 'script=';

export const MAX_SHARED = 64_000;

export const scriptHash = ({ text }: Script): string => `#${SHARE_KEY}${toBase64Url(text)}`;

export const parseScriptHash = (hash: string): Script | null => {
    const text = hash.startsWith(`#${SHARE_KEY}`)
        ? fromBase64Url(hash.slice(SHARE_KEY.length + 1))
        : null;

    return text === null || text.length > MAX_SHARED ? null : { text };
};

export const linesOf = (text: string): readonly string[] =>
    text
        .split('\n')
        .map(line => line.trim())
        .filter(line => line !== '' && !line.startsWith('#') && !line.startsWith(CUE_MARK));

const CUE_MARK = '@';

export type CueTime = { readonly unit: 'seconds' | 'ticks'; readonly value: number };

export type Cue = { readonly time: CueTime; readonly text: string };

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

export const MAX_WAIT = 60;

export const waitOf = (line: string): number | null => {
    const match = /^wait\s+(\d+(?:\.\d+)?)\s*s?$/i.exec(line.trim());
    const seconds = Number(match?.[1]);

    return match === null || !Number.isFinite(seconds) ? null : Math.min(MAX_WAIT, seconds);
};

export type Run = { readonly kind: 'run' | 'step' | 'next' | 'stop' };

export type Ran =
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
