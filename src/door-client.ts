import { fromEvent, merge, Observable, startWith } from 'rxjs';
import { ignoreElements, tap } from 'rxjs/operators';
import { lanOf, type Answer, type Lan, type Remote, type Say } from './door.ts';

export const doorSays$: Observable<Say> = new Observable<Say>(subscriber => {
    const hot = import.meta.hot;

    if (hot === undefined) return undefined;
    const heard = ({ id, text }: { readonly id: string; readonly text: string }) => {
        subscriber.next({ id, text });
    };

    hot.on('hakase:say', heard);
    return () => {
        hot.off('hakase:say', heard);
    };
});

export const lan$: Observable<Lan> = new Observable<Lan>(subscriber => {
    const hot = import.meta.hot;

    if (hot === undefined) return undefined;
    const heard = (data: unknown) => {
        const lan = lanOf(data);

        if (lan !== null) subscriber.next(lan);
    };

    hot.on('hakase:lan', heard);
    return () => {
        hot.off('hakase:lan', heard);
    };
});

export const remoteDoor$ = (remote$: Observable<Remote>): Observable<never> =>
    remote$.pipe(
        tap(remote => {
            import.meta.hot?.send('hakase:remote', remote);
        }),
        ignoreElements(),
    );

const here$ = merge(fromEvent(window, 'focus'), fromEvent(document, 'visibilitychange')).pipe(
    startWith(null),
    tap(() => {
        if (document.visibilityState === 'visible') import.meta.hot?.send('hakase:here');
    }),
);

export const door$ = (answers$: Observable<Answer>): Observable<never> =>
    merge(
        here$,
        answers$.pipe(
            tap(answer => {
                import.meta.hot?.send('hakase:said', answer);
            }),
        ),
    ).pipe(ignoreElements());
