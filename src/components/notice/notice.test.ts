import { describe, expect, it } from 'vitest';
import { noticed, quiet } from './notice.ts';

describe('a notice', () => {
    it('shows a new text, and fades keeping the last one', () => {
        const shown = noticed(quiet, 'Undid: Opened sketch');

        expect(shown).toEqual({ text: 'Undid: Opened sketch', shown: true });
        expect(noticed(shown, null)).toEqual({ text: 'Undid: Opened sketch', shown: false });
    });
});
