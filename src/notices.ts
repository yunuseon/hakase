export const NOTICE_MS = 2400;

import type { Timeline } from './timeline.ts';

const more = (count: number) => (count > 1 ? ` and ${String(count - 1)} more` : '');

export const noticeOf = <D, A>(before: Timeline<D, A>, after: Timeline<D, A>): string | null => {
    if (before.steps !== after.steps || before.cursor === after.cursor) {
        return null;
    }
    const back = after.cursor < before.cursor;
    const labels = (
        back
            ? after.steps.slice(after.cursor, before.cursor).reverse()
            : after.steps.slice(before.cursor, after.cursor)
    ).map(({ label }) => label);
    const [first] = back ? labels : labels.slice(-1);

    return first === undefined
        ? null
        : `${back ? 'Undid' : 'Redid'}: ${first}${more(labels.length)}`;
};
