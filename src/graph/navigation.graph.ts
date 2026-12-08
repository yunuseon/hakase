import { animationFrames, EMPTY, merge, of, type Observable } from 'rxjs';
import {
    map,
    mergeMap,
    scan,
    share,
    switchMap,
    takeUntil,
    takeWhile,
    withLatestFrom,
} from 'rxjs/operators';
import { steppedSection } from '../commands.ts';
import type { AppSignal } from '../protocol.ts';
import {
    centredOn,
    closeUp,
    fitted,
    flight,
    IDENTITY,
    MAX_ZOOM,
    type Camera,
} from '../shared/camera.ts';
import { boxOf, editTarget, type WorkspaceAction } from '../workspace.ts';
import type { Chrome } from './chrome.graph.ts';
import type { Intents } from './intents.graph.ts';
import type { Projections } from './projections.graph.ts';
import type { Selection } from './selection.graph.ts';
import { blueprintIn } from '../starters.ts';
import { droppedView } from '../placing.ts';
import type { Rect } from '../shared/camera.ts';

type Jump =
    | { readonly kind: 'section' | 'window'; readonly id: string }
    | { readonly kind: 'area'; readonly rect: Rect }
    | { readonly kind: 'stage'; readonly rect: Rect }
    | { readonly kind: 'camera'; readonly camera: Camera };

type Reads = Pick<Chrome, 'canvas' | 'navigator' | 'framing$'> &
    Pick<Intents, 'picked$' | 'zoomSteps$'> &
    Pick<Projections, 'workspace$' | 'blueprints$'> &
    Pick<Selection, 'placing$'> & { readonly inputs$: Observable<AppSignal> };

export const navigationOf = ({
    canvas,
    navigator,
    framing$,
    picked$,
    zoomSteps$,
    workspace$,
    blueprints$,
    placing$,
    inputs$,
}: Reads) => {
    const interrupted$ = merge(canvas.gestures$, zoomSteps$);

    const edited$ = inputs$.pipe(
        mergeMap(({ input }) => (input.kind === 'edit' ? of(input.store) : EMPTY)),
        withLatestFrom(workspace$),
        mergeMap(([store, workspace]) => {
            const target = editTarget(workspace, store);

            return target === null ? EMPTY : of(target);
        }),
        share(),
    );

    const located$ = merge(
        inputs$.pipe(mergeMap(({ input }) => (input.kind === 'locate' ? of(input.id) : EMPTY))),
        edited$.pipe(mergeMap(target => (target.kind === 'window' ? of(target.id) : EMPTY))),
    ).pipe(share());

    const opened$ = edited$.pipe(mergeMap(target => (target.kind === 'open' ? of(target) : EMPTY)));

    const placed$ = placing$.pipe(
        mergeMap(placing => (placing.mode === 'dropped' ? [placing] : [])),
        withLatestFrom(blueprints$, workspace$),
        mergeMap(([dropped, blueprints, { camera }]): Jump[] => {
            const { blueprint } = dropped;
            const chosen =
                typeof blueprint === 'string' ? blueprintIn(blueprints, blueprint) : blueprint;

            const rect = chosen === undefined ? null : droppedView(chosen.size, dropped, camera);
            const stage = chosen?.windows.find(({ program }) => program === 'output');

            return rect === null
                ? []
                : stage === undefined
                  ? [{ kind: 'area', rect }]
                  : [
                        {
                            kind: 'stage',
                            rect: {
                                x: rect.x + stage.frame.x,
                                y: rect.y + stage.frame.y,
                                width: stage.measured?.width ?? stage.frame.width,
                                height: stage.measured?.height ?? stage.frame.height,
                            },
                        },
                    ];
        }),
    );

    const closeUps$ = canvas.closeUps$.pipe(
        withLatestFrom(workspace$, framing$),
        scan(
            (last: ReturnType<typeof closeUp>, [, { processes, camera }, viewport]) => {
                const front = processes.at(-1);

                return closeUp(
                    last.memory,
                    camera,
                    front === undefined ? null : boxOf(front),
                    viewport,
                );
            },
            { target: null, memory: null },
        ),
        mergeMap(({ target }): Jump[] =>
            target === null ? [] : [{ kind: 'camera', camera: target }],
        ),
    );

    const jumps$: Observable<Jump> = merge(
        closeUps$,
        located$.pipe(map((id): Jump => ({ kind: 'window', id }))),
        placed$,
        merge(
            navigator.jumps$,
            picked$.pipe(mergeMap(picked => (picked.kind === 'section' ? of(picked.id) : EMPTY))),
            merge(
                canvas.steps$,
                picked$.pipe(
                    mergeMap(picked => (picked.kind === 'step' ? of(picked.direction) : EMPTY)),
                ),
            ).pipe(
                withLatestFrom(workspace$, framing$),
                mergeMap(([direction, { sections: all, camera }, viewport]) => {
                    const id = steppedSection(all, camera, viewport, direction);

                    return id === null ? EMPTY : of(id);
                }),
            ),
        ).pipe(map((id): Jump => ({ kind: 'section', id }))),
    );

    const flights$: Observable<WorkspaceAction> = jumps$.pipe(
        withLatestFrom(workspace$, framing$),
        mergeMap(([jump, { sections: all, processes, camera }, viewport]) => {
            const section =
                jump.kind === 'section'
                    ? all.find(candidate => candidate.id === jump.id)
                    : undefined;
            const process =
                jump.kind === 'window'
                    ? processes.find(candidate => candidate.id === jump.id)
                    : undefined;
            // At 100% unless it would not fit: where the view stood says nothing about how to read it.
            const target =
                jump.kind === 'camera'
                    ? jump.camera
                    : jump.kind === 'area'
                      ? centredOn(IDENTITY, jump.rect, viewport)
                      : jump.kind === 'stage'
                        ? fitted([jump.rect], viewport, MAX_ZOOM)
                        : section !== undefined
                          ? fitted(section.rects, viewport)
                          : process !== undefined
                            ? centredOn(IDENTITY, boxOf(process), viewport)
                            : null;

            return target === null ? EMPTY : of(flight(camera, target, viewport));
        }),
        switchMap(path =>
            animationFrames().pipe(
                map(({ elapsed }) => Math.min(elapsed / path.duration, 1)),
                takeWhile(t => t < 1, true),
                map(t => path.at(t * t * (3 - 2 * t))),
                takeUntil(interrupted$),
            ),
        ),
        map((camera): WorkspaceAction => ({ kind: 'set-camera', camera })),
    );

    return { located$, opened$, flights$ };
};

export type Navigation = ReturnType<typeof navigationOf>;
