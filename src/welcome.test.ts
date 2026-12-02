import { describe, expect, it } from 'vitest';
import { STARTERS } from './starters.ts';
import { welcomeOf } from './welcome.ts';

describe('the welcome', () => {
    it('invites only on an empty canvas, with the featured starters as cards', () => {
        const empty = welcomeOf(0, STARTERS);
        const featured = STARTERS.filter(({ featured: shown }) => shown);

        expect(empty.shown).toBe(true);
        expect(empty.cards.map(({ id }) => id)).toEqual(featured.map(({ id }) => id));
        expect(empty.cards[0]?.windows).toHaveLength(featured[0]?.windows.length ?? 0);
        expect(welcomeOf(1, STARTERS).shown).toBe(false);
    });
});
