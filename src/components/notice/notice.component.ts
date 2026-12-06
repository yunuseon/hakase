import { html } from 'lit-html';
import { merge, type Observable } from 'rxjs';
import { map, tap } from 'rxjs/operators';
import { renderView, type RenderView } from '../../lib/lit.ts';
import { styleSheet } from '../../lib/dom.ts';
import { controlsSheet } from '../../shared/ui/controls.component.ts';
import { quiet, type NoticeView } from './notice.ts';
import css from './notice.css?inline';

const sheet = styleSheet(css);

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

    connect$(view$: Observable<NoticeView>): Observable<void> {
        return merge(
            this.rendering.lifetime$,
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
