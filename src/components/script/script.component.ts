import { controlsSheet } from '../../shared/ui/controls.component.ts';
import { html } from 'lit-html';
import { mountView, type Rendering } from '../../lib/lit.ts';
import { merge, type Observable } from 'rxjs';
import { filter, map, tap } from 'rxjs/operators';
import { requireChild, requireElement, styleSheet } from '../../lib/dom.ts';
import { fromElementEvent$ } from '../../lib/rx.ts';
import type { Run } from '../../model/script.ts';
import css from './script.css?inline';

const sheet = styleSheet(css);

const TEMPLATE = () =>
    html`<header class="bar">
            <button class="ui-button run" type="button" title="Run every line (⌘↵)">Run</button
            ><button class="ui-button step" type="button" title="Run the next line">Step</button
            ><button class="ui-button stop" type="button" title="Stop a run">Stop</button>
        </header>
        <textarea
            class="ui-field text"
            placeholder='One command a line: place groovebox, wait 1, cd "filter 1", set cutoff 0.3. # starts a comment.'
            aria-label="script"
            spellcheck="false"
            autocomplete="off"
            autocapitalize="off"
        ></textarea>
        <slot name="session" data-detail></slot>`;

export class HksScript extends HTMLElement {
    readonly edits$: Observable<string>;
    readonly runs$: Observable<Run>;

    private readonly text: HTMLTextAreaElement;
    private readonly rendering: Rendering;

    constructor() {
        super();

        const shadow = this.attachShadow({ mode: 'open' });
        shadow.adoptedStyleSheets = [controlsSheet, sheet];
        this.rendering = mountView(shadow, () => TEMPLATE());

        const text = requireElement(shadow, '.text', HTMLTextAreaElement);
        this.text = text;
        this.edits$ = fromElementEvent$(text, 'input').pipe(map(() => text.value));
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

    connect$(text$: Observable<string>): Observable<void> {
        return merge(
            this.rendering.lifetime$,
            text$.pipe(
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
