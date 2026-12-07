import { describe, expect, it } from 'vitest';
import { levelView, NO_LEVEL } from './level.ts';

describe('a script level, shown', () => {
    const ramp = Float32Array.from({ length: 256 }, (_, index) => index / 256);

    it('draws the curve within 0 and 1 at least, and reads the moment', () => {
        const view = levelView({ samples: ramp, error: null }, 0.5);

        expect(view.shown).toBe(true);
        expect(view.path.startsWith('M0.00 23.00')).toBe(true);
        expect(view.value).toBe('0.50');
        expect([view.low, view.high]).toEqual(['0.00', '1.00']);
        expect(view.at).toBe(50);
    });

    it('widens past 0 and 1 to what the level reaches', () => {
        const view = levelView({ samples: Float32Array.of(-2, 30), error: null }, 0.9);

        expect([view.low, view.high, view.value]).toEqual(['-2.00', '30.00', '30.00']);
    });

    it('stays out of the way for a script with no level, and says what broke one', () => {
        expect(levelView({ samples: null, error: NO_LEVEL }, 0).shown).toBe(false);
        expect(levelView({ samples: null, error: null }, 0).shown).toBe(false);
        expect(levelView({ samples: null, error: 'script:2: oops' }, 0)).toMatchObject({
            shown: true,
            error: 'script:2: oops',
        });
    });
});
