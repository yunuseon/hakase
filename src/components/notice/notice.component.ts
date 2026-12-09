import { html } from 'lit-html';
import { concat, EMPTY, merge, of, timer, type Observable } from 'rxjs';
import { map, mergeMap, tap } from 'rxjs/operators';
import { renderView, type RenderView } from '../../lib/lit.ts';
import { styleSheet } from '../../lib/dom.ts';
import { controlsSheet } from '../../shared/ui/controls.component.ts';
import { quiet, type NoticeView } from './notice.ts';
import css from './notice.css?inline';

const sheet = styleSheet(css);

const RECALL_MS = 1400;

const deepFound = (root: Element | ShadowRoot, selector: string): readonly Element[] => [
    ...root.querySelectorAll(selector),
    ...[...root.querySelectorAll('*')].flatMap(element =>
        element.shadowRoot === null ? [] : deepFound(element.shadowRoot, selector),
    ),
];

const TEMPLATE = ({ text }: NoticeView) =>
    html`<p class="note" role="status" aria-live="polite">${text}</p>`;

export class HksNotice extends HTMLElement {
    private readonly rendering: RenderView<NoticeView>;

    constructor() {
        super();

        const shadow = this.attachShadow({ mode: 'open' });
        shadow.adoptedStyleSheets = [controlsSheet, sheet];
        this.rendering = renderView<NoticeView>(shadow, quiet, TEMPLATE);
    }

    connect$(
        view$: Observable<NoticeView>,
        recalled$: Observable<
            readonly { readonly process: string; readonly part: string }[]
        > = EMPTY,
    ): Observable<void> {
        return merge(
            this.rendering.lifetime$,
            recalled$.pipe(
                map(parts =>
                    parts.flatMap(({ process, part }) => {
                        const window = document.querySelector(
                            `hks-window[data-process="${CSS.escape(process)}"]`,
                        );

                        return window === null
                            ? []
                            : deepFound(window, `[data-part="${CSS.escape(part)}"]`);
                    }),
                ),
                mergeMap(rows =>
                    concat(of(true), timer(RECALL_MS).pipe(map(() => false))).pipe(
                        tap(on => {
                            for (const row of rows) {
                                row.toggleAttribute('data-recalled', on);
                            }
                        }),
                    ),
                ),
                map(() => undefined),
            ),
            view$.pipe(
                tap(view => {
                    this.rendering.update(view);
                    this.toggleAttribute('data-shown', view.shown);
                }),
                map(() => undefined),
            ),
        );
    }
}

customElements.define('hks-notice', HksNotice);
