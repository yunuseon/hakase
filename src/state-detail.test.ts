import { describe, expect, it } from 'vitest';
import { stateDetail } from './state-detail.ts';
import type { StoreEntry } from './stores.ts';

const entry = (id: string, program: StoreEntry['program'], name: string): StoreEntry => ({
    id,
    program,
    name,
    kept: true,
    copy: null,
    clock: null,
});

describe('the line under a state', () => {
    const stores = [
        entry('ascii', 'shader', 'ASCII'),
        entry('donut', 'sketch', 'Donut'),
        entry('glitch', 'shader', 'Glitch'),
        entry('zoom', 'signal', 'Zoom'),
    ];
    const linked = new Map([
        ['ascii', { sources: { a: 'donut', b: null, k1: 'zoom' } }],
        ['glitch', { sources: { a: 'ascii' } }],
    ]);

    it('says what it reads and what reads it', () => {
        expect(stateDetail('ascii', stores, [], linked)).toBe('← Donut, Zoom · → Glitch');
    });

    it('names a reader with no state by its program, and keeps a long list short', () => {
        const output = {
            program: 'output' as const,
            store: 'output',
            follows: { in: { kind: 'shader' as const, store: 'glitch' } },
        };
        const many = new Map([
            ['glitch', { sources: { a: 'ascii', b: 'donut', k1: 'zoom', k2: 'other' } }],
        ]);

        expect(stateDetail('glitch', stores, [output], many)).toBe('← ASCII, Donut +2 · → output');
    });
});
