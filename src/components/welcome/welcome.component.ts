import { html, svg } from 'lit-html';
import { merge, type Observable } from 'rxjs';
import { distinctUntilChanged, filter, map, tap } from 'rxjs/operators';
import { renderView, type RenderView } from '../../lib/lit.ts';
import { styleSheet } from '../../lib/dom.ts';
import { fromElementEvent$ } from '../../lib/rx.ts';
import { controlsSheet } from '../../shared/ui/controls.component.ts';
import { Icon } from '../../shared/ui/icon.component.ts';
import { ICONS } from '../../shared/ui/icons.ts';
import { hidden, type WelcomeView } from './welcome.ts';
import css from './welcome.css?inline';

const sheet = styleSheet(css);

const TEMPLATE = ({ shown }: WelcomeView) =>
    html`<section class="welcome" aria-labelledby="welcome-title" ?hidden=${!shown}>
        <svg class="mark" viewBox="0 0 64 24" aria-hidden="true">
            ${[0, 1, 2, 3, 4, 5, 6, 7].map(
                column =>
                    svg`<circle
                        style=${`--i: ${column}`}
                        cx=${4 + column * 8}
                        cy=${12 + Math.sin(column * 0.9) * 6}
                        r=${1.6 + (column % 3) * 0.5}
                    ></circle>`,
            )}
        </svg>
        <h1 class="title" id="welcome-title">hakase</h1>
        <p class="lead">
            A canvas of small programs that play together: sketches, signals, sounds and gates, each
            wired into the next.
        </p>
        <div class="actions">
            <button type="button" class="ui-button start" data-tour>
                ${Icon(ICONS.play)} Take the tour
            </button>
            <button type="button" class="ui-button" data-everything>
                ${Icon(ICONS.blueprint)} Browse blueprints
            </button>
        </div>
        <p class="hint">
            The tour builds a little patch with you in a few minutes. Or open any program from the
            launcher below.
        </p>
    </section>`;

const clicked$ = (host: HTMLElement, selector: string) =>
    fromElementEvent$(host, 'click').pipe(
        filter(event => {
            const target = event.composedPath()[0];

            return target instanceof Element && target.closest(selector) !== null;
        }),
    );

export class HksWelcome extends HTMLElement {
    readonly tours$: Observable<Event>;
    readonly everything$: Observable<Event>;

    private readonly rendering: RenderView<WelcomeView>;

    constructor() {
        super();

        const shadow = this.attachShadow({ mode: 'open' });
        shadow.adoptedStyleSheets = [controlsSheet, sheet];
        this.rendering = renderView<WelcomeView>(shadow, hidden, TEMPLATE);
        this.tours$ = clicked$(this, '[data-tour]');
        this.everything$ = clicked$(this, '[data-everything]');
    }

    connect$(view$: Observable<WelcomeView>): Observable<void> {
        return merge(
            this.rendering.lifetime$,
            view$.pipe(
                distinctUntilChanged((a, b) => a.shown === b.shown),
                tap(view => this.rendering.update(view)),
            ),
        ).pipe(map(() => undefined));
    }
}

customElements.define('hks-welcome', HksWelcome);
