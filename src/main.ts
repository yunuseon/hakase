import { defer, EMPTY, merge } from 'rxjs';
import { mergeMap, share } from 'rxjs/operators';
import './styles.css';
import { browserPorts } from './browser-ports.ts';
import { chime$ } from './chime.ts';
import { copied$ } from './clipboard.ts';
import { console$, consoleRuns$, consoleSays$ } from './console-client.ts';
import { door$, doorSays$, lan$, remoteDoor$ } from './door-client.ts';
import { scriptLevels$, scriptRun$ } from './scripting-client.ts';
import { coreOf } from './core.ts';
import { diagnosticsOf } from './graph/diagnostics.graph.ts';
import { rewrites$ } from './rewrites.ts';
import { windowPulses$ } from './window-pulses.ts';
import { draws$, redraws$ } from './engine/draws.ts';
import { scopedOf } from './graph/app-state.graph.ts';
import { pictureFrames$ } from './engine/levels.ts';
import { connectChrome$, mountChrome } from './graph/chrome.graph.ts';
import { documentActions$ } from './graph/document-actions.graph.ts';
import { intentsOf } from './graph/intents.graph.ts';
import { navigationOf } from './graph/navigation.graph.ts';
import { selectionOf } from './graph/selection.graph.ts';
import { stateModeOf } from './graph/state-mode.graph.ts';
import { previewsOf } from './graph/previews.graph.ts';
import { windowsOf, type Told } from './graph/windows.graph.ts';
import { soundOf } from './graph/sound.graph.ts';
import { sound$ } from './sound.ts';
import { workspaceActions$ } from './graph/workspace-actions.graph.ts';
import { terminalOf } from './graph/terminal.graph.ts';
import { spokenOf } from './graph/spoken.graph.ts';

const bootstrap = () => {
    const chrome = mountChrome();
    const intents = intentsOf(
        chrome,
        merge(
            import.meta.env.DEV ? consoleRuns$ : EMPTY,
            defer(() => terminal.terminalRuns$),
        ),
        defer(() => terminal.terminalOpens$),
    );

    // The cycle: windows open from the history their own output folds. Every back edge is read lazily, here and nowhere else.
    const signals$ = defer(() => windows.signals$);
    const inputs$ = defer(() => merge(windows.inputs$, terminal.terminalSignals$));
    const ports = browserPorts();
    const core = coreOf({
        ports,
        inputs$,
        workspaceActions$: defer(() => merge(workspaceActions, terminal.terminalWorkspace$)),
        documentActions$: defer(() =>
            merge(documentActions, terminal.terminalDocuments$, spoken.spokenDocuments$),
        ),
        pictureFrames$,
        scriptLevels$,
    });

    const terminal = terminalOf({
        ...chrome,
        ...core,
        ...intents,
        says$: import.meta.env.DEV ? merge(consoleSays$, doorSays$) : EMPTY,
        surfaces$: defer(() => windows.surfaces$),
        inputs$,
        wall$: ports.wall$,
        lan$: import.meta.env.DEV ? lan$ : EMPTY,
        scriptRun$,
    });
    const spoken = spokenOf({ ...core, surfaces$: terminal.surfaces$, inputs$ });
    const selection = selectionOf({
        ...chrome,
        ...intents,
        ...core,
        signals$,
        inputs$,
        terminalPlaces$: terminal.terminalPlaces$,
        surfaces$: terminal.surfaces$,
    });
    const navigation = navigationOf({ ...chrome, ...intents, ...core, ...selection, inputs$ });
    const stateMode = stateModeOf({ ...chrome, ...core, signals$ });
    const previews = previewsOf({ ...chrome, ...stateMode, ...core });
    const sound = soundOf({ ...chrome, inputs$ });
    const scoped = scopedOf({
        ...core,
        ...sound,
        inputs$,
        report$: defer(() => diagnostics.report$),
        terminal$: terminal.terminal$,
        console$: terminal.console$,
        surfaces$: terminal.surfaces$,
        heard$: spoken.heard$,
        recorded$: spoken.recorded$,
    });
    const windows = windowsOf({
        ...chrome,
        ...core,
        ...selection,
        ...stateMode,
        scoped,
        told$: merge(
            terminal.terminalTold$,
            inputs$.pipe(
                mergeMap(({ input }): Told[] =>
                    input.kind === 'tell' ? [{ to: input.to, change: input.change }] : [],
                ),
            ),
        ),
    });
    const diagnostics = diagnosticsOf(
        {
            ...core.watched,
            windows: windows.signals$,
            rewrites: rewrites$(document.body),
            draws: draws$,
            redraws: redraws$,
        },
        ports,
        import.meta.env.DEV ? windowPulses$ : EMPTY,
    );

    const workspaceActions = workspaceActions$({
        ...chrome,
        ...intents,
        ...core,
        ...selection,
        ...navigation,
        ...stateMode,
        signals$,
        inputs$,
    }).pipe(share());
    const documentActions = documentActions$({
        ...chrome,
        ...intents,
        ...core,
        ...selection,
        ...stateMode,
    }).pipe(share());

    return merge(
        chime$(core.timers$, core.plans$),
        copied$(selection.scripts$),
        sound$(core, sound.listening$, sound.soloed$),
        core.persisted$,
        import.meta.env.DEV ? console$(diagnostics, core, terminal.terminalView$) : EMPTY,
        import.meta.env.DEV ? door$(terminal.answers$) : EMPTY,
        import.meta.env.DEV ? remoteDoor$(terminal.remote$) : EMPTY,
        connectChrome$({
            ...chrome,
            ...intents,
            ...core,
            ...selection,
            ...stateMode,
            ...previews,
            ...sound,
            ...terminal,
        }),
    ).subscribe();
};

bootstrap();
