import { Icon } from '../../shared/ui/icon.component.ts';
import { ICONS } from '../../shared/ui/icons.ts';
import { html } from 'lit-html';
import { merge, type Observable } from 'rxjs';
import { debounceTime, map, mergeMap, tap } from 'rxjs/operators';
import { ref } from 'lit-html/directives/ref.js';
import { displayValue, renderView, withValue, type RenderView } from '../../lib/lit.ts';
import { styleSheet } from '../../lib/dom.ts';
import { fromElementEvent$ } from '../../lib/rx.ts';
import { controlsSheet, whys$ } from '../../shared/ui/controls.component.ts';
import { connectSelects$, HksSelect } from '../../shared/select/select.component.ts';
import type { PedalView } from './pedal.ts';
import css from './pedal.css?inline';

const sheet = styleSheet(css);

const empty: PedalView = {
    summary: '',
    knobs: [],
    choices: [],
    choice: '',
    inputs: [],
    code: null,
};

const CODE_HINT =
    'WGSL. Define fn picture(uv: vec2f) -> vec3f, uv 0 to 1 with y up. a(uv) and b(uv) read the inputs, past(uv) the last frame, ramp(x) the theme, light(c) a brightness; k1–k4, t and resolution are in reach.';

const TEMPLATE = (view: PedalView) =>
    html`<p class="summary">${view.summary}</p>
        <ul class="inputs">
            ${view.inputs.map(
                input =>
                    html`<li class="input">
                        ${input.name} · <b>${input.from ?? 'unplugged'}</b>
                    </li>`,
            )}
        </ul>
        ${
            view.code === null
                ? null
                : html`<label class="from" data-detail>
                          <span>code</span>
                          <hks-select
                              class="ui-field"
                              aria-label="code"
                              .value=${view.code.from.current}
                              >${view.code.from.choices.map(
                                  choice =>
                                      html`<option .value=${choice.value}>${choice.label}</option>`,
                              )}</hks-select
                          >
                      </label>
                      ${withValue(
                          view.code.from.follows,
                          follows =>
                              html`<p class="follows" data-detail>
                                  ${
                                      follows.kind === 'script'
                                          ? `Follows the script ${follows.name}.`
                                          : `Follows the built-in ${follows.name}.`
                                  }
                                  ${
                                      follows.kind === 'script'
                                          ? html`<button
                                                type="button"
                                                class="ui-button"
                                                data-edit=${view.code?.from.current ?? ''}
                                            >
                                                ${Icon(ICONS.edit)} Edit
                                            </button>`
                                          : null
                                  }
                                  <button type="button" class="ui-button" data-copy-code>
                                      ${Icon(ICONS.fork)} Edit a copy
                                  </button>
                              </p>`,
                      )}
                      <textarea
                          class="ui-field source"
                          ?readonly=${view.code.from.follows !== null}
                          spellcheck="false"
                          aria-label="shader code"
                          placeholder=${CODE_HINT}
                          data-scrolls
                          data-detail
                          ${ref(element => {
                              if (element instanceof HTMLTextAreaElement && view.code !== null) {
                                  displayValue(element, view.code.text);
                              }
                          })}
                      ></textarea>
                      <pre class="error" ?hidden=${view.code.error === null}>
${view.code.error ?? ''}</pre>`
        }
        <slot data-detail></slot>`;

export class HksPedal extends HTMLElement {
    readonly whys$: Observable<string> = whys$(this);
    readonly codes$: Observable<string>;
    readonly sources$: Observable<string>;
    readonly edits$: Observable<string>;
    readonly copies$: Observable<void>;

    private readonly rendering: RenderView<PedalView>;
    private readonly shadow: ShadowRoot;

    constructor() {
        super();

        const shadow = this.attachShadow({ mode: 'open' });
        shadow.adoptedStyleSheets = [controlsSheet, sheet];
        const root = document.createElement('div');
        root.className = 'pedal';
        shadow.append(root);
        this.rendering = renderView(root, empty, TEMPLATE);
        this.shadow = shadow;
        this.sources$ = fromElementEvent$(root, 'change').pipe(
            mergeMap(({ target }) => (target instanceof HksSelect ? [target.value] : [])),
        );
        this.edits$ = fromElementEvent$(root, 'click').pipe(
            mergeMap(({ target }) => {
                const button = target instanceof Element ? target.closest('[data-edit]') : null;
                const store = button?.getAttribute('data-edit');

                return store === null || store === undefined ? [] : [store];
            }),
        );
        this.copies$ = fromElementEvent$(root, 'click').pipe(
            mergeMap(({ target }) =>
                target instanceof Element && target.closest('[data-copy-code]') !== null
                    ? [undefined]
                    : [],
            ),
        );
        this.codes$ = fromElementEvent$(root, 'input').pipe(
            mergeMap(({ target }) => (target instanceof HTMLTextAreaElement ? [target.value] : [])),
            debounceTime(300),
        );
    }

    connect$(view$: Observable<PedalView>): Observable<void> {
        return merge(
            this.rendering.lifetime$,
            connectSelects$(this.shadow),
            view$.pipe(
                tap(view => {
                    this.rendering.update(view);
                }),
                map(() => undefined),
            ),
        );
    }
}

customElements.define('hks-pedal', HksPedal);
