import type { TerminalView } from '../components/terminal/terminal.ts';
import type { Report } from '../diagnostics.ts';
import { combineLatest, EMPTY, of, type Observable } from 'rxjs';
import {
    distinctUntilChanged,
    map,
    mergeMap,
    scan,
    shareReplay,
    startWith,
    switchMap,
} from 'rxjs/operators';
import { boxReading, EMPTY_BOX } from '../boxes.ts';
import { defaultBookmarks } from '../model/bookmarks.ts';
import { emptyNotes } from '../model/note.ts';
import { emptyScript } from '../model/script.ts';
import type { Reading } from '../model/reading.ts';
import { themes, type ThemeName } from '../model/sketch/themes/registry.ts';
import { previewSideOf } from '../engine/moment.ts';
import { NONE } from '../image.ts';
import {
    followedBy,
    isImageKind,
    readingOf,
    type Bindings,
    type PlaybackBinding,
} from '../inputs.ts';
import { parseTarget, type Global } from '../inventory.ts';
import { devicePixelRatio$, viewport$, wallClock$ } from '../lib/rx.ts';
import { sourceOf, type FormulaId } from '../library.ts';
import type { AppSignal } from '../protocol.ts';
import { type AppState, type MixStrip, type Task } from '../program.ts';
import type { Mix } from './mix.graph.ts';
import type { SoundState } from './sound.graph.ts';
import { isProgramId, type ProcessId, type ProgramId } from '../protocol.ts';
import { declarationOf, inputsFor } from '../declarations.ts';
import { secondsOf } from '../shared/playhead.ts';
import { TIME } from '../shared/signal.ts';
import { graphOf, sameGraph } from '../state-graph.ts';
import { codeScriptsOf, sameCodeScripts } from '../pedal-code.ts';
import { colourOf, inStore, MAIN, type StoreEntry, type StoreId } from '../stores.ts';
import { entriesOf } from '../timeline.ts';
import { linesOfStep } from '../spoken.ts';
import type { Spoken } from './spoken.graph.ts';
import { chainsOf, sameChains } from '../why.ts';
import { pinRowsOf, samePinRows } from '../model/stage.ts';
import type { Section } from '../shared/properties.ts';
import { listed } from '../workspace.ts';
import { NONE_SEEN, type Levels, type Pace } from './levels.graph.ts';
import type { Projections } from './projections.graph.ts';
import type { Timekeeping } from './timekeeping.graph.ts';

const STILL: Pace = { seconds: 1, ticks: 1 };

type StoreKey =
    | 'progress$'
    | 'playhead$'
    | 'reading$'
    | 'plan$'
    | 'playing$'
    | 'looping$'
    | 'duration$'
    | 'ticks$'
    | 'clock$'
    | 'tickets$'
    | 'notes$'
    | 'script$'
    | 'focus$'
    | 'agenda$'
    | 'habits$'
    | 'clocks$'
    | 'bookmarks$'
    | 'signal$'
    | 'wave$'
    | 'linkedDriver$'
    | 'followedLevel$'
    | 'picture$'
    | 'linkedPicture$'
    | 'followedImage$'
    | 'drawing$'
    | 'sounding$'
    | 'kit$'
    | 'pedal$'
    | 'scene$'
    | 'particles$'
    | 'flock$'
    | 'mould$'
    | 'life$'
    | 'tracker$'
    | 'gate$'
    | 'conversion$'
    | 'scriptLevel$'
    | 'recorded$'
    | 'bits$'
    | 'box$'
    | 'image$'
    | 'linkedName$'
    | 'chains$'
    | 'pinned$';

type Reads = Omit<Projections, 'ids$' | 'focusLinks$' | 'sketchLinks$'> &
    Pick<Timekeeping, 'timers$' | 'planIn' | 'playbackIn'> & {
        readonly inputs$: Observable<AppSignal>;
    } & Levels &
    Pick<Mix, 'strips$' | 'meterIn'> &
    SoundState & {
        readonly report$: Observable<Report>;
        readonly terminal$: (id: ProcessId) => Observable<TerminalView>;
        readonly console$: (id: ProcessId) => Observable<TerminalView>;
        readonly surfaces$: Observable<ReadonlyMap<ProcessId, readonly Section[]>>;
    } & Pick<Spoken, 'heard$' | 'recorded$'>;

export type Named = <T>(name: string, source: Observable<T>) => Observable<T>;

export const scopedOf = ({
    surfaces$,
    report$,
    terminal$,
    console$,
    heard$,
    recorded$: recordedIn,
    workspace$,
    stores$,
    camera$,
    settings$,
    tickets$,
    notes$,
    scripts$,
    agendas$,
    habits$,
    clocks$,
    waves$,
    bookmarks$,
    paintings$,
    pens$,
    voices$,
    drums$,
    pedals$,
    boxes$,
    linked$,
    library$,
    blueprints$,
    edits$,
    palettes$,
    look$,
    aspect$,
    wires$,
    room$,
    looks$,
    appearance$,
    timers$,
    planIn,
    playbackIn,
    inputs$,
    ticketsIn,
    agendaIn,
    habitsIn,
    clocksIn,
    signalIn,
    penIn,
    sceneIn,
    particlesIn,
    flockIn,
    mouldIn,
    lifeIn,
    trackerIn,
    voiceIn,
    drumsIn,
    timerIn,
    waveIn,
    drawingIn,
    soundingIn,
    kitIn,
    circuit$,
    tableOf,
    conversionIn,
    scriptLevelIn,
    gateIn,
    linkIn,
    boundIn,
    driverIn,
    pictureIn,
    pedalIn,
    writtenIn,
    sheetIn,
    imageIn,
    strips$,
    meterIn,
    listening$,
    soloed$,
}: Reads) => {
    const storeNameIn = (stores: readonly StoreEntry[], id: StoreId) =>
        stores.find(entry => entry.id === id)?.name ?? (isProgramId(id) ? MAIN : id);
    const nameOf = (stores: readonly StoreEntry[]) => (id: StoreId) => storeNameIn(stores, id);
    const mix$ = combineLatest([strips$, linked$, stores$]).pipe(
        switchMap(([strips, linked, stores]) =>
            strips.length === 0
                ? of([])
                : combineLatest(
                      strips.map(strip =>
                          (strip.program === 'voice'
                              ? voiceIn(strip.store).pipe(
                                    map(({ volume, muted }) => ({ volume, muted })),
                                )
                              : drumsIn(strip.store).pipe(
                                    map(({ volume, muted }) => ({ volume, muted })),
                                )
                          ).pipe(
                              map(({ volume, muted }): MixStrip => ({
                                  store: strip.store,
                                  program: strip.program,
                                  name: strip.name,
                                  colour: colourOf(strip.store),
                                  volume,
                                  muted,
                                  chain:
                                      chainsOf(linked, strip.store, nameOf(stores)).get('volume') ??
                                      null,
                              })),
                          ),
                      ),
                  ),
        ),
        shareReplay({ bufferSize: 1, refCount: true }),
    );
    const meter$ = (store: StoreId) =>
        strips$.pipe(
            map(strips => strips.find(strip => strip.store === store) ?? null),
            distinctUntilChanged(),
            switchMap(strip => (strip === null ? of(0) : meterIn(strip))),
        );

    const previewSide$ = combineLatest([workspace$, viewport$, devicePixelRatio$]).pipe(
        map(([workspace, viewport, ratio]) => previewSideOf(workspace, viewport, ratio)),
        distinctUntilChanged(),
        shareReplay({ bufferSize: 1, refCount: true }),
    );
    const diagnostics$ = inputs$.pipe(
        mergeMap(({ input }) => (input.kind === 'diagnostic' ? of(input) : EMPTY)),
        scan(
            (all, { formula, message }) => new Map(all).set(formula, message),
            new Map<FormulaId, string | null>(),
        ),
        startWith(new Map<FormulaId, string | null>()),
        // Same: an editor switching formula drops the only subscriber for a moment.
        shareReplay({ bufferSize: 1, refCount: false }),
    );

    // Which stores hold any data, read as one sorted key so a ticking timer does not churn the graph.
    const held$: Observable<ReadonlySet<StoreId>> = combineLatest([
        tickets$,
        notes$,
        timers$,
        agendas$,
        habits$,
        clocks$,
        bookmarks$,
        waves$,
        paintings$,
        pens$,
        voices$,
        drums$,
        pedals$,
    ]).pipe(
        map(all => [...new Set(all.flatMap(stores => [...stores.keys()]))].sort().join('\n')),
        distinctUntilChanged(),
        map(key => new Set(key === '' ? [] : key.split('\n'))),
        shareReplay({ bufferSize: 1, refCount: true }),
    );

    const codeScripts$ = combineLatest([stores$, scripts$]).pipe(
        map(([stores, scripts]) => codeScriptsOf(stores, scripts)),
        distinctUntilChanged(sameCodeScripts),
        shareReplay({ bufferSize: 1, refCount: true }),
    );

    const state: Omit<AppState, StoreKey> = {
        codeScripts$,
        listening$,
        soloed$,
        mix$,
        meter$,
        zoom$: camera$.pipe(
            map(({ zoom }) => zoom),
            distinctUntilChanged(),
        ),
        source$: (formula: FormulaId) =>
            combineLatest([edits$, library$]).pipe(
                map(
                    ([edits, library]) =>
                        edits.get(formula) ?? { value: sourceOf(formula, library), from: null },
                ),
            ),
        theme$: (theme: ThemeName) =>
            palettes$.pipe(map(all => all.get(theme) ?? { value: themes[theme], from: null })),
        look$,
        aspect$,
        wires$,
        room$,
        previewSide$,
        appearance$,
        library$,
        blueprints$,
        inspect$: (id: string) => inspected$(id),
        report$,
        terminal$,
        console$,
        graph$: combineLatest([workspace$, held$, linked$]).pipe(
            map(([workspace, held, signals]) =>
                graphOf(workspace, inputsFor, declarationOf, held, signals),
            ),
            distinctUntilChanged(sameGraph),
        ),
        history$: heard$.pipe(
            map(({ history, heard }) =>
                entriesOf(history).map(entry => ({
                    ...entry,
                    spoken: linesOfStep(heard, entry.id),
                })),
            ),
        ),
        tasks$: workspace$.pipe(
            map(({ processes }) => processes),
            distinctUntilChanged(
                (a, b) =>
                    a.length === b.length &&
                    a.every((process, index) => process.id === b[index]?.id),
            ),
            map(processes =>
                listed(processes).flatMap(({ process, ordinal, focused }): Task[] => {
                    const program = declarationOf(process.program);

                    return [
                        {
                            id: process.id,
                            title: program.title,
                            icon: program.icon,
                            ordinal,
                            focused,
                        },
                    ];
                }),
            ),
        ),
        error$: (formula: FormulaId) =>
            diagnostics$.pipe(
                map(all => all.get(formula) ?? null),
                distinctUntilChanged(),
            ),
    };

    const notesIn = inStore(notes$, emptyNotes);
    const scriptIn = inStore(scripts$, emptyScript);
    const bookmarksIn = inStore(bookmarks$, defaultBookmarks);

    const documentIn: Readonly<
        Partial<Record<ProgramId, (store: StoreId) => Observable<unknown>>>
    > = {
        tickets: ticketsIn,
        note: notesIn,
        focus: timerIn,
        agenda: agendaIn,
        habits: habitsIn,
        clocks: clocksIn,
        bookmarks: bookmarksIn,
        signal: signalIn,
        paint: pictureIn,
        pen: penIn,
        scene: sceneIn,
        particles: particlesIn,
        flock: flockIn,
        mould: mouldIn,
        life: lifeIn,
        tracker: trackerIn,
        voice: voiceIn,
        drums: drumsIn,
        colourmap: pedalIn,
        kaleido: pedalIn,
        feedback: pedalIn,
        mix: pedalIn,
        blur: pedalIn,
        noise: pedalIn,
        shader: writtenIn,
        filter: pedalIn,
        echo: pedalIn,
        chorus: pedalIn,
        drive: pedalIn,
        crush: pedalIn,
        tremolo: pedalIn,
        pump: pedalIn,
        timeline: playbackIn,
    };

    const globalOf = (name: Global): Observable<unknown> => {
        switch (name) {
            case 'workspace':
                return workspace$;
            case 'appearance':
                return combineLatest({ look: look$, edits: looks$ });
            case 'formulas':
                return edits$;
            case 'themes':
                return palettes$;
            case 'library':
                return library$;
        }
    };

    const inspected$ = (id: string): Observable<unknown> => {
        const target = parseTarget(id);

        if (target === null) {
            return of(null);
        }

        if (target.kind === 'global') {
            return globalOf(target.name);
        }

        const select = documentIn[target.program];

        return select !== undefined
            ? select(target.store)
            : settings$.pipe(map(all => all.get(target.store) ?? null));
    };

    const sources = {
        focus$: timerIn,
        plan$: planIn,
        agenda$: agendaIn,
        tickets$: ticketsIn,
        now$: wallClock$,
    };

    return (
        store$: Observable<StoreId>,
        playback$: Observable<PlaybackBinding | null>,
        follows$: Observable<Bindings>,
        shown$: Observable<boolean> = of(true),
        named: Named = (_, source) => source,
    ): AppState => {
        // A source read on a clock of its own is shown on it, or its window would mark a moment nobody reads.
        const clock$ = combineLatest([
            playback$,
            store$.pipe(switchMap(store => linkIn(store, TIME))),
        ]).pipe(
            map(([binding, time]) => (time?.kind === 'playback' ? time : binding)),
            distinctUntilChanged((a, b) => a?.store === b?.store),
            shareReplay({ bufferSize: 1, refCount: true }),
        );
        const followed$ = (input: string) =>
            follows$.pipe(
                map(follows => followedBy(follows, input)),
                distinctUntilChanged((a, b) => a?.kind === b?.kind && a?.store === b?.store),
            );
        const narrowed = <T>(select: (store: StoreId) => Observable<T>): Observable<T> =>
            store$.pipe(switchMap(select));
        const clock = combineLatest([clock$, shown$]).pipe(
            switchMap(([binding, shown]) =>
                binding === null || !shown ? EMPTY : playbackIn(binding.store),
            ),
            shareReplay({ bufferSize: 1, refCount: true }),
        );

        const pace$ = clock$.pipe(
            switchMap(binding =>
                binding === null
                    ? of(STILL)
                    : clock.pipe(
                          map((now): Pace => ({ seconds: secondsOf(now), ticks: now.ticks })),
                      ),
            ),
            distinctUntilChanged((a, b) => a.seconds === b.seconds && a.ticks === b.ticks),
            shareReplay({ bufferSize: 1, refCount: true }),
        );

        return {
            ...state,
            reading$: named(
                'reading',
                followed$('source').pipe(
                    switchMap(
                        (binding): Observable<Reading> =>
                            (binding === null ? null : readingOf(binding, sources)) ??
                            of({ kind: 'none', title: 'Nothing followed' }),
                    ),
                    shareReplay({ bufferSize: 1, refCount: true }),
                ),
            ),
            playhead$: named(
                'playhead',
                clock$.pipe(
                    switchMap(binding =>
                        binding === null ? of(0) : clock.pipe(map(({ at }) => at)),
                    ),
                    distinctUntilChanged(),
                ),
            ),
            playing$: named(
                'playing',
                clock.pipe(
                    map(({ playing }) => playing),
                    distinctUntilChanged(),
                ),
            ),
            looping$: named(
                'looping',
                clock.pipe(
                    map(({ looping }) => looping),
                    distinctUntilChanged(),
                ),
            ),
            clock$: named('clock', clock),
            duration$: named(
                'duration',
                clock.pipe(
                    map(({ duration }) => duration),
                    distinctUntilChanged(),
                ),
            ),
            ticks$: named(
                'ticks',
                clock.pipe(
                    map(({ ticks }) => ticks),
                    distinctUntilChanged(),
                ),
            ),
            tickets$: named('tickets', narrowed(ticketsIn)),
            notes$: named('notes', narrowed(notesIn)),
            script$: named('script', narrowed(scriptIn)),
            focus$: named('focus', narrowed(timerIn)),
            plan$: named('plan', narrowed(planIn)),
            agenda$: named('agenda', narrowed(agendaIn)),
            habits$: named('habits', narrowed(habitsIn)),
            clocks$: named('clocks', narrowed(clocksIn)),
            bookmarks$: named('bookmarks', narrowed(bookmarksIn)),
            signal$: named('signal', narrowed(signalIn)),
            wave$: named('wave', store$.pipe(switchMap(store => waveIn(store, pace$)))),
            linkedDriver$: param =>
                named(
                    `linkedDriver(${param})`,
                    store$.pipe(switchMap(store => driverIn(store, param, pace$))),
                ),
            picture$: named('picture', narrowed(pictureIn)),
            drawing$: named('drawing', store$.pipe(switchMap(store => drawingIn(store, pace$)))),
            sounding$: named('sounding', store$.pipe(switchMap(store => soundingIn(store, pace$)))),
            kit$: named('kit', store$.pipe(switchMap(store => kitIn(store, pace$)))),
            pedal$: named('pedal', narrowed(writtenIn)),
            scene$: named('scene', narrowed(sceneIn)),
            particles$: named('particles', narrowed(particlesIn)),
            flock$: named('flock', narrowed(flockIn)),
            mould$: named('mould', narrowed(mouldIn)),
            life$: named('life', narrowed(lifeIn)),
            tracker$: named('tracker', narrowed(trackerIn)),
            gate$: named('gate', narrowed(gateIn)),
            conversion$: named(
                'conversion',
                store$.pipe(switchMap(store => conversionIn(store, pace$))),
            ),
            recorded$: named('recorded', store$.pipe(switchMap(recordedIn))),
            scriptLevel$: named(
                'scriptLevel',
                store$.pipe(switchMap(store => scriptLevelIn(store, pace$))),
            ),
            bits$: named(
                'bits',
                combineLatest([store$, pace$]).pipe(
                    switchMap(([store, { ticks, seconds }]) =>
                        tableOf(ticks, seconds).pipe(
                            map(table => table.get(store) ?? new Uint8Array(ticks)),
                        ),
                    ),
                    distinctUntilChanged(),
                ),
            ),
            box$: named(
                'box',
                combineLatest([store$, pace$]).pipe(
                    switchMap(([store, { ticks, seconds }]) =>
                        combineLatest([
                            boxes$.pipe(
                                map(all => all.get(store) ?? EMPTY_BOX),
                                distinctUntilChanged(),
                            ),
                            circuit$,
                            tableOf(ticks, seconds),
                        ]).pipe(map(([box, gates, table]) => boxReading(box, gates, table, ticks))),
                    ),
                ),
            ),
            image$: named('image', store$.pipe(switchMap(store => imageIn(store, pace$)))),
            linkedName$: param =>
                named(
                    `linkedName(${param})`,
                    store$.pipe(
                        switchMap(store => linkIn(store, param)),
                        switchMap(binding =>
                            binding === null
                                ? of(null)
                                : stores$.pipe(
                                      map(
                                          stores =>
                                              stores.find(({ id }) => id === binding.store)?.name ??
                                              binding.store,
                                      ),
                                  ),
                        ),
                        distinctUntilChanged(),
                    ),
                ),
            pinned$: pins =>
                pins.length === 0
                    ? of([])
                    : combineLatest([workspace$, surfaces$]).pipe(
                          map(([workspace, surfaces]) =>
                              pinRowsOf(pins, workspace.processes, surfaces, id =>
                                  storeNameIn(workspace.stores, id),
                              ),
                          ),
                          distinctUntilChanged(samePinRows),
                      ),
            chains$: named(
                'chains',
                combineLatest([store$, linked$, stores$]).pipe(
                    map(([store, linked, stores]) =>
                        chainsOf(
                            linked,
                            store,
                            id =>
                                stores.find(entry => entry.id === id)?.name ??
                                (isProgramId(id) ? MAIN : id),
                        ),
                    ),
                    distinctUntilChanged(sameChains),
                ),
            ),
            linkedPicture$: param =>
                named(
                    `linkedPicture(${param})`,
                    store$.pipe(switchMap(store => sheetIn(store, param, pace$))),
                ),
            followedImage$: input =>
                named(
                    `followedImage(${input})`,
                    followed$(input).pipe(
                        switchMap(binding =>
                            binding !== null && isImageKind(binding.kind)
                                ? imageIn(binding.store, pace$)
                                : of(NONE),
                        ),
                    ),
                ),
            followedLevel$: input =>
                named(
                    `followedLevel(${input})`,
                    followed$(input).pipe(
                        switchMap(binding =>
                            binding === null
                                ? of(null)
                                : combineLatest([
                                      stores$.pipe(
                                          map(
                                              stores =>
                                                  stores.find(({ id }) => id === binding.store)
                                                      ?.name ?? MAIN,
                                          ),
                                          distinctUntilChanged(),
                                      ),
                                      boundIn(binding, pace$, NONE_SEEN),
                                  ]).pipe(
                                      map(([name, driver]) =>
                                          driver === null
                                              ? null
                                              : {
                                                    id: binding.store,
                                                    name,
                                                    colour: colourOf(binding.store),
                                                    driver,
                                                },
                                      ),
                                  ),
                        ),
                    ),
                ),
        };
    };
};

export type Scoped = ReturnType<typeof scopedOf>;
