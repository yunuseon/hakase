import { EMPTY, type Observable } from 'rxjs';
import {
    distinctUntilChanged,
    filter,
    map,
    shareReplay,
    switchMap,
    withLatestFrom,
} from 'rxjs/operators';
import { HEADLESS } from '../shared/present.ts';
import { headlessOf, withHeadless, type Settings } from '../settings.ts';
import type { AppInput } from '../protocol.ts';

export const headless$ = (settings$: Observable<Settings | undefined>) =>
    settings$.pipe(
        map(headlessOf),
        distinctUntilChanged(),
        shareReplay({ bufferSize: 1, refCount: true }),
    );

export const unlessHeadless = <T>(headless: Observable<boolean>, shown$: Observable<T>) =>
    headless.pipe(switchMap(hidden => (hidden ? EMPTY : shown$)));

export const headlessToggles$ = (
    picks$: Observable<{ readonly id: string }>,
    settings$: Observable<Settings | undefined>,
) =>
    picks$.pipe(
        filter(({ id }) => id === HEADLESS),
        withLatestFrom(settings$),
        map(([, settings]): AppInput => ({
            kind: 'settings',
            settings: withHeadless(settings, !headlessOf(settings)),
        })),
    );
