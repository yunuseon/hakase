import type { Point } from './shared/camera.ts';
import type { Side } from './layout/seams.ts';
import { catchError, combineLatest, defer, EMPTY, from, merge, type Observable } from 'rxjs';
import {
    filter,
    finalize,
    ignoreElements,
    map,
    scan,
    withLatestFrom,
    startWith,
    distinctUntilChanged,
    shareReplay,
    take,
    takeUntil,
    switchMap,
    tap,
} from 'rxjs/operators';
import type { FollowGroup, StoreOption, SwitchGroup, WindowView } from './layout/frame.ts';
import { HksWindow } from './components/window/window.component.ts';
import { HksFailure } from './components/failure/failure.component.ts';
import { HksTerminal } from './components/terminal/terminal.component.ts';
import { stopped } from './components/failure/failure.ts';
import type { AppState, Program, Self } from './program.ts';
import type { Section } from './shared/properties.ts';
import type { AppSignal, ProcessId } from './protocol.ts';
import { storeInputCommand } from './input-connections.ts';
import type { WorkspaceAction } from './workspace.ts';

export type ProcessSignal =
    | { readonly to: 'workspace'; readonly action: WorkspaceAction }
    | { readonly to: 'state-mode'; readonly id: ProcessId }
    | { readonly to: 'toggle-selection'; readonly id: ProcessId }
    | { readonly to: 'state-busy'; readonly id: ProcessId; readonly busy: boolean }
    | { readonly to: 'hover'; readonly id: ProcessId; readonly over: boolean }
    | { readonly to: 'surface'; readonly id: ProcessId; readonly sections: readonly Section[] }
    | AppSignal;

// Caught here, not at the app's one subscription: a program that throws takes down its own window, not the app.
export const contained$ = <T>(source$: Observable<T>, element: HTMLElement): Observable<T> =>
    source$.pipe(
        catchError((error: unknown) =>
            from([{ error, failure: new HksFailure(stopped(error)) }]).pipe(
                tap(({ error: thrown, failure }) => {
                    element.replaceChildren(failure);
                    console.error(thrown);
                }),
                switchMap(({ failure }) => failure.lifetime$),
            ),
        ),
    );

export const liveProcess$ = (
    program: Program,
    self: Self,
    state: AppState,
    host: HTMLElement,
    stores$: Observable<readonly StoreOption[] | null>,
    programs$: Observable<readonly SwitchGroup[]>,
    follows$: Observable<readonly FollowGroup[] | null>,
    manage$: Observable<boolean>,
    selected$: Observable<boolean>,
    receded$: Observable<boolean>,
    meets$: Observable<Side>,
    carried$: Observable<number | null>,
    arrival: { readonly order: number; readonly from: Point | null },
    closing$: Observable<unknown> = EMPTY,
): Observable<ProcessSignal> =>
    defer(() => {
        const element = new HksWindow().label(program.title, program.icon);
        element.dataset['process'] = self.id;
        element.style.setProperty('--appear-order', String(Math.min(arrival.order, 12)));
        if (arrival.from !== null) {
            element.style.setProperty('--arrive-shrink', '0.85');
            element.style.setProperty('--arrive-x', `${arrival.from.x.toFixed(0)}px`);
            element.style.setProperty('--arrive-y', `${arrival.from.y.toFixed(0)}px`);
        }
        host.append(element);
        const removed$ = closing$.pipe(take(1), shareReplay({ bufferSize: 1, refCount: true }));

        const menu$ = merge(manage$, element.menus$).pipe(
            startWith(false),
            distinctUntilChanged(),
            shareReplay({ bufferSize: 1, refCount: true }),
        );
        // Only a menu opened from state mode holds it open; one opened from the chip must not switch it on.
        const held$ = merge(manage$, element.menus$.pipe(filter(open => !open))).pipe(
            startWith(false),
            distinctUntilChanged(),
        );
        const view$ = combineLatest([self.slot$, selected$, receded$]).pipe(
            map(([{ frame, focused, folded, wired, far }, selected, receded]): WindowView => ({
                kind: 'floating',
                frame,
                focused,
                selected,
                receded,
                folded,
                wired,
                far,
            })),
        );

        const signals$ = merge(
            element.gestures$.pipe(
                withLatestFrom(self.store$, self.clock$),
                map(([gesture, store, clock]): ProcessSignal => {
                    const command = storeInputCommand(program.inputs, gesture);

                    return command === null
                        ? {
                              to: 'workspace',
                              action:
                                  gesture.kind === 'resize'
                                      ? { ...gesture, id: self.id, minimum: program.minimum }
                                      : { ...gesture, id: self.id },
                          }
                        : {
                              to: 'app',
                              from: self.id,
                              store,
                              clock,
                              program: program.id,
                              input: { kind: 'modulate', store, ...command },
                          };
                }),
            ),
            held$.pipe(map((busy): ProcessSignal => ({ to: 'state-busy', id: self.id, busy }))),
            // Its menu hangs inside its frame, so a window in front would cover it.
            manage$.pipe(
                filter(open => open),
                map((): ProcessSignal => ({
                    to: 'workspace',
                    action: { kind: 'raise', id: self.id },
                })),
            ),
            element.stateModes$.pipe(map((): ProcessSignal => ({ to: 'state-mode', id: self.id }))),
            element.shakes$.pipe(
                map((): ProcessSignal => ({ to: 'workspace', action: { kind: 'tidy' } })),
            ),
            element.approaches$.pipe(
                withLatestFrom(self.store$, self.clock$),
                map(([, store, clock]): ProcessSignal => ({
                    to: 'app',
                    from: self.id,
                    store,
                    clock,
                    program: program.id,
                    input: { kind: 'locate', id: self.id },
                })),
            ),
            element.hovers$.pipe(
                map((over): ProcessSignal => ({ to: 'hover', id: self.id, over })),
            ),
            element.consoles$.pipe(
                scan(open => !open, false),
                switchMap(open =>
                    open
                        ? defer(() => {
                              const drawer = new HksTerminal(true, true);
                              drawer.slot = 'console';
                              element.append(drawer);

                              return merge(
                                  drawer.connect$(state.console$(self.id)).pipe(ignoreElements()),
                                  drawer.changes$,
                              ).pipe(
                                  finalize(() => {
                                      drawer.remove();
                                  }),
                              );
                          })
                        : EMPTY,
                ),
                withLatestFrom(self.store$, self.clock$),
                map(([ask, store, clock]): ProcessSignal => ({
                    to: 'app',
                    from: self.id,
                    store,
                    clock,
                    program: program.id,
                    input: { kind: 'console', ask },
                })),
            ),
            element.selectionToggles$.pipe(
                map((): ProcessSignal => ({ to: 'toggle-selection', id: self.id })),
            ),
            contained$(
                from(program.launch()).pipe(
                    tap(view => {
                        element.append(view.element);
                        if (view.actions !== undefined) {
                            view.actions.slot = 'actions';
                            element.append(view.actions);
                        }
                    }),
                    switchMap(view => view.run$(state, self)),
                ),
                element,
            ).pipe(
                withLatestFrom(self.store$, self.clock$),
                map(([input, store, clock]): ProcessSignal =>
                    input.kind === 'surface'
                        ? { to: 'surface', id: self.id, sections: input.sections }
                        : {
                              to: 'app',
                              from: self.id,
                              store,
                              clock,
                              program: program.id,
                              input,
                          },
                ),
            ),
        ).pipe(
            withLatestFrom(
                removed$.pipe(
                    map(() => true),
                    startWith(false),
                ),
            ),
            filter(([, removed]) => !removed),
            map(([signal]) => signal),
        );

        return merge(
            signals$,
            element
                .connect$(view$, stores$, programs$, follows$, menu$, meets$, carried$)
                .pipe(ignoreElements()),
        ).pipe(
            takeUntil(removed$.pipe(switchMap(() => element.disappear$()))),
            finalize(() => {
                element.remove();
            }),
        );
    });
