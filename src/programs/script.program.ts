import { declarations } from '../declarations.ts';
import { merge } from 'rxjs';
import { distinctUntilChanged, ignoreElements, map } from 'rxjs/operators';
import type { Program } from '../program.ts';
import type { AppInput } from '../protocol.ts';

export const scriptProgram = {
    ...declarations.script,
    size: { width: 440, height: 520 },
    minimum: { width: 208, height: 144 },
    launch: async () => {
        const [{ HksScript }, { HksTerminal }] = await Promise.all([
            import('../components/script/script.component.ts'),
            import('../components/terminal/terminal.component.ts'),
        ]);
        const script = new HksScript();
        const session = new HksTerminal(true);
        session.slot = 'session';
        script.append(session);

        return {
            element: script,
            run$: ({ script$, terminal$ }, { id }) =>
                merge(
                    script
                        .connect$(
                            script$.pipe(
                                map(({ text }) => text),
                                distinctUntilChanged(),
                            ),
                        )
                        .pipe(ignoreElements()),
                    session.connect$(terminal$(id)).pipe(ignoreElements()),
                    script.edits$.pipe(
                        map((text): AppInput => ({
                            kind: 'script',
                            command: { kind: 'edit', text },
                        })),
                    ),
                    script.runs$.pipe(map((run): AppInput => ({ kind: 'script-run', run }))),
                    session.changes$.pipe(map((ask): AppInput => ({ kind: 'terminal', ask }))),
                ),
        };
    },
} satisfies Program;
