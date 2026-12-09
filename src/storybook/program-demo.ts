import { cellsOf, type Lane } from '../model/tracker.ts';
import { emptyScript } from '../model/script.ts';
import { emptyLog, recordTurn, reportOf } from '../diagnostics.ts';
import { GATE_DEFAULTS } from '../gates.ts';
import { CONVERTER_DEFAULTS, timingCurve } from '../converters.ts';
import { reduceAgenda, emptyAgenda } from '../model/agenda.ts';

const DEMO_STREAMS = ['inputs', 'actions', 'documents', 'workspace', 'clocks', 'scenes', 'timers'];
const DEMO_REPORT = reportOf(
    Array.from({ length: 40 }, (_, index) => ({
        at: index * 70,
        pulses: [
            {
                stream: 'clocks',
                at: index * 70,
                digest: `Map(1){"timeline": {at: ${(index / 40).toFixed(3)}}}`,
            },
            ...(index % 9 === 0
                ? [
                      {
                          stream: 'inputs',
                          at: index * 70,
                          digest: 'scene{command: set{field: "sun"}}',
                      },
                      { stream: 'documents', at: index * 70, digest: '{workspace: {…}}' },
                      { stream: 'scenes', at: index * 70, digest: 'Map(1)' },
                      ...(index === 27
                          ? [{ stream: 'scenes', at: index * 70, digest: 'Map(1)' }]
                          : []),
                  ]
                : []),
        ],
    })).reduce(recordTurn, emptyLog),
    DEMO_STREAMS,
    2800,
);

const DEMO_DAY = '2026-01-01';
const DEMO_AGENDA = [
    { kind: 'add', id: 'block-1', day: DEMO_DAY, start: 9 * 60, end: 11 * 60 },
    { kind: 'add', id: 'block-2', day: DEMO_DAY, start: 14 * 60, end: 17 * 60 },
] satisfies Parameters<typeof reduceAgenda>[1][];
const demoAgenda = DEMO_AGENDA.reduce(reduceAgenda, emptyAgenda);
import { defaultPedal } from '../pedals.ts';
import { NONE, type Image } from '../image.ts';
import { asSketch } from '../settings.ts';
import { emptyLibrary } from '../library.ts';
import { UNDRIVEN } from '../model/sketch/params.ts';
import { animationFrames, defer, EMPTY, from, fromEvent, merge, of, type Observable } from 'rxjs';
import {
    distinctUntilChanged,
    finalize,
    ignoreElements,
    map,
    mergeMap,
    pairwise,
    scan,
    share,
    shareReplay,
    startWith,
    switchMap,
    takeUntil,
    tap,
} from 'rxjs/operators';
import { appearances } from '../appearances.ts';
import { themes } from '../model/sketch/themes/registry.ts';
import { sourceOf } from '../library.ts';
import { drawingOf } from '../model/pen.ts';
import { defaultVoice, soundingOf } from '../model/voice.ts';
import { defaultDrums, kitOf } from '../model/drums.ts';
import { waveOf } from '../shared/signal.ts';
import type { TerminalView } from '../components/terminal/terminal.ts';
import type { AppState, Program, Self } from '../program.ts';
import type { AppInput } from '../protocol.ts';
import type { Settings } from '../settings.ts';
import { reduceSandbox, sandboxSeed, type Sandbox, type SandboxInput } from './sandbox.ts';
import { recorded, type Demo } from './story.ts';

const beatOf = (step: number) => (step % 4 === 0 ? 'kick' : step % 4 === 2 ? 'snare' : 'hat');

const DEMO_LANES: readonly Lane[] = [
    {
        kind: 'notes',
        notes: [57, 60, 64, 67, 69, 67, 64, 60].map((pitch, index) => ({
            from: index / 8,
            to: (index + 1) / 8,
            pitch,
            velocity: index % 2 === 0 ? 1 : 0.6,
        })),
    },
    {
        kind: 'notes',
        notes: [45, 41, 48, 43].map((pitch, index) => ({
            from: index / 4,
            to: (index + 1) / 4,
            pitch,
            velocity: 1,
        })),
    },
    {
        kind: 'hits',
        hits: Array.from({ length: 16 }, (_, step) => ({
            from: step / 16,
            drum: beatOf(step),
            velocity: step % 4 === 0 ? 1 : 0.6,
        })),
    },
];

export const programDemo = (
    program: Program,
    settings: Settings | undefined,
    empty = false,
): Demo => {
    const launching = program.launch();
    const host = document.createElement('div');
    host.style.display = 'grid';
    host.style.blockSize = '100%';
    const lifetime = new AbortController();
    const end$ = fromEvent(lifetime.signal, 'abort');
    const seed = sandboxSeed(settings, empty);
    const state$: Observable<Sandbox> = merge(
        defer(() => inputs$),
        defer(() => state$).pipe(
            map(state => (state.clock.playing && !state.clock.held) || state.focus.running),
            distinctUntilChanged(),
            switchMap(running =>
                running
                    ? animationFrames().pipe(
                          pairwise(),
                          map(([a, b]): SandboxInput => ({
                              kind: 'advance',
                              ms: b.timestamp - a.timestamp,
                          })),
                      )
                    : EMPTY,
            ),
        ),
    ).pipe(
        scan(reduceSandbox, seed),
        startWith(seed),
        takeUntil(end$),
        shareReplay({ bufferSize: 1, refCount: true }),
    );
    const select = <T>(read: (state: Sandbox) => T): Observable<T> =>
        state$.pipe(map(read), distinctUntilChanged());
    const clock$ = select(state => state.clock);
    const app: AppState = {
        listening$: of(false),
        soloed$: of(new Set<string>()),
        mix$: of([
            {
                store: 'voice',
                program: 'voice',
                name: 'Lead',
                colour: '#c8553d',
                volume: 0.6,
                muted: false,
                chain: null,
            },
            {
                store: 'drums',
                program: 'drums',
                name: 'Kit',
                colour: '#4a7c74',
                volume: 0.8,
                muted: true,
                chain: 'volume ← Swell',
            },
        ]),
        meter$: store =>
            clock$.pipe(
                map(clock =>
                    store === 'drums' ? 0 : 0.35 + 0.3 * Math.sin(clock.at * Math.PI * 2),
                ),
            ),
        reading$: select(state => ({
            kind: 'count',
            title: 'Component catalogue',
            done: state.tickets.statuses
                .filter(status => status.stage === 'done')
                .flatMap(status => status.tickets).length,
            total: 3,
        })),
        plan$: of(null),
        playhead$: clock$.pipe(map(clock => clock.at)),
        playing$: clock$.pipe(map(clock => clock.playing)),
        looping$: clock$.pipe(map(clock => clock.looping)),
        duration$: clock$.pipe(map(clock => clock.duration)),
        ticks$: clock$.pipe(map(clock => clock.ticks)),
        clock$,
        zoom$: of(1),
        source$: id =>
            select(state => ({
                value: state.sources.get(id) ?? sourceOf(id, state.library),
                from: 'storybook-preview',
            })),
        theme$: name =>
            select(state => ({ value: state.themes.get(name) ?? themes[name], from: null })),
        error$: () => of(null),
        look$: select(state => state.look),
        aspect$: select(state => state.aspect),
        wires$: select(state => state.wires),
        room$: select(state => state.room),
        previewSide$: of(512),
        library$: select(state => state.library),
        blueprints$: of({ items: [] }),
        tasks$: of(
            empty
                ? []
                : [
                      {
                          id: 'preview-note',
                          title: 'note',
                          icon: 'M5 4h14v16H5z',
                          ordinal: 1,
                          focused: true,
                      },
                      {
                          id: 'preview-tickets',
                          title: 'tickets',
                          icon: 'M4 6h16v12H4z',
                          ordinal: 1,
                          focused: false,
                      },
                  ],
        ),
        tickets$: select(state => state.tickets),
        notes$: select(state => state.notes),
        scriptLevel$: of({ driver: null, error: null }),
        recorded$: of(null),
        script$: of({
            ...emptyScript,
            text: '# Set up a groove, then tune its filter\nplace groovebox\nwait 1\ncd "filter 1"\nset cutoff 0.3',
            mode: 'commands',
        }),
        focus$: select(state => state.focus),
        agenda$: select(state => state.agenda),
        habits$: select(state => state.habits),
        clocks$: select(state => state.clocks),
        bookmarks$: select(state => state.bookmarks),
        signal$: select(state => state.signal),
        wave$: select(state => waveOf(new Map([['example', state.signal]]), 'example')),
        picture$: select(state => state.picture),
        drawing$: select(state => drawingOf(state.pen, new Map())),
        sounding$: of(soundingOf(defaultVoice, new Map())),
        kit$: of(kitOf(defaultDrums, new Map())),
        linkedPicture$: () => of(null),
        linkedDriver$: () => of(null),
        followedImage$: () => of(NONE),
        pedal$: of(defaultPedal('mix')),
        scene$: select(state => state.scene),
        particles$: select(state => state.particles),
        flock$: select(state => state.flock),
        mould$: select(state => state.mould),
        life$: select(state => state.life),
        tracker$: select(state => state.tracker),
        image$:
            program.id === 'tracker'
                ? select(state => state.tracker).pipe(
                      map((tracker): Image => ({
                          kind: 'tracker',
                          store: 'storybook-tracker',
                          rows: tracker.rows,
                          repeat: tracker.repeat,
                          theme: themes[tracker.theme],
                          cells: cellsOf(DEMO_LANES, tracker.rows),
                      })),
                  )
                : program.id === 'life'
                  ? select(state => state.life).pipe(
                        map((life): Image => ({
                            kind: 'life',
                            store: 'storybook-life',
                            life,
                            theme: themes[life.theme],
                            drivers: {
                                drop: null,
                                density: null,
                                feed: null,
                                threshold: null,
                                starve: null,
                                splash: null,
                                glow: null,
                                trail: null,
                            },
                            input: NONE,
                        })),
                    )
                  : program.id === 'mould'
                    ? select(state => state.mould).pipe(
                          map((mould): Image => ({
                              kind: 'mould',
                              store: 'storybook-mould',
                              mould,
                              theme: themes[mould.theme],
                              drivers: {
                                  angle: null,
                                  reach: null,
                                  turn: null,
                                  speed: null,
                                  deposit: null,
                                  decay: null,
                                  spread: null,
                                  wander: null,
                                  pull: null,
                                  exposure: null,
                              },
                              input: NONE,
                          })),
                      )
                    : program.id === 'flock'
                      ? select(state => state.flock).pipe(
                            map((flock): Image => ({
                                kind: 'flock',
                                store: 'storybook-flock',
                                flock,
                                theme: themes[flock.theme],
                                drivers: {
                                    separation: null,
                                    alignment: null,
                                    cohesion: null,
                                    speed: null,
                                    pull: null,
                                    turn: null,
                                    wander: null,
                                    radius: null,
                                    size: null,
                                    opacity: null,
                                    streak: null,
                                },
                                input: NONE,
                            })),
                        )
                      : program.id === 'particles'
                        ? select(state => state.particles).pipe(
                              map((particles): Image => ({
                                  kind: 'particles',
                                  store: 'storybook-particles',
                                  particles,
                                  theme: themes[particles.theme],
                                  drivers: {
                                      force: null,
                                      life: null,
                                      size: null,
                                      fall: null,
                                      scale: null,
                                      turns: null,
                                      spread: null,
                                      spray: null,
                                      shake: null,
                                      opacity: null,
                                      streak: null,
                                      m: null,
                                      n: null,
                                      burst: null,
                                  },
                                  input: NONE,
                              })),
                          )
                        : program.id === 'scene'
                          ? select(state => state.scene).pipe(
                                map((scene): Image => ({
                                    kind: 'traced',
                                    store: 'storybook-scene',
                                    scene,
                                    theme: themes[scene.theme],
                                    drivers: { k1: null, k2: null, k3: null, k4: null },
                                })),
                            )
                          : select(state => state.settings).pipe(
                                map((stored): Image => {
                                    if (stored?.kind !== 'sketch') {
                                        return NONE;
                                    }

                                    const sketch = asSketch(stored);

                                    return {
                                        kind: 'points',
                                        store: 'storybook-preview',
                                        source: sourceOf(sketch.formula, emptyLibrary),
                                        panel: sketch.panel,
                                        theme: themes[sketch.theme],
                                        orbit: sketch.orbit,
                                        drivers: UNDRIVEN,
                                        sheet: null,
                                    };
                                }),
                            ),
        gate$: of(GATE_DEFAULTS.switch),
        bits$: of(new Uint8Array(16)),
        conversion$: of({
            converter: CONVERTER_DEFAULTS['schedule-level'],
            driver: timingCurve(demoAgenda, DEMO_DAY, CONVERTER_DEFAULTS['schedule-level'].choice),
            items: [],
            hand: false,
        }),
        box$: of({ name: 'component', ticks: 16, inputs: [], outputs: [] }),
        linkedName$: () => of(null),
        codeScripts$: of([]),
        chains$: of(new Map<string, string>()),
        pinned$: () => of([]),
        followedLevel$: input =>
            empty || input !== 'a'
                ? of(null)
                : select(state => ({
                      id: 'example',
                      name: 'Sine',
                      colour: 'var(--accent)',
                      driver: waveOf(new Map([['example', state.signal]]), 'example'),
                  })),
        inspect$: () => select(state => state.tickets),
        report$: of(empty ? reportOf(emptyLog, DEMO_STREAMS, 0) : DEMO_REPORT),
        console$: () => EMPTY,
        terminal$: () =>
            of({
                open: true,
                log: [
                    { kind: 'in', text: 'show' },
                    { kind: 'out', text: 'sketch 1 · Ripple' },
                    { kind: 'out', text: '  baseSize   5   1 to 20 · dot size' },
                ],
                draft: { text: '', version: 0 },
                prompt: 'sketch 1',
            } satisfies TerminalView),
        history$: of(
            empty
                ? []
                : [
                      {
                          id: 1,
                          label: 'Opened signal',
                          offset: -1,
                          taken: false,
                          takesBack: false,
                          spoken: ['open signal'],
                      },
                      {
                          id: 2,
                          label: 'Edited signal Main',
                          offset: 0,
                          taken: false,
                          takesBack: false,
                          spoken: ['set "signal 1".depth 0.2', 'set "signal 1".rate 4'],
                      },
                      {
                          id: 3,
                          label: 'Moved a window',
                          offset: 1,
                          taken: false,
                          takesBack: false,
                          spoken: [],
                      },
                  ],
        ),
        graph$: of({
            stores: empty
                ? []
                : [
                      {
                          id: 'preview-tickets',
                          target: 'preview-tickets',
                          global: false,
                          program: 'tickets',
                          kind: 'tickets',
                          title: 'Tickets',
                          name: 'Example',
                          colour: 'var(--accent)',
                          type: 'tasks',
                          ports: [],
                      },
                  ],
            windows: empty
                ? []
                : [
                      {
                          id: 'preview-window',
                          program: 'tickets',
                          label: 'Tickets',
                          icon: 'M4 6h16v12H4z',
                          type: 'tasks',
                          own: 'preview-tickets',
                          ports: [],
                      },
                  ],
        }),
        appearance$: name =>
            select(state => ({
                value: state.appearances.get(name) ?? appearances[name],
                from: null,
            })),
    };
    const self: Self = {
        id: 'storybook-preview',
        slot$: of({
            frame: { x: 0, y: 0, z: 1, width: program.size.width, height: program.size.height },
            focused: true,
            folded: false,
            wired: 0,
            far: false,
        }),
        store$: of('storybook-preview'),
        clock$: of(null),
        settings$: select(state => state.settings),
        told$: EMPTY,
        states$: of(null),
    };
    const inputs$: Observable<AppInput> = from(launching).pipe(
        tap(view => {
            host.append(view.element);
        }),
        switchMap(view => view.run$(app, self)),
        mergeMap(input => (input.kind === 'surface' ? [] : [input])),
        takeUntil(end$),
        share(),
    );
    return {
        element: host,
        run$: state$.pipe(
            ignoreElements(),
            finalize(() => {
                lifetime.abort();
            }),
        ),
        events$: inputs$.pipe(map(input => recorded(input.kind, input))),
    };
};
