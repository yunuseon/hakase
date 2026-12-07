import { Observable } from 'rxjs';
import type { ScriptMode } from './model/script.ts';
import { failed, sampledBy, type ScriptRun } from './scripting/run.ts';
import { SCRIPT_COMMANDS } from './language.ts';
import type { ScriptLevels } from './ports.ts';
import type { Sampling } from './model/script.ts';

const started = (
    mode: ScriptMode,
    source: string,
    commands: readonly string[],
    sampling: Sampling | null = null,
): Promise<ScriptRun> => {
    switch (mode) {
        case 'lua':
            return import('./scripting/lua-browser.ts').then(({ startBrowserLua }) =>
                startBrowserLua(source, commands, sampling),
            );
        case 'fennel':
            return import('./scripting/fennel-browser.ts').then(({ startBrowserFennel }) =>
                startBrowserFennel(source, commands, sampling),
            );
        case 'javascript':
            return import('./scripting/javascript-browser.ts').then(({ startBrowserJavaScript }) =>
                startBrowserJavaScript(source, commands, sampling),
            );
        case 'commands':
            return Promise.resolve(failed('a list of commands runs line by line, not here'));
        case 'wgsl':
            return Promise.resolve(
                failed('WGSL is not run: a Shader that follows this script draws it'),
            );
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

export const scriptLevels$: ScriptLevels = (mode, source, sampling) =>
    new Observable<readonly number[] | string>(subscriber => {
        started(mode, source, SCRIPT_COMMANDS, sampling)
            .then(sampledBy)
            .then(
                sampled => {
                    subscriber.next(sampled);
                    subscriber.complete();
                },
                (error: unknown) => {
                    subscriber.next(String(error));
                    subscriber.complete();
                },
            );
    });
