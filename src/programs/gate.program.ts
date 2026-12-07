import { gateDeclaration } from '../declarations.ts';
import { combineLatest, merge } from 'rxjs';
import { distinctUntilChanged, ignoreElements, map, mergeMap } from 'rxjs/operators';
import { tickAt } from '../circuit.ts';
import { gateCommandOf, gateSections, gateView } from '../components/gate/gate.ts';
import { GATES, type GateKind } from '../gates.ts';
import type { Program, Surfaced } from '../program.ts';
import type { AppInput } from '../protocol.ts';

export const gateProgram = <K extends GateKind>(kind: K) => {
    const spec = GATES[kind];

    return {
        ...gateDeclaration(kind),
        size: spec.size,
        minimum: { width: Math.min(spec.size.width, 104), height: spec.size.height },
        launch: async () => {
            const { HksGate } = await import('../components/gate/gate.component.ts');
            const gate = new HksGate();

            return {
                element: gate,
                run$: ({ gate$, bits$, playhead$ }, { told$ }) => {
                    const tick$ = combineLatest([playhead$, bits$]).pipe(
                        map(([t, bits]) => tickAt(t, bits.length)),
                        distinctUntilChanged(),
                    );
                    const view$ = combineLatest([gate$, bits$, tick$]).pipe(
                        map(([document, bits, tick]) => gateView(kind, document, bits, tick)),
                    );

                    return merge(
                        gate.connect$(view$).pipe(ignoreElements()),
                        merge(gate.changes$, told$.pipe(mergeMap(gateCommandOf))).pipe(
                            map((command): AppInput => ({ kind: 'gate', command })),
                        ),
                        gate$.pipe(
                            map((document): Surfaced => ({
                                kind: 'surface',
                                sections: gateSections(kind, document),
                            })),
                        ),
                    );
                },
            };
        },
    } satisfies Program<K>;
};
