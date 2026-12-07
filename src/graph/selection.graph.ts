import { merge, type Observable } from 'rxjs';
import {
    filter,
    map,
    mergeMap,
    scan,
    share,
    shareReplay,
    startWith,
    withLatestFrom,
} from 'rxjs/operators';
import { blueprintOf, type Blueprint } from '../blueprints.ts';
import { scriptOf } from '../copy-script.ts';
import { linkedOf } from '../documents.ts';
import type { Section } from '../shared/properties.ts';
import { worldRectangle } from '../components/section-drawing/section-drawing.ts';
import { besideOf, freeView, idle, reducePlacing, type PlacingAction } from '../placing.ts';
import type { ProcessSignal } from '../process.ts';
import type { AppSignal } from '../protocol.ts';
import type { ProcessId } from '../protocol.ts';
import { selectedIn } from '../selection.ts';
import { centreOf } from '../shared/camera.ts';
import { blueprintIn } from '../starters.ts';
import type { Chrome } from './chrome.graph.ts';
import type { Intents } from './intents.graph.ts';
import type { Projections } from './projections.graph.ts';
import type { Timekeeping } from './timekeeping.graph.ts';

type Reads = Pick<Chrome, 'canvas' | 'placement' | 'gallery' | 'framing$'> &
    Pick<Intents, 'drawing$' | 'selectionCommands$' | 'toolRequests$' | 'picked$'> &
    Pick<Projections, 'workspace$' | 'documents$'> &
    Pick<Timekeeping, 'playbacks$'> & {
        readonly signals$: Observable<ProcessSignal>;
        readonly inputs$: Observable<AppSignal>;
        readonly surfaces$: Observable<ReadonlyMap<ProcessId, readonly Section[]>>;
        readonly terminalPlaces$: Observable<{
            readonly blueprint: string;
            readonly onto: ProcessId | null;
        }>;
    };

const noSelection: readonly ProcessId[] = [];

export const selectionOf = ({
    canvas,
    placement,
    gallery,
    framing$,
    drawing$,
    selectionCommands$,
    toolRequests$,
    picked$,
    workspace$,
    documents$,
    playbacks$,
    signals$,
    inputs$,
    terminalPlaces$,
    surfaces$,
}: Reads) => {
    const selectedIds$ = merge(
        drawing$.pipe(
            mergeMap(drawing =>
                drawing.mode === 'done' && drawing.tool === 'select' ? [drawing] : [],
            ),
            withLatestFrom(workspace$),
            map(([drawing, workspace]) => ({
                kind: 'replace' as const,
                ids: selectedIn(workspace, worldRectangle(drawing.rect, workspace.camera)),
            })),
        ),
        merge(canvas.escapes$, selectionCommands$.pipe(filter(c => c === 'clear'))).pipe(
            map(() => ({ kind: 'replace' as const, ids: noSelection })),
        ),
        signals$.pipe(
            mergeMap(signal =>
                signal.to === 'toggle-selection'
                    ? [{ kind: 'toggle' as const, id: signal.id }]
                    : [],
            ),
        ),
    ).pipe(
        scan((ids: readonly ProcessId[], action) => {
            if (action.kind === 'replace') return action.ids;
            return ids.includes(action.id)
                ? ids.filter(id => id !== action.id)
                : [...ids, action.id];
        }, noSelection),
        startWith(noSelection),
        shareReplay({ bufferSize: 1, refCount: true }),
    );

    const captures$ = selectionCommands$.pipe(
        filter(command => command === 'copy' || command === 'save'),
        withLatestFrom(selectedIds$, documents$, playbacks$),
        map(([command, ids, documents, clocks]) => ({
            command,
            blueprint: blueprintOf(documents, clocks, ids, `Selection (${ids.length} programs)`),
        })),
        share(),
    );
    const scripts$ = selectionCommands$.pipe(
        filter(command => command === 'commands'),
        withLatestFrom(selectedIds$, workspace$, documents$, surfaces$),
        mergeMap(([, ids, workspace, documents, surfaces]) =>
            ids.length === 0
                ? []
                : [
                      scriptOf(
                          { workspace, surfaces, linked: linkedOf(documents) },
                          ids,
                          `Selection (${String(ids.length)} programs)`,
                      ),
                  ],
        ),
    );
    const clipboard$ = captures$.pipe(
        filter(capture => capture.command === 'copy'),
        mergeMap(({ blueprint }): Blueprint[] =>
            blueprint === null ? [] : [{ ...blueprint, id: 'clipboard' }],
        ),
        startWith(null),
        shareReplay({ bufferSize: 1, refCount: true }),
    );

    const placing$ = merge(
        inputs$.pipe(
            mergeMap(({ input }) => (input.kind === 'place-blueprint' ? [input.id] : [])),
            withLatestFrom(framing$),
            map(([blueprint, viewport]): PlacingAction => ({
                kind: 'start',
                blueprint,
                at: centreOf(viewport),
            })),
        ),
        selectionCommands$.pipe(
            filter(command => command === 'paste'),
            withLatestFrom(clipboard$, framing$),
            mergeMap(([, blueprint, viewport]): PlacingAction[] =>
                blueprint === null ? [] : [{ kind: 'start', blueprint, at: centreOf(viewport) }],
            ),
        ),
        merge(
            gallery.changes$.pipe(mergeMap(change => (change.kind === 'pick' ? [change.id] : []))),
            picked$.pipe(mergeMap(picked => (picked.kind === 'place' ? [picked.blueprint] : []))),
        ).pipe(
            withLatestFrom(framing$, selectedIds$, documents$),
            map(([blueprint, viewport, ids, documents]): PlacingAction => {
                const at = centreOf(viewport);
                const chosen = blueprintIn(documents.blueprints, blueprint);
                const [only] = ids;
                const beside =
                    chosen === undefined || only === undefined || ids.length > 1
                        ? null
                        : besideOf(chosen, only, documents.workspace);

                return beside === null
                    ? { kind: 'start', blueprint, at }
                    : { kind: 'place', blueprint, at, ...beside };
            }),
        ),
        terminalPlaces$.pipe(
            withLatestFrom(framing$, documents$),
            map(([{ blueprint, onto }, viewport, documents]): PlacingAction => {
                const at = centreOf(viewport);
                const chosen = blueprintIn(documents.blueprints, blueprint);
                const beside =
                    chosen === undefined || onto === null
                        ? null
                        : besideOf(chosen, onto, documents.workspace);

                return {
                    kind: 'place',
                    blueprint,
                    at,
                    view:
                        beside?.view ??
                        (chosen === undefined
                            ? null
                            : freeView(chosen.size, at, documents.workspace)),
                    onto,
                };
            }),
        ),
        toolRequests$.pipe(map((): PlacingAction => ({ kind: 'cancel' }))),
        canvas.blurs$.pipe(map((): PlacingAction => ({ kind: 'cancel' }))),
        placement.changes$,
    ).pipe(
        scan(reducePlacing, idle),
        startWith(idle),
        shareReplay({ bufferSize: 1, refCount: true }),
    );

    return { selectedIds$, captures$, clipboard$, placing$, scripts$ };
};

export type Selection = ReturnType<typeof selectionOf>;
