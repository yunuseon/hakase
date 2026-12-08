import { connectChoices$ } from '../../shared/ui/choices.component.ts';
import { controlsSheet } from '../../shared/ui/controls.component.ts';
import { html } from 'lit-html';
import { Icon, ListenIcon } from '../../shared/ui/icon.component.ts';
import { ICONS } from '../../shared/ui/icons.ts';
import { mountView, type Rendering } from '../../lib/lit.ts';
import { merge, type Observable } from 'rxjs';
import { distinctUntilChanged, map, mergeMap, tap } from 'rxjs/operators';
import { requireChild, styleSheet } from '../../lib/dom.ts';
import { fromElementEvent$ } from '../../lib/rx.ts';
import { isStageView, STAGE_VIEWS, type StageView } from '../../model/stage.ts';
import css from './stage.css?inline';

const sheet = styleSheet(css);

const PAUSE = 'M8 5h3v14H8zM13 5h3v14h-3z';

const TEMPLATE = () =>
    html`<div class="bar">
            <button class="ui-listen play" type="button" aria-pressed="false">
                <span class="to-play">${Icon(ICONS.play)}</span
                ><span class="to-pause">${Icon(PAUSE)}</span><span class="word">Play</span>
            </button>
            <button
                class="ui-listen listen"
                type="button"
                aria-pressed="false"
                title="Listen: every sound plays while its clock does"
            >
                ${ListenIcon()}<span>Listen</span>
            </button>
            <div class="ui-choices views" role="radiogroup" aria-label="stage or export">
                ${STAGE_VIEWS.map(
                    view =>
                        html`<label class="ui-segment"
                            ><input type="radio" name="view" .value=${view} /><span
                                >${view === 'stage' ? 'play' : 'export'}</span
                            ></label
                        >`,
                )}
            </div>
        </div>
        <div class="pins" data-view="stage">
            <slot name="pins"></slot>
            <p class="ui-hint empty">
                Drag the name of any control in another window onto this one to play it from here.
            </p>
        </div>
        <div class="export" data-view="export"><slot name="export"></slot></div>`;

export class HksStage extends HTMLElement {
    readonly toggles$: Observable<void>;
    readonly listens$: Observable<void>;
    readonly views$: Observable<StageView>;

    private readonly shadow: ShadowRoot;
    private readonly rendering: Rendering;

    constructor() {
        super();

        const shadow = this.attachShadow({ mode: 'open' });
        this.shadow = shadow;
        shadow.adoptedStyleSheets = [controlsSheet, sheet];
        this.rendering = mountView(shadow, () => TEMPLATE());

        this.toggles$ = fromElementEvent$(requireChild(shadow, '.play'), 'click').pipe(
            map(() => undefined),
        );
        this.listens$ = fromElementEvent$(requireChild(shadow, '.listen'), 'click').pipe(
            map(() => undefined),
        );
        this.views$ = fromElementEvent$(requireChild(shadow, '.views'), 'change').pipe(
            mergeMap(({ target }) =>
                target instanceof HTMLInputElement && isStageView(target.value)
                    ? [target.value]
                    : [],
            ),
        );
    }

    connect$(
        playing$: Observable<boolean | null>,
        listening$: Observable<boolean>,
        view$: Observable<StageView>,
        pinned$: Observable<number>,
    ): Observable<void> {
        const shadow = this.shadow;
        const play = requireChild(shadow, '.play');
        const word = requireChild(shadow, '.play .word');
        const listen = requireChild(shadow, '.listen');
        const empty = requireChild(shadow, '.empty');

        return merge(
            this.rendering.lifetime$,
            connectChoices$(shadow),
            playing$.pipe(
                distinctUntilChanged(),
                tap(playing => {
                    play.hidden = playing === null;
                    play.setAttribute('aria-pressed', String(playing === true));
                    word.textContent = playing === true ? 'Pause' : 'Play';
                }),
            ),
            listening$.pipe(
                distinctUntilChanged(),
                tap(on => {
                    listen.setAttribute('aria-pressed', String(on));
                }),
            ),
            view$.pipe(
                distinctUntilChanged(),
                tap(view => {
                    for (const input of shadow.querySelectorAll('.views input')) {
                        if (input instanceof HTMLInputElement) {
                            input.checked = input.value === view;
                        }
                    }

                    for (const pane of shadow.querySelectorAll('[data-view]')) {
                        if (pane instanceof HTMLElement) {
                            pane.hidden = pane.dataset['view'] !== view;
                        }
                    }
                }),
            ),
            pinned$.pipe(
                distinctUntilChanged(),
                tap(count => {
                    empty.hidden = count > 0;
                }),
            ),
        ).pipe(map(() => undefined));
    }
}

customElements.define('hks-stage', HksStage);
