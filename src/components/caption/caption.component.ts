import { html } from 'lit-html';
import { animationFrames, merge, Observable, of } from 'rxjs';
import { distinctUntilChanged, filter, map, mergeMap, scan, switchMap, tap } from 'rxjs/operators';
import { renderView, type RenderView } from '../../lib/lit.ts';
import { isEditable, requireChild, styleSheet } from '../../lib/dom.ts';
import { fromElementEvent$ } from '../../lib/rx.ts';
import { controlsSheet } from '../../shared/ui/controls.component.ts';
import {
    hidden,
    holeAround,
    placedBeside,
    roundedPath,
    sameHole,
    scrimPath,
    type Box,
    type CaptionAsk,
    type CaptionView,
    type Hole,
    type Spot,
} from './caption.ts';
import css from './caption.css?inline';

const sheet = styleSheet(css);

const TEMPLATE = ({ text, key, speaker }: CaptionView) =>
    html`<svg class="scrim" aria-hidden="true">
            <path class="dim" fill-rule="evenodd"></path>
            <path class="ring"></path>
        </svg>
        <section class="caption" aria-live="polite" data-key=${key} data-speaker=${speaker ?? ''}>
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

const shownIn = (element: Element): boolean =>
    element.checkVisibility({ visibilityProperty: true, opacityProperty: true });

const partIn = (root: Element, part: string): Element | null => {
    const roots: (Element | ShadowRoot)[] = [root];

    while (roots.length > 0) {
        const next = roots.shift();

        if (next === undefined) break;
        const found = [...next.querySelectorAll(`[data-part="${CSS.escape(part)}"]`)].find(shownIn);

        if (found !== undefined) return found;
        roots.push(
            ...[...next.querySelectorAll('*')].flatMap(element =>
                element.shadowRoot === null ? [] : [element.shadowRoot],
            ),
        );
        if (next instanceof Element && next.shadowRoot !== null) roots.push(next.shadowRoot);
    }
    return null;
};

const targetOf = (spot: Spot, from: Node): Element | null => {
    const root = from.getRootNode();
    const host =
        (root instanceof ShadowRoot ? root.querySelector(spot.selector) : null) ??
        document.querySelector(spot.selector);

    return host === null ? null : spot.part === null ? host : (partIn(host, spot.part) ?? host);
};

const scaleOf = (element: Element, rect: DOMRect): number =>
    element instanceof HTMLElement && element.offsetWidth > 0
        ? rect.width / element.offsetWidth
        : 1;

const holeOf = (target: Element, host: HTMLElement): Hole => {
    const rect = target.getBoundingClientRect();
    const frame = host.getBoundingClientRect();
    const zoom = scaleOf(host, frame);
    const radius = parseFloat(getComputedStyle(target).borderTopLeftRadius) || 0;

    return holeAround(
        {
            x: (rect.left - frame.left) / zoom,
            y: (rect.top - frame.top) / zoom,
            width: rect.width / zoom,
            height: rect.height / zoom,
        },
        (radius * scaleOf(target, rect)) / zoom,
    );
};

type Placed = { readonly hole: Hole | null; readonly at: Box | null };

const samePlaced = (a: Placed, b: Placed): boolean =>
    sameHole(a.hole, b.hole) &&
    (a.at === b.at || (a.at !== null && b.at !== null && a.at.x === b.at.x && a.at.y === b.at.y));

const sameSpot = (a: Spot | null, b: Spot | null): boolean =>
    a === b || (a !== null && b !== null && a.selector === b.selector && a.part === b.part);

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
        const shadow = this.shadowRoot;
        const section = shadow === null ? null : shadow.querySelector('.caption');
        const dim = shadow === null ? null : shadow.querySelector('.dim');
        const ring = shadow === null ? null : shadow.querySelector('.ring');
        const placed$ = view$.pipe(
            map(({ spot }) => spot),
            distinctUntilChanged(sameSpot),
            switchMap(spot =>
                spot === null
                    ? of<Placed>({ hole: null, at: null })
                    : animationFrames().pipe(
                          scan(
                              (target: Element | null): Element | null =>
                                  target !== null &&
                                  target.isConnected &&
                                  shownIn(target) &&
                                  (spot.part === null ||
                                      target.getAttribute('data-part') === spot.part)
                                      ? target
                                      : targetOf(spot, this),
                              null,
                          ),
                          map((target): Placed => {
                              if (target === null) return { hole: null, at: null };
                              const hole = holeOf(target, this);
                              const view = {
                                  x: 0,
                                  y: 0,
                                  width: this.offsetWidth,
                                  height: this.offsetHeight,
                              };
                              const size =
                                  section instanceof HTMLElement
                                      ? { width: section.offsetWidth, height: section.offsetHeight }
                                      : { width: 0, height: 0 };

                              return {
                                  hole,
                                  at: placedBeside(hole, size, view),
                              };
                          }),
                      ),
            ),
            distinctUntilChanged(samePlaced),
        );

        return merge(
            this.rendering.lifetime$,
            placed$.pipe(
                tap(({ hole, at }) => {
                    this.toggleAttribute('data-spotted', hole !== null);
                    this.toggleAttribute('data-beside', at !== null);
                    if (hole !== null) {
                        dim?.setAttribute(
                            'd',
                            scrimPath(hole, { width: this.offsetWidth, height: this.offsetHeight }),
                        );
                        ring?.setAttribute('d', roundedPath(hole));
                    }
                    if (at !== null) {
                        this.style.setProperty('--at-x', `${at.x}px`);
                        this.style.setProperty('--at-y', `${at.y}px`);
                    }
                }),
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

customElements.define('hks-caption', HksCaption);
