import { controlsSheet } from '../../shared/ui/controls.component.ts';
import { html } from 'lit-html';
import { renderView, type RenderView } from '../../lib/lit.ts';
import { merge, type Observable } from 'rxjs';
import { distinctUntilChanged, filter, map, mergeMap, tap } from 'rxjs/operators';
import { requireChild, requireElement, styleSheet } from '../../lib/dom.ts';
import { fromElementEvent$ } from '../../lib/rx.ts';
import { connectChoices$ } from '../../shared/ui/choices.component.ts';
import {
    emptyScript,
    isScriptMode,
    type Run,
    type Script,
    type ScriptMode,
} from '../../model/script.ts';
import css from './script.css?inline';

const sheet = styleSheet(css);

const PLACEHOLDERS: Readonly<Record<ScriptMode, string>> = {
    commands:
        'One command a line: place groovebox, wait 1, cd "filter 1", set cutoff 0.3. # starts a comment.',
    lua: 'Lua: for i = 1, 8 do open("signal", { as = "S" .. i }) end',
    fennel: 'Fennel: (for [i 1 8] (open :signal {:as (.. :S i)}))',
    javascript: "JavaScript: windows('sketch').forEach(({ name }) => set(name, 'trails', 0.5))",
};

const MODES: readonly { readonly mode: ScriptMode; readonly label: string }[] = [
    { mode: 'commands', label: 'Commands' },
    { mode: 'lua', label: 'Lua' },
    { mode: 'fennel', label: 'Fennel' },
    { mode: 'javascript', label: 'JavaScript' },
];

const TEMPLATE = (mode: ScriptMode) =>
    html`<header class="bar">
            <button class="ui-button run" type="button" title="Run the script (⌘↵)">Run</button
            ><button
                class="ui-button step"
                type="button"
                title="Run the next line"
                ?disabled=${mode !== 'commands'}
            >
                Step</button
            ><button class="ui-button stop" type="button" title="Stop a run">Stop</button>
            <div class="ui-choices modes" role="radiogroup" aria-label="written in">
                ${MODES.map(
                    choice =>
                        html`<label class="ui-segment"
                            ><input
                                type="radio"
                                name="mode"
                                value=${choice.mode}
                                .checked=${choice.mode === mode}
                            /><span>${choice.label}</span></label
                        >`,
                )}
            </div>
        </header>
        <textarea
            class="ui-field text"
            placeholder=${PLACEHOLDERS[mode]}
            aria-label="script"
            spellcheck="false"
            autocomplete="off"
            autocapitalize="off"
        ></textarea>
        <slot name="session" data-detail></slot>`;

export class HksScript extends HTMLElement {
    readonly edits$: Observable<string>;
    readonly runs$: Observable<Run>;
    readonly modes$: Observable<ScriptMode>;

    private readonly shadow: ShadowRoot;
    private readonly text: HTMLTextAreaElement;
    private readonly rendering: RenderView<ScriptMode>;

    constructor() {
        super();

        const shadow = this.attachShadow({ mode: 'open' });
        shadow.adoptedStyleSheets = [controlsSheet, sheet];
        this.shadow = shadow;
        this.rendering = renderView(shadow, emptyScript.mode, TEMPLATE);

        const text = requireElement(shadow, '.text', HTMLTextAreaElement);
        this.text = text;
        this.edits$ = fromElementEvent$(text, 'input').pipe(map(() => text.value));
        this.modes$ = fromElementEvent$(requireChild(shadow, '.modes'), 'change').pipe(
            mergeMap(({ target }) =>
                target instanceof HTMLInputElement && isScriptMode(target.value)
                    ? [target.value]
                    : [],
            ),
        );
        this.runs$ = merge(
            fromElementEvent$(requireChild(shadow, '.run'), 'click').pipe(
                map((): Run => ({ kind: 'run' })),
            ),
            fromElementEvent$(text, 'keydown').pipe(
                filter(event => event.key === 'Enter' && (event.metaKey || event.ctrlKey)),
                tap(event => {
                    event.preventDefault();
                }),
                map((): Run => ({ kind: 'run' })),
            ),
            fromElementEvent$(requireChild(shadow, '.step'), 'click').pipe(
                map((): Run => ({ kind: 'step' })),
            ),
            fromElementEvent$(requireChild(shadow, '.stop'), 'click').pipe(
                map((): Run => ({ kind: 'stop' })),
            ),
        );
    }

    connect$(script$: Observable<Script>): Observable<void> {
        return merge(
            this.rendering.lifetime$,
            connectChoices$(this.shadow),
            script$.pipe(
                map(({ mode }) => mode),
                distinctUntilChanged(),
                tap(mode => {
                    this.rendering.update(mode);
                }),
                map(() => undefined),
            ),
            script$.pipe(
                map(({ text }) => text),
                distinctUntilChanged(),
                tap(text => {
                    // Only when it differs: writing the textarea's own text back resets the caret.
                    if (this.text.value !== text) {
                        this.text.value = text;
                    }
                }),
                map(() => undefined),
            ),
        );
    }
}

customElements.define('hks-script', HksScript);
