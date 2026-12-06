import { declarations } from '../declarations.ts';
import { merge } from 'rxjs';
import { ignoreElements, map } from 'rxjs/operators';
import type { Program } from '../program.ts';
import type { AppInput } from '../protocol.ts';

export const terminalProgram = {
    ...declarations.terminal,
    size: { width: 460, height: 320 },
    minimum: { width: 208, height: 144 },
    launch: async () => {
        const { HksTerminal } = await import('../components/terminal/terminal.component.ts');
        const terminal = new HksTerminal(true);

        return {
            element: terminal,
            run$: ({ terminal$ }, { id }) =>
                merge(
                    terminal.connect$(terminal$(id)).pipe(ignoreElements()),
                    terminal.changes$.pipe(map((ask): AppInput => ({ kind: 'terminal', ask }))),
                ),
        };
    },
} satisfies Program;
