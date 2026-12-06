import { html } from 'lit-html';
import { repeat } from 'lit-html/directives/repeat.js';
import { EMPTY, merge, type Observable } from 'rxjs';
import { distinctUntilChanged, filter, map, mergeMap, share, tap } from 'rxjs/operators';
import { renderView, type RenderView } from '../../lib/lit.ts';
import { isEditable, requireElement, styleSheet } from '../../lib/dom.ts';
import { fromDocumentEvent$, fromElementEvent$ } from '../../lib/rx.ts';
import { controlsSheet } from '../../shared/ui/controls.component.ts';
import type { TerminalAsk } from '../../model/terminal.ts';
import { shut, type TerminalView } from './terminal.ts';
import css from './terminal.css?inline';

const sheet = styleSheet(css);

const TEMPLATE = ({ open, log, prompt }: TerminalView) =>
    html`<section class="terminal" aria-label="Terminal" ?inert=${!open}>
        <ol class="log" data-scrolls aria-live="polite">
            ${repeat(
                log,
                (_line, index) => index,
                line => html`<li class=${line.kind}>${line.text}</li>`,
            )}
        </ol>
        <form class="line">
            <span class="prompt" aria-hidden="true">${prompt}›</span>
            <input
                class="input"
                type="text"
                aria-label="command"
                spellcheck="false"
                autocomplete="off"
                autocapitalize="off"
            />
        </form>
    </section>`;

// The key left of 1 by its place, so it is ^ on a German keyboard and ` on an American one; the character for input that reports no place.
const TOGGLE = 'Backquote';

export class HksTerminal extends HTMLElement {
    readonly changes$: Observable<TerminalAsk>;

    private readonly rendering: RenderView<TerminalView>;
    private readonly shadow: ShadowRoot;

    constructor(
        windowed = false,
        private readonly focusing = !windowed,
    ) {
        super();
        this.toggleAttribute('data-windowed', windowed);

        const shadow = this.attachShadow({ mode: 'open' });
        this.shadow = shadow;
        shadow.adoptedStyleSheets = [controlsSheet, sheet];
        this.rendering = renderView<TerminalView>(shadow, shut, TEMPLATE);
        const input = requireElement(shadow, '.input', HTMLInputElement);
        const form = requireElement(shadow, '.line', HTMLFormElement);

        this.changes$ = merge(
            (windowed ? EMPTY : fromDocumentEvent$('keydown')).pipe(
                filter(
                    event =>
                        (event.code === TOGGLE || (event.code === '' && event.key === '`')) &&
                        !event.metaKey &&
                        !event.ctrlKey &&
                        !event.altKey &&
                        (event.composedPath()[0] === input ||
                            !isEditable(event.composedPath()[0] ?? null)),
                ),
                tap(event => {
                    event.preventDefault();
                }),
                map((): TerminalAsk => ({ kind: 'toggle' })),
            ),
            fromElementEvent$(form, 'submit').pipe(
                tap(event => {
                    event.preventDefault();
                }),
                map((): TerminalAsk => ({ kind: 'submit', text: input.value })),
            ),
            fromElementEvent$(input, 'keydown').pipe(
                mergeMap((event): { event: KeyboardEvent; ask: TerminalAsk }[] =>
                    event.key === 'ArrowUp' || event.key === 'ArrowDown'
                        ? [
                              {
                                  event,
                                  ask: {
                                      kind: 'recall',
                                      direction: event.key === 'ArrowUp' ? 'up' : 'down',
                                  },
                              },
                          ]
                        : event.key === 'Tab' && !event.shiftKey
                          ? [{ event, ask: { kind: 'complete', text: input.value } }]
                          : event.key === 'Escape' && !windowed
                            ? [{ event, ask: { kind: 'close' } }]
                            : [],
                ),
                tap(({ event }) => {
                    event.preventDefault();
                    event.stopPropagation();
                }),
                map(({ ask }) => ask),
            ),
        ).pipe(share());
    }

    connect$(view$: Observable<TerminalView>): Observable<void> {
        const shadow = this.shadow;
        const input = requireElement(shadow, '.input', HTMLInputElement);
        const log = requireElement(shadow, '.log', HTMLOListElement);

        return merge(
            this.rendering.lifetime$,
            view$.pipe(
                tap(view => {
                    this.rendering.update(view);
                    this.toggleAttribute('data-open', view.open);
                    log.scrollTop = log.scrollHeight;
                }),
            ),
            view$.pipe(
                map(({ open }) => open),
                distinctUntilChanged(),
                tap(open => {
                    if (!this.focusing) return;
                    if (open) {
                        input.focus({ preventScroll: true });
                    } else if (shadow.activeElement === input) {
                        input.blur();
                    }
                }),
            ),
            view$.pipe(
                map(({ draft }) => draft),
                distinctUntilChanged((a, b) => a.version === b.version),
                tap(({ text }) => {
                    input.value = text;
                    input.setSelectionRange(text.length, text.length);
                }),
            ),
        ).pipe(map(() => undefined));
    }
}

customElements.define('hks-terminal', HksTerminal);
