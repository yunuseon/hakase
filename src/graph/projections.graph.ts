import type { Observable } from 'rxjs';
import { distinctUntilChanged, map, shareReplay } from 'rxjs/operators';
import type { Appearance } from '../appearance.ts';
import { appearances, type AppearanceName } from '../appearances.ts';
import { linkedOf, loopsOf, sameLinked, workspaceOf, type History } from '../documents.ts';
import type { ProcessId, Written } from '../protocol.ts';
import { sameStructure, type Workspace } from '../workspace.ts';

const sameIds = (a: readonly ProcessId[], b: readonly ProcessId[]): boolean =>
    a.length === b.length && a.every((id, index) => id === b[index]);

export const projectionsOf = (history$: Observable<History>) => {
    const documents$ = history$.pipe(
        map(({ present }) => present),
        distinctUntilChanged(),
    );

    // One stream for both parts, or a launch, which changes both, would reach a reader twice.
    const workspace$: Observable<Workspace> = documents$.pipe(
        distinctUntilChanged((a, b) => a.workspace === b.workspace && a.registry === b.registry),
        map(workspaceOf),
    );
    const stores$ = workspace$.pipe(
        map(({ stores }) => stores),
        distinctUntilChanged(),
    );
    const structure$ = workspace$.pipe(
        distinctUntilChanged(sameStructure),
        shareReplay({ bufferSize: 1, refCount: true }),
    );
    const index$ = workspace$.pipe(
        map(
            ({ processes }) =>
                new Map(
                    processes.map((process, index) => [
                        process.id,
                        { process, index, last: processes.length - 1 },
                    ]),
                ),
        ),
        shareReplay({ bufferSize: 1, refCount: true }),
    );
    const camera$ = workspace$.pipe(
        map(({ camera }) => camera),
        distinctUntilChanged(),
    );
    const ids$ = workspace$.pipe(
        map(({ processes }) => processes.map(({ id }) => id)),
        distinctUntilChanged(sameIds),
    );

    const settings$ = documents$.pipe(
        map(({ settings }) => settings),
        distinctUntilChanged(),
    );
    const tickets$ = documents$.pipe(
        map(({ tickets }) => tickets),
        distinctUntilChanged(),
    );
    const notes$ = documents$.pipe(
        map(({ notes }) => notes),
        distinctUntilChanged(),
    );
    const agendas$ = documents$.pipe(
        map(({ agendas }) => agendas),
        distinctUntilChanged(),
    );
    const habits$ = documents$.pipe(
        map(({ habits }) => habits),
        distinctUntilChanged(),
    );
    const terminals$ = documents$.pipe(
        map(({ terminals }) => terminals),
        distinctUntilChanged(),
    );
    const scripts$ = documents$.pipe(
        map(({ scripts }) => scripts),
        distinctUntilChanged(),
    );
    const clocks$ = documents$.pipe(
        map(({ clocks }) => clocks),
        distinctUntilChanged(),
    );
    const waves$ = documents$.pipe(
        map(({ signals }) => signals),
        distinctUntilChanged(),
    );
    const bookmarks$ = documents$.pipe(
        map(({ bookmarks }) => bookmarks),
        distinctUntilChanged(),
    );
    const paintings$ = documents$.pipe(
        map(({ paintings }) => paintings),
        distinctUntilChanged(),
    );
    const pens$ = documents$.pipe(
        map(({ pens }) => pens),
        distinctUntilChanged(),
    );
    const particles$ = documents$.pipe(
        map(({ particles }) => particles),
        distinctUntilChanged(),
    );
    const flocks$ = documents$.pipe(
        map(({ flocks }) => flocks),
        distinctUntilChanged(),
    );
    const moulds$ = documents$.pipe(
        map(({ moulds }) => moulds),
        distinctUntilChanged(),
    );
    const lives$ = documents$.pipe(
        map(({ lives }) => lives),
        distinctUntilChanged(),
    );
    const trackers$ = documents$.pipe(
        map(({ trackers }) => trackers),
        distinctUntilChanged(),
    );
    const scenes$ = documents$.pipe(
        map(({ scenes }) => scenes),
        distinctUntilChanged(),
    );
    const voices$ = documents$.pipe(
        map(({ voices }) => voices),
        distinctUntilChanged(),
    );
    const pedals$ = documents$.pipe(
        map(({ pedals }) => pedals),
        distinctUntilChanged(),
    );
    const converters$ = documents$.pipe(
        map(({ converters }) => converters),
        distinctUntilChanged(),
    );
    const gates$ = documents$.pipe(
        map(({ gates }) => gates),
        distinctUntilChanged(),
    );
    const boxes$ = documents$.pipe(
        map(({ boxes }) => boxes),
        distinctUntilChanged(),
    );
    const drums$ = documents$.pipe(
        map(({ drums }) => drums),
        distinctUntilChanged(),
    );
    const linking$ = documents$.pipe(
        distinctUntilChanged(
            (a, b) =>
                a.signals === b.signals &&
                a.pens === b.pens &&
                a.scenes === b.scenes &&
                a.particles === b.particles &&
                a.flocks === b.flocks &&
                a.moulds === b.moulds &&
                a.lives === b.lives &&
                a.trackers === b.trackers &&
                a.voices === b.voices &&
                a.drums === b.drums &&
                a.pedals === b.pedals &&
                a.gates === b.gates &&
                a.converters === b.converters &&
                a.boxes === b.boxes &&
                a.focusLinks === b.focusLinks &&
                a.sketchLinks === b.sketchLinks,
        ),
        shareReplay({ bufferSize: 1, refCount: true }),
    );
    // One record, not three streams: a reader that combined them would fire once per stream on every link.
    const links$ = linking$.pipe(
        map(documents => ({
            linked: linkedOf(documents),
            loops: loopsOf(documents),
            boxes: documents.boxes,
            names: new Map([...documents.gates].map(([id, gate]) => [id, gate.name])),
        })),
        // A knob turned on a pedal is a new pedal but the same wiring; every reader of the links only reads sources.
        distinctUntilChanged(
            (a, b) =>
                sameLinked(a.linked, b.linked) &&
                sameLinked(a.loops, b.loops) &&
                a.boxes === b.boxes &&
                a.names.size === b.names.size &&
                [...a.names].every(([id, name]) => b.names.get(id) === name),
        ),
        shareReplay({ bufferSize: 1, refCount: true }),
    );
    const linked$ = links$.pipe(map(({ linked }) => linked));
    const focusLinks$ = documents$.pipe(
        map(({ focusLinks }) => focusLinks),
        distinctUntilChanged(),
    );
    const sketchLinks$ = documents$.pipe(
        map(({ sketchLinks }) => sketchLinks),
        distinctUntilChanged(),
    );
    const library$ = documents$.pipe(
        map(({ library }) => library),
        distinctUntilChanged(),
    );
    const blueprints$ = documents$.pipe(
        map(({ blueprints }) => blueprints),
        distinctUntilChanged(),
    );

    const edits$ = documents$.pipe(
        map(({ formulas }) => formulas),
        distinctUntilChanged(),
    );
    const palettes$ = documents$.pipe(
        map(({ themes: all }) => all),
        distinctUntilChanged(),
    );
    const look$ = documents$.pipe(
        map(({ look }) => look),
        distinctUntilChanged(),
    );
    const aspect$ = documents$.pipe(
        map(({ aspect }) => aspect),
        distinctUntilChanged(),
    );
    const wires$ = documents$.pipe(
        map(({ wires }) => wires),
        distinctUntilChanged(),
    );
    const room$ = documents$.pipe(
        map(({ room }) => room),
        distinctUntilChanged(),
    );
    const looks$ = documents$.pipe(
        map(({ looks }) => looks),
        distinctUntilChanged(),
    );
    const appearance$ = (name: AppearanceName): Observable<Written<Appearance>> =>
        looks$.pipe(map(all => all.get(name) ?? { value: appearances[name], from: null }));

    return {
        history$,
        documents$,
        workspace$,
        stores$,
        structure$,
        index$,
        camera$,
        ids$,
        settings$,
        tickets$,
        notes$,
        agendas$,
        habits$,
        terminals$,
        scripts$,
        clocks$,
        waves$,
        bookmarks$,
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
        links$,
        linked$,
        focusLinks$,
        sketchLinks$,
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
    };
};

export type Projections = ReturnType<typeof projectionsOf>;
