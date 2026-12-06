import { combineLatest, merge, type Observable } from 'rxjs';
import { map, mergeMap, scan, share, shareReplay, startWith, withLatestFrom } from 'rxjs/operators';
import { completed, said, type Request, type World } from '../language.ts';
import { closedTerminal, reduceTerminal, type TerminalEvent } from '../model/terminal.ts';
import type { AppSignal, ProcessId } from '../protocol.ts';
import type { Section } from '../shared/properties.ts';
import type { Told } from './windows.graph.ts';
import type { WorkspaceAction } from '../workspace.ts';
import type { TerminalAsk } from '../components/terminal/terminal.ts';
import type { Answer, Say } from '../door.ts';
import type { DocumentAction } from '../documents.ts';
import { STARTERS } from '../starters.ts';
import type { Chrome } from './chrome.graph.ts';
import type { Projections } from './projections.graph.ts';
import type { Timekeeping } from './timekeeping.graph.ts';

type Reads = Pick<Chrome, 'terminal'> &
    Pick<Projections, 'workspace$' | 'blueprints$'> &
    Pick<Timekeeping, 'playbacks$'> & {
        readonly says$: Observable<Say>;
        readonly surfaces$: Observable<Surfacing>;
    };

type Asked =
    TerminalAsk | { readonly kind: 'submit'; readonly text: string; readonly id: string | null };

type Surfacing = { readonly id: ProcessId; readonly sections: readonly Section[] };

type Heard = {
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
    ]).pipe(
        map(([workspace, clocks, saved, surfaces]) => ({
            workspace,
            clocks,
            blueprints: [...STARTERS, ...saved.items].map(({ id, name }) => ({ id, name })),
            surfaces,
        })),
    );

    const heard$: Observable<Heard> = merge(
        terminal.changes$,
        says$.pipe(map(({ text, id }) => ({ kind: 'submit', text, id }) satisfies Asked)),
    ).pipe(
        withLatestFrom(world$),
        map(([ask, world]): Heard => {
            switch (ask.kind) {
                case 'submit': {
                    const { requests, reply } = said(ask.text, world);

                    return {
                        event: { kind: 'said', text: ask.text, reply },
                        requests,
                        id: 'id' in ask ? ask.id : null,
                    };
                }
                case 'complete':
                    return {
                        event: { kind: 'completed', text: ask.text, ...completed(ask.text, world) },
                        requests: [],
                        id: null,
                    };
                default:
                    return { event: ask, requests: [], id: null };
            }
        }),
        share(),
    );

    const terminalView$ = heard$.pipe(
        map(({ event }) => event),
        scan(reduceTerminal, closedTerminal),
        startWith(closedTerminal),
        shareReplay({ bufferSize: 1, refCount: true }),
    );

    const requests$ = heard$.pipe(
        mergeMap(({ requests }) => requests),
        share(),
    );

    return {
        terminalView$,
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
