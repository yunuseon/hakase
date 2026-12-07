import { describe, expect, it } from 'vitest';
import type { StoreOption } from '../../layout/frame.ts';
import { scriptChoices, scriptMenu } from './script-menu.ts';

const state = (id: string, name: string, kept: boolean, current = false): StoreOption => ({
    id,
    name,
    colour: '#000',
    users: 1,
    current,
    kept,
});

describe('the script picker', () => {
    it('lists every script by name, and says which are not saved yet', () => {
        expect(
            scriptChoices([state('store-1', 'Tour', true), state('store-2', 'Store 2', false)]),
        ).toEqual([
            { value: 'store-1', label: 'Tour' },
            { value: 'store-2', label: 'Store 2 · unsaved' },
        ]);
        expect(scriptChoices(null)).toEqual([]);
    });

    it('offers to save an unsaved script and to rename a saved one', () => {
        const label = (states: readonly StoreOption[]) =>
            scriptMenu(false, states)[0]?.items[0]?.label;

        expect(label([state('a', 'Store 1', false, true)])).toBe('Save as');
        expect(label([state('a', 'Tour', true, true)])).toBe('Rename');
    });
});
