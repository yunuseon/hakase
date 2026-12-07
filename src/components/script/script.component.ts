import { controlsSheet } from '../../shared/ui/controls.component.ts';
import { html, svg } from 'lit-html';
import { renderView, type RenderView } from '../../lib/lit.ts';
import { combineLatest, merge, type Observable } from 'rxjs';
import { distinctUntilChanged, filter, map, mergeMap, tap } from 'rxjs/operators';
import { requireChild, requireElement, styleSheet } from '../../lib/dom.ts';
import { fromElementEvent$ } from '../../lib/rx.ts';
import { HksSelect, connectSelects$ } from '../../shared/select/select.component.ts';
import { renderOptions, type SelectChoice } from '../../shared/select/options.component.ts';
import {
    emptyScript,
    isScriptMode,
    type Run,
    type Script,
    type ScriptMode,
} from '../../model/script.ts';
import { hiddenLevel, LEVEL_BOX, type LevelView } from './level.ts';
import css from './script.css?inline';

const sheet = styleSheet(css);

const PLACEHOLDERS: Readonly<Record<ScriptMode, string>> = {
    commands:
        'One command a line: place groovebox, wait 1, cd "filter 1", set cutoff 0.3. # starts a comment.',
    lua: 'Lua: for i = 1, 8 do open("signal", { as = "S" .. i }) end, or make a level: function level(t, inputs) return math.sin(t * math.pi * 2) * inputs.a end',
    fennel: 'Fennel: (for [i 1 8] (open :signal {:as (.. :S i)})), or make a level: (fn _G.level [t inputs] (* t inputs.a))',
    javascript:
        "JavaScript: windows('sketch').forEach(({ name }) => set(name, 'trails', 0.5)), or make a level: function level(t, { a }) { return t * a }",
    wgsl: 'WGSL for a Shader to follow: fn picture(uv: vec2f) -> vec3f { return a(uv); }, with b(), past(), ramp(), t and k1 to k4 as in the Shader pedal.',
};

const MODES: readonly { readonly value: ScriptMode; readonly label: string }[] = [
    { value: 'commands', label: 'Commands' },
    { value: 'lua', label: 'Lua' },
    { value: 'fennel', label: 'Fennel' },
    { value: 'javascript', label: 'JavaScript' },
    { value: 'wgsl', label: 'WGSL' },
];

export type ScriptChoices = {
    readonly choices: readonly SelectChoice[];
    readonly current: string | null;
};

type Bar = { readonly mode: ScriptMode; readonly recorded: readonly string[] | null };

const TEMPLATE = ({ mode, recorded }: Bar) =>
    html`<header class="bar">
            <hks-select class="ui-field scripts" aria-label="script"></hks-select>
            <button class="ui-button run" type="button" title="Run the script (⌘↵)">Run</button
            ><button
                class="ui-button step"
                type="button"
                title="Run the next line"
                data-detail
                ?disabled=${mode !== 'commands'}
            >
                Step</button
            ><button class="ui-button stop" type="button" title="Stop a run">Stop</button
            ><button
                class="ui-button record"
                type="button"
                aria-pressed=${recorded === null ? 'false' : 'true'}
                title=${
                    recorded === null
                        ? 'Record what you do as commands, written here when you stop'
                        : 'Stop recording and write the commands into the script'
                }
                data-detail
            >
                ${
                    recorded === null
                        ? 'Record'
                        : `Stop · ${String(recorded.length)} line${recorded.length === 1 ? '' : 's'}`
                }
            </button>
            <hks-select class="ui-field modes" aria-label="written in" data-detail></hks-select>
        </header>
        <textarea
            class="ui-field text"
            data-scrolls
            placeholder=${PLACEHOLDERS[mode]}
            aria-label="script"
            spellcheck="false"
            autocomplete="off"
            autocapitalize="off"
        ></textarea>
        <figure class="level" data-detail></figure>
        <slot name="session" data-detail></slot>`;

const LEVEL = (view: LevelView) =>
    view.shown
        ? view.error === null
            ? html`<svg
                      viewBox="0 0 ${LEVEL_BOX.width} ${LEVEL_BOX.height}"
                      preserveAspectRatio="none"
                      aria-hidden="true"
                  >
                      ${svg`<path class="curve" d=${view.path} vector-effect="non-scaling-stroke"></path>
                      <line class="now" x1=${view.at} x2=${view.at} y1="0" y2=${LEVEL_BOX.height} vector-effect="non-scaling-stroke"></line>`}
                  </svg>
                  <figcaption>
                      <span class="bounds">${view.low} – ${view.high}</span>
                      <output aria-label="level now">${view.value}</output>
                  </figcaption>`
            : html`<figcaption class="error" role="status">${view.error}</figcaption>`
        : null;

export class HksScript extends HTMLElement {
    readonly edits$: Observable<string>;
    readonly runs$: Observable<Run>;
    readonly modes$: Observable<ScriptMode>;
    readonly records$: Observable<void>;
    readonly picks$: Observable<string>;

    private readonly shadow: ShadowRoot;
    private readonly text: HTMLTextAreaElement;
    private readonly rendering: RenderView<Bar>;
    private readonly picker: HksSelect;
    private readonly options: RenderView<readonly SelectChoice[]>;
    private readonly scripts: HksSelect;
    private readonly scriptOptions: RenderView<readonly SelectChoice[]>;
    private readonly level: RenderView<LevelView>;
    private readonly figure: HTMLElement;

    constructor() {
        super();

        const shadow = this.attachShadow({ mode: 'open' });
        shadow.adoptedStyleSheets = [controlsSheet, sheet];
        this.shadow = shadow;
        this.rendering = renderView<Bar>(
            shadow,
            { mode: emptyScript.mode, recorded: null },
            TEMPLATE,
        );

        const text = requireElement(shadow, '.text', HTMLTextAreaElement);
        this.text = text;
        this.edits$ = fromElementEvent$(text, 'input').pipe(map(() => text.value));
        const picker = requireElement(shadow, '.modes', HksSelect);
        this.picker = picker;
        this.options = renderOptions(picker);
        this.options.update(MODES);
        const scripts = requireElement(shadow, '.scripts', HksSelect);
        this.scripts = scripts;
        this.scriptOptions = renderOptions(scripts);
        this.picks$ = fromElementEvent$(scripts, 'change').pipe(map(() => scripts.value));
        this.figure = requireElement(shadow, '.level', HTMLElement);
        this.level = renderView(this.figure, hiddenLevel, LEVEL);
        this.modes$ = fromElementEvent$(picker, 'change').pipe(
            mergeMap(() => (isScriptMode(picker.value) ? [picker.value] : [])),
        );
        this.records$ = fromElementEvent$(requireChild(shadow, '.record'), 'click').pipe(
            map(() => undefined),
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

    connect$(
        script$: Observable<Script>,
        level$: Observable<LevelView>,
        recorded$: Observable<readonly string[] | null>,
        choices$: Observable<ScriptChoices>,
    ): Observable<void> {
        return merge(
            this.scriptOptions.lifetime$,
            choices$.pipe(
                tap(({ choices, current }) => {
                    this.scriptOptions.update(choices);
                    this.scripts.value = current ?? '';
                }),
                map(() => undefined),
            ),
            this.rendering.lifetime$,
            this.level.lifetime$,
            level$.pipe(
                tap(view => {
                    this.figure.hidden = !view.shown;
                    this.level.update(view);
                }),
                map(() => undefined),
            ),
            this.options.lifetime$,
            connectSelects$(this.shadow),
            combineLatest([
                script$.pipe(
                    map(({ mode }) => mode),
                    distinctUntilChanged(),
                ),
                recorded$,
            ]).pipe(
                tap(([mode, recorded]) => {
                    this.rendering.update({ mode, recorded });
                    this.picker.value = mode;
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
