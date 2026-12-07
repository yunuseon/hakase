import { merge, of, type Observable } from 'rxjs';
import { distinctUntilChanged, map, mergeMap } from 'rxjs/operators';
import { inputsFor } from './declarations.ts';
import { stepOfDocument, type DocumentAction } from './documents.ts';
import { begunFrom, historyOf } from './graph/history.graph.ts';
import { levelsOf } from './graph/levels.graph.ts';
import { newestAction, sameLogged } from './diagnostics.ts';
import { mixOf } from './graph/mix.graph.ts';
import { persisted$, snapshotOf } from './graph/persistence.graph.ts';
import { projectionsOf } from './graph/projections.graph.ts';
import { timekeepingOf } from './graph/timekeeping.graph.ts';
import { documentActionsOf } from './input-actions.ts';
import type { PictureFrames, Ports, ScriptLevels } from './ports.ts';
import type { Received } from './recording.ts';
import type { AppSignal } from './protocol.ts';
import { restoreState } from './state-store.ts';
import type { WorkspaceAction } from './workspace.ts';

type Drives = {
    readonly ports: Ports;
    readonly inputs$: Observable<AppSignal>;
    readonly documentActions$: Observable<DocumentAction>;
    readonly workspaceActions$: Observable<WorkspaceAction>;
    readonly pictureFrames$: PictureFrames;
    readonly scriptLevels$?: ScriptLevels;
};

export const coreOf = ({
    ports,
    inputs$,
    documentActions$,
    workspaceActions$,
    pictureFrames$,
    scriptLevels$ = () => of('no script can be sampled here'),
}: Drives) => {
    const stored = restoreState(inputsFor, ports.storage);
    const history$ = historyOf(
        begunFrom(stored),
        workspaceActions$,
        merge(documentActions$, inputs$.pipe(mergeMap(documentActionsOf))),
        inputs$,
    );
    const projected = projectionsOf(history$);
    const timekeeping = timekeepingOf({ ...projected, stored, inputs$, ports });
    const snapshot$ = snapshotOf({ ...projected, ...timekeeping });
    const received$: Observable<Received> = merge(
        inputs$.pipe(map((signal): Received => ({ kind: 'input', signal }))),
        documentActions$.pipe(map((action): Received => ({ kind: 'document', action }))),
        workspaceActions$.pipe(map((action): Received => ({ kind: 'workspace', action }))),
    );
    const levels = levelsOf({ ...projected, ...timekeeping, pictureFrames$, scriptLevels$, ports });
    const mix = mixOf({ ...projected, ...timekeeping, ...levels });
    const watched = {
        inputs: inputs$,
        actions: projected.history$.pipe(
            map(history =>
                newestAction(
                    history,
                    action => stepOfDocument(action, history.present).key !== null,
                ),
            ),
            distinctUntilChanged(sameLogged),
        ),
        documents: projected.documents$,
        workspace: projected.workspace$,
        structure: projected.structure$,
        camera: projected.camera$,
        settings: projected.settings$,
        scenes: projected.scenes$,
        signals: projected.waves$,
        links: projected.links$,
        clocks: timekeeping.playbacks$,
        timers: timekeeping.timers$,
        plans: timekeeping.plans$,
    };

    return {
        ...projected,
        ...timekeeping,
        ...levels,
        ...mix,
        watched,
        snapshot$,
        received$,
        persisted$: persisted$(snapshot$, ports),
    };
};

export type Core = ReturnType<typeof coreOf>;
