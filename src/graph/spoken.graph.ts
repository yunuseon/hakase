import { asapScheduler, combineLatest, type Observable } from 'rxjs';
import {
    debounceTime,
    filter,
    map,
    mergeMap,
    pairwise,
    scan,
    shareReplay,
    startWith,
    withLatestFrom,
} from 'rxjs/operators';
import type { DocumentAction, History } from '../documents.ts';
import { emptyScript, type Script } from '../model/script.ts';
import type { AppSignal } from '../protocol.ts';
import { noticeOf } from '../notices.ts';
import {
    changedParts,
    heardIn,
    recordedSince,
    recordingsIn,
    startHeard,
    withRecording,
    type Heard,
    type Recordings,
    type Surfaces,
} from '../spoken.ts';
import type { StoreId } from '../stores.ts';

type Reads = {
    readonly history$: Observable<History>;
    readonly surfaces$: Observable<Surfaces>;
    readonly inputs$: Observable<AppSignal>;
    readonly scripts$: Observable<ReadonlyMap<StoreId, Script>>;
};

export const spokenOf = ({ history$, surfaces$, inputs$, scripts$ }: Reads) => {
    const heard$ = combineLatest([history$, surfaces$]).pipe(
        debounceTime(0, asapScheduler),
        scan(
            (heard: Heard | null, [history, surfaces]) =>
                heard === null
                    ? startHeard(history, surfaces)
                    : heardIn(heard, { history, surfaces }),
            null,
        ),
        filter((heard): heard is Heard => heard !== null),
        withLatestFrom(history$),
        map(([heard, history]) => ({ heard, history })),
        shareReplay({ bufferSize: 1, refCount: false }),
    );
    const recordings$ = inputs$.pipe(
        filter(({ input }) => input.kind === 'script-record'),
        withLatestFrom(history$),
        scan(
            (recordings: Recordings, [{ store }, { seq }]) => recordingsIn(recordings, store, seq),
            new Map(),
        ),
        startWith<Recordings>(new Map()),
        shareReplay({ bufferSize: 1, refCount: false }),
    );
    const stopped$ = recordings$.pipe(
        pairwise(),
        mergeMap(([before, after]) =>
            [...before].flatMap(([store, since]) => (after.has(store) ? [] : [{ store, since }])),
        ),
    );

    const recalled$ = combineLatest([history$, surfaces$]).pipe(
        debounceTime(0, asapScheduler),
        pairwise(),
        mergeMap(([[was, before], [history, after]]) =>
            noticeOf(was, history) === null ? [] : [changedParts(before, after)],
        ),
        filter(parts => parts.length > 0),
    );

    return {
        heard$,
        recalled$,
        recordings$,
        recorded$: (store: StoreId) =>
            combineLatest([recordings$, heard$]).pipe(
                map(([recordings, { history, heard }]) => {
                    const since = recordings.get(store);

                    return since === undefined ? null : recordedSince(history, heard, since);
                }),
            ),
        spokenDocuments$: stopped$.pipe(
            withLatestFrom(heard$, scripts$),
            mergeMap(([{ store, since }, { history, heard }, scripts]): DocumentAction[] => {
                const lines = recordedSince(history, heard, since);
                const text = (scripts.get(store) ?? emptyScript).text;

                return lines.length === 0
                    ? []
                    : [
                          {
                              kind: 'scripts',
                              store,
                              command: { kind: 'edit', text: withRecording(text, lines) },
                          },
                      ];
            }),
        ),
    };
};

export type Spoken = ReturnType<typeof spokenOf>;
