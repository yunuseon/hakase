import type { Observable } from 'rxjs';
import { ignoreElements, tap } from 'rxjs/operators';

export const copied$ = (text$: Observable<string>): Observable<never> =>
    text$.pipe(
        tap(text => void navigator.clipboard?.writeText(text).catch(() => undefined)),
        ignoreElements(),
    );
