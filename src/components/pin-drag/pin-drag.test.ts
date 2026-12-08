import { describe, expect, it } from 'vitest';
import { chipText, travelled } from './pin-drag.ts';

describe('dragging a control to pin it', () => {
    it('starts only once the pointer has travelled, so a click on a label stays a click', () => {
        expect(travelled({ x: 0, y: 0 }, { x: 3, y: 3 })).toBe(false);
        expect(travelled({ x: 0, y: 0 }, { x: 6, y: 0 })).toBe(true);
    });

    it('says where the control would go', () => {
        expect(chipText('glow', null, false, false)).toEqual({
            text: 'glow: drop on an Output',
            armed: false,
        });
        expect(chipText('glow', 'output 1', false, false)).toEqual({
            text: 'glow → output 1',
            armed: true,
        });
        expect(chipText('glow', null, true, true).armed).toBe(false);
        expect(chipText('glow', null, true, false)).toEqual({ text: 'unpin glow', armed: true });
    });
});
