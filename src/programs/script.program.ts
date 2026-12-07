import { declarations } from '../declarations.ts';
import { combineLatest, concat, merge, of, timer } from 'rxjs';
import {
    filter,
    ignoreElements,
    map,
    startWith,
    switchMap,
    tap,
    withLatestFrom,
} from 'rxjs/operators';
import { scriptMenu } from '../components/script/script-menu.ts';
import { levelView } from '../components/script/level.ts';
import { scriptUrl } from '../share.ts';
import type { Program } from '../program.ts';
import type { AppInput } from '../protocol.ts';

const COPIED_MS = 1600;

export const scriptProgram = {
    ...declarations.script,
    size: { width: 440, height: 520 },
    minimum: { width: 208, height: 144 },
    launch: async () => {
        const [{ HksScript }, { HksTerminal }, { HksMenu }] = await Promise.all([
            import('../components/script/script.component.ts'),
            import('../components/terminal/terminal.component.ts'),
            import('../shared/ui/menu.component.ts'),
        ]);
        const menu = new HksMenu();
        const script = new HksScript();
        const session = new HksTerminal(true);
        session.slot = 'session';
        script.append(session);

        return {
            element: script,
            actions: menu,
            run$: ({ script$, scriptLevel$, recorded$, playhead$, terminal$ }, { id }) =>
                merge(
                    menu
                        .connect$(
                            menu.picks$.pipe(
                                filter(({ id: picked }) => picked === 'share'),
                                withLatestFrom(script$),
                                tap(([, shared]) => {
                                    void navigator.clipboard
                                        ?.writeText(scriptUrl(shared))
                                        .catch(() => undefined);
                                }),
                                switchMap(() =>
                                    concat(of(true), timer(COPIED_MS).pipe(map(() => false))),
                                ),
                                startWith(false),
                                map(scriptMenu),
                            ),
                            'script actions',
                        )
                        .pipe(ignoreElements()),
                    script
                        .connect$(
                            script$,
                            combineLatest([scriptLevel$, playhead$]).pipe(
                                map(([{ driver, error }, at]) =>
                                    levelView(
                                        {
                                            samples:
                                                driver !== null && 'samples' in driver
                                                    ? driver.samples
                                                    : null,
                                            error,
                                        },
                                        at,
                                    ),
                                ),
                            ),
                            recorded$,
                        )
                        .pipe(ignoreElements()),
                    script.records$.pipe(map((): AppInput => ({ kind: 'script-record' }))),
                    session.connect$(terminal$(id)).pipe(ignoreElements()),
                    script.edits$.pipe(
                        map((text): AppInput => ({
                            kind: 'script',
                            command: { kind: 'edit', text },
                        })),
                    ),
                    script.modes$.pipe(
                        map((mode): AppInput => ({
                            kind: 'script',
                            command: { kind: 'mode', mode },
                        })),
                    ),
                    script.runs$.pipe(map((run): AppInput => ({ kind: 'script-run', run }))),
                    session.changes$.pipe(map((ask): AppInput => ({ kind: 'terminal', ask }))),
                ),
        };
    },
} satisfies Program;
