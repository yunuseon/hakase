import { combineLatest, concat, from, merge, of, timer, type Observable } from 'rxjs';
import {
    concatMap,
    distinctUntilChanged,
    groupBy,
    ignoreElements,
    map,
    mergeMap,
    switchMap,
    scan,
    share,
    shareReplay,
    startWith,
    withLatestFrom,
} from 'rxjs/operators';
import {
    completed,
    hereOf,
    promptOf,
    said,
    type Context,
    type Request,
    type World,
} from '../language.ts';
import {
    emptySession,
    reduceTerminals,
    terminalIn,
    type TerminalAsk,
    type TerminalEvent,
    type Terminals,
} from '../model/terminal.ts';
import type { TerminalView } from '../components/terminal/terminal.ts';
import { emptyScript, linesOf, ran, waitOf, type Run } from '../model/script.ts';
import { hidden, type CaptionView } from '../components/caption/caption.ts';
import type { AppSignal, ProcessId } from '../protocol.ts';
import type { Section } from '../shared/properties.ts';
import type { Told } from './windows.graph.ts';
import type { WorkspaceAction } from '../workspace.ts';
import type { Answer, Say } from '../door.ts';
import type { DocumentAction } from '../documents.ts';
import { STARTERS } from '../starters.ts';
import type { Chrome } from './chrome.graph.ts';
import type { Projections } from './projections.graph.ts';
import type { Timekeeping } from './timekeeping.graph.ts';
import type { Intents } from './intents.graph.ts';

type Reads = Pick<Chrome, 'terminal' | 'caption'> &
    Pick<Projections, 'workspace$' | 'blueprints$' | 'documents$' | 'history$'> &
    Pick<Timekeeping, 'playbacks$'> &
    Pick<Intents, 'picked$'> & {
        readonly says$: Observable<Say>;
        readonly surfaces$: Observable<Surfacing>;
        readonly inputs$: Observable<AppSignal>;
        readonly wall$: Observable<number>;
    };

const DROP_DOWN = 'terminal';

const consoleOf = (id: ProcessId) => `console:${id}`;

type Asked = {
    readonly key: string;
    readonly speaker: ProcessId | null;
    readonly pinned?: ProcessId;
    readonly ask:
        | TerminalAsk
        | { readonly kind: 'submit'; readonly text: string; readonly id: string | null };
};

type Asking = { readonly speaker: ProcessId | null; readonly store: string; readonly run: Run };

type Started = {
    readonly speaker: ProcessId | null;
    readonly store: string;
    readonly lines: readonly string[] | null;
    readonly done: boolean;
};

const LINE_MS = 16;

type Surfacing = { readonly id: ProcessId; readonly sections: readonly Section[] };

type Heard = {
    readonly key: string;
    readonly speaker?: ProcessId | null;
    readonly event: TerminalEvent;
    readonly requests: readonly Request[];
    readonly id: string | null;
};

export const terminalOf = ({
    terminal,
    caption,
    workspace$,
    blueprints$,
    playbacks$,
    says$,
    surfaces$,
    inputs$,
    documents$,
    wall$,
    history$,
    picked$,
}: Reads) => {
    const latest$ = surfaces$.pipe(
        scan(
            (all, { id, sections }) => new Map(all).set(id, sections),
            new Map<ProcessId, readonly Section[]>(),
        ),
        startWith(new Map<ProcessId, readonly Section[]>()),
        // Not refCounted: a reader that came late would start from no surfaces at all.
        shareReplay({ bufferSize: 1, refCount: false }),
    );
    const world$: Observable<World> = combineLatest([
        workspace$,
        playbacks$,
        blueprints$,
        latest$,
        documents$,
        wall$,
        history$.pipe(
            map(({ steps, cursor }) => ({ labels: steps.map(({ label }) => label), cursor })),
        ),
    ]).pipe(
        map(([workspace, clocks, saved, surfaces, documents, now, steps]) => ({
            workspace,
            clocks,
            blueprints: [...STARTERS, ...saved.items].map(({ id, name }) => ({ id, name })),
            surfaces,
            documents,
            now,
            steps,
        })),
    );

    const runs$ = merge(
        inputs$.pipe(
            mergeMap(({ from: speaker, store, input }): Asking[] =>
                input.kind === 'script-run' ? [{ speaker, store, run: input.run }] : [],
            ),
        ),
        caption.changes$.pipe(
            map(({ kind, key, speaker }): Asking => ({
                speaker,
                store: key,
                run: { kind: kind === 'next' ? 'next' : 'stop' },
            })),
        ),
    ).pipe(
        withLatestFrom(documents$),
        scan(
            (
                {
                    cursors,
                }: { readonly cursors: ReadonlyMap<string, number>; readonly last: Started | null },
                [{ speaker, store, run }, documents],
            ) => {
                const lines = linesOf((documents.scripts.get(store) ?? emptyScript).text);
                const next = ran(cursors.get(store) ?? 0, lines, run);

                return {
                    cursors: new Map(cursors).set(store, next.cursor),
                    last: {
                        speaker,
                        store,
                        lines:
                            next.ran.kind === 'stop'
                                ? null
                                : run.kind === 'run'
                                  ? ['cd ..', ...next.ran.lines]
                                  : next.ran.lines,
                        done: next.ran.kind === 'lines' && next.ran.done,
                    },
                };
            },
            { cursors: new Map<string, number>(), last: null },
        ),
        mergeMap(({ last }) => (last === null ? [] : [last])),
        share(),
    );

    const ended$ = runs$.pipe(
        mergeMap(({ store, lines, done }) => (lines === null || done ? [store] : [])),
    );

    const scripted$: Observable<Asked> = runs$.pipe(
        groupBy(({ store }) => store),
        mergeMap(runs$ =>
            runs$.pipe(
                switchMap(({ speaker, store, lines }) =>
                    from(lines ?? []).pipe(
                        concatMap(line =>
                            concat(
                                of<Asked>({
                                    key: store,
                                    speaker,
                                    ask: { kind: 'submit', text: line, id: null },
                                }),
                                timer((waitOf(line) ?? 0) * 1000 + LINE_MS).pipe(ignoreElements()),
                            ),
                        ),
                    ),
                ),
            ),
        ),
    );

    const heard$: Observable<Heard> = merge(
        scripted$,
        terminal.changes$.pipe(map((ask): Asked => ({ key: DROP_DOWN, speaker: null, ask }))),
        picked$.pipe(
            mergeMap((picked): Asked[] =>
                picked.kind === 'say'
                    ? [
                          { key: DROP_DOWN, speaker: null, ask: { kind: 'open' } },
                          {
                              key: DROP_DOWN,
                              speaker: null,
                              ask: { kind: 'submit', text: picked.text, id: null },
                          },
                      ]
                    : [],
            ),
        ),
        says$.pipe(
            map(({ text, id }): Asked => ({
                key: DROP_DOWN,
                speaker: null,
                ask: { kind: 'submit', text, id },
            })),
        ),
        inputs$.pipe(
            mergeMap(({ from, store, input }): Asked[] =>
                input.kind === 'terminal'
                    ? [{ key: store, speaker: from, ask: input.ask }]
                    : input.kind === 'console'
                      ? [{ key: consoleOf(from), speaker: from, pinned: from, ask: input.ask }]
                      : [],
            ),
        ),
    ).pipe(
        withLatestFrom(world$),
        map(([{ key, speaker, pinned, ask }, everything]): Heard => {
            const session = everything.documents.terminals.get(key) ?? emptySession;
            const world = { ...everything, names: session.names };
            const context: Context =
                pinned === undefined
                    ? { at: session.at, speaker }
                    : { at: pinned, speaker, fixed: true };

            switch (ask.kind) {
                case 'submit': {
                    const { requests, reply } = said(ask.text, world, context);

                    return {
                        key,
                        speaker,
                        event: { kind: 'said', text: ask.text, reply },
                        requests: [
                            ...requests.map((request): Request =>
                                request.kind === 'cd'
                                    ? {
                                          kind: 'document',
                                          action: {
                                              kind: 'terminals',
                                              store: key,
                                              command: { kind: 'cd', at: request.at },
                                          },
                                      }
                                    : request,
                            ),
                            {
                                kind: 'document',
                                action: {
                                    kind: 'terminals',
                                    store: key,
                                    command: { kind: 'remember', text: ask.text },
                                },
                            },
                        ],
                        id: 'id' in ask ? ask.id : null,
                    };
                }
                case 'complete':
                    return {
                        key,
                        event: {
                            kind: 'completed',
                            text: ask.text,
                            ...completed(ask.text, world, context),
                        },
                        requests: [],
                        id: null,
                    };
                case 'recall':
                    return {
                        key,
                        event: { ...ask, history: session.history },
                        requests: [],
                        id: null,
                    };
                default:
                    return { key, event: ask, requests: [], id: null };
            }
        }),
        share(),
    );

    const terminals$ = heard$.pipe(
        scan(reduceTerminals, new Map() satisfies Terminals),
        startWith(new Map() satisfies Terminals),
        shareReplay({ bufferSize: 1, refCount: false }),
    );

    const promptIn$ = (store$: Observable<string>) =>
        combineLatest([store$, world$]).pipe(
            map(([store, world]) =>
                promptOf(hereOf(world, (world.documents.terminals.get(store) ?? emptySession).at)),
            ),
            distinctUntilChanged(),
        );

    const viewIn$ = (store$: Observable<string>) =>
        combineLatest([
            combineLatest([store$, terminals$]).pipe(
                map(([store, all]) => terminalIn(all, store)),
                distinctUntilChanged(),
            ),
            promptIn$(store$),
        ]);

    const console$ = (id: ProcessId): Observable<TerminalView> =>
        combineLatest([
            terminals$.pipe(
                map(all => terminalIn(all, consoleOf(id))),
                distinctUntilChanged(),
            ),
            world$.pipe(
                map(world => promptOf(hereOf(world, id))),
                distinctUntilChanged(),
            ),
        ]).pipe(map(([terminal, prompt]): TerminalView => ({ ...terminal, open: true, prompt })));

    const terminalView$ = viewIn$(of(DROP_DOWN)).pipe(
        map(([terminal, prompt]): TerminalView => ({ ...terminal, prompt })),
    );

    const terminal$ = (id: ProcessId): Observable<TerminalView> =>
        viewIn$(
            workspace$.pipe(
                map(({ processes }) => processes.find(process => process.id === id)?.store ?? ''),
                distinctUntilChanged(),
            ),
        ).pipe(map(([terminal, prompt]): TerminalView => ({ ...terminal, open: true, prompt })));

    const captionView$ = merge(
        heard$.pipe(
            mergeMap(({ key, speaker, requests }) =>
                requests.flatMap(request =>
                    request.kind === 'caption'
                        ? [
                              {
                                  kind: 'say' as const,
                                  key,
                                  speaker: speaker ?? null,
                                  text: request.text,
                              },
                          ]
                        : [],
                ),
            ),
        ),
        ended$.pipe(map(key => ({ kind: 'end' as const, key }))),
    ).pipe(
        scan(
            (view: CaptionView, event): CaptionView =>
                event.kind === 'say'
                    ? {
                          text: event.text === '' ? view.text : event.text,
                          shown: event.text !== '',
                          key: event.key,
                          speaker: event.speaker,
                      }
                    : event.key === view.key
                      ? { ...view, shown: false }
                      : view,
            hidden,
        ),
        startWith(hidden),
        distinctUntilChanged(),
    );

    const requests$ = heard$.pipe(
        mergeMap(({ requests }) => requests),
        share(),
    );
    const opens$ = heard$.pipe(
        mergeMap(({ key, requests }) =>
            requests.flatMap(request =>
                request.kind === 'open'
                    ? [{ program: request.program, as: { name: request.name, session: key } }]
                    : [],
            ),
        ),
    );

    return {
        captionView$,
        terminalView$,
        terminal$,
        console$,
        answers$: heard$.pipe(
            mergeMap(({ event, id }): Answer[] =>
                event.kind === 'said' && id !== null
                    ? [{ id, lines: event.reply.lines, error: event.reply.error }]
                    : [],
            ),
        ),
        terminalOpens$: opens$,
        surfaces$: latest$,
        terminalRuns$: requests$.pipe(
            mergeMap(request =>
                request.kind === 'run' ? [{ id: request.id, text: request.text }] : [],
            ),
        ),
        terminalSignals$: requests$.pipe(
            mergeMap((request): AppSignal[] => (request.kind === 'signal' ? [request.signal] : [])),
        ),
        terminalDocuments$: requests$.pipe(
            mergeMap((request): DocumentAction[] =>
                request.kind === 'document' ? [request.action] : [],
            ),
        ),
        terminalWorkspace$: requests$.pipe(
            mergeMap((request): WorkspaceAction[] =>
                request.kind === 'workspace' ? [request.action] : [],
            ),
        ),
        terminalTold$: requests$.pipe(
            mergeMap((request): Told[] =>
                request.kind === 'told' ? [{ to: request.to, change: request.change }] : [],
            ),
        ),
        terminalPlaces$: requests$.pipe(
            mergeMap(request => (request.kind === 'place' ? [request.blueprint] : [])),
        ),
    };
};

export type TerminalGraph = ReturnType<typeof terminalOf>;
