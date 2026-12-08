import { declarationOf, inputsFor } from './declarations.ts';
import type { DocumentAction, Documents } from './documents.ts';
import { emptyAgenda, nextBlockId, SNAP } from './model/agenda.ts';
import { dayOf } from './lib/day.ts';
import { defaultTickets, isPriority } from './shared/tickets.ts';
import { defaultPicture } from './shared/picture.ts';
import { asPaint } from './settings.ts';
import { settingsKey } from './stores.ts';
import { storeInputOf } from './inputs.ts';
import { conditionText, waitOf, whenOf } from './model/script.ts';
import { emptyNotes, nextNoteId } from './model/note.ts';
import { isGateKind } from './gates.ts';
import { isConverterKind } from './converters.ts';
import { namedIn, type Session } from './model/terminal.ts';
import {
    actionsOf,
    pressedOf,
    settingCalled,
    settingsOf,
    shownOf,
    toldOf,
} from './model/surface.ts';
import type { PropertyChange, Section } from './shared/properties.ts';
import { isPedalKind, PEDALS } from './pedals.ts';
import {
    isProgramId,
    PROGRAM_IDS,
    type AppSignal,
    type ProcessId,
    type ProgramId,
} from './protocol.ts';
import type { Clock } from './shared/playhead.ts';
import { MAIN, mainStore, type StoreEntry, type StoreId } from './stores.ts';
import { listed, usedStores, type Workspace, type WorkspaceAction } from './workspace.ts';

const LOOKS = ['paper', 'studio', 'night'] as const;
const WIRE_STYLES = ['curves', 'traces'] as const;
type CaptureTarget = 'todo' | 'ticket' | 'note';

export type Request =
    | { readonly kind: 'run'; readonly id: string; readonly text: string | null }
    | { readonly kind: 'signal'; readonly signal: AppSignal }
    | { readonly kind: 'document'; readonly action: DocumentAction }
    | { readonly kind: 'place'; readonly blueprint: string; readonly onto?: ProcessId }
    | { readonly kind: 'told'; readonly to: ProcessId; readonly change: PropertyChange }
    | { readonly kind: 'workspace'; readonly action: WorkspaceAction }
    | { readonly kind: 'cd'; readonly at: ProcessId | null }
    | { readonly kind: 'open'; readonly program: ProgramId; readonly name: string }
    | { readonly kind: 'caption'; readonly text: string }
    | { readonly kind: 'spot'; readonly window: ProcessId | null; readonly part: string | null }
    | { readonly kind: 'remote'; readonly allowed: boolean }
    | { readonly kind: 'tour' };

type Reply = { readonly lines: readonly string[]; readonly error: boolean };

type Said = { readonly requests: readonly Request[]; readonly reply: Reply };

export type World = {
    readonly workspace: Workspace;
    readonly clocks: ReadonlyMap<StoreId, Clock>;
    readonly blueprints: readonly {
        readonly id: string;
        readonly name: string;
        readonly end?: { readonly programs: readonly string[] };
    }[];
    readonly surfaces: ReadonlyMap<ProcessId, readonly Section[]>;
    readonly documents: Pick<
        Documents,
        'tickets' | 'agendas' | 'paintings' | 'settings' | 'terminals' | 'notes'
    >;
    readonly now: number;
    readonly steps: { readonly labels: readonly string[]; readonly cursor: number };
    readonly names?: Session['names'];
    readonly lan?: readonly string[];
};

type Arg =
    | 'window'
    | 'windows'
    | 'store'
    | 'program'
    | 'blueprint'
    | 'link'
    | 'setting'
    | 'look'
    | 'wires'
    | 'text'
    | 'place'
    | 'count'
    | 'clock'
    | 'own-setting'
    | 'own-link'
    | 'own-follow'
    | 'own-action';

type Spec = {
    readonly name: string;
    readonly aliases: readonly string[];
    readonly args: readonly Arg[];
    readonly usage: string;
    readonly summary: string;
};

const spec = (
    name: string,
    args: readonly Arg[],
    usage: string,
    summary: string,
    aliases: readonly string[] = [],
): Spec => ({ name, args, usage, summary, aliases });

export const COMMANDS: readonly Spec[] = [
    spec('help', [], 'help [command]', 'what the commands are, or how one is used'),
    spec(
        'tour',
        [],
        'tour',
        'take the guided tour: it opens a few windows and wires them with you',
    ),
    spec('ls', [], 'ls', 'the windows: name, state, id; * is the one in front', ['windows']),
    spec('stores', ['program'], 'stores [program]', 'the states, of one program or all'),
    spec('programs', [], 'programs', 'every program that can be opened'),
    spec('blueprints', [], 'blueprints', 'every blueprint that can be placed'),
    spec(
        'open',
        ['program'],
        'open <program> [as <name>]',
        'open a window; as gives it a new state of that name',
        ['new', 'launch'],
    ),
    spec('close', ['windows'], 'close <window>…', 'close windows by name, state or id', ['quit']),
    spec(
        'place',
        ['blueprint'],
        'place <blueprint> [onto <window>]',
        'place a blueprint in the middle of the view, or a recipe onto a window it plays',
    ),
    spec('go', ['place'], 'go <window or section>', 'fly to a window or a section', ['locate']),
    spec('fit', [], 'fit', 'fit every window in view'),
    spec('home', [], 'home', 'zoom to 100%', ['reset']),
    spec('tidy', [], 'tidy', 'nudge overlapping windows apart'),
    spec(
        'move',
        ['window', 'text'],
        'move <window> <x> <y> [<width> <height>]',
        'put a window at a place on the canvas, and size it',
    ),
    spec('fold', ['window'], 'fold <window>', 'fold a window to a strip, or unfold it'),
    spec(
        'bind',
        ['window', 'store'],
        'bind <window> <state | new | fork>',
        'show another state in a window, a new empty one, or a copy of its own',
    ),
    spec('remove', ['store'], 'remove <state>', 'delete a state that no window uses'),
    spec('wait', ['count'], 'wait <seconds>', 'in a script, pause before the next line'),
    spec('say', ['text'], 'say <sentence…>', 'put a sentence on screen; say alone takes it away'),
    spec('next', [], 'next', 'in a script, stop here until Next or →'),
    spec(
        'when',
        ['setting'],
        'when <state | window.setting> <condition> [within <seconds>]',
        'in a script, wait until a level crosses (> 0.8, < 0.2, on, off) or a setting changes',
    ),
    spec(
        'spot',
        ['setting'],
        'spot [window[.setting | .section]]',
        'dim everything but a window or a part of it, and hang the caption beside it; spot alone lets go',
        ['highlight'],
    ),
    spec(
        'pin',
        ['setting', 'window'],
        'pin <window>.<setting> <output>',
        'play a control from a stage: an Output shows it under its picture',
    ),
    spec('unpin', ['setting', 'window'], 'unpin <window>.<setting> <output>', 'take it off again'),
    spec('undo', ['count'], 'undo [n]', 'undo the last step, or n of them'),
    spec('redo', ['count'], 'redo [n]', 'redo the last step undone, or n of them'),
    spec('play', ['clock'], 'play [clock]', 'play a clock, the main one unless named'),
    spec('pause', ['clock'], 'pause [clock]', 'pause a clock'),
    spec(
        'stop',
        ['clock'],
        'stop [clock | script]',
        'stop a clock and rewind it, or stop a script',
    ),
    spec(
        'remote',
        ['text'],
        'remote on | off',
        'let a phone on this network play this session, or stop it',
    ),
    spec('run', ['store'], 'run <script>', 'run a script, as its Run would, arming its @ cues'),
    spec(
        '@',
        ['text'],
        '@<time> <command…>',
        'do it when the playhead next reaches that time: @0:08, @8s, @12t (ticks)',
    ),
    spec(
        'link',
        ['link', 'store'],
        'link <state>.<input> <source|none>',
        'make a state follow another, or let go',
    ),
    spec(
        'set',
        ['setting', 'text'],
        'set <window>.<setting> <value…> | set <pedal state>.<knob> <number>',
        "change a window's setting as its control would; show lists them",
    ),
    spec('show', ['window'], 'show [window]', "a window's settings, and what each takes"),
    spec(
        'cd',
        ['window'],
        'cd <window> | cd ..',
        'speak to one window: its commands, with no name needed',
    ),
    spec(
        'follow',
        ['window', 'store'],
        'follow <window>.<input> <state|none>',
        "choose what a window's input follows, as its tab would",
    ),
    spec('rename', ['store', 'text'], 'rename <state> <name…>', 'rename a state'),
    spec('look', ['look'], 'look <paper|studio|night>', 'change the look of the app'),
    spec('wires', ['wires'], 'wires <curves|traces>', 'draw wires as curves or traces'),
    spec('todo', ['text'], 'todo <text…>', 'add a to-do to the tickets in front, or Main'),
    spec('ticket', ['text'], 'ticket <text…>', 'add a ticket to the tickets in front, or Main'),
    spec('note', ['text'], 'note <text…>', 'jot a note'),
];

const CALLABLE = /^[a-z_][a-z0-9_]*$/;

const PRELUDE_OWN = new Set([
    'next',
    'set',
    'link',
    'open',
    'wait',
    'print',
    'cmd',
    'windows',
    'states',
    'when',
]);

export const SCRIPT_COMMANDS = COMMANDS.map(({ name }) => name).filter(
    name => CALLABLE.test(name) && !PRELUDE_OWN.has(name),
);

const norm = (text: string) => text.trim().toLowerCase().replace(/\s+/g, ' ');

export const tokensOf = (text: string): readonly string[] =>
    [...text.matchAll(/(?:"[^"]*"|'[^']*'|[^\s"'])+/g)].map(([word]) =>
        word.replace(
            /"([^"]*)"|'([^']*)'/g,
            (_, double?: string, single?: string) => double ?? single ?? '',
        ),
    );

const specOf = (word: string): Spec | undefined =>
    COMMANDS.find(({ name, aliases }) => name === word || aliases.includes(word));

const ok = (requests: readonly Request[], ...lines: readonly string[]): Said => ({
    requests,
    reply: { lines, error: false },
});

const refused = (...lines: readonly string[]): Said => ({
    requests: [],
    reply: { lines, error: true },
});

type Named = {
    readonly id: ProcessId;
    readonly name: string;
    readonly store: string;
    readonly program: ProgramId;
    readonly front: boolean;
};

export const namedWindows = ({ processes, stores }: Workspace): readonly Named[] =>
    listed(processes).map(({ process, ordinal, focused }) => ({
        id: process.id,
        name: `${process.program} ${ordinal}`,
        store:
            stores.find(({ id }) => id === process.store)?.name ??
            (isProgramId(process.store) ? MAIN : ''),
        program: process.program,
        front: focused,
    }));

const storeNamed = (world: World, word: string): StoreId | undefined => {
    const store = world.names === undefined ? undefined : namedIn({ names: world.names }, word);

    return world.workspace.stores.some(({ id }) => id === store) ? store : undefined;
};

const windowsOn = (world: World, store: StoreId): readonly Named[] => {
    const shown = new Set(
        world.workspace.processes.filter(each => each.store === store).map(({ id }) => id),
    );

    return namedWindows(world.workspace).filter(({ id }) => shown.has(id));
};

const windowsCalled = (world: World, word: string): readonly Named[] => {
    const wanted = norm(word);
    const all = namedWindows(world.workspace);
    const exact = all.filter(({ id, name }) => id === word || norm(name) === wanted);
    const store = storeNamed(world, word);

    return exact.length > 0
        ? exact
        : store !== undefined
          ? windowsOn(world, store)
          : all.filter(({ store, program }) => norm(store) === wanted || program === wanted);
};

const windowCalled = (world: World, word: string): Named | undefined => {
    const exact = namedWindows(world.workspace).find(
        ({ id, name }) => id === word || norm(name) === norm(word),
    );
    const store = storeNamed(world, word);
    const showing = namedWindows(world.workspace).filter(({ store }) => norm(store) === norm(word));

    return (
        exact ??
        (store === undefined ? undefined : windowsOn(world, store)[0]) ??
        (showing.length === 1 ? showing[0] : undefined)
    );
};

const surfaceAt = (world: World, target: string) =>
    [...target]
        .flatMap((letter, at) => (letter === '.' ? [at] : []))
        .flatMap(at => {
            const window = windowCalled(world, target.slice(0, at));
            const sections = window === undefined ? undefined : world.surfaces.get(window.id);

            return window === undefined || sections === undefined
                ? []
                : [{ window, sections, name: target.slice(at + 1) }];
        })[0];

type Here = { readonly window: Named | undefined; readonly store: StoreEntry | undefined };

export type Context = {
    readonly at: ProcessId | null;
    readonly speaker: ProcessId | null;
    readonly fixed?: true;
};

const SESSION: Context = { at: null, speaker: null };

export const hereOf = (world: World, at: ProcessId | null): Here | null => {
    const { processes, stores } = world.workspace;
    const process = processes.find(({ id }) => id === at);

    return process === undefined
        ? null
        : {
              window: namedWindows(world.workspace).find(({ id }) => id === process.id),
              store:
                  stores.find(({ id }) => id === process.store) ??
                  (isProgramId(process.store) ? mainStore(process.store) : undefined),
          };
};

export const promptOf = (here: Here | null): string =>
    here?.window?.name ?? here?.store?.name ?? '';

const shown = (world: World, word: string | undefined, here: Here | null = null): Said => {
    const window =
        word === undefined
            ? (here?.window ?? namedWindows(world.workspace).find(({ front }) => front))
            : windowCalled(world, word);
    const sections = window === undefined ? undefined : world.surfaces.get(window.id);

    if (window === undefined) return refused(`no window ${word ?? 'in front'}`);
    if (sections === undefined) return ok([], `${window.name} has no settings to say`);
    const actions = actionsOf(sections).filter(({ disabled }) => !disabled);
    const lines = [
        ...shownOf(sections),
        ...(actions.length === 0 ? [] : [`press: ${actions.map(({ label }) => label).join(', ')}`]),
    ];

    return ok(
        [],
        `${window.name} · ${window.store}`,
        ...(lines.length === 0 ? ['nothing to set'] : lines),
    );
};

const toldTo = (
    world: World,
    target: string | undefined,
    text: string,
    speaker: ProcessId | null,
): Said | null => {
    const found = target === undefined ? undefined : surfaceAt(world, target);

    if (found === undefined) return null;
    const told = toldOf(found.sections, found.name, text);

    return told.ok
        ? ok(
              [
                  // A raise ends the step before, so two sets are two undos; a terminal window raises itself, or the target would cover it.
                  { kind: 'workspace', action: { kind: 'raise', id: speaker ?? found.window.id } },
                  { kind: 'told', to: found.window.id, change: told.change },
              ],
              `${found.window.name}.${told.setting.name} = ${told.shown}`,
          )
        : refused(...told.lines);
};

const pinSaid = (world: World, target: string | undefined, stage: string, on: boolean): Said => {
    const usage = `${on ? 'pin' : 'unpin'} <window>.<setting> <output>, for example: pin "sketch 1.strength" "output 1"`;
    const found = target === undefined ? undefined : surfaceAt(world, target);
    const setting = found === undefined ? undefined : settingCalled(found.sections, found.name);
    const row = found?.sections
        .flatMap(section => section.properties)
        .find(property => property.id === setting?.name && property.kind !== 'action');
    const output = windowCalled(world, stage);
    const process = world.workspace.processes.find(({ id }) => id === found?.window.id);

    if (found === undefined || process === undefined || output === undefined) {
        return refused(usage);
    }

    if (output.program !== 'output') {
        return refused(`${output.name} is no Output; only an Output is a stage`);
    }

    return row === undefined
        ? refused(`${found.window.name} has no control ${found.name}`, 'show it to list them')
        : ok(
              [
                  {
                      kind: 'document',
                      action: {
                          kind: 'pin',
                          stage: output.id,
                          pin: { store: process.store, part: row.id },
                          on,
                      },
                  },
              ],
              `${on ? 'pinned' : 'unpinned'} ${found.window.name}.${row.id} ${on ? 'to' : 'from'} ${output.name}`,
          );
};

const followed = (world: World, target: string | undefined, source: string | undefined): Said => {
    const dot = target?.lastIndexOf('.') ?? -1;
    const window =
        target === undefined || dot <= 0 ? undefined : windowCalled(world, target.slice(0, dot));
    const input = target?.slice(dot + 1) ?? '';

    if (window === undefined || source === undefined) {
        return refused(
            'follow <window>.<input> <state|none>, for example: follow "terminal 1.target" "sketch 1"',
        );
    }
    const inputs = Object.entries(inputsFor(window.program)).filter(
        ([, definition]) => definition.from === 'followed',
    );
    const definition = inputs.find(([name]) => norm(name) === norm(input))?.[1];

    if (definition === undefined || definition.from !== 'followed') {
        return refused(
            `${window.name} has no input ${input}`,
            inputs.length === 0
                ? `${window.name} follows nothing`
                : `inputs: ${listOf(inputs.map(([name]) => name))}`,
        );
    }
    const name = inputs.find(([, each]) => each === definition)?.[0] ?? input;

    if (norm(source) === 'none') {
        return definition.initial === null
            ? ok(
                  [{ kind: 'workspace', action: { kind: 'unfollow', id: window.id, input: name } }],
                  `${window.name}.${name} follows nothing now`,
              )
            : refused(`${window.name}.${name} must follow something`);
    }
    const stores = storesCalled(world, source);
    const store = stores[0];
    const kind = definition.sources.find(({ program }) => program === store?.program)?.kind;

    if (store === undefined || stores.length > 1) {
        return refused(
            stores.length > 1 ? several(world, source, stores) : `no state called ${source}`,
        );
    }
    return kind === undefined
        ? refused(`${window.name}.${name} cannot follow a ${store.program}`)
        : ok(
              [
                  {
                      kind: 'workspace',
                      action: {
                          kind: 'follow',
                          id: window.id,
                          input: name,
                          source: kind,
                          store: store.id,
                      },
                  },
              ],
              `${window.name}.${name} ← ${store.name}`,
          );
};

const storesCalled = (world: World, word: string): readonly StoreEntry[] => {
    const { stores, processes } = world.workspace;
    const wanted = norm(word);
    const byId = stores.filter(({ id }) => id === word);
    const window = namedWindows(world.workspace).find(({ name }) => norm(name) === wanted);
    const shown = processes.find(({ id }) => id === window?.id)?.store;
    const byWindow = stores.filter(({ id }) => id === shown);
    const named = stores.filter(({ id }) => id === storeNamed(world, word));

    return byId.length > 0
        ? byId
        : named.length > 0
          ? named
          : byWindow.length > 0
            ? byWindow
            : stores.filter(({ name }) => norm(name) === wanted);
};

export type WhenTarget =
    | { readonly kind: 'level'; readonly program: string; readonly store: StoreId }
    | { readonly kind: 'setting'; readonly window: ProcessId; readonly part: string }
    | { readonly kind: 'refused'; readonly reason: string };

const makesLevel = (program: string): boolean =>
    program === 'signal' || isGateKind(program) || isConverterKind(program);

export const whenTargetOf = (world: World, quoted: string): WhenTarget => {
    const target = quoted.replaceAll('"', '');
    const found = surfaceAt(world, target);
    const setting = found === undefined ? undefined : settingCalled(found.sections, found.name);

    if (found !== undefined && setting !== undefined) {
        return { kind: 'setting', window: found.window.id, part: setting.property.id };
    }
    const stores = storesCalled(world, target).filter(({ program }) => makesLevel(program));
    const store = stores[0];

    return stores.length === 1 && store !== undefined
        ? { kind: 'level', program: store.program, store: store.id }
        : {
              kind: 'refused',
              reason:
                  stores.length > 1
                      ? several(world, target, stores)
                      : `when reads a signal, a gate or a converter, or a window's setting; ${target} is neither`,
          };
};

const several = (world: World, word: string, found: readonly StoreEntry[]): string => {
    const windows = namedWindows(world.workspace);
    const shown = (store: StoreId) =>
        world.workspace.processes.flatMap(process =>
            process.store === store
                ? windows.filter(({ id }) => id === process.id).map(({ name }) => name)
                : [],
        );

    return `${word} names ${found.length} states: ${found
        .map(({ id }) => `${id} (${shown(id).join(', ') || 'no window'})`)
        .join(', ')}; use a window's name or an id`;
};

const listOf = (names: readonly string[]) =>
    names.length <= 6
        ? names.join(', ')
        : `${names.slice(0, 6).join(', ')} and ${names.length - 6} more`;

const programCalled = (word: string): ProgramId | null => {
    const wanted = norm(word);

    return (
        PROGRAM_IDS.find(id => id === wanted || norm(declarationOf(id).title) === wanted) ?? null
    );
};

const pad = (text: string, width: number) => text.padEnd(width, ' ');

const lsLines = (world: World): readonly string[] => {
    const all = namedWindows(world.workspace);
    const wide = Math.max(4, ...all.map(({ name }) => name.length));
    const wider = Math.max(5, ...all.map(({ store }) => store.length));

    return all.length === 0
        ? ['no windows open']
        : all.map(
              ({ id, name, store, front }) =>
                  `${front ? '*' : ' '} ${pad(name, wide)}  ${pad(store, wider)}  ${id}`,
          );
};

const storeLines = (world: World, program: ProgramId | null): readonly string[] => {
    const all = world.workspace.stores.filter(
        store => program === null || store.program === program,
    );
    const using = (id: StoreId) =>
        world.workspace.processes.filter(({ store }) => store === id).length;

    return all.length === 0
        ? ['no states']
        : all.map(
              ({ id, name, program: of }) =>
                  `${pad(name, 18)} ${pad(of, 14)} ${pad(id, 16)} ${using(id)} window${using(id) === 1 ? '' : 's'}`,
          );
};

const helpLines = (word: string | undefined): readonly string[] => {
    const one = word === undefined ? undefined : specOf(word);

    return one !== undefined
        ? [
              one.usage,
              `  ${one.summary}`,
              ...(one.aliases.length > 0 ? [`  also: ${one.aliases.join(', ')}`] : []),
          ]
        : COMMANDS.map(({ usage, summary }) => `${pad(usage, 36)} ${summary}`);
};

const countOf = (word: string | undefined): number | null => {
    if (word === undefined) {
        return 1;
    }

    const count = Number(word);

    return Number.isInteger(count) && count > 0 && count <= 100 ? count : null;
};

const signalTo = (
    store: StoreId,
    input: AppSignal['input'],
    program: ProgramId = 'timeline',
): Request => ({
    kind: 'signal',
    signal: {
        to: 'app',
        from: 'terminal',
        store,
        clock: { kind: 'playback', store },
        program,
        input,
    },
});

const signalFor = (store: StoreId, program: ProgramId, input: AppSignal['input']): Request => ({
    kind: 'signal',
    signal: { to: 'app', from: 'terminal', store, clock: null, program, input },
});

const clockCalled = (world: World, word: string | undefined): StoreEntry | StoreId | null => {
    if (word === undefined) {
        return 'timeline';
    }

    const found = storesCalled(world, word).filter(({ program }) => program === 'timeline');

    return found[0] ?? null;
};

const transported = (
    world: World,
    word: string | undefined,
    verb: 'play' | 'pause' | 'stop',
): Said => {
    const clock = clockCalled(world, word);

    if (clock === null) {
        return refused(
            `no clock called ${word ?? ''}`,
            'clocks: ' +
                listOf(
                    world.workspace.stores
                        .filter(({ program }) => program === 'timeline')
                        .map(({ name }) => name),
                ),
        );
    }

    const id = typeof clock === 'string' ? clock : clock.id;
    const name = typeof clock === 'string' ? 'the main clock' : clock.name;
    const playing = world.clocks.get(id)?.playing ?? false;

    if (verb === 'stop') {
        return ok([signalTo(id, { kind: 'transport', command: 'stop' })], `stopped ${name}`);
    }

    return (verb === 'play') === playing
        ? ok([], `${name} is already ${playing ? 'playing' : 'paused'}`)
        : ok(
              [signalTo(id, { kind: 'transport', command: 'toggle' })],
              `${verb === 'play' ? 'playing' : 'paused'} ${name}`,
          );
};

const captured = (world: World, target: CaptureTarget, text: string): Said => {
    if (text.trim() === '') {
        return refused(`${target} needs some text: ${target} buy oat milk`);
    }

    const program = target === 'note' ? 'note' : 'tickets';
    const front = [...world.workspace.processes]
        .reverse()
        .find(process => process.program === program);
    const store = front?.store ?? program;

    return ok(
        [{ kind: 'run', id: `capture:${target}:${store}`, text }],
        `added to ${storesCalled(world, store)[0]?.name ?? MAIN}: ${text}`,
    );
};

const linked = (world: World, target: string | undefined, source: string | undefined): Said => {
    const dot = target?.lastIndexOf('.') ?? -1;

    if (target === undefined || dot <= 0 || source === undefined) {
        return refused('link <state>.<input> <source|none>, for example: link tone.cutoff sweep');
    }

    const stores = storesCalled(world, target.slice(0, dot));
    const param = target.slice(dot + 1);
    const store = stores[0];

    if (store === undefined || stores.length > 1) {
        return refused(
            stores.length > 1
                ? several(world, target.slice(0, dot), stores)
                : `no state called ${target.slice(0, dot)}`,
        );
    }

    const inputs = Object.values(inputsFor(store.program)).filter(({ from }) => from === 'store');

    if (storeInputOf(inputsFor(store.program), param) === undefined) {
        return refused(
            `${store.name} has no input ${param}`,
            inputs.length === 0
                ? `${store.name} follows nothing`
                : `inputs: ${listOf(inputs.flatMap(input => (input.from === 'store' ? [input.param] : [])))}`,
        );
    }

    if (norm(source) === 'none') {
        return ok(
            [{ kind: 'document', action: { kind: 'link', store: store.id, param, source: null } }],
            `${store.name}.${param} follows nothing now`,
        );
    }

    const sources = storesCalled(world, source);
    const from = sources[0];
    const definition = storeInputOf(inputsFor(store.program), param);

    return from === undefined || sources.length > 1
        ? refused(
              sources.length > 1 ? several(world, source, sources) : `no state called ${source}`,
          )
        : definition !== undefined &&
            !definition.sources.some(({ program }) => program === from.program)
          ? refused(
                `${store.name}.${param} takes a ${definition.takes}, and ${from.name} is not one`,
            )
          : ok(
                [
                    {
                        kind: 'document',
                        action: { kind: 'link', store: store.id, param, source: from.id },
                    },
                ],
                `${store.name}.${param} ← ${from.name}`,
            );
};

const set = (world: World, target: string | undefined, value: string | undefined): Said => {
    const dot = target?.lastIndexOf('.') ?? -1;
    const named = dot > 0 ? target?.slice(0, dot) : target;
    const usage =
        'set <state>.<knob> <number> | set <state> <choice>, for example: set tone.cutoff 0.3';

    if (named === undefined || value === undefined) return refused(usage);
    const stores = storesCalled(world, named);
    const store = stores[0];

    if (store === undefined || stores.length > 1) {
        return refused(
            stores.length > 1 ? several(world, named, stores) : `no state called ${named}`,
        );
    }
    if (!isPedalKind(store.program)) {
        return refused(`set turns a pedal's knobs; ${store.name} is a ${store.program}`);
    }
    const { knobs, choices } = PEDALS[store.program];
    const name = dot > 0 ? target?.slice(dot + 1) : undefined;

    if (name === undefined) {
        const choice = choices.find(each => norm(each) === norm(value));

        return choice === undefined
            ? refused(`${store.name} has no choice ${value}`, `choices: ${listOf([...choices])}`)
            : ok(
                  [
                      {
                          kind: 'document',
                          action: {
                              kind: 'pedals',
                              store: store.id,
                              command: { kind: 'choice', choice },
                          },
                      },
                  ],
                  `${store.name} is ${choice}`,
              );
    }
    const knob = knobs.find(each => norm(each.name) === norm(name));
    const number = Number(value);

    if (knob === undefined) {
        return refused(
            `${store.name} has no knob ${name}`,
            `knobs: ${listOf(knobs.map(each => each.name))}`,
        );
    }
    return value.trim() === '' || !Number.isFinite(number)
        ? refused(`${value} is not a number`)
        : ok(
              [
                  {
                      kind: 'document',
                      action: {
                          kind: 'pedals',
                          store: store.id,
                          command: { kind: 'value', name: knob.name, value: number },
                      },
                  },
              ],
              `${store.name}.${knob.name} = ${String(Math.min(knob.max, Math.max(knob.min, number)))}`,
          );
};

type Near = {
    readonly name: string;
    readonly args: readonly Arg[];
    readonly usage: string;
    readonly summary: string;
    readonly only?: readonly ProgramId[];
};

const near = (
    name: string,
    args: readonly Arg[],
    usage: string,
    summary: string,
    only?: readonly ProgramId[],
): Near =>
    only === undefined ? { name, args, usage, summary } : { name, args, usage, summary, only };

const FRAME_ACTIONS = ['clear', 'invert', 'soften', 'noise'] as const;

const CONNECTED: readonly Near[] = [
    near('help', [], 'help [command]', 'what this terminal can say'),
    near(
        'cd',
        ['window'],
        'cd <window> | cd ..',
        'speak to another window, or back to the session',
    ),
    near('show', [], 'show', 'its settings, and what each takes'),
    near(
        'set',
        ['own-setting', 'text'],
        'set <setting> <value…>',
        'change a setting as its control would',
    ),
    near(
        'link',
        ['own-link', 'store'],
        'link <input> <source|none>',
        'make its state follow another, or let go',
    ),
    near(
        'follow',
        ['own-follow', 'store'],
        'follow <input> <state|none>',
        "choose what its window's input follows",
    ),
    near('press', ['own-action'], 'press <action>', 'press one of its buttons, such as a reset'),
    near('rename', ['text'], 'rename <name…>', 'rename its state'),
    near('play', [], 'play', 'play this clock', ['timeline']),
    near('pause', [], 'pause', 'pause this clock', ['timeline']),
    near('stop', [], 'stop', 'stop this clock and rewind it', ['timeline']),
    near(
        'block',
        ['text'],
        'block <from>-<to> <title…>',
        'add a block today, e.g. block 9:30-11 Deep work',
        ['agenda'],
    ),
    near(
        'ticket',
        ['text'],
        'ticket <title…> [#tag…] [!priority]',
        'add a ticket to the first open status',
        ['tickets'],
    ),
    near(
        'stroke',
        ['text'],
        'stroke <x,y> <x,y>…',
        "draw through points 0 to 1, top left 0,0, with the window's brush",
        ['paint'],
    ),
    near('fill', ['text'], 'fill <x,y>', 'flood the ink at a point', ['paint']),
    near('note', ['text'], 'note <text…>', 'start a new note with this text', ['note']),
    ...FRAME_ACTIONS.map(action =>
        near(action, [], action, `${action} the frame being worked on`, ['paint']),
    ),
];

const nearOf = (here: Here) =>
    CONNECTED.filter(
        ({ only }) =>
            only === undefined || (here.store !== undefined && only.includes(here.store.program)),
    );

const timeOf = (text: string): number | null => {
    const match = /^(\d{1,2})(?::(\d{2}))?$/.exec(text);
    const hours = Number(match?.[1]);
    const minutes = Number(match?.[2] ?? 0);

    return match === null || hours > 24 || minutes > 59 ? null : hours * 60 + minutes;
};

const clockText = (minutes: number) =>
    `${String(Math.floor(minutes / 60))}:${String(minutes % 60).padStart(2, '0')}`;

const pointOf = (text: string): { readonly x: number; readonly y: number } | null => {
    const [x, y, extra] = text.split(',').map(Number);

    return x === undefined ||
        y === undefined ||
        extra !== undefined ||
        !Number.isFinite(x) ||
        !Number.isFinite(y)
        ? null
        : { x: Math.min(1, Math.max(0, x)), y: Math.min(1, Math.max(0, y)) };
};

const movedSaid = (world: World, words: readonly string[]): Said => {
    const [name = '', ...numbers] = words;
    const window = windowCalled(world, name);
    const values = numbers.map(Number);
    const process = world.workspace.processes.find(({ id }) => id === window?.id);
    const [x, y, width = process?.frame.width, height = process?.frame.height] = values;

    return window === undefined || process === undefined
        ? refused(`no window ${name}; ls lists them`)
        : (values.length !== 2 && values.length !== 4) ||
            values.some(value => !Number.isFinite(value)) ||
            x === undefined ||
            y === undefined ||
            width === undefined ||
            height === undefined
          ? refused('move <window> <x> <y> [<width> <height>], in canvas units')
          : ok(
                [
                    {
                        kind: 'workspace',
                        action: { kind: 'frame', id: window.id, frame: { x, y, width, height } },
                    },
                ],
                `${window.name} at ${String(x)}, ${String(y)}, ${String(width)} × ${String(height)}`,
            );
};

const boundSaid = (world: World, words: readonly string[]): Said => {
    const [name = '', ...rest] = words;
    const target = rest.join(' ');
    const window = windowCalled(world, name);

    if (window === undefined) {
        return refused(`no window ${name}; ls lists them`);
    }
    if (norm(target) === 'new' || norm(target) === 'fork') {
        return ok(
            [
                {
                    kind: 'workspace',
                    action: { kind: 'add-store', id: window.id, copy: norm(target) === 'fork' },
                },
            ],
            `${window.name} shows a ${norm(target) === 'fork' ? 'copy of its state' : 'new state'}`,
        );
    }
    const stores = storesCalled(world, target).filter(({ program }) => program === window.program);
    const store = stores[0];

    return store === undefined || stores.length > 1
        ? refused(
              stores.length > 1
                  ? several(world, target, stores)
                  : `no ${window.program} state called ${target}; bind <window> <state | new | fork>`,
          )
        : ok(
              [
                  {
                      kind: 'workspace',
                      action: { kind: 'bind-store', id: window.id, store: store.id },
                  },
              ],
              `${window.name} shows ${store.name}`,
          );
};

const blockSaid = (world: World, store: StoreEntry, words: readonly string[]): Said => {
    const [span = '', ...title] = words;
    const [from = '', to = ''] = span.split('-');
    const start = timeOf(from);
    const end = timeOf(to);
    const agenda = world.documents.agendas.get(store.id) ?? emptyAgenda;

    if (start === null || end === null || end <= start) {
        return refused('block <from>-<to> <title…>, for example: block 9:30-11 Deep work');
    }
    return ok(
        [
            signalFor(store.id, 'agenda', {
                kind: 'agenda',
                command: {
                    kind: 'add',
                    id: nextBlockId(agenda),
                    day: dayOf(world.now),
                    start,
                    end,
                    title: title.join(' '),
                },
            }),
        ],
        `${clockText(start - (start % SNAP))}–${clockText(end)} ${title.join(' ')}`.trim(),
    );
};

const ticketSaid = (store: StoreEntry, words: readonly string[]): Said => {
    const tags = words.flatMap(word =>
        word.startsWith('#') && word.length > 1 ? [word.slice(1).toLowerCase()] : [],
    );
    const priority = words.flatMap(word => {
        const named = word.startsWith('!') ? word.slice(1).toLowerCase() : '';

        return isPriority(named) ? [named] : [];
    })[0];
    const title = words.filter(word => !word.startsWith('#') && !word.startsWith('!')).join(' ');

    if (title === '') return refused('ticket <title…> [#tag…] [!low|medium|high|urgent]');
    return ok(
        [
            signalFor(store.id, 'tickets', {
                kind: 'ticket',
                command: {
                    kind: 'add',
                    status: null,
                    title,
                    parent: null,
                    tags,
                    ...(priority === undefined ? {} : { priority }),
                },
            }),
        ],
        `added ${title}${tags.map(tag => ` #${tag}`).join('')}${priority === undefined ? '' : ` !${priority}`}`,
    );
};

const paintSaid = (
    world: World,
    store: StoreEntry,
    window: Named | undefined,
    verb: string,
    words: readonly string[],
): Said => {
    const settings = asPaint(
        window === undefined
            ? undefined
            : world.documents.settings.get(settingsKey('paint', store.id, window.id)),
    );
    const picture = world.documents.paintings.get(store.id) ?? defaultPicture;
    const frame = Math.min(picture.frames.length - 1, Math.max(0, Math.round(settings.frame)));
    const points = words.map(pointOf);
    const valid = points.flatMap(point => (point === null ? [] : [point]));
    const { size, hardness, flow, symmetry } = settings;
    const action = FRAME_ACTIONS.find(each => each === verb);

    if (action !== undefined) {
        return ok(
            [signalFor(store.id, 'paint', { kind: 'paint', command: { kind: action, frame } })],
            `${action} frame ${String(frame + 1)}`,
        );
    }
    if (valid.length !== points.length || valid.length === 0) {
        return refused(`${verb} takes points x,y from 0 to 1, for example: stroke 0.1,0.1 0.9,0.9`);
    }
    if (verb === 'fill') {
        const [at = { x: 0, y: 0 }] = valid;

        return ok(
            [
                signalFor(store.id, 'paint', {
                    kind: 'paint',
                    command: { kind: 'fill', frame, at, erase: false, symmetry },
                }),
            ],
            `filled at ${String(at.x)},${String(at.y)}`,
        );
    }
    const path = valid.length === 1 ? [...valid, ...valid] : valid;

    return ok(
        path.slice(1).map((to, index) =>
            signalFor(store.id, 'paint', {
                kind: 'paint',
                command: {
                    kind: 'stroke',
                    frame,
                    from: path[index] ?? to,
                    to,
                    brush: {
                        tool: settings.tool === 'fill' ? 'brush' : settings.tool,
                        size,
                        hardness,
                        flow,
                    },
                    symmetry,
                    start: index === 0,
                },
            }),
        ),
        `${settings.tool === 'fill' ? 'brush' : settings.tool} stroke through ${String(path.length)} points`,
    );
};

const contentsOf = (world: World, store: StoreEntry): readonly string[] | null => {
    switch (store.program) {
        case 'agenda': {
            const today = dayOf(world.now);
            const blocks = (world.documents.agendas.get(store.id) ?? emptyAgenda).blocks
                .filter(({ day }) => day === today)
                .sort((a, b) => a.start - b.start);

            return blocks.length === 0
                ? ['nothing today']
                : blocks.map(
                      ({ start, end, title }) => `${clockText(start)}–${clockText(end)} ${title}`,
                  );
        }
        case 'tickets': {
            const tickets = world.documents.tickets.get(store.id) ?? defaultTickets;
            const count = (done: boolean) =>
                tickets.statuses
                    .filter(({ stage }) => !done || stage === 'done')
                    .reduce((sum, status) => sum + status.tickets.length, 0);

            return [
                `${String(count(true))} of ${String(count(false))} done`,
                ...tickets.statuses.flatMap(({ title, tickets: inside }) => [
                    title,
                    ...inside.map(
                        ({ number, title: name, tags, priority }) =>
                            `  ${String(number).padStart(3)} ${name}${tags.map(tag => ` #${tag}`).join('')}${priority === 'none' ? '' : ` !${priority}`}`,
                    ),
                ]),
            ];
        }
        default:
            return null;
    }
};

const nearHelp = (here: Here, word: string | undefined): readonly string[] => {
    const all = nearOf(here);
    const one = all.find(({ name }) => name === word);

    return one !== undefined
        ? [one.usage, `  ${one.summary}`]
        : [
              `in ${promptOf(here)}; cd .. goes back to the whole session`,
              ...all.map(({ usage, summary }) => `${pad(usage, 30)} ${summary}`),
          ];
};

const saidHere = (
    here: Here,
    words: readonly string[],
    world: World,
    from: ProcessId | null,
): Said => {
    const [word = '', ...rest] = words;
    const verb = norm(word);
    const command = nearOf(here).find(({ name }) => name === verb);
    const { window, store } = here;

    if (command === undefined) {
        return refused(
            CONNECTED.some(({ name }) => name === verb)
                ? `${word} is for a ${listOf(CONNECTED.find(({ name }) => name === verb)?.only ?? [])}; ${promptOf(here)} is not one`
                : specOf(verb) === undefined
                  ? `no command ${word}; help lists them`
                  : `${word} is the session's; cd .. first`,
        );
    }
    switch (command.name) {
        case 'help':
            return ok([], ...nearHelp(here, rest[0]));
        case 'show': {
            const contents = store === undefined ? null : contentsOf(world, store);

            return contents !== null && store !== undefined
                ? ok([], store.name, ...contents)
                : shown(world, undefined, here);
        }
        case 'press': {
            const sections = window === undefined ? undefined : world.surfaces.get(window.id);
            const pressed =
                sections === undefined || window === undefined
                    ? null
                    : pressedOf(sections, rest.join(' '));

            return pressed === null || window === undefined
                ? refused('nothing here to press')
                : pressed.ok
                  ? ok(
                        [
                            { kind: 'workspace', action: { kind: 'raise', id: from ?? window.id } },
                            { kind: 'told', to: window.id, change: pressed.change },
                        ],
                        `pressed ${pressed.shown}`,
                    )
                  : refused(...pressed.lines);
        }
        case 'block':
            return store === undefined
                ? refused('it follows no agenda')
                : blockSaid(world, store, rest);
        case 'ticket':
            return store === undefined ? refused('it follows no tickets') : ticketSaid(store, rest);
        case 'note': {
            const text = rest.join(' ');

            return store === undefined || text.trim() === ''
                ? refused('note <text…>')
                : ok(
                      [
                          signalFor(store.id, 'note', {
                              kind: 'note',
                              command: {
                                  kind: 'create',
                                  id: nextNoteId(world.documents.notes.get(store.id) ?? emptyNotes),
                                  text,
                              },
                          }),
                      ],
                      `noted in ${store.name}`,
                  );
        }
        case 'stroke':
        case 'fill':
        case 'clear':
        case 'invert':
        case 'soften':
        case 'noise':
            return store === undefined
                ? refused('it follows no painting')
                : paintSaid(world, store, window, command.name, rest);
        case 'set': {
            const setting = rest.slice(0, -1).join(' ');
            const value = rest.at(-1);

            if (setting === '' || value === undefined) return refused('set <setting> <value…>');
            return window !== undefined && world.surfaces.has(window.id)
                ? (toldTo(world, `${window.id}.${setting}`, value, from) ??
                      refused(`nothing called ${setting} to set`))
                : store !== undefined
                  ? set(world, `${store.id}.${setting}`, value)
                  : refused('nothing to set');
        }
        case 'link':
            return store === undefined
                ? refused('it follows no state')
                : linked(world, `${store.id}.${rest[0] ?? ''}`, rest[1]);
        case 'follow':
            return window === undefined
                ? refused(`no window shows ${store?.name ?? 'its state'}`)
                : followed(world, `${window.id}.${rest[0] ?? ''}`, rest[1]);
        case 'rename': {
            const name = rest.join(' ').trim();

            return store === undefined || name === ''
                ? refused('rename <name…>')
                : ok(
                      [
                          {
                              kind: 'document',
                              action: {
                                  kind: 'stores',
                                  command: { kind: 'rename', store: store.id, name },
                              },
                          },
                      ],
                      `${store.name} is ${name} now`,
                  );
        }
        case 'play':
        case 'pause':
        case 'stop':
            return transported(world, store?.id, command.name);
        default:
            return refused(`no command ${word}`);
    }
};

const remoteSaid = (world: World, word: string): Said => {
    const urls = world.lan ?? [];

    return word === 'off'
        ? ok([{ kind: 'remote', allowed: false }], 'the remote is off')
        : word !== 'on' && word !== ''
          ? refused('remote on, or remote off')
          : urls.length === 0
            ? refused('the remote needs the dev server, reachable on a network')
            : ok(
                  [{ kind: 'remote', allowed: true }],
                  'open this on a phone on the same network, until remote off or a reload:',
                  ...urls,
              );
};

const scriptRun = (world: World, word: string, kind: 'run' | 'stop'): Said | null => {
    const scripts = storesCalled(world, word).filter(({ program }) => program === 'script');
    const store = scripts[0];
    const window = store === undefined ? undefined : windowsOn(world, store.id)[0];

    return store === undefined || scripts.length > 1
        ? null
        : ok(
              [
                  {
                      kind: 'signal',
                      signal: {
                          to: 'app',
                          from: window?.id ?? 'terminal',
                          store: store.id,
                          clock: null,
                          program: 'script',
                          input: { kind: 'script-run', run: { kind } },
                      },
                  },
              ],
              kind === 'run' ? `running ${store.name}` : `stopped ${store.name}`,
          );
};

const cdSaid = (world: World, word: string): Said => {
    if (word === '' || word === '..' || word === '/') {
        return ok([{ kind: 'cd', at: null }], 'back in the session');
    }
    const named = windowCalled(world, word);
    const showing = windowsCalled(world, word);
    const window = named ?? (showing.length === 1 ? showing[0] : undefined);

    return window !== undefined
        ? ok([{ kind: 'cd', at: window.id }], `in ${window.name}; help lists what it takes`)
        : showing.length > 1
          ? refused(
                `${word} names ${String(showing.length)} windows: ${listOf(showing.map(({ name }) => name))}`,
            )
          : refused(`no window ${word}; ls lists them`);
};

const partOf = (sections: readonly Section[], name: string): string | undefined =>
    settingCalled(sections, name)?.property.id ??
    sections.find(({ id, title }) => id === name || (title !== null && norm(title) === norm(name)))
        ?.id;

const spotted = (world: World, target: string): Said => {
    if (target === '') return ok([{ kind: 'spot', window: null, part: null }], 'nothing spotted');
    const windows = windowsCalled(world, target);
    const whole = windows.length === 1 ? windows[0] : undefined;
    const found = whole === undefined ? surfaceAt(world, target) : undefined;
    const part = found === undefined ? undefined : partOf(found.sections, found.name);
    const window = whole ?? (part === undefined ? undefined : found?.window);

    return window === undefined
        ? refused(
              found !== undefined
                  ? `${found.window.name} has no ${found.name}; show ${found.window.name} lists its settings`
                  : windows.length > 1
                    ? `${target} names ${windows.length} windows: ${listOf(windows.map(({ name }) => name))}`
                    : `no window ${target}`,
          )
        : ok(
              [
                  { kind: 'workspace', action: { kind: 'raise', id: window.id } },
                  { kind: 'spot', window: window.id, part: part ?? null },
              ],
              part === undefined
                  ? `spotted ${window.name}`
                  : `spotted ${window.name}.${found?.name ?? ''}`,
          );
};

const NEXT_LINE = 'next stops a script here until Next or →';

export const said = (text: string, world: World, context: Context = SESSION): Said => {
    const here = hereOf(world, context.at);
    const words = tokensOf(text);
    const [word, ...rest] = words;

    if (word !== undefined && norm(word) === 'say') {
        const sentence = text
            .trim()
            .slice(word.length)
            .trim()
            .replace(/^"(.*)"$/s, '$1');

        return ok([{ kind: 'caption', text: sentence }], ...(sentence === '' ? [] : [sentence]));
    }
    if (word !== undefined && norm(word) === 'next') {
        return ok([], NEXT_LINE);
    }
    if (word !== undefined && norm(word) === 'cd') {
        return context.fixed === true
            ? refused('this terminal belongs to its window; the drop-down (`) can cd anywhere')
            : cdSaid(world, rest.join(' ').trim());
    }
    if (here !== null && word !== undefined) {
        return saidHere(here, words, world, context.speaker);
    }

    if (word === undefined) {
        return ok([]);
    }

    const command = specOf(norm(word));
    const tail = rest.join(' ');
    const first = rest[0];

    switch (command?.name) {
        case undefined:
            return refused(`no command ${word}; help lists them`);
        case 'help':
            return ok([], ...helpLines(first));
        case 'ls':
            return ok([], ...lsLines(world));
        case 'stores': {
            const program = first === undefined ? null : programCalled(first);

            return first !== undefined && program === null
                ? refused(`no program ${first}`)
                : ok([], ...storeLines(world, program));
        }
        case 'programs':
            return ok(
                [],
                ...Array.from({ length: Math.ceil(PROGRAM_IDS.length / 8) }, (_, row) =>
                    PROGRAM_IDS.slice(row * 8, row * 8 + 8).join('  '),
                ),
            );
        case 'blueprints':
            return ok([], ...world.blueprints.map(({ name }) => name));
        case 'open': {
            const as = rest.findIndex(each => norm(each) === 'as');
            const asked = as < 0 ? tail : rest.slice(0, as).join(' ');
            const name =
                as < 0
                    ? ''
                    : rest
                          .slice(as + 1)
                          .join(' ')
                          .trim();
            const program = programCalled(asked);

            return program === null
                ? refused(`no program ${asked}; programs lists them`)
                : as >= 0 && name === ''
                  ? refused('open <program> as <name>; the name is missing')
                  : name === ''
                    ? ok(
                          [{ kind: 'run', id: `launch:${program}`, text: null }],
                          `opened ${program}`,
                      )
                    : ok([{ kind: 'open', program, name }], `opened ${program} as ${name}`);
        }
        case 'close': {
            const found = rest.map(name => ({ name, windows: windowsCalled(world, name) }));
            const missing = found.filter(({ windows }) => windows.length === 0);
            const ambiguous = found.filter(
                ({ name, windows }) =>
                    windows.length > 1 &&
                    windows.some(window => window.id !== name && norm(window.name) !== norm(name)),
            );

            return rest.length === 0
                ? refused('close <window>…; ls lists them')
                : missing.length > 0
                  ? refused(`no window ${missing.map(({ name }) => name).join(', ')}`)
                  : ambiguous.length > 0
                    ? refused(
                          ...ambiguous.map(
                              ({ name, windows }) =>
                                  `${name} names ${windows.length} windows: ${listOf(windows.map(each => each.name))}`,
                          ),
                      )
                    : ok(
                          found
                              .flatMap(({ windows }) => windows)
                              .map(({ id }) =>
                                  signalTo(id, { kind: 'task', command: 'close', id }),
                              ),
                          `closed ${found.flatMap(({ windows }) => windows.map(({ name }) => name)).join(', ')}`,
                      );
        }
        case 'place': {
            const at = rest.findIndex(word => norm(word) === 'onto');
            const named = at < 0 ? tail : rest.slice(0, at).join(' ');
            const wanted = norm(named);
            const blueprint = world.blueprints.find(
                ({ id, name }) => id === named || norm(name) === wanted,
            );
            const target = at < 0 ? undefined : windowCalled(world, rest.slice(at + 1).join(' '));

            return blueprint === undefined
                ? refused(`no blueprint ${named}; blueprints lists them`)
                : at >= 0 && target === undefined
                  ? refused(`no window ${rest.slice(at + 1).join(' ')}; ls lists them`)
                  : target !== undefined &&
                      !(blueprint.end?.programs ?? []).includes(target.program)
                    ? refused(
                          blueprint.end === undefined
                              ? `${blueprint.name} has no open end to place onto a window`
                              : `${blueprint.name} plays a ${blueprint.end.programs.join(' or ')}, not a ${target.program}`,
                      )
                    : ok(
                          [
                              {
                                  kind: 'place',
                                  blueprint: blueprint.id,
                                  ...(target === undefined ? {} : { onto: target.id }),
                              },
                          ],
                          `placed ${blueprint.name}${target === undefined ? '' : ` onto ${target.name}`}`,
                      );
        }
        case 'spot':
            return spotted(world, tail);
        case 'go': {
            const windows = windowsCalled(world, tail);
            const section = world.workspace.sections.find(
                ({ id, name }) => id === tail || norm(name) === norm(tail),
            );
            const window = windows[0];

            return windows.length === 1 && window !== undefined
                ? ok([signalTo(window.id, { kind: 'locate', id: window.id })], `at ${window.name}`)
                : section !== undefined
                  ? ok(
                        [{ kind: 'run', id: `section:${section.id}`, text: null }],
                        `at ${section.name}`,
                    )
                  : refused(
                        windows.length > 1
                            ? `${tail} names ${windows.length} windows: ${listOf(windows.map(({ name }) => name))}`
                            : `no window or section ${tail}`,
                    );
        }
        case 'fit':
            return ok([{ kind: 'run', id: 'workspace:fit', text: null }]);
        case 'tour':
            return ok([{ kind: 'tour' }], 'starting the tour: Next or → goes on, Esc stops it');
        case 'home':
            return ok([{ kind: 'run', id: 'workspace:reset', text: null }]);
        case 'tidy':
            return ok([{ kind: 'run', id: 'workspace:tidy', text: null }], 'tidied');
        case 'move':
            return movedSaid(world, rest);
        case 'fold': {
            const window = windowCalled(world, tail);

            return window === undefined
                ? refused(`no window ${tail}; ls lists them`)
                : ok(
                      [{ kind: 'workspace', action: { kind: 'fold', id: window.id } }],
                      `folded ${window.name}`,
                  );
        }
        case 'bind':
            return boundSaid(world, rest);
        case 'remove': {
            const stores = storesCalled(world, tail);
            const store = stores[0];

            return store === undefined || stores.length > 1
                ? refused(
                      stores.length > 1 ? several(world, tail, stores) : `no state called ${tail}`,
                  )
                : usedStores(world.workspace.processes).has(store.id)
                  ? refused(`${store.name} is in use; close or rebind its windows first`)
                  : ok(
                        [
                            {
                                kind: 'document',
                                action: {
                                    kind: 'stores',
                                    command: { kind: 'remove', store: store.id },
                                },
                            },
                        ],
                        `removed ${store.name}`,
                    );
        }
        case 'when': {
            const when = whenOf(text);
            const target = when === null ? null : whenTargetOf(world, when.target);

            return when === null || target === null
                ? refused(
                      'when <state | window.setting> > n | < n | on | off | changes> [within <seconds>]',
                  )
                : target.kind === 'refused'
                  ? refused(target.reason)
                  : ok(
                        [],
                        `waiting until ${when.target} ${conditionText(when.condition)}${when.within === null ? '' : `, ${String(when.within)} s at most`}`,
                    );
        }
        case 'wait': {
            const seconds = waitOf(text);

            return seconds === null
                ? refused('wait <seconds>, up to 60')
                : ok([], `waiting ${String(seconds)} s`);
        }
        case 'undo':
        case 'redo': {
            const count = countOf(first);

            const { labels, cursor } = world.steps;
            const taken =
                command.name === 'undo'
                    ? labels.slice(Math.max(0, cursor - (count ?? 0)), cursor).reverse()
                    : labels.slice(cursor, cursor + (count ?? 0));

            return count === null
                ? refused(`${command.name} takes a count from 1 to 100`)
                : taken.length === 0
                  ? ok([], `nothing to ${command.name}`)
                  : ok(
                        taken.map(
                            () =>
                                ({
                                    kind: 'run',
                                    id: `workspace:${command.name}`,
                                    text: null,
                                }) as const,
                        ),
                        ...taken.map(
                            label => `${command.name === 'undo' ? 'undid' : 'redid'}: ${label}`,
                        ),
                    );
        }
        case 'remote':
            return remoteSaid(world, tail);
        case 'run':
            return (
                scriptRun(world, tail, 'run') ??
                refused(`no script ${tail}; stores script lists them`)
            );
        case 'play':
        case 'pause':
        case 'stop':
            return (
                (command.name === 'stop' && rest.length > 0
                    ? scriptRun(world, tail, 'stop')
                    : null) ??
                transported(world, rest.length === 0 ? undefined : tail, command.name)
            );
        case 'link':
            return linked(world, first, rest[1]);
        case 'pin':
        case 'unpin':
            return pinSaid(world, first, rest.slice(1).join(' '), command.name === 'pin');
        case 'follow':
            return followed(world, first, rest[1]);
        case 'set':
            return (
                toldTo(world, first, rest.slice(1).join(' '), context.speaker) ??
                set(world, first, rest[1])
            );
        case 'show':
            return shown(world, rest.length === 0 ? undefined : tail);
        case 'rename': {
            const stores = first === undefined ? [] : storesCalled(world, first);
            const store = stores[0];
            const name = rest.slice(1).join(' ').trim();

            return store === undefined || stores.length > 1 || name === ''
                ? refused('rename <state> <name…>; quote a state whose name has spaces')
                : ok(
                      [
                          {
                              kind: 'document',
                              action: {
                                  kind: 'stores',
                                  command: { kind: 'rename', store: store.id, name },
                              },
                          },
                      ],
                      `${store.name} is ${name} now`,
                  );
        }
        case 'look':
            return LOOKS.some(look => look === first)
                ? ok([{ kind: 'run', id: `look:${first ?? ''}`, text: null }])
                : refused(`look ${LOOKS.join('|')}`);
        case 'wires':
            return WIRE_STYLES.some(style => style === first)
                ? ok([{ kind: 'run', id: `wires:${first ?? ''}`, text: null }])
                : refused(`wires ${WIRE_STYLES.join('|')}`);
        case 'todo':
        case 'ticket':
        case 'note':
            return captured(world, command.name, tail);
        default:
            return refused(`no command ${word}`);
    }
};

const candidatesFor = (
    arg: Arg | undefined,
    world: World,
    typed: string,
    here: Here | null,
): readonly string[] => {
    const names = (all: readonly string[]) =>
        [...new Set(all)].filter(name => name.toLowerCase().startsWith(typed.toLowerCase()));
    const windows = namedWindows(world.workspace);
    const stores = world.workspace.stores;

    const nearby = here?.window === undefined ? undefined : world.surfaces.get(here.window.id);

    switch (arg) {
        case 'own-setting':
            return names(settingsOf(nearby ?? []).flatMap(({ name, label }) => [name, label]));
        case 'own-action':
            return names(actionsOf(nearby ?? []).flatMap(({ name, label }) => [name, label]));
        case 'own-link':
            return here?.store === undefined
                ? []
                : names(
                      Object.values(inputsFor(here.store.program)).flatMap(input =>
                          input.from === 'store' ? [input.param] : [],
                      ),
                  );
        case 'own-follow':
            return here?.window === undefined
                ? []
                : names(
                      Object.entries(inputsFor(here.window.program)).flatMap(([name, input]) =>
                          input.from === 'followed' ? [name] : [],
                      ),
                  );
        case 'window':
        case 'windows':
            return names(windows.map(({ name }) => name));
        case 'place':
            return names([
                ...windows.map(({ name }) => name),
                ...world.workspace.sections.map(({ name }) => name),
            ]);
        case 'store':
            return names(stores.map(({ name }) => name));
        case 'clock':
            return names(
                stores.filter(({ program }) => program === 'timeline').map(({ name }) => name),
            );
        case 'program':
            return names([...PROGRAM_IDS]);
        case 'blueprint':
            return names(world.blueprints.map(({ name }) => name));
        case 'look':
            return names([...LOOKS]);
        case 'wires':
            return names([...WIRE_STYLES]);
        case 'link': {
            const dot = typed.lastIndexOf('.');
            const store = dot <= 0 ? undefined : storesCalled(world, typed.slice(0, dot))[0];

            return store === undefined
                ? names(stores.map(({ name }) => `${name}.`))
                : names(
                      Object.values(inputsFor(store.program)).flatMap(input =>
                          input.from === 'store' ? [`${typed.slice(0, dot)}.${input.param}`] : [],
                      ),
                  );
        }
        case 'setting': {
            const found = surfaceAt(world, typed);

            if (found !== undefined) {
                const head = typed.slice(0, typed.length - found.name.length);

                return names(settingsOf(found.sections).map(({ name }) => `${head}${name}`));
            }
            if (!typed.includes('.')) {
                const surfaced = names(
                    windows
                        .filter(({ id }) => world.surfaces.has(id))
                        .map(({ name }) => `${name}.`),
                );

                if (surfaced.length > 0) return surfaced;
            }
            const dot = typed.lastIndexOf('.');
            const store = dot <= 0 ? undefined : storesCalled(world, typed.slice(0, dot))[0];

            return store === undefined || !isPedalKind(store.program)
                ? names(
                      stores
                          .filter(({ program }) => isPedalKind(program))
                          .map(({ name }) => `${name}.`),
                  )
                : names(
                      PEDALS[store.program].knobs.map(
                          ({ name }) => `${typed.slice(0, dot)}.${name}`,
                      ),
                  );
        }
        default:
            return [];
    }
};

type Completion = { readonly from: number; readonly candidates: readonly string[] };

export const completed = (text: string, world: World, context: Context = SESSION): Completion => {
    const from = /\S*$/.exec(text)?.index ?? text.length;
    const typed = text.slice(from);
    const before = tokensOf(text.slice(0, from));
    const here = hereOf(world, context.at);
    const commands: readonly { readonly name: string; readonly args: readonly Arg[] }[] =
        here === null ? COMMANDS : nearOf(here);
    const command = commands.find(({ name }) => name === norm(before[0] ?? ''));

    if (before.length === 0) {
        return {
            from,
            candidates: commands
                .map(({ name }) => name)
                .filter(name => name.startsWith(typed.toLowerCase())),
        };
    }

    const arg =
        command?.args[Math.min(before.length - 1, Math.max(0, (command?.args.length ?? 1) - 1))];
    const quoted = candidatesFor(arg, world, typed, here).map(name =>
        name.includes(' ') ? `"${name}"` : name,
    );

    return { from, candidates: quoted };
};
