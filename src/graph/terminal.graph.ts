import { combineLatest, merge, type Observable } from 'rxjs';
import {
    distinctUntilChanged,
    map,
    mergeMap,
    scan,
    share,
    shareReplay,
    startWith,
    withLatestFrom,
} from 'rxjs/operators';
import { completed, hereOf, promptOf, said, type Request, type World } from '../language.ts';
import {
    DROP_DOWN,
    reduceTerminals,
    terminalIn,
    type TerminalAsk,
    type TerminalEvent,
    type Terminals,
} from '../model/terminal.ts';
import type { TerminalView } from '../components/terminal/terminal.ts';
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

type Reads = Pick<Chrome, 'terminal'> &
    Pick<Projections, 'workspace$' | 'blueprints$' | 'documents$' | 'history$'> &
    Pick<Timekeeping, 'playbacks$'> &
    Pick<Intents, 'picked$'> & {
        readonly says$: Observable<Say>;
        readonly surfaces$: Observable<Surfacing>;
        readonly inputs$: Observable<AppSignal>;
        readonly wall$: Observable<number>;
    };

type Asked = {
    readonly key: string;
    readonly ask:
        | TerminalAsk
        | { readonly kind: 'submit'; readonly text: string; readonly id: string | null };
};

type Surfacing = { readonly id: ProcessId; readonly sections: readonly Section[] };

type Heard = {
    readonly key: string;
    readonly event: TerminalEvent;
    readonly requests: readonly Request[];
    readonly id: string | null;
};

export const terminalOf = ({
    terminal,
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

    const heard$: Observable<Heard> = merge(
        terminal.changes$.pipe(map((ask): Asked => ({ key: DROP_DOWN, ask }))),
        picked$.pipe(
            mergeMap((picked): Asked[] =>
                picked.kind === 'say'
                    ? [
                          { key: DROP_DOWN, ask: { kind: 'open' } },
                          { key: DROP_DOWN, ask: { kind: 'submit', text: picked.text, id: null } },
                      ]
                    : [],
            ),
        ),
        says$.pipe(
            map(({ text, id }): Asked => ({ key: DROP_DOWN, ask: { kind: 'submit', text, id } })),
        ),
        inputs$.pipe(
            mergeMap(({ from, input }): Asked[] =>
                input.kind === 'terminal' ? [{ key: from, ask: input.ask }] : [],
            ),
        ),
    ).pipe(
        withLatestFrom(world$),
        map(([{ key, ask }, world]): Heard => {
            const from = key === DROP_DOWN ? null : key;

            switch (ask.kind) {
                case 'submit': {
                    const { requests, reply } = said(ask.text, world, from);

                    return {
                        key,
                        event: { kind: 'said', text: ask.text, reply },
                        requests,
                        id: 'id' in ask ? ask.id : null,
                    };
                }
                case 'complete':
                    return {
                        key,
                        event: {
                            kind: 'completed',
                            text: ask.text,
                            ...completed(ask.text, world, from),
                        },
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

    const terminalView$ = terminals$.pipe(
        map(all => terminalIn(all, DROP_DOWN)),
        distinctUntilChanged(),
        map((terminal): TerminalView => ({ ...terminal, prompt: '' })),
    );

    const terminal$ = (id: ProcessId): Observable<TerminalView> =>
        combineLatest([
            terminals$.pipe(
                map(all => terminalIn(all, id)),
                distinctUntilChanged(),
            ),
            world$.pipe(
                map(world => promptOf(hereOf(world, id))),
                distinctUntilChanged(),
            ),
        ]).pipe(map(([terminal, prompt]): TerminalView => ({ ...terminal, open: true, prompt })));

    const requests$ = heard$.pipe(
        mergeMap(({ requests }) => requests),
        share(),
    );

    return {
        terminalView$,
        terminal$,
        answers$: heard$.pipe(
            mergeMap(({ event, id }): Answer[] =>
                event.kind === 'said' && id !== null
                    ? [{ id, lines: event.reply.lines, error: event.reply.error }]
                    : [],
            ),
        ),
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
