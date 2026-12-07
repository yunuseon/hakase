import { html } from 'lit-html';
import { combineLatest, merge, type Observable } from 'rxjs';
import { distinctUntilChanged, map, startWith, tap } from 'rxjs/operators';
import { renderView, type RenderView } from '../../lib/lit.ts';
import { styleSheet, viewportSize } from '../../lib/dom.ts';
import { fromDocumentEvent$ } from '../../lib/rx.ts';
import { controlsSheet } from '../../shared/ui/controls.component.ts';
import { hiddenTip, placedAt, type Pointed, type TipView } from './said-tip.ts';
import css from './said-tip.css?inline';

const sheet = styleSheet(css);

const TEMPLATE = ({ lines }: TipView) =>
    html`<code class="tip" role="tooltip">${lines.join('\n')}</code>`;

const marked = (path: readonly EventTarget[], key: 'part' | 'process') =>
    path.flatMap(target =>
        target instanceof HTMLElement && target.dataset[key] !== undefined
            ? [target.dataset[key] ?? '']
            : [],
    )[0];

const pointedBy = (event: PointerEvent): Pointed | null => {
    const path = event.composedPath();
    const part = marked(path, 'part');
    const process = marked(path, 'process');

    return part === undefined || process === undefined
        ? null
        : { process, part, x: event.clientX, y: event.clientY };
};

const samePointed = (a: Pointed | null, b: Pointed | null) =>
    a === b ||
    (a !== null &&
        b !== null &&
        a.process === b.process &&
        a.part === b.part &&
        a.x === b.x &&
        a.y === b.y);

export class HksSaidTip extends HTMLElement {
    readonly pointed$: Observable<Pointed | null>;

    private readonly rendering: RenderView<TipView>;
    private readonly shadow: ShadowRoot;

    constructor() {
        super();

        const shadow = this.attachShadow({ mode: 'open' });
        shadow.adoptedStyleSheets = [controlsSheet, sheet];
        this.shadow = shadow;
        this.rendering = renderView<TipView>(shadow, hiddenTip, TEMPLATE);

        const held$ = merge(
            fromDocumentEvent$('keydown').pipe(map(event => event.altKey)),
            fromDocumentEvent$('keyup').pipe(map(event => event.altKey)),
            fromDocumentEvent$('pointermove').pipe(map(event => event.altKey)),
            fromDocumentEvent$('visibilitychange').pipe(map(() => false)),
        ).pipe(startWith(false), distinctUntilChanged());

        this.pointed$ = combineLatest([
            fromDocumentEvent$('pointermove').pipe(map(pointedBy), startWith(null)),
            held$,
        ]).pipe(
            map(([pointed, held]) => (held ? pointed : null)),
            distinctUntilChanged(samePointed),
        );
    }

    connect$(view$: Observable<TipView>): Observable<void> {
        return merge(
            this.rendering.lifetime$,
            view$.pipe(
                tap(view => {
                    this.rendering.update(view);
                    this.toggleAttribute('data-shown', view.lines.length > 0);
                    const tip = this.shadow.querySelector('.tip');

                    if (tip instanceof HTMLElement && view.lines.length > 0) {
                        const { left, top } = placedAt(
                            view,
                            { width: tip.offsetWidth, height: tip.offsetHeight },
                            viewportSize(),
                        );

                        tip.style.left = `${String(left)}px`;
                        tip.style.top = `${String(top)}px`;
                    }
                }),
                map(() => undefined),
            ),
        );
    }
}

customElements.define('hks-said-tip', HksSaidTip);
