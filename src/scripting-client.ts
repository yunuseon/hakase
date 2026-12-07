import { Observable } from 'rxjs';
import type { ScriptMode } from './model/script.ts';
import { failed, type ScriptRun } from './scripting/run.ts';

const started = (
    mode: ScriptMode,
    source: string,
    commands: readonly string[],
): Promise<ScriptRun> => {
    switch (mode) {
        case 'lua':
            return import('./scripting/lua-browser.ts').then(({ startBrowserLua }) =>
                startBrowserLua(source, commands),
            );
        case 'fennel':
            return import('./scripting/fennel-browser.ts').then(({ startBrowserFennel }) =>
                startBrowserFennel(source, commands),
            );
        case 'javascript':
            return import('./scripting/javascript-browser.ts').then(({ startBrowserJavaScript }) =>
                startBrowserJavaScript(source, commands),
            );
        case 'commands':
            return Promise.resolve(failed('a list of commands runs line by line, not here'));
    }
};

export const scriptRun$ = (
    mode: ScriptMode,
    source: string,
    commands: readonly string[],
): Observable<ScriptRun> =>
    new Observable<ScriptRun>(subscriber => {
        const run = started(mode, source, commands);

        run.then(
            each => {
                subscriber.next(each);
            },
            (error: unknown) => {
                subscriber.error(error);
            },
        );
        return () => {
            void run.then(
                each => {
                    each.close();
                },
                () => undefined,
            );
        };
    });
