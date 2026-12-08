import { merge } from 'rxjs';
import { filter, map, mergeMap, withLatestFrom } from 'rxjs/operators';
import { capturedActions } from '../capture.ts';
import type { DocumentAction } from '../documents.ts';
import { droppedView } from '../placing.ts';
import { sharedFormulas$, sharedScripts$ } from '../share.ts';
import { visibleViewport$ } from '../lib/rx.ts';
import { scriptProgram } from '../programs/script.program.ts';
import { blueprintIn } from '../starters.ts';
import type { Intents } from './intents.graph.ts';
import type { Chrome } from './chrome.graph.ts';
import { pinDropOf, unpinDropOf } from '../model/stage.ts';
import { asOutput } from '../settings.ts';
import { settingsKey } from '../stores.ts';
import type { Projections } from './projections.graph.ts';
import type { Selection } from './selection.graph.ts';
import type { StateMode } from './state-mode.graph.ts';

type Reads = Pick<Chrome, 'pinDrag'> &
    Pick<Intents, 'picked$' | 'selectionCommands$'> &
    Pick<Projections, 'documents$'> &
    Pick<Selection, 'placing$' | 'captures$' | 'selectedIds$'> &
    Pick<StateMode, 'wiringCommands$'>;

export const documentActions$ = ({
    picked$,
    selectionCommands$,
    selectedIds$,
    documents$,
    placing$,
    captures$,
    wiringCommands$,
    pinDrag,
}: Reads) =>
    merge(
        pinDrag.drags$.pipe(
            filter(drag => drag.phase === 'drop'),
            withLatestFrom(documents$),
            mergeMap(([drag, { workspace, settings }]): DocumentAction[] => {
                const drop = pinDropOf(workspace.processes, drag);
                const source = workspace.processes.find(({ id }) => id === drag.from);
                const off =
                    source?.program === 'output'
                        ? unpinDropOf(
                              asOutput(
                                  settings.get(
                                      settingsKey(source.program, source.store, source.id),
                                  ),
                              ).pins,
                              drag,
                          )
                        : null;

                return drop !== null
                    ? [{ kind: 'pin', ...drop, on: true }]
                    : off !== null && source !== undefined
                      ? [{ kind: 'pin', stage: source.id, pin: off, on: false }]
                      : [];
            }),
        ),
        wiringCommands$.pipe(
            mergeMap((command): DocumentAction[] =>
                command.kind === 'convert'
                    ? [command]
                    : command.kind === 'source'
                      ? [
                            {
                                kind: 'link',
                                store: command.store,
                                param: command.param,
                                source: command.source,
                            },
                        ]
                      : [],
            ),
        ),
        placing$.pipe(
            mergeMap(placing => (placing.mode === 'dropped' ? [placing] : [])),
            withLatestFrom(documents$),
            mergeMap(([dropped, { blueprints, workspace }]): DocumentAction[] => {
                const { blueprint } = dropped;
                const chosen =
                    typeof blueprint === 'string' ? blueprintIn(blueprints, blueprint) : blueprint;

                return chosen === undefined
                    ? []
                    : [
                          {
                              ...(typeof blueprint === 'string'
                                  ? {
                                        kind: 'place' as const,
                                        blueprint,
                                        ...(dropped.onto === null ? {} : { onto: dropped.onto }),
                                    }
                                  : { kind: 'paste' as const, blueprint }),
                              view: droppedView(chosen.size, dropped, workspace.camera),
                          },
                      ];
            }),
        ),
        selectionCommands$.pipe(
            filter(command => command === 'component'),
            withLatestFrom(selectedIds$),
            map(([, ids]): DocumentAction => ({ kind: 'box', ids })),
        ),
        captures$.pipe(
            mergeMap(({ command, blueprint }): DocumentAction[] =>
                command === 'save' && blueprint !== null
                    ? [{ kind: 'blueprints', command: { kind: 'add', blueprint } }]
                    : [],
            ),
        ),
        sharedScripts$.pipe(
            withLatestFrom(visibleViewport$),
            map(([script, { left, top, width, height }]): DocumentAction => ({
                kind: 'shared-script',
                launch: {
                    kind: 'launch',
                    program: 'script',
                    size: scriptProgram.size,
                    viewport: { left, top, width, height },
                },
                script,
            })),
        ),
        sharedFormulas$.pipe(
            map((shared): DocumentAction => ({
                kind: 'library',
                command: { kind: 'import', ...shared },
            })),
        ),
        picked$.pipe(
            mergeMap((picked): DocumentAction[] =>
                picked.kind === 'look'
                    ? [{ kind: 'look', name: picked.name }]
                    : picked.kind === 'wires'
                      ? [{ kind: 'wires', wires: picked.wires }]
                      : [],
            ),
        ),
        picked$.pipe(
            mergeMap(picked => (picked.kind === 'capture' ? [picked] : [])),
            withLatestFrom(documents$),
            mergeMap(([capture, documents]) => capturedActions(capture, documents)),
        ),
    );
