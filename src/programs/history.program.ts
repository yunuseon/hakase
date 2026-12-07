import { declarations } from '../declarations.ts';
import { concat, merge, of, timer } from 'rxjs';
import {
    filter,
    ignoreElements,
    map,
    startWith,
    switchMap,
    tap,
    withLatestFrom,
} from 'rxjs/operators';
import { historyMenu, historyScript } from '../components/history/history-menu.ts';
import type { Program } from '../program.ts';
import type { AppInput } from '../protocol.ts';

const COPIED_MS = 1600;

export const historyProgram = {
    ...declarations.history,
    size: { width: 320, height: 420 },
    minimum: { width: 200, height: 180 },
    launch: async () => {
        const [{ HksHistory }, { HksMenu }] = await Promise.all([
            import('../components/history/history.component.ts'),
            import('../shared/ui/menu.component.ts'),
        ]);
        const history = new HksHistory();
        const menu = new HksMenu();

        return {
            element: history,
            actions: menu,
            run$: ({ history$ }) =>
                merge(
                    menu
                        .connect$(
                            menu.picks$.pipe(
                                filter(({ id }) => id === 'copy-script'),
                                withLatestFrom(history$),
                                tap(([, entries]) => {
                                    void navigator.clipboard
                                        ?.writeText(historyScript(entries))
                                        .catch(() => undefined);
                                }),
                                switchMap(() =>
                                    concat(of(true), timer(COPIED_MS).pipe(map(() => false))),
                                ),
                                startWith(false),
                                map(historyMenu),
                            ),
                            'history actions',
                        )
                        .pipe(ignoreElements()),
                    history.connect$(history$).pipe(ignoreElements()),
                    history.travels$.pipe(map((offset): AppInput => ({ kind: 'travel', offset }))),
                    history.takeBacks$.pipe(map((id): AppInput => ({ kind: 'take-back', id }))),
                ),
        };
    },
} satisfies Program;
