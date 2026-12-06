import { combineLatest, merge, type Observable } from 'rxjs';
import { map, mergeMap, scan, share, shareReplay, startWith, withLatestFrom } from 'rxjs/operators';
import { completed, said, type Request, type World } from '../language.ts';
import { closedTerminal, reduceTerminal, type TerminalEvent } from '../model/terminal.ts';
import type { AppSignal } from '../protocol.ts';
import type { TerminalAsk } from '../components/terminal/terminal.ts';
import type { DocumentAction } from '../documents.ts';
import { STARTERS } from '../starters.ts';
import type { Chrome } from './chrome.graph.ts';
import type { Projections } from './projections.graph.ts';
import type { Timekeeping } from './timekeeping.graph.ts';

type Reads = Pick<Chrome, 'terminal'> &
    Pick<Projections, 'workspace$' | 'blueprints$'> &
    Pick<Timekeeping, 'playbacks$'> & { readonly says$: Observable<string> };

type Heard = { readonly event: TerminalEvent; readonly requests: readonly Request[] };

export const terminalOf = ({ terminal, workspace$, blueprints$, playbacks$, says$ }: Reads) => {
    const world$: Observable<World> = combineLatest([workspace$, playbacks$, blueprints$]).pipe(
        map(([workspace, clocks, saved]) => ({
            workspace,
            clocks,
            blueprints: [...STARTERS, ...saved.items].map(({ id, name }) => ({ id, name })),
        })),
    );

    const heard$: Observable<Heard> = merge(
        terminal.changes$,
        says$.pipe(map(text => ({ kind: 'submit', text }) satisfies TerminalAsk)),
    ).pipe(
        withLatestFrom(world$),
        map(([ask, world]): Heard => {
            switch (ask.kind) {
                case 'submit': {
                    const { requests, reply } = said(ask.text, world);

                    return { event: { kind: 'said', text: ask.text, reply }, requests };
                }
                case 'complete':
                    return {
                        event: { kind: 'completed', text: ask.text, ...completed(ask.text, world) },
                        requests: [],
                    };
                default:
                    return { event: ask, requests: [] };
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
        terminalPlaces$: requests$.pipe(
            mergeMap(request => (request.kind === 'place' ? [request.blueprint] : [])),
        ),
    };
};

export type TerminalGraph = ReturnType<typeof terminalOf>;
