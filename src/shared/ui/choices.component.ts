import { EMPTY, merge, Observable, of } from 'rxjs';
import { map, mergeMap, switchMap, tap } from 'rxjs/operators';
import { fromElementEvent$, observeResize$ } from '../../lib/rx.ts';
import { choiceIndex } from './choices.ts';

const buttonsOf = (group: Element): readonly HTMLButtonElement[] =>
    [...group.querySelectorAll('button[role="radio"]')].filter(
        (button): button is HTMLButtonElement =>
            button instanceof HTMLButtonElement && button.closest('[role="radiogroup"]') === group,
    );
const enabled = (button: HTMLButtonElement): boolean =>
    !button.disabled &&
    button.getAttribute('aria-disabled') !== 'true' &&
    button.closest('[hidden]') === null;
const changed$ = (root: ShadowRoot): Observable<void> =>
    new Observable(subscriber => {
        const observer = new MutationObserver(() => {
            subscriber.next();
        });
        observer.observe(root, {
            subtree: true,
            childList: true,
            attributes: true,
            attributeFilter: ['aria-checked', 'disabled', 'aria-disabled', 'hidden'],
        });
        subscriber.next();
        return () => {
            observer.disconnect();
        };
    });
const chosenIn = (group: Element): HTMLElement | undefined =>
    [
        ...group.querySelectorAll(
            'button[role="radio"][aria-checked="true"], .ui-segment:has(input:checked)',
        ),
    ].find(
        (element): element is HTMLElement =>
            element instanceof HTMLElement && element.closest('.ui-choices') === group,
    );

// offset*, not the client rect: the highlight lives in the group's own units, whatever the canvas zoom.
const slid = (group: HTMLElement): void => {
    const chosen = chosenIn(group);

    if (chosen !== undefined) {
        group.style.setProperty('--chosen-x', `${String(chosen.offsetLeft)}px`);
        group.style.setProperty('--chosen-y', `${String(chosen.offsetTop)}px`);
        group.style.setProperty('--chosen-width', `${String(chosen.offsetWidth)}px`);
        group.style.setProperty('--chosen-height', `${String(chosen.offsetHeight)}px`);
    }
    group.toggleAttribute('data-slides', chosen !== undefined && chosen.offsetWidth > 0);
};

const picked$ = (root: ShadowRoot): Observable<void> =>
    new Observable(subscriber => {
        const picked = () => {
            subscriber.next();
        };

        root.addEventListener('change', picked);
        return () => {
            root.removeEventListener('change', picked);
        };
    });

const slides$ = (root: ShadowRoot): Observable<unknown> =>
    merge(changed$(root), picked$(root)).pipe(
        map(() =>
            [...root.querySelectorAll('.ui-choices')].filter(
                (group): group is HTMLElement => group instanceof HTMLElement,
            ),
        ),
        switchMap(groups =>
            merge(
                of(groups),
                ...groups.map(group => observeResize$(group).pipe(map(() => [group]))),
            ),
        ),
        tap(groups => {
            groups.forEach(slid);
        }),
    );

export const connectChoices$ = (root: ShadowRoot): Observable<void> => {
    const host = root.host;
    if (!(host instanceof HTMLElement)) {
        return EMPTY;
    }
    return merge(
        slides$(root),
        changed$(root).pipe(
            map(() =>
                [...root.querySelectorAll('[role="radiogroup"]')].flatMap(group => {
                    const buttons = buttonsOf(group);
                    const chosen =
                        buttons.find(
                            button =>
                                enabled(button) && button.getAttribute('aria-checked') === 'true',
                        ) ?? buttons.find(enabled);
                    return buttons.map(button => ({
                        button,
                        tabIndex: button === chosen ? 0 : -1,
                    }));
                }),
            ),
            tap(rows => {
                for (const { button, tabIndex } of rows) {
                    button.tabIndex = tabIndex;
                }
            }),
        ),
        fromElementEvent$(host, 'keydown').pipe(
            mergeMap(event => {
                const target = event.composedPath()[0];
                if (
                    event.defaultPrevented ||
                    event.altKey ||
                    event.ctrlKey ||
                    event.metaKey ||
                    !(target instanceof HTMLButtonElement) ||
                    target.getRootNode() !== root ||
                    target.getAttribute('role') !== 'radio'
                ) {
                    return [];
                }
                const group = target.closest('[role="radiogroup"]');
                if (group === null) {
                    return [];
                }
                const buttons = buttonsOf(group);
                const index = choiceIndex(
                    buttons.map(enabled),
                    buttons.indexOf(target),
                    event.key,
                    getComputedStyle(group).direction === 'rtl',
                );
                const button = index === null ? undefined : buttons[index];
                return button === undefined ? [] : [{ event, button }];
            }),
            tap(({ event, button }) => {
                event.preventDefault();
                button.focus();
                button.click();
            }),
        ),
    ).pipe(map(() => undefined));
};
