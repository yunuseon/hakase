import { combineLatest, concat, defer, EMPTY, from, merge, of, timer, type Observable } from 'rxjs';
import {
    catchError,
    concatMap,
    distinctUntilChanged,
    expand,
    groupBy,
    ignoreElements,
    map,
    mergeMap,
    pairwise,
    switchMap,
    scan,
    share,
    take,
    filter,
    shareReplay,
    startWith,
    withLatestFrom,
} from 'rxjs/operators';
import {
    COMMANDS,
    completed,
    hereOf,
    namedWindows,
    promptOf,
    said,
    type Context,
    type Request,
    type World,
    whenTargetOf,
} from '../language.ts';
import {
    emptySession,
    namedIn,
    reduceTerminals,
    terminalIn,
    type TerminalAsk,
    type TerminalEvent,
    type Terminals,
} from '../model/terminal.ts';
import type { TerminalView } from '../components/terminal/terminal.ts';
import {
    crossed,
    cueFraction,
    cueOf,
    cuesOf,
    emptyScript,
    type Script,
    type ScriptMode,
    conditionOf,
    fires,
    LONGEST_WHEN,
    linesOf,
    ran,
    waitOf,
    whenOf,
    type Condition,
    type Reading,
    type Run,
} from '../model/script.ts';
import { followedBy, type Follow } from '../inputs.ts';
import { isGateKind } from '../gates.ts';
import { isConverterKind } from '../converters.ts';
import { settingReading } from '../model/surface.ts';
import { driverAt } from '../shared/signal.ts';
import { NONE_SEEN, type Levels } from './levels.graph.ts';
import { secondsOf } from '../shared/playhead.ts';
import { hidden, type CaptionView, type Spot } from '../components/caption/caption.ts';
import type { AppSignal, ProcessId } from '../protocol.ts';
import type { Section } from '../shared/properties.ts';
import type { Told } from './windows.graph.ts';
import type { WorkspaceAction } from '../workspace.ts';
import type { Answer, Lan, Remote, Say } from '../door.ts';
import type { DocumentAction } from '../documents.ts';
import { STARTERS } from '../starters.ts';
import { TOUR, TOUR_NAME } from '../tour.ts';
import { scriptProgram } from '../programs/script.program.ts';
import { visibleViewport$ } from '../lib/rx.ts';
import type { ScriptAnswer, ScriptAsk, ScriptRun, ScriptStep } from '../scripting/run.ts';
import type { Chrome } from './chrome.graph.ts';
import type { Projections } from './projections.graph.ts';
import type { Timekeeping } from './timekeeping.graph.ts';
import type { Intents } from './intents.graph.ts';

type Reads = Pick<Chrome, 'terminal' | 'caption' | 'welcome'> &
    Pick<Projections, 'workspace$' | 'blueprints$' | 'documents$' | 'history$'> &
    Pick<Timekeeping, 'playbacks$'> &
    Pick<Intents, 'picked$'> &
    Pick<Levels, 'boundIn'> & {
        readonly says$: Observable<Say>;
        readonly surfaces$: Observable<Surfacing>;
        readonly inputs$: Observable<AppSignal>;
        readonly wall$: Observable<number>;
        readonly lan$: Observable<Lan>;
        readonly scriptRun$: (
            mode: ScriptMode,
            source: string,
            commands: readonly string[],
        ) => Observable<ScriptRun>;
    };

const DROP_DOWN = 'terminal';

const MAIN_CLOCK = 'timeline';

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
    readonly arm: boolean | null;
    readonly program: Script | null;
};

type Turn = { readonly heard: readonly Heard[]; readonly step: ScriptStep | null };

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

const SCRIPT_COMMANDS = COMMANDS.map(({ name }) => name).filter(
    name => CALLABLE.test(name) && !PRELUDE_OWN.has(name),
);

const LONGEST_WAIT = 3600;

const levelBinding = (program: string, store: string): Follow | null =>
    program === 'signal'
        ? { kind: 'signal', store }
        : isGateKind(program)
          ? { kind: program, store }
          : isConverterKind(program)
            ? { kind: program, store }
            : null;

type CaptionEvent =
    | {
          readonly kind: 'say';
          readonly key: string;
          readonly speaker: string | null;
          readonly text: string;
      }
    | {
          readonly kind: 'spot';
          readonly key: string;
          readonly speaker: string | null;
          readonly spot: Spot | null;
      }
    | { readonly kind: 'end'; readonly key: string };

const LINE_MS = 16;

const padName = (name: string) => (/[\s"]/.test(name) ? `"${name}"` : name);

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
    welcome,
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
    lan$,
    scriptRun$,
    boundIn,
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
        lan$.pipe(startWith({ urls: [] })),
    ]).pipe(
        map(([workspace, clocks, saved, surfaces, documents, now, steps, { urls }]) => ({
            workspace,
            clocks,
            blueprints: [...STARTERS, ...saved.items].map(({ id, name }) => ({ id, name })),
            surfaces,
            documents,
            now,
            steps,
            lan: urls,
        })),
        shareReplay({ bufferSize: 1, refCount: false }),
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
                const script = documents.scripts.get(store) ?? emptyScript;
                const program = script.mode !== 'commands';
                const lines = program ? [] : linesOf(script.text);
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
                        arm: run.kind === 'run' ? !program : run.kind === 'stop' ? false : null,
                        program: program && run.kind === 'run' ? script : null,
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
                                defer(() => {
                                    const when = whenOf(line);

                                    return when === null
                                        ? timer((waitOf(line) ?? 0) * 1000 + LINE_MS)
                                        : concat(
                                              when$(
                                                  when.target,
                                                  when.condition,
                                                  when.within,
                                                  store,
                                                  speaker,
                                              ),
                                              timer(LINE_MS),
                                          );
                                }).pipe(ignoreElements()),
                            ),
                        ),
                    ),
                ),
            ),
        ),
    );

    const clockFor$ = (speaker: ProcessId | null) =>
        combineLatest([workspace$, playbacks$]).pipe(
            mergeMap(([workspace, clocks]) => {
                const process = workspace.processes.find(({ id }) => id === speaker);
                const clock = clocks.get(
                    (process === undefined ? null : followedBy(process.follows, 'playback'))
                        ?.store ?? MAIN_CLOCK,
                );

                return clock === undefined ? [] : [clock];
            }),
        );

    const readings$ = (
        target: string,
        key: string,
        speaker: ProcessId | null,
    ): Observable<Reading | null> =>
        world$.pipe(
            take(1),
            switchMap(world => {
                const found = whenTargetOf(
                    {
                        ...world,
                        names: (world.documents.terminals.get(key) ?? emptySession).names,
                    },
                    target,
                );

                if (found.kind === 'setting') {
                    return world$.pipe(
                        map(({ surfaces }) =>
                            settingReading(surfaces.get(found.window) ?? [], found.part),
                        ),
                    );
                }
                const binding =
                    found.kind === 'level' ? levelBinding(found.program, found.store) : null;

                if (binding === null) {
                    return of(null);
                }
                const shown =
                    found.kind === 'level'
                        ? world.workspace.processes.find(({ store }) => store === found.store)
                        : undefined;
                const clock$ = clockFor$(shown?.id ?? speaker).pipe(share());

                return boundIn(
                    binding,
                    clock$.pipe(
                        map(clock => ({ seconds: secondsOf(clock), ticks: clock.ticks })),
                        distinctUntilChanged(
                            (a, b) => a.seconds === b.seconds && a.ticks === b.ticks,
                        ),
                    ),
                    NONE_SEEN,
                ).pipe(
                    switchMap(driver =>
                        driver === null
                            ? of(null)
                            : clock$.pipe(map(({ at }) => driverAt(driver, at))),
                    ),
                );
            }),
        );

    const when$ = (
        target: string,
        condition: Condition,
        within: number | null,
        key: string,
        speaker: ProcessId | null,
    ): Observable<Reading | null> =>
        merge(
            readings$(target, key, speaker).pipe(
                filter((reading): reading is Reading => reading !== null),
                distinctUntilChanged(),
                pairwise(),
                filter(([before, after]) => fires(condition, before, after)),
                map(([, after]) => after),
            ),
            timer(Math.min(Math.max(within ?? LONGEST_WHEN, 0), LONGEST_WHEN) * 1000).pipe(
                map(() => null),
            ),
        ).pipe(take(1));

    const cued$: Observable<Asked> = runs$.pipe(
        mergeMap(started => (started.arm === null ? [] : [started])),
        groupBy(({ store }) => store),
        mergeMap(runs$ =>
            runs$.pipe(
                switchMap(({ speaker, store, arm }) =>
                    !arm
                        ? EMPTY
                        : clockFor$(speaker).pipe(
                              pairwise(),
                              withLatestFrom(documents$),
                              mergeMap(([[before, after], documents]): Asked[] =>
                                  !after.playing || after.held || before.held
                                      ? []
                                      : cuesOf(
                                            (documents.scripts.get(store) ?? emptyScript).text,
                                        ).flatMap(({ time, text }) => {
                                            const at = cueFraction(time, {
                                                seconds: secondsOf(after),
                                                ticks: after.ticks,
                                            });

                                            return at !== null && crossed(at, before.at, after.at)
                                                ? [
                                                      {
                                                          key: store,
                                                          speaker,
                                                          ask: { kind: 'submit', text, id: null },
                                                      },
                                                  ]
                                                : [];
                                        }),
                              ),
                          ),
                ),
            ),
        ),
    );

    const asked$: Observable<Asked> = merge(
        scripted$,
        cued$,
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
        welcome.tours$.pipe(
            map((): Asked => ({
                key: DROP_DOWN,
                speaker: null,
                ask: { kind: 'submit', text: 'tour', id: null },
            })),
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
    ).pipe(share());

    const waited$: Observable<Asked> = asked$.pipe(
        mergeMap(asked => {
            const cue = asked.ask.kind === 'submit' ? cueOf(asked.ask.text) : null;

            return cue === null ? [] : [{ asked, cue }];
        }),
        withLatestFrom(documents$),
        mergeMap(([{ asked, cue }, documents]) =>
            clockFor$(asked.pinned ?? documents.terminals.get(asked.key)?.at ?? asked.speaker).pipe(
                pairwise(),
                filter(([before, after]) => {
                    const at = cueFraction(cue.time, {
                        seconds: secondsOf(after),
                        ticks: after.ticks,
                    });

                    return (
                        at !== null &&
                        after.playing &&
                        !after.held &&
                        !before.held &&
                        crossed(at, before.at, after.at)
                    );
                }),
                take(1),
                map((): Asked => ({ ...asked, ask: { kind: 'submit', text: cue.text, id: null } })),
            ),
        ),
    );

    const heardOf = ({ key, speaker, pinned, ask }: Asked, everything: World): Heard => {
        const session = everything.documents.terminals.get(key) ?? emptySession;
        const world = { ...everything, names: session.names };
        const context: Context =
            pinned === undefined
                ? { at: session.at, speaker }
                : { at: pinned, speaker, fixed: true };

        switch (ask.kind) {
            case 'submit': {
                const cue = cueOf(ask.text);
                const { requests, reply } =
                    cue === null
                        ? said(ask.text, world, context)
                        : {
                              requests: [],
                              reply: {
                                  lines: [
                                      `waits for ${ask.text.trim().split(/\s/)[0] ?? ''}: ${cue.text}`,
                                  ],
                                  error: false,
                              },
                          };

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
    };

    const printed = (key: string, lines: readonly string[], error: boolean): Heard => ({
        key,
        event: { kind: 'printed', lines, error },
        requests: [],
        id: null,
    });

    const programmed$ = (
        run: ScriptRun,
        store: string,
        speaker: ProcessId | null,
    ): Observable<Heard> => {
        const resumed = (answer: ScriptAnswer): Observable<Turn> =>
            defer(() => run.step(answer)).pipe(map(step => ({ heard: [], step })));
        const now$ = world$.pipe(take(1));
        const answered$ = (ask: ScriptAsk): Observable<Turn> => {
            switch (ask.kind) {
                case 'say':
                    return now$.pipe(
                        mergeMap(world => {
                            const heard = heardOf(
                                {
                                    key: store,
                                    speaker,
                                    ask: { kind: 'submit', text: ask.line, id: null },
                                },
                                world,
                            );
                            const reply =
                                heard.event.kind === 'said'
                                    ? heard.event.reply
                                    : { lines: [], error: true };

                            return concat(
                                of<Turn>({ heard: [heard], step: null }),
                                timer((waitOf(ask.line) ?? 0) * 1000 + LINE_MS).pipe(
                                    ignoreElements(),
                                ),
                                resumed({ ok: !reply.error, text: reply.lines.join('\n') }),
                            );
                        }),
                    );
                case 'print':
                    return concat(
                        of<Turn>({ heard: [printed(store, [ask.text], false)], step: null }),
                        resumed(null),
                    );
                case 'wait':
                    return timer(Math.min(Math.max(ask.seconds, 0), LONGEST_WAIT) * 1000).pipe(
                        mergeMap(() => resumed(null)),
                    );
                case 'sync': {
                    const cue = cueOf(`@${ask.time} sync`);

                    return cue === null
                        ? resumed(false)
                        : clockFor$(speaker).pipe(
                              pairwise(),
                              filter(([before, after]) => {
                                  const at = cueFraction(cue.time, {
                                      seconds: secondsOf(after),
                                      ticks: after.ticks,
                                  });

                                  return (
                                      at !== null &&
                                      after.playing &&
                                      !after.held &&
                                      !before.held &&
                                      crossed(at, before.at, after.at)
                                  );
                              }),
                              take(1),
                              mergeMap(() => resumed(true)),
                          );
                }
                case 'when': {
                    const condition = conditionOf(ask.condition);

                    return condition === null
                        ? concat(
                              of<Turn>({
                                  heard: [
                                      printed(
                                          store,
                                          [`when: no such condition, ${ask.condition}`],
                                          true,
                                      ),
                                  ],
                                  step: null,
                              }),
                              resumed(null),
                          )
                        : now$.pipe(
                              mergeMap(world => {
                                  const found = whenTargetOf(
                                      {
                                          ...world,
                                          names: (
                                              world.documents.terminals.get(store) ?? emptySession
                                          ).names,
                                      },
                                      ask.target,
                                  );

                                  return found.kind === 'refused'
                                      ? concat(
                                            of<Turn>({
                                                heard: [printed(store, [found.reason], true)],
                                                step: null,
                                            }),
                                            resumed(null),
                                        )
                                      : when$(
                                            ask.target,
                                            condition,
                                            ask.within,
                                            store,
                                            speaker,
                                        ).pipe(mergeMap(reading => resumed(reading)));
                              }),
                          );
                }
                case 'windows':
                    return now$.pipe(
                        mergeMap(world =>
                            resumed(
                                namedWindows(world.workspace)
                                    .filter(
                                        ({ program }) =>
                                            ask.program === null || program === ask.program,
                                    )
                                    .map(({ name, program, store: state }) => ({
                                        name,
                                        program,
                                        state,
                                    })),
                            ),
                        ),
                    );
                case 'states':
                    return now$.pipe(
                        mergeMap(world =>
                            resumed(
                                world.workspace.stores
                                    .filter(
                                        ({ program }) =>
                                            ask.program === null || program === ask.program,
                                    )
                                    .map(({ id, name, program }) => ({ id, name, program })),
                            ),
                        ),
                    );
            }
        };

        return resumed(null).pipe(
            expand(({ step }) => (step?.kind === 'ask' ? answered$(step.ask) : EMPTY)),
            mergeMap(({ heard, step }) => [
                ...heard,
                ...(step?.kind === 'error' ? [printed(store, [step.message], true)] : []),
            ]),
        );
    };

    const programHeard$: Observable<Heard> = runs$.pipe(
        groupBy(({ store }) => store),
        mergeMap(runs$ =>
            runs$.pipe(
                switchMap(({ store, speaker, program }) =>
                    program === null
                        ? EMPTY
                        : scriptRun$(program.mode, program.text, SCRIPT_COMMANDS).pipe(
                              switchMap(run => programmed$(run, store, speaker)),
                              catchError((error: unknown) =>
                                  of(printed(store, [String(error)], true)),
                              ),
                          ),
                ),
            ),
        ),
    );

    const heard$: Observable<Heard> = merge(
        merge(asked$, waited$).pipe(
            withLatestFrom(world$),
            map(([asked, everything]) => heardOf(asked, everything)),
        ),
        programHeard$,
    ).pipe(share());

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
                requests.flatMap((request): readonly CaptionEvent[] =>
                    request.kind === 'caption'
                        ? [
                              {
                                  kind: 'say',
                                  key,
                                  speaker: speaker ?? null,
                                  text: request.text,
                              },
                          ]
                        : request.kind === 'spot'
                          ? [
                                {
                                    kind: 'spot',
                                    key,
                                    speaker: speaker ?? null,
                                    spot:
                                        request.window === null
                                            ? null
                                            : {
                                                  selector: `hks-window[data-process="${request.window}"]`,
                                                  part: request.part,
                                              },
                                },
                            ]
                          : [],
                ),
            ),
        ),
        ended$.pipe(map((key): CaptionEvent => ({ kind: 'end', key }))),
    ).pipe(
        scan(
            (view: CaptionView, event: CaptionEvent): CaptionView =>
                event.kind === 'say'
                    ? {
                          ...view,
                          text: event.text === '' ? view.text : event.text,
                          shown: event.text !== '',
                          spot: event.text === '' ? null : view.spot,
                          key: event.key,
                          speaker: event.speaker,
                      }
                    : event.kind === 'spot'
                      ? { ...view, spot: event.spot, key: event.key, speaker: event.speaker }
                      : event.key === view.key
                        ? { ...view, shown: false, spot: null }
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
    const tours$ = heard$.pipe(
        mergeMap(({ key, requests }) =>
            requests.some(({ kind }) => kind === 'tour') ? [key] : [],
        ),
        withLatestFrom(documents$),
        map(([session, documents]) => ({
            session,
            before: namedIn(documents.terminals.get(session) ?? emptySession, TOUR_NAME),
        })),
        share(),
    );
    const tourRuns$ = tours$.pipe(
        switchMap(({ session, before }) =>
            combineLatest([documents$, workspace$]).pipe(
                mergeMap(([documents, workspace]): AppSignal[] => {
                    const store = namedIn(
                        documents.terminals.get(session) ?? emptySession,
                        TOUR_NAME,
                    );
                    const window = workspace.processes.find(each => each.store === store);

                    return store === undefined || store === before || window === undefined
                        ? []
                        : [
                              {
                                  to: 'app',
                                  from: window.id,
                                  store,
                                  clock: null,
                                  program: 'script',
                                  input: { kind: 'script-run', run: { kind: 'run' } },
                              },
                          ];
                }),
                take(1),
            ),
        ),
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
        remote$: combineLatest([
            requests$.pipe(
                mergeMap(request => (request.kind === 'remote' ? [request.allowed] : [])),
                startWith(false),
                distinctUntilChanged(),
            ),
            workspace$.pipe(
                map(({ stores }) =>
                    stores.flatMap(({ program, name }) =>
                        program === 'script' ? [`run ${padName(name)}`] : [],
                    ),
                ),
                distinctUntilChanged((a, b) => a.join('\n') === b.join('\n')),
            ),
        ]).pipe(
            map(([allowed, scripts]): Remote => ({
                allowed,
                pads: allowed ? ['play', 'pause', 'stop', ...scripts] : [],
            })),
        ),
        surfaces$: latest$,
        terminalRuns$: requests$.pipe(
            mergeMap(request =>
                request.kind === 'run' ? [{ id: request.id, text: request.text }] : [],
            ),
        ),
        terminalSignals$: merge(
            requests$.pipe(
                mergeMap((request): AppSignal[] =>
                    request.kind === 'signal' ? [request.signal] : [],
                ),
            ),
            tourRuns$,
        ),
        terminalDocuments$: merge(
            requests$.pipe(
                mergeMap((request): DocumentAction[] =>
                    request.kind === 'document' ? [request.action] : [],
                ),
            ),
            tours$.pipe(
                withLatestFrom(visibleViewport$),
                map(([{ session }, { left, top, width, height }]): DocumentAction => ({
                    kind: 'shared-script',
                    launch: {
                        kind: 'launch',
                        program: 'script',
                        size: scriptProgram.size,
                        viewport: { left, top, width, height },
                        as: { name: TOUR_NAME, session },
                    },
                    script: { text: TOUR, mode: 'commands' },
                })),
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
