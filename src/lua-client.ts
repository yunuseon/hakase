import { Observable } from 'rxjs';
import type { LuaRun } from './scripting/lua.ts';

export const luaRun$ = (source: string, commands: readonly string[]): Observable<LuaRun> =>
    new Observable<LuaRun>(subscriber => {
        const started = import('./scripting/lua-browser.ts').then(({ startBrowserLua }) =>
            startBrowserLua(source, commands),
        );

        started.then(
            run => {
                subscriber.next(run);
            },
            (error: unknown) => {
                subscriber.error(error);
            },
        );
        return () => {
            void started.then(
                run => {
                    run.close();
                },
                () => undefined,
            );
        };
    });
