export type Line = { readonly kind: 'in' | 'out' | 'error'; readonly text: string };

export type Terminal = {
    readonly open: boolean;
    readonly log: readonly Line[];
    readonly cursor: number | null;
    readonly draft: { readonly text: string; readonly version: number };
};

export type TerminalAsk =
    | { readonly kind: 'toggle' }
    | { readonly kind: 'open' }
    | { readonly kind: 'close' }
    | { readonly kind: 'submit'; readonly text: string }
    | { readonly kind: 'recall'; readonly direction: 'up' | 'down' }
    | { readonly kind: 'complete'; readonly text: string };

export type TerminalEvent =
    | { readonly kind: 'toggle' }
    | { readonly kind: 'open' }
    | { readonly kind: 'close' }
    | {
          readonly kind: 'said';
          readonly text: string;
          readonly reply: { readonly lines: readonly string[]; readonly error: boolean };
      }
    | {
          readonly kind: 'recall';
          readonly direction: 'up' | 'down';
          readonly history: readonly string[];
      }
    | {
          readonly kind: 'completed';
          readonly text: string;
          readonly from: number;
          readonly candidates: readonly string[];
      }
    | { readonly kind: 'printed'; readonly lines: readonly string[]; readonly error: boolean }
    | { readonly kind: 'clear' };

const LOG_LINES = 400;
const HISTORY = 100;

export const closedTerminal: Terminal = {
    open: false,
    log: [{ kind: 'out', text: 'help lists the commands; Tab completes, ↑ and ↓ recall.' }],
    cursor: null,
    draft: { text: '', version: 0 },
};

const drafted = (terminal: Terminal, text: string): Terminal['draft'] => ({
    text,
    version: terminal.draft.version + 1,
});

const sharedStart = (words: readonly string[]): string =>
    words.reduce((shared, word) => {
        const length = [...shared].findIndex((letter, index) => word[index] !== letter);

        return length < 0 ? shared.slice(0, word.length) : shared.slice(0, length);
    }, words[0] ?? '');

export const reduceTerminal = (terminal: Terminal, event: TerminalEvent): Terminal => {
    switch (event.kind) {
        case 'toggle':
            return { ...terminal, open: !terminal.open };
        case 'open':
            return terminal.open ? terminal : { ...terminal, open: true };
        case 'close':
            return terminal.open ? { ...terminal, open: false } : terminal;
        case 'clear':
            return { ...terminal, log: [] };
        case 'said': {
            const text = event.text.trim();

            return text === ''
                ? terminal
                : {
                      ...terminal,
                      log: [
                          ...terminal.log,
                          { kind: 'in', text } satisfies Line,
                          ...event.reply.lines.map((line): Line => ({
                              kind: event.reply.error ? 'error' : 'out',
                              text: line,
                          })),
                      ].slice(-LOG_LINES),
                      cursor: null,
                      draft: drafted(terminal, ''),
                  };
        }
        case 'printed':
            return {
                ...terminal,
                log: [
                    ...terminal.log,
                    ...event.lines.map((text): Line => ({
                        kind: event.error ? 'error' : 'out',
                        text,
                    })),
                ].slice(-LOG_LINES),
            };
        case 'recall': {
            const { history } = event;
            const { cursor } = terminal;
            const at =
                event.direction === 'up'
                    ? Math.max(0, (cursor ?? history.length) - 1)
                    : cursor === null || cursor + 1 >= history.length
                      ? null
                      : cursor + 1;

            return history.length === 0
                ? terminal
                : {
                      ...terminal,
                      cursor: at,
                      draft: drafted(terminal, at === null ? '' : (history[at] ?? '')),
                  };
        }
        case 'completed': {
            const shared = sharedStart(event.candidates);
            const head = event.text.slice(0, event.from);
            const typed = event.text.slice(event.from);
            const one = event.candidates.length === 1;

            return event.candidates.length === 0
                ? terminal
                : {
                      ...terminal,
                      log:
                          one || shared.length > typed.length
                              ? terminal.log
                              : [
                                    ...terminal.log,
                                    { kind: 'out', text: event.candidates.join('  ') },
                                ],
                      draft: drafted(
                          terminal,
                          `${head}${one ? `${shared}${shared.endsWith('.') ? '' : ' '}` : shared}`,
                      ),
                  };
        }
    }
};

export type Session = {
    readonly at: string | null;
    readonly history: readonly string[];
    readonly names: Readonly<Record<string, string>>;
};

export type SessionCommand =
    | { readonly kind: 'cd'; readonly at: string | null }
    | { readonly kind: 'remember'; readonly text: string }
    | { readonly kind: 'name'; readonly name: string; readonly store: string };

export const emptySession: Session = { at: null, history: [], names: {} };

export const nameKey = (name: string) => name.trim().toLowerCase().replace(/\s+/g, ' ');

export const namedIn = ({ names }: Pick<Session, 'names'>, name: string): string | undefined =>
    Object.entries(names).find(([each]) => each === nameKey(name))?.[1];

export const reduceSession = (session: Session, command: SessionCommand): Session => {
    switch (command.kind) {
        case 'cd':
            return command.at === session.at ? session : { ...session, at: command.at };
        case 'name':
            return namedIn(session, command.name) === command.store
                ? session
                : {
                      ...session,
                      names: Object.fromEntries([
                          ...Object.entries(session.names).filter(
                              ([name]) => name !== nameKey(command.name),
                          ),
                          [nameKey(command.name), command.store],
                      ]),
                  };
        case 'remember': {
            const text = command.text.trim();

            return text === '' || session.history.at(-1) === text
                ? session
                : {
                      ...session,
                      history: [...session.history.filter(each => each !== text), text].slice(
                          -HISTORY,
                      ),
                  };
        }
    }
};

export const parseSession = (value: unknown): Session => {
    const at = typeof value === 'object' && value !== null && 'at' in value ? value.at : null;
    const history =
        typeof value === 'object' &&
        value !== null &&
        'history' in value &&
        Array.isArray(value.history)
            ? value.history.filter(each => typeof each === 'string').slice(-HISTORY)
            : [];

    const names =
        typeof value === 'object' &&
        value !== null &&
        'names' in value &&
        typeof value.names === 'object' &&
        value.names !== null
            ? Object.entries(value.names).flatMap(([name, store]): [string, string][] =>
                  typeof store === 'string' ? [[nameKey(name), store]] : [],
              )
            : [];

    return { at: typeof at === 'string' ? at : null, history, names: Object.fromEntries(names) };
};

export type Terminals = ReadonlyMap<string, Terminal>;

export const terminalIn = (terminals: Terminals, key: string): Terminal =>
    terminals.get(key) ?? closedTerminal;

export const reduceTerminals = (
    terminals: Terminals,
    { key, event }: { readonly key: string; readonly event: TerminalEvent },
): Terminals => {
    const before = terminalIn(terminals, key);
    const after = reduceTerminal(before, event);

    return after === before ? terminals : new Map(terminals).set(key, after);
};
