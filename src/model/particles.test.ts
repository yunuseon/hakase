import { describe, expect, it } from 'vitest';
import {
    defaultParticles,
    PARTICLE_EXAMPLES,
    parseParticles,
    reduceParticles,
} from './particles.ts';

describe('particles', () => {
    it('keeps every number in its range and whole where it must be', () => {
        const set = (field: 'count' | 'turns' | 'life', value: number) =>
            reduceParticles(defaultParticles, { kind: 'set', field, value });

        expect(set('count', 5_000_000).count).toBe(200_000);
        expect(set('count', 12_345).count).toBe(12_000);
        expect(set('turns', 2.6).turns).toBe(3);
        expect(set('life', 0).life).toBe(0.02);
        expect(set('life', Number.NaN)).toBe(defaultParticles);
        expect(set('life', defaultParticles.life)).toBe(defaultParticles);
    });

    it('loads an example and keeps what it follows', () => {
        const linked = reduceParticles(defaultParticles, {
            kind: 'source',
            param: 'burst',
            source: 'store-4',
        });
        const sand = PARTICLE_EXAMPLES[1].particles;
        const loaded = reduceParticles(linked, { kind: 'load', particles: sand });

        expect(loaded.field).toBe('picture');
        expect(loaded.sources.burst).toBe('store-4');
    });

    it('reads back what it saves, and falls back field by field', () => {
        const changed = reduceParticles(
            reduceParticles(defaultParticles, { kind: 'emitter', emitter: 'ring' }),
            { kind: 'source', param: 'in', source: 'store-2' },
        );

        expect(parseParticles(JSON.parse(JSON.stringify(changed)))).toEqual(changed);
        expect(parseParticles({ emitter: 'nowhere', count: 'lots', theme: 'x' })).toEqual(
            defaultParticles,
        );
        expect(parseParticles(null)).toBe(defaultParticles);
    });

    it('offers examples that survive a save with every value in range', () => {
        PARTICLE_EXAMPLES.forEach(({ particles }) => {
            const whole = { ...particles, sources: defaultParticles.sources };

            expect(parseParticles(JSON.parse(JSON.stringify(whole)))).toEqual(whole);
        });
    });
});
