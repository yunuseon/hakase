import { combineLatest, type Observable } from 'rxjs';
import { distinctUntilChanged, map, shareReplay } from 'rxjs/operators';
import { valuesOf } from '../protocol.ts';
import { persistState$, type Snapshot } from '../state-store.ts';
import type { Projections } from './projections.graph.ts';
import type { Ports } from '../ports.ts';
import type { Timekeeping } from './timekeeping.graph.ts';

type Saved = Pick<
    Projections,
    | 'history$'
    | 'workspace$'
    | 'look$'
    | 'aspect$'
    | 'wires$'
    | 'room$'
    | 'looks$'
    | 'edits$'
    | 'palettes$'
    | 'settings$'
    | 'tickets$'
    | 'notes$'
    | 'agendas$'
    | 'habits$'
    | 'terminals$'
    | 'scripts$'
    | 'clocks$'
    | 'bookmarks$'
    | 'waves$'
    | 'paintings$'
    | 'pens$'
    | 'scenes$'
    | 'particles$'
    | 'flocks$'
    | 'moulds$'
    | 'lives$'
    | 'trackers$'
    | 'voices$'
    | 'drums$'
    | 'pedals$'
    | 'gates$'
    | 'converters$'
    | 'boxes$'
    | 'focusLinks$'
    | 'sketchLinks$'
    | 'library$'
    | 'blueprints$'
> &
    Pick<Timekeeping, 'timersRested$' | 'playbacksRested$'>;

export const snapshotOf = ({
    history$,
    workspace$,
    look$,
    aspect$,
    wires$,
    room$,
    looks$,
    edits$,
    palettes$,
    settings$,
    tickets$,
    notes$,
    agendas$,
    habits$,
    terminals$,
    scripts$,
    clocks$,
    bookmarks$,
    waves$,
    paintings$,
    pens$,
    scenes$,
    particles$,
    flocks$,
    moulds$,
    lives$,
    trackers$,
    voices$,
    drums$,
    pedals$,
    gates$,
    converters$,
    boxes$,
    focusLinks$,
    sketchLinks$,
    library$,
    blueprints$,
    timersRested$,
    playbacksRested$,
}: Saved) =>
    combineLatest({
        workspace: workspace$,
        look: look$,
        aspect: aspect$,
        wires: wires$,
        room: room$,
        looks: looks$.pipe(map(valuesOf)),
        formulas: edits$.pipe(map(valuesOf)),
        themes: palettes$.pipe(map(valuesOf)),
        settings: settings$,
        tickets: tickets$,
        notes: notes$,
        focus: timersRested$,
        playback: playbacksRested$,
        agenda: agendas$,
        habits: habits$,
        terminals: terminals$,
        scripts: scripts$,
        clocks: clocks$,
        bookmarks: bookmarks$,
        signals: waves$,
        paint: paintings$,
        pens: pens$,
        scenes: scenes$,
        particles: particles$,
        flocks: flocks$,
        moulds: moulds$,
        lives: lives$,
        trackers: trackers$,
        voices: voices$,
        drums: drums$,
        pedals: pedals$,
        gates: gates$,
        converters: converters$,
        boxes: boxes$,
        focusLinks: focusLinks$,
        sketchLinks: sketchLinks$,
        library: library$,
        blueprints: blueprints$,
        seq: history$.pipe(
            map(({ seq }) => seq),
            distinctUntilChanged(),
        ),
    }).pipe(shareReplay({ bufferSize: 1, refCount: true }));

export const persisted$ = (snapshot$: Observable<Snapshot>, { storage }: Pick<Ports, 'storage'>) =>
    persistState$(snapshot$, storage);
