import { html } from 'lit-html';
import { merge, Observable } from 'rxjs';
import { filter, map, mergeMap, tap } from 'rxjs/operators';
import { renderView, type RenderView } from '../../lib/lit.ts';
import { isEditable, requireChild, styleSheet } from '../../lib/dom.ts';
import { fromElementEvent$ } from '../../lib/rx.ts';
import { controlsSheet } from '../../shared/ui/controls.component.ts';
import { hidden, type CaptionAsk, type CaptionView } from './caption.ts';
import css from './caption.css?inline';

const sheet = styleSheet(css);

const TEMPLATE = ({ text, key, speaker }: CaptionView) =>
    html`<section class="caption" aria-live="polite" data-key=${key} data-speaker=${speaker ?? ''}>
        <p class="text">${text}</p>
        <div class="keys">
            <button class="ui-button next" type="button" title="Next (→)">Next →</button
            ><button class="ui-icon end" type="button" title="End (Esc)" aria-label="end">
                <svg viewBox="0 0 12 12" aria-hidden="true">
                    <path d="M3.5 3.5 L8.5 8.5 M8.5 3.5 L3.5 8.5"></path>
                </svg>
            </button>
        </div>
    </section>`;

// The capture phase: the canvas's own → steps sections, and skips a key already claimed.
const keys$ = new Observable<KeyboardEvent>(subscriber => {
    const pressed = (event: KeyboardEvent) => {
        subscriber.next(event);
    };

    window.addEventListener('keydown', pressed, { capture: true });
    return () => {
        window.removeEventListener('keydown', pressed, { capture: true });
    };
});

export class HksCaption extends HTMLElement {
    readonly changes$: Observable<CaptionAsk>;

    private readonly rendering: RenderView<CaptionView>;

    constructor() {
        super();

        const shadow = this.attachShadow({ mode: 'open' });
        shadow.adoptedStyleSheets = [controlsSheet, sheet];
        this.rendering = renderView<CaptionView>(shadow, hidden, TEMPLATE);
        const section = requireChild(shadow, '.caption');
        const asked = (kind: CaptionAsk['kind']): CaptionAsk => ({
            kind,
            key: section.dataset['key'] ?? '',
            speaker:
                section.dataset['speaker'] === '' ? null : (section.dataset['speaker'] ?? null),
        });

        this.changes$ = merge(
            fromElementEvent$(requireChild(shadow, '.next'), 'click').pipe(
                map(() => asked('next')),
            ),
            fromElementEvent$(requireChild(shadow, '.end'), 'click').pipe(map(() => asked('end'))),
            keys$.pipe(
                filter(
                    event =>
                        this.hasAttribute('data-shown') &&
                        !event.metaKey &&
                        !event.ctrlKey &&
                        !event.altKey &&
                        !isEditable(event.composedPath()[0] ?? null),
                ),
                mergeMap(event =>
                    event.key === 'ArrowRight'
                        ? [{ event, ask: asked('next') }]
                        : event.key === 'Escape'
                          ? [{ event, ask: asked('end') }]
                          : [],
                ),
                tap(({ event }) => {
                    event.preventDefault();
                }),
                map(({ ask }) => ask),
            ),
        );
    }

    connect$(view$: Observable<CaptionView>): Observable<void> {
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

customElements.define('hks-caption', HksCaption);
