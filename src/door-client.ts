import { fromEvent, merge, Observable, startWith } from 'rxjs';
import { ignoreElements, tap } from 'rxjs/operators';
import type { Answer, Say } from './door.ts';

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
