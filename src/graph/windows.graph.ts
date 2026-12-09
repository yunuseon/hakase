import { meetingsOf, sameSeams } from '../layout/seams.ts';
import { madeBy } from '../inputs.ts';
import { stateDetail } from '../state-detail.ts';
import { combineLatest, concat, EMPTY, of, timer, type Observable } from 'rxjs';
import {
    distinctUntilChanged,
    filter,
    map,
    mergeMap,
    pairwise,
    share,
    shareReplay,
    startWith,
    switchMap,
    withLatestFrom,
} from 'rxjs/operators';
import type { FollowGroup, StoreOption, SwitchGroup, SwitchItem } from '../layout/frame.ts';
import { inputGroups } from '../input-connections.ts';
import { followedStores, playbackBinding, type Bindings, type PlaybackBinding } from '../inputs.ts';
import { liveProcess$, type ProcessSignal } from '../process.ts';
import { pulsedBy } from '../window-pulses.ts';
import { wiredCount } from '../state-mode.ts';
import { type Slot } from '../program.ts';
import { CATEGORIES, type ProcessId } from '../protocol.ts';
import { inputsFor } from '../declarations.ts';
import { programList, programOf } from '../programs.ts';
import type { Linked } from '../shared/signal.ts';
import type { PropertyChange } from '../shared/properties.ts';
import { colourOf, HOLDING, settingsKey, withMain, type StoreId } from '../stores.ts';
import { boxOf, carriedOf, onScreen, seamsOf, windowZ, type Process } from '../workspace.ts';
import { arrivalOf, isFar } from '../shared/camera.ts';

const ORIGIN_MS = 1000;
import { viewport$ } from '../lib/rx.ts';
import type { Scoped } from './app-state.graph.ts';
import type { Chrome } from './chrome.graph.ts';
import type { Projections } from './projections.graph.ts';
import type { Selection } from './selection.graph.ts';
import type { StateMode } from './state-mode.graph.ts';

const sameSlot = (
    { frame: a, focused, folded, wired, far }: Slot,
    { frame: b, focused: other, folded: was, wired: had, far: away }: Slot,
): boolean =>
    focused === other &&
    far === away &&
    folded === was &&
    wired === had &&
    a.x === b.x &&
    a.y === b.y &&
    a.z === b.z &&
    a.width === b.width &&
    a.height === b.height;

const sameOptions = (a: readonly StoreOption[] | null, b: readonly StoreOption[] | null): boolean =>
    a === b ||
    (a !== null &&
        b !== null &&
        a.length === b.length &&
        a.every((option, index) => {
            const other = b[index];

            return (
                other !== undefined &&
                option.id === other.id &&
                option.name === other.name &&
                option.users === other.users &&
                option.current === other.current &&
                option.kept === other.kept &&
                option.detail === other.detail
            );
        }));

const usersOf = (processes: readonly Process[], id: StoreId): number =>
    processes.filter(
        process => process.store === id || followedStores(process.follows).includes(id),
    ).length;

type Entry = { readonly process: Process; readonly index: number; readonly last: number };

type Reads = Pick<Chrome, 'canvas' | 'toolbar'> &
    Pick<
        Projections,
        'structure$' | 'index$' | 'ids$' | 'settings$' | 'links$' | 'camera$' | 'workspace$'
    > &
    Pick<Selection, 'selectedIds$'> &
    Pick<StateMode, 'wiringEvents$' | 'mode$' | 'traced$'> & {
        readonly scoped: Scoped;
        readonly told$: Observable<Told>;
    };

export type Told = { readonly to: ProcessId; readonly change: PropertyChange };

export const windowsOf = ({
    canvas,
    toolbar,
    structure$,
    index$,
    ids$,
    settings$,
    links$,
    camera$,
    workspace$,
    selectedIds$,
    wiringEvents$,
    mode$,
    traced$,
    scoped,
    told$,
}: Reads) => {
    const entryOf = (id: ProcessId) =>
        index$.pipe(
            mergeMap(all => {
                const entry = all.get(id);

                return entry === undefined ? EMPTY : of(entry);
            }),
            distinctUntilChanged(
                (a, b) => a.process === b.process && a.index === b.index && a.last === b.last,
            ),
            shareReplay({ bufferSize: 1, refCount: true }),
        );

    // Once for every window, and only when the zoom crosses the line: a pan must not reach each window.
    const far$ = camera$.pipe(
        map(isFar),
        distinctUntilChanged(),
        shareReplay({ bufferSize: 1, refCount: true }),
    );

    const slotOf = (entry$: Observable<Entry>): Observable<Slot> =>
        combineLatest([entry$, links$.pipe(map(({ linked }) => linked)), far$]).pipe(
            map(([{ process, index, last }, linked, far]) => ({
                frame: { ...process.frame, z: windowZ(index) },
                focused: index === last,
                folded: process.folded === true,
                wired: wiredCount(linked, process),
                far,
            })),
            distinctUntilChanged(sameSlot),
        );

    const shownOf = (entry$: Observable<Entry>): Observable<boolean> =>
        combineLatest([entry$, camera$, viewport$]).pipe(
            map(
                ([{ process }, camera, viewport]) =>
                    process.folded !== true &&
                    !isFar(camera) &&
                    onScreen(boxOf(process), camera, viewport),
            ),
            distinctUntilChanged(),
        );

    const storeOf = (entry$: Observable<Entry>): Observable<StoreId> =>
        entry$.pipe(
            map(({ process }) => process.store),
            distinctUntilChanged(),
        );

    const followsOf = (entry$: Observable<Entry>): Observable<Bindings> =>
        entry$.pipe(
            map(({ process }) => process.follows),
            distinctUntilChanged(),
        );

    const clockOf = (entry$: Observable<Entry>): Observable<PlaybackBinding | null> =>
        entry$.pipe(
            map(({ process }) =>
                playbackBinding(inputsFor(process.program), process.store, process.follows),
            ),
            distinctUntilChanged((a, b) => a?.store === b?.store),
        );

    const followOptions$ = ({
        id,
        program,
    }: Process): Observable<readonly FollowGroup[] | null> => {
        const inputs = inputsFor(program);
        const definitions = Object.values(inputs);
        const signals$ = definitions.some(definition => definition.from === 'store')
            ? links$.pipe(map(({ linked, loops }) => [linked, loops] as const))
            : of([new Map<string, Linked>(), new Map<string, Linked>()] as const);

        return definitions.every(definition => definition.from === 'own')
            ? of(null)
            : combineLatest([structure$, signals$]).pipe(
                  map(([{ processes, stores }, [signals, loops]]) => {
                      const process = processes.find(process => process.id === id);

                      return process === undefined
                          ? []
                          : inputGroups(process, inputs, processes, stores, signals, loops);
                  }),
                  distinctUntilChanged(
                      (a, b) =>
                          a.length === b.length &&
                          a.every((group, index) =>
                              sameOptions(group.options, b[index]?.options ?? null),
                          ),
                  ),
              );
    };

    const storeOptions$ = ({ id, program }: Process): Observable<readonly StoreOption[] | null> =>
        HOLDING[program] === null
            ? of(null)
            : combineLatest([structure$, links$.pipe(map(({ linked }) => linked))]).pipe(
                  map(([{ processes, stores }, linked]) => {
                      const current = processes.find(process => process.id === id)?.store;

                      return stores
                          .filter(store => store.program === program)
                          .map((store): StoreOption => ({
                              id: store.id,
                              name: store.name,
                              colour: colourOf(store.id),
                              users: usersOf(processes, store.id),
                              current: store.id === current,
                              kept: store.kept,
                              detail: stateDetail(store.id, stores, processes, linked),
                              type: madeBy(program) ?? program,
                          }));
                  }),
                  distinctUntilChanged(sameOptions),
              );

    const switches$: Observable<readonly SwitchGroup[]> = structure$.pipe(
        map(({ processes, stores }) =>
            stores
                .map(
                    ({ id, name }) =>
                        `${id}:${name}:${processes.filter(p => p.store === id).length}`,
                )
                .join('|'),
        ),
        distinctUntilChanged(),
        withLatestFrom(structure$),
        map(([, { processes, stores }]) =>
            CATEGORIES.map((category): SwitchGroup => ({
                title: category.title,
                items: programList
                    .filter(program => program.category === category.id)
                    .map((program): SwitchItem => ({
                        id: program.id,
                        title: program.title,
                        icon: program.icon,
                        minimum: program.minimum,
                        current: false,
                        stores:
                            HOLDING[program.id] === null
                                ? null
                                : withMain(program.id, stores).map((store): StoreOption => ({
                                      id: store.id,
                                      name: store.name,
                                      colour: colourOf(store.id),
                                      users: usersOf(processes, store.id),
                                      current: false,
                                      kept: store.kept,
                                  })),
                    })),
            })).filter(({ items }) => items.length > 0),
        ),
        shareReplay({ bufferSize: 1, refCount: true }),
    );

    const appeared$: Observable<{ process: Process; order: number }> = ids$.pipe(
        startWith<readonly ProcessId[]>([]),
        pairwise(),
        withLatestFrom(index$),
        mergeMap(([[before, after], all]) => {
            const known = new Set(before);

            return after
                .flatMap(id => {
                    const process = known.has(id) ? undefined : all.get(id)?.process;

                    return process === undefined ? [] : [process];
                })
                .map((process, order) => ({ process, order }));
        }),
    );

    const meetings$ = workspace$.pipe(
        map(seamsOf),
        distinctUntilChanged(sameSeams),
        pairwise(),
        mergeMap(([before, after]) => meetingsOf(before, after)),
        share(),
    );

    const carriers$ = workspace$.pipe(
        distinctUntilChanged((a, b) => a.drift === b.drift),
        map(carriedOf),
        shareReplay({ bufferSize: 1, refCount: true }),
    );

    const recededOf = (id: string) =>
        combineLatest([mode$, traced$]).pipe(
            map(([{ active }, traced]) => active || (traced !== null && !traced.windows.has(id))),
            distinctUntilChanged(),
        );

    const origin$ = toolbar.origins$.pipe(
        switchMap(origin => concat(of(origin), timer(ORIGIN_MS).pipe(map(() => null)))),
        startWith(null),
        shareReplay({ bufferSize: 1, refCount: true }),
    );

    const signals$: Observable<ProcessSignal> = appeared$.pipe(
        withLatestFrom(origin$, camera$),
        mergeMap(([{ process, order }, origin, camera]) => {
            const from =
                origin !== null && origin.program === process.program && order === 0
                    ? arrivalOf(camera, origin.at, process.frame)
                    : null;
            const program = programOf(process.program);
            const entry$ = entryOf(process.id);
            const store$ = storeOf(entry$);
            const clock$ = clockOf(entry$);

            return program === undefined
                ? EMPTY
                : liveProcess$(
                      program,
                      {
                          id: process.id,
                          slot$: slotOf(entry$),
                          store$,
                          clock$,
                          settings$: store$.pipe(
                              switchMap(store =>
                                  settings$.pipe(
                                      map(all =>
                                          all.get(settingsKey(process.program, store, process.id)),
                                      ),
                                  ),
                              ),
                              distinctUntilChanged(),
                          ),
                          told$: told$.pipe(
                              mergeMap(({ to, change }) => (to === process.id ? [change] : [])),
                          ),
                          states$: storeOptions$(process),
                      },
                      scoped(
                          store$,
                          clock$,
                          followsOf(entry$),
                          shownOf(entry$),
                          import.meta.env.DEV ? pulsedBy(process.id) : undefined,
                      ),
                      canvas,
                      storeOptions$(process),
                      switches$.pipe(
                          map(groups =>
                              groups.map(group => ({
                                  ...group,
                                  items: group.items.map(item => ({
                                      ...item,
                                      current: item.id === process.program,
                                  })),
                              })),
                          ),
                      ),
                      followOptions$(process),
                      wiringEvents$.pipe(
                          mergeMap(event =>
                              event.kind === 'manage' && event.window === process.id
                                  ? of(true)
                                  : EMPTY,
                          ),
                      ),
                      selectedIds$.pipe(
                          map(ids => ids.includes(process.id)),
                          distinctUntilChanged(),
                      ),
                      recededOf(process.id),
                      meetings$.pipe(mergeMap(({ id, side }) => (id === process.id ? [side] : []))),
                      carriers$.pipe(
                          map(carried => carried.get(process.id) ?? null),
                          distinctUntilChanged(),
                      ),
                      { order, from },
                      ids$.pipe(filter(ids => !ids.includes(process.id))),
                  );
        }),
        share(),
    );

    const inputs$ = signals$.pipe(
        mergeMap(signal => (signal.to === 'app' ? of(signal) : EMPTY)),
        share(),
    );

    const surfaces$ = signals$.pipe(mergeMap(signal => (signal.to === 'surface' ? [signal] : [])));

    return { signals$, inputs$, surfaces$ };
};
