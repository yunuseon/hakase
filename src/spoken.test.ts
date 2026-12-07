import { describe, expect, it } from 'vitest';
import {
    fromWorkspace,
    documentsKit,
    reduceHistory,
    seqFloor,
    type DocumentAction,
    type Documents,
    type History,
    type TimeCommand,
} from './documents.ts';
import { inputsFor } from './declarations.ts';
import { emptyLibrary } from './library.ts';
import { emptyBlueprints } from './blueprints.ts';
import { startTimeline } from './timeline.ts';
import { defaultWorkspace, type WorkspaceAction } from './workspace.ts';
import { DEFAULT_ROOM } from './model/room.ts';
import { heardIn, linesOfStep, partLines, startHeard, type Surfaces } from './spoken.ts';
import type { Section } from './shared/properties.ts';
import { said, type Request, type World } from './language.ts';
import { workspaceOf } from './documents.ts';

const viewport = { width: 1400, height: 900 };

const started = (): Documents => ({
    ...fromWorkspace(defaultWorkspace(viewport, inputsFor)),
    settings: new Map(),
    tickets: new Map(),
    notes: new Map(),
    agendas: new Map(),
    habits: new Map(),
    terminals: new Map(),
    scripts: new Map(),
    clocks: new Map(),
    bookmarks: new Map(),
    signals: new Map(),
    paintings: new Map(),
    pens: new Map(),
    scenes: new Map(),
    particles: new Map(),
    flocks: new Map(),
    voices: new Map(),
    drums: new Map(),
    focusLinks: new Map(),
    pedals: new Map(),
    gates: new Map(),
    converters: new Map(),
    boxes: new Map(),
    sketchLinks: new Map(),
    library: emptyLibrary,
    blueprints: emptyBlueprints,
    formulas: new Map(),
    themes: new Map(),
    looks: new Map(),
    look: 'paper',
    aspect: '1:1',
    wires: 'curves',
    room: DEFAULT_ROOM,
});

const reduce = reduceHistory(documentsKit(inputsFor));
const fresh = (documents = started()): History => startTimeline(documents, seqFloor(documents));
const run = (history: History, actions: readonly (DocumentAction | TimeCommand)[]) =>
    actions.reduce(reduce, history);
const act = (action: WorkspaceAction): DocumentAction => ({ kind: 'workspace', action });

const launch = (program: 'signal' | 'sketch' | 'tickets') =>
    act({ kind: 'launch', program, size: { width: 300, height: 300 }, viewport });

const panel = (rate: number): readonly Section[] => [
    {
        id: 'wave',
        title: null,
        fold: false,
        properties: [
            {
                kind: 'range',
                id: 'depth',
                label: 'depth',
                value: rate,
                min: 0,
                max: 1,
                step: 0.01,
                text: String(rate),
            },
        ],
    },
];

const lastStep = (history: History) => history.steps[history.cursor - 1]?.id ?? 0;

describe('a step, said as commands', () => {
    it('opens and closes windows by the names the language reads', () => {
        const opened = run(fresh(), [launch('signal')]);
        const heard = heardIn(startHeard(fresh(), new Map()), {
            history: opened,
            surfaces: new Map(),
        });
        const id = opened.present.workspace.processes.at(-1)?.id ?? '';
        const closed = run(opened, [act({ kind: 'quit', id })]);
        const after = heardIn(heard, { history: closed, surfaces: new Map() });

        expect(linesOfStep(heard, lastStep(opened))).toEqual(['open signal']);
        expect(linesOfStep(after, lastStep(closed))).toEqual(['close "signal 1"']);
    });

    it('says a setting once a step, at its last value, and only in the turn that made the step', () => {
        const opened = run(fresh(), [launch('signal')]);
        const id = opened.present.workspace.processes.at(-1)?.id ?? '';
        const shown: Surfaces = new Map([[id, panel(0.5)]]);
        const heard = heardIn(startHeard(fresh(), new Map()), { history: opened, surfaces: shown });
        const renamed = run(opened, [
            {
                kind: 'workspace',
                action: { kind: 'rename-store', id, store: 'signal', name: 'Tide' },
            },
        ]);
        const set = heardIn(heard, { history: renamed, surfaces: new Map([[id, panel(0.2)]]) });
        const again = heardIn(set, { history: renamed, surfaces: new Map([[id, panel(0.3)]]) });

        expect(linesOfStep(set, lastStep(renamed))).toEqual([
            'rename signal Tide',
            'set "signal 1".depth 0.2',
        ]);
        expect(linesOfStep(again, lastStep(renamed))).toEqual(linesOfStep(set, lastStep(renamed)));
    });

    it('forgets the lines of a step that is gone, and gives an undo none', () => {
        const opened = run(fresh(), [launch('signal'), launch('sketch')]);
        const heard = heardIn(startHeard(fresh(), new Map()), {
            history: opened,
            surfaces: new Map(),
        });
        const undone = run(opened, [{ kind: 'undo' }]);
        const replaced = run(undone, [launch('tickets')]);
        const after = heardIn(heardIn(heard, { history: undone, surfaces: new Map() }), {
            history: replaced,
            surfaces: new Map(),
        });

        expect(after.lines.size).toBe(2);
        expect(linesOfStep(after, lastStep(replaced))).toEqual(['open tickets']);
    });
});

const worldOf = (history: History, surfaces: Surfaces = new Map()): World => ({
    workspace: workspaceOf(history.present),
    clocks: new Map(),
    blueprints: [],
    surfaces,
    documents: {
        tickets: new Map(),
        agendas: new Map(),
        paintings: new Map(),
        settings: new Map(),
        terminals: new Map(),
    },
    now: 0,
    steps: { labels: [], cursor: 0 },
});

const actionOf = (request: Request | undefined) =>
    request?.kind === 'workspace' || request?.kind === 'document'
        ? request.action
        : request?.kind === 'signal'
          ? request.signal
          : request;

describe('a said step, said again', () => {
    it('makes the action that made it', () => {
        const opened = run(fresh(), [launch('signal'), launch('sketch')]);
        const [signal, sketch] = opened.present.workspace.processes.slice(-2).map(({ id }) => id);
        const acts: readonly DocumentAction[] = [
            act({ kind: 'quit', id: signal ?? '' }),
            act({
                kind: 'follow',
                id: sketch ?? '',
                input: 'playback',
                source: 'playback',
                store: 'timeline',
            }),
            {
                kind: 'link',
                store: opened.present.workspace.processes.at(-1)?.store ?? '',
                param: 'k1',
                source: 'signal',
            },
        ];

        acts.forEach(action => {
            const after = run(opened, [action]);
            const heard = heardIn(startHeard(opened, new Map()), {
                history: after,
                surfaces: new Map(),
            });
            const [line] = linesOfStep(heard, lastStep(after));
            const again = said(line ?? '', worldOf(opened));

            expect(again.reply.error, line).toBe(false);
            if (action.kind === 'workspace' && action.action.kind === 'quit') {
                expect(JSON.stringify(again.requests), line).toContain(`"command":"close"`);
                expect(JSON.stringify(again.requests), line).toContain(`"${action.action.id}"`);
            } else {
                expect(actionOf(again.requests[0]), line).toMatchObject(
                    action.kind === 'workspace' ? action.action : action,
                );
            }
        });
    });

    it('sets a setting through the window, as its control would', () => {
        const opened = run(fresh(), [launch('signal')]);
        const id = opened.present.workspace.processes.at(-1)?.id ?? '';
        const shown: Surfaces = new Map([[id, panel(0.5)]]);
        const renamed = run(opened, [
            {
                kind: 'workspace',
                action: { kind: 'rename-store', id, store: 'signal', name: 'Tide' },
            },
        ]);
        const heard = heardIn(startHeard(opened, shown), {
            history: renamed,
            surfaces: new Map([[id, panel(0.2)]]),
        });
        const line = linesOfStep(heard, lastStep(renamed)).at(-1) ?? '';

        expect(said(line, worldOf(renamed, shown)).requests).toContainEqual({
            kind: 'told',
            to: id,
            change: { id: 'depth', value: 0.2 },
        });
    });
});

describe('a control, said', () => {
    it('is the line that sets it to what it holds now', () => {
        expect(partLines(panel(0.25), '"signal 1"', 'depth')).toEqual([
            'set "signal 1".depth 0.25',
        ]);
        expect(partLines(panel(0.25), '"signal 1"', 'wave')).toEqual([]);
    });

    it('says what plays a driven control instead, and an action is pressed', () => {
        const [section] = panel(0.25);
        const driven: readonly Section[] =
            section === undefined
                ? []
                : [
                      {
                          ...section,
                          properties: [
                              ...section.properties.map(property => ({
                                  ...property,
                                  driven: { why: 'k1', chain: 'depth ← Swing' },
                              })),
                              { kind: 'action', id: 'reset', label: 'reset' },
                          ],
                      },
                  ];

        expect(partLines(driven, 'Pond', 'depth')).toEqual([
            '# follows, so set cannot reach it: depth ← Swing',
        ]);
        expect(partLines(driven, 'Pond', 'reset')).toEqual(['cd Pond', 'press reset']);
    });
});
