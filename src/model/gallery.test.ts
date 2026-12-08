import { describe, expect, it } from 'vitest';
import { galleryView, reduceGallery, sizeClassOf, startGallery } from './gallery.ts';
import { STARTERS } from '../starters.ts';
import { attachingOf } from '../attach.ts';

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

    it('opens on its lead, lists the rest smallest first, and filters Create by medium', () => {
        const create = galleryView(startGallery, STARTERS, []);
        const order = ['small', 'medium', 'large'];

        expect(create.cards[0]?.id).toBe('starter-life');
        expect(
            create.cards
                .slice(1)
                .every(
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

    it('puts the recipes a selected window takes first, each as what it would add', () => {
        const learn = reduceGallery(startGallery, { kind: 'tab', tab: 'learn' });
        const attaching = attachingOf(STARTERS, {
            id: 'sketch-1',
            name: 'sketch 1',
            program: 'sketch',
            store: 'sketch-1',
            clock: 'timeline',
        });
        const [first, ...rest] = galleryView(learn, STARTERS, [], attaching).cards;
        const lfo = rest.find(card => card.id === 'starter-lfo') ?? first;

        expect(first?.onto).toBe('sketch 1');
        expect(lfo).toMatchObject({ onto: 'sketch 1', count: 1 });
        expect(rest.filter(card => card.onto === null).length).toBeGreaterThan(0);
        expect(attaching.has('starter-melody')).toBe(false);
    });
});
