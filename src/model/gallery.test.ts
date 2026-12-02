import { describe, expect, it } from 'vitest';
import { galleryView, reduceGallery, sizeClassOf, startGallery } from './gallery.ts';
import { STARTERS } from '../starters.ts';

describe('the gallery', () => {
    it('sizes a blueprint by how many windows it opens', () => {
        expect([1, 4, 5, 9, 10, 20].map(sizeClassOf)).toEqual([
            'small',
            'small',
            'medium',
            'medium',
            'large',
            'large',
        ]);
    });

    it('lists a tab smallest first, and filters Create by medium', () => {
        const create = galleryView(startGallery, STARTERS, []);
        const order = ['small', 'medium', 'large'];

        expect(create.cards.length).toBeGreaterThan(0);
        expect(
            create.cards.every(
                (card, index, cards) =>
                    index === 0 ||
                    order.indexOf(card.sizeClass) >=
                        order.indexOf(cards[index - 1]?.sizeClass ?? 'small'),
            ),
        ).toBe(true);
        expect(create.media).toEqual(['sound', 'picture', 'motion']);

        const sound = galleryView(
            reduceGallery(startGallery, { kind: 'medium', medium: 'sound' }),
            STARTERS,
            [],
        );

        expect(sound.cards.every(card => card.medium === 'sound')).toBe(true);
    });

    it('forgets the medium when the tab changes, and says what Mine is for while empty', () => {
        const state = reduceGallery(
            reduceGallery(startGallery, { kind: 'medium', medium: 'sound' }),
            { kind: 'tab', tab: 'mine' },
        );
        const mine = galleryView(state, STARTERS, []);

        expect(state.medium).toBeNull();
        expect(mine.cards).toEqual([]);
        expect(mine.empty).toContain('Save as blueprint');
    });

    it('puts every starter in a tab, and a pick changes nothing', () => {
        const counted = galleryView(startGallery, STARTERS, []).tabs;

        expect(
            counted.filter(({ id }) => id !== 'mine').reduce((sum, { count }) => sum + count, 0),
        ).toBe(STARTERS.length);
        expect(reduceGallery(startGallery, { kind: 'pick', id: 'starter-today' })).toBe(
            startGallery,
        );
    });
});
