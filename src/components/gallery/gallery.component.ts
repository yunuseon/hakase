import { html } from 'lit-html';
import { repeat } from 'lit-html/directives/repeat.js';
import { EMPTY, fromEvent, merge, of, type Observable } from 'rxjs';
import { filter, finalize, map, mergeMap, share, tap } from 'rxjs/operators';
import { renderView, type RenderView } from '../../lib/lit.ts';
import { requireChild, styleSheet, visibleViewport } from '../../lib/dom.ts';
import { fromDocumentEvent$, fromElementEvent$, visibleViewport$ } from '../../lib/rx.ts';
import { connectChoices$ } from '../../shared/ui/choices.component.ts';
import { controlsSheet } from '../../shared/ui/controls.component.ts';
import { Footprint, Icon } from '../../shared/ui/icon.component.ts';
import { popupPlacement } from '../../shared/select/select.ts';
import {
    isGalleryTab,
    isMedium,
    type GalleryEvent,
    type GalleryView,
} from '../../model/gallery.ts';
import css from './gallery.css?inline';

const sheet = styleSheet(css);

type GalleryKey = { readonly title: string; readonly icon: string };

type Shown = { readonly key: GalleryKey; readonly view: GalleryView };

const nothing: Shown = {
    key: { title: '', icon: '' },
    view: { tab: 'create', medium: null, tabs: [], media: [], cards: [], empty: null },
};

const WIDTH = 720;

const TEMPLATE = ({ key, view }: Shown) =>
    html`<button
            class="key"
            type="button"
            aria-haspopup="dialog"
            aria-label=${key.title}
            title=${key.title}
        >
            ${Icon(key.icon)}
        </button>
        <div class="panel ui-glass" popover="manual" role="dialog" aria-label=${key.title}>
            <div class="head">
                <div class="tabs" role="tablist" aria-label="Kinds">
                    ${repeat(
                        view.tabs,
                        ({ id }) => id,
                        ({ id, title, count }) =>
                            html`<button
                                class="tab"
                                type="button"
                                role="tab"
                                data-tab=${id}
                                aria-selected=${String(id === view.tab)}
                            >
                                ${title}<span class="count">${count}</span>
                            </button>`,
                    )}
                </div>
                <div
                    class="ui-choices media"
                    role="radiogroup"
                    aria-label="Medium"
                    ?hidden=${view.media.length === 0}
                >
                    ${['all', ...view.media].map(
                        medium =>
                            html`<button
                                class="ui-choice"
                                type="button"
                                role="radio"
                                data-medium=${medium}
                                aria-checked=${String(
                                    medium === 'all'
                                        ? view.medium === null
                                        : medium === view.medium,
                                )}
                            >
                                ${medium}
                            </button>`,
                    )}
                </div>
            </div>
            <ul class="cards">
                ${repeat(
                    view.cards,
                    ({ id }) => id,
                    card =>
                        html`<li>
                            <button
                                class="card"
                                type="button"
                                data-blueprint=${card.id}
                                title=${
                                    card.onto === null
                                        ? `Place ${card.name}`
                                        : `Place ${card.name} onto ${card.onto}`
                                }
                            >
                                ${Footprint(card)}
                                <span class="name">${card.name}</span>
                                <span
                                    class="ui-badge size"
                                    data-size=${card.sizeClass}
                                    ?data-onto=${card.onto !== null}
                                    >${card.onto === null ? card.sizeClass : `onto ${card.onto}`} ·
                                    ${card.count}</span
                                >
                                <span class="summary">${card.summary}</span>
                            </button>
                        </li>`,
                )}
            </ul>
            <p class="ui-empty" ?hidden=${view.empty === null}>${view.empty}</p>
        </div>`;

const datum = (event: Event, name: string): string | undefined => {
    const target = event.composedPath()[0];
    const found = target instanceof Element ? target.closest(`[data-${name}]`) : null;

    return found instanceof HTMLElement ? found.dataset[name] : undefined;
};

export class HksGallery extends HTMLElement {
    readonly changes$: Observable<GalleryEvent>;

    private readonly root: ShadowRoot;
    private readonly rendering: RenderView<Shown>;

    constructor() {
        super();

        const root = this.attachShadow({ mode: 'open' });
        this.root = root;
        root.adoptedStyleSheets = [controlsSheet, sheet];
        this.rendering = renderView<Shown>(root, nothing, TEMPLATE);
        this.changes$ = fromElementEvent$(this, 'click').pipe(
            mergeMap((event): GalleryEvent[] => {
                const tab = datum(event, 'tab');
                const medium = datum(event, 'medium');
                const blueprint = datum(event, 'blueprint');

                return tab !== undefined && isGalleryTab(tab)
                    ? [{ kind: 'tab', tab }]
                    : medium !== undefined
                      ? [{ kind: 'medium', medium: isMedium(medium) ? medium : null }]
                      : blueprint !== undefined
                        ? [{ kind: 'pick', id: blueprint }]
                        : [];
            }),
            share(),
        );
    }

    connect$(
        key: GalleryKey,
        view$: Observable<GalleryView>,
        opens$: Observable<unknown>,
    ): Observable<void> {
        const root = this.root;
        const panel = () => requireChild(root, '.panel');
        const trigger = () => requireChild(root, '.key');
        const isOpen = () => panel().matches(':popover-open');
        const place = () => {
            const at = popupPlacement(trigger().getBoundingClientRect(), visibleViewport(), true, {
                width: WIDTH,
                tallest: visibleViewport().height,
            });
            const style = panel().style;
            style.left = `${at.left}px`;
            style.top = at.top === null ? 'auto' : `${at.top}px`;
            style.bottom = at.bottom === null ? 'auto' : `${at.bottom}px`;
            style.width = `${at.width}px`;
            style.maxHeight = `${at.height}px`;
        };
        const open = () => {
            place();
            if (!isOpen() && this.isConnected) {
                panel().showPopover();
                this.toggleAttribute('data-open', true);
                root.querySelector<HTMLElement>('.tab[aria-selected="true"]')?.focus();
            }
        };
        const close = (refocus: boolean) => {
            if (isOpen()) {
                panel().hidePopover();
                this.toggleAttribute('data-open', false);
                if (refocus) {
                    trigger().focus();
                }
            }
        };

        return merge(
            this.rendering.lifetime$,
            view$.pipe(
                tap(view => {
                    this.rendering.update({ key, view });
                }),
            ),
            connectChoices$(root),
            merge(
                fromElementEvent$(this, 'click').pipe(
                    mergeMap(event =>
                        event.composedPath()[0] instanceof Element &&
                        event.composedPath().includes(trigger())
                            ? of(isOpen() ? 'close' : 'open')
                            : EMPTY,
                    ),
                ),
                opens$.pipe(map(() => 'open' as const)),
                this.changes$.pipe(
                    filter(change => change.kind === 'pick'),
                    map(() => 'close' as const),
                ),
                fromDocumentEvent$('pointerdown').pipe(
                    filter(event => !event.composedPath().includes(this)),
                    map(() => 'close' as const),
                ),
            ).pipe(
                tap(intent => {
                    if (intent === 'open') {
                        open();
                    } else {
                        close(false);
                    }
                }),
            ),
            fromElementEvent$(this, 'keydown').pipe(
                filter(event => event.key === 'Escape' && isOpen()),
                tap(event => {
                    event.preventDefault();
                    event.stopPropagation();
                    close(true);
                }),
            ),
            merge(visibleViewport$, fromEvent(window, 'resize')).pipe(
                filter(() => isOpen()),
                tap(() => {
                    place();
                }),
            ),
        ).pipe(
            map(() => undefined),
            finalize(() => {
                close(false);
            }),
        );
    }
}

customElements.define('hks-gallery', HksGallery);
