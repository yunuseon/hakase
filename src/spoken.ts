import { workspaceOf, type DocumentAction, type Documents, type History } from './documents.ts';
import { quoted, said, valuesOf } from './copy-script.ts';
import { namedWindows } from './language.ts';
import { blueprintIn } from './starters.ts';
import type { ProcessId } from './protocol.ts';
import type { Section } from './shared/properties.ts';
import type { StoreId } from './stores.ts';
import type { Workspace, WorkspaceAction } from './workspace.ts';

export type Surfaces = ReadonlyMap<ProcessId, readonly Section[]>;

export type Spoken = ReadonlyMap<string, string>;

export const windowWord = (workspace: Workspace, id: ProcessId) => {
    const name = namedWindows(workspace).find(each => each.id === id)?.name;

    return name === undefined ? undefined : quoted(name);
};

export const storeWord = ({ stores }: Pick<Workspace, 'stores'>, store: StoreId): string => {
    const entry = stores.find(({ id }) => id === store);
    const twins = stores.filter(
        ({ name }) => name.toLowerCase() === entry?.name.toLowerCase(),
    ).length;

    return quoted(entry === undefined || twins > 1 ? store : entry.name);
};

const workspaceLines = (action: WorkspaceAction, before: Workspace, after: Workspace) => {
    switch (action.kind) {
        case 'launch':
            return [
                `open ${action.program}${action.as === undefined ? '' : ` as ${quoted(action.as.name)}`}`,
            ];
        case 'quit':
        case 'close-selection': {
            const ids = action.kind === 'quit' ? [action.id] : action.ids;
            const words = ids.flatMap(id => windowWord(before, id) ?? []);

            return words.length === 0 ? [] : [`close ${words.join(' ')}`];
        }
        case 'follow':
        case 'unfollow': {
            const window = windowWord(after, action.id);

            return window === undefined
                ? []
                : [
                      `follow ${window}.${action.input} ${
                          action.kind === 'follow' ? storeWord(after, action.store) : 'none'
                      }`,
                  ];
        }
        case 'rename-store':
            return [`rename ${storeWord(before, action.store)} ${action.name}`];
        case 'tidy':
            return ['tidy'];
        default:
            return [];
    }
};

export const actionLines = (
    action: DocumentAction,
    before: Documents,
    after: Documents,
): readonly string[] => {
    const was = workspaceOf(before);
    const is = workspaceOf(after);

    switch (action.kind) {
        case 'workspace':
            return workspaceLines(action.action, was, is);
        case 'link':
            return [
                `link ${storeWord(was, action.store)}.${action.param} ${
                    action.source === null ? 'none' : storeWord(was, action.source)
                }`,
            ];
        case 'stores':
            return action.command.kind === 'rename'
                ? [`rename ${storeWord(was, action.command.store)} ${action.command.name}`]
                : [];
        case 'place': {
            const blueprint = blueprintIn(before.blueprints, action.blueprint);

            return blueprint === undefined ? [] : [`place ${quoted(blueprint.name)}`];
        }
        case 'look':
            return [`look ${action.name}`];
        case 'wires':
            return [`wires ${action.wires}`];
        default:
            return [];
    }
};

export const settingLines = (
    before: Surfaces,
    after: Surfaces,
    workspace: Workspace,
): readonly (readonly [string, string])[] =>
    [...after].flatMap(([id, sections]) => {
        const was = before.get(id);
        const window = windowWord(workspace, id);

        if (was === undefined || was === sections || window === undefined) {
            return [];
        }
        const old = new Map(was.flatMap(section => section.properties.flatMap(valuesOf)));

        return sections
            .flatMap(section => section.properties.flatMap(valuesOf))
            .flatMap(([setting, value]): (readonly [string, string])[] =>
                old.has(setting) && old.get(setting) !== value
                    ? [[`${window}.${setting}`, `set ${window}.${setting} ${said(value)}`]]
                    : [],
            );
    });

export type Heard = {
    readonly lines: ReadonlyMap<number, Spoken>;
    readonly seq: number;
    readonly surfaces: Surfaces;
};

export const startHeard = (history: History, surfaces: Surfaces): Heard => ({
    lines: new Map(),
    seq: history.seq,
    surfaces,
});

export const heardIn = (
    heard: Heard,
    { history, surfaces }: { readonly history: History; readonly surfaces: Surfaces },
): Heard => {
    const { steps, base, cursor } = history;
    const made = steps.flatMap((step, index) => {
        const fresh = step.actions.filter(({ seq, owned }) => owned && seq > heard.seq);

        return fresh.length === 0 ? [] : [{ step, index, fresh }];
    });
    const last = made.at(-1);
    const kept = new Set(steps.map(({ id }) => id));
    const said = made.reduce(
        (lines, { step, index, fresh }) => {
            const before = steps[index - 1]?.after ?? base;
            const own = new Map([
                ...(lines.get(step.id) ?? []),
                ...fresh.flatMap(({ seq, action }) =>
                    actionLines(action, before, step.after).map(
                        (line, at): readonly [string, string] => [
                            `${String(seq)}:${String(at)}`,
                            line,
                        ],
                    ),
                ),
                ...(step === last?.step && last.index < cursor
                    ? settingLines(heard.surfaces, surfaces, workspaceOf(step.after))
                    : []),
            ]);

            return new Map(lines).set(step.id, own);
        },
        new Map([...heard.lines].filter(([id]) => kept.has(id))),
    );

    return { lines: said, seq: history.seq, surfaces };
};

export const linesOfStep = (heard: Heard, id: number): readonly string[] => [
    ...(heard.lines.get(id)?.values() ?? []),
];

export const recordedSince = (history: History, heard: Heard, since: number): readonly string[] =>
    history.steps
        .slice(0, history.cursor)
        .filter(({ id }) => id > since)
        .flatMap(({ id }) => linesOfStep(heard, id));

export const withRecording = (text: string, lines: readonly string[]): string =>
    lines.length === 0
        ? text
        : [text.trimEnd(), ...(text.trim() === '' ? [] : ['']), '# recorded', ...lines, '']
              .join('\n')
              .replace(/^\n+/, '');

export type Recordings = ReadonlyMap<StoreId, number>;

export const recordingsIn = (recordings: Recordings, store: StoreId, seq: number): Recordings =>
    recordings.has(store)
        ? new Map([...recordings].filter(([id]) => id !== store))
        : new Map(recordings).set(store, seq);

export const partLines = (
    sections: readonly Section[],
    window: string,
    part: string,
): readonly string[] => {
    const property = sections.flatMap(section => section.properties).find(({ id }) => id === part);

    if (property === undefined) {
        return [];
    }
    if ('driven' in property && property.driven !== undefined) {
        return [`# follows, so set cannot reach it: ${property.driven.chain}`];
    }
    return property.kind === 'action'
        ? [`cd ${window}`, `press ${property.id}`]
        : valuesOf(property).map(([setting, value]) => `set ${window}.${setting} ${said(value)}`);
};
