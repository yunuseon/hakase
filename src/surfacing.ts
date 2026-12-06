import { merge, type Observable } from 'rxjs';
import { connect, ignoreElements, map } from 'rxjs/operators';
import type { Surfaced } from './program.ts';
import type { Section } from './shared/properties.ts';
import type { HksProperties } from './shared/ui/properties.component.ts';

export const surfacing$ = (
    properties: HksProperties,
    sections$: Observable<readonly Section[]>,
): Observable<Surfaced> =>
    sections$.pipe(
        connect(shared$ =>
            merge(
                properties.connect$(shared$).pipe(ignoreElements()),
                shared$.pipe(map((sections): Surfaced => ({ kind: 'surface', sections }))),
            ),
        ),
    );
