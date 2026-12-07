import { describe, expect, it } from 'vitest';
import { welcomeOf } from './welcome.ts';

describe('the welcome', () => {
    it('invites only on an empty canvas', () => {
        expect(welcomeOf(0).shown).toBe(true);
        expect(welcomeOf(1).shown).toBe(false);
    });
});
