import { describe, expect, it } from 'vitest';
import {
    builtinCode,
    codeChoicesOf,
    codeScriptsOf,
    literal,
    OWN_CODE,
    shaderOf,
} from './pedal-code.ts';
import { defaultPedal, reducePedal, type Pedal } from './pedals.ts';

const set = (pedal: Pedal, name: string, value: number) =>
    reducePedal(pedal, { kind: 'value', name, value });

describe('a built-in effect', () => {
    it('is its function called from a picture, with its knobs and choice from the pass', () => {
        expect(builtinCode('kaleido')).toContain(
            'return kaleido(uv, knob(0), knob(1), knob(2), knob(3), settings.choice);',
        );
        expect(builtinCode('blur')).toContain('return blur(uv, knob(0), settings.direction);');
        expect(builtinCode('colourmap')).toContain('return colourmap(uv, knob(0), knob(1));');
    });
});

describe('an effect rewritten as a shader', () => {
    it('spreads a knob of another range over its 0 to 1, rounding a whole one', () => {
        const kaleido = set(
            set(
                reducePedal(
                    reducePedal(defaultPedal('kaleido'), { kind: 'choice', choice: 'turn' }),
                    { kind: 'source', param: 'rotate', source: 'saw' },
                ),
                'segments',
                7,
            ),
            'x',
            0.5,
        );
        const shader = shaderOf(kaleido);

        expect(shader?.kind === 'shader' && shader.code).toContain(
            'return kaleido(uv, round(mix(2.0, 12.0, k1)), k2, mix(-1.0, 1.0, k3), mix(-1.0, 1.0, k4), 1);',
        );
        expect(shader?.kind === 'shader' && shader.code).toContain('// k1: segments');
        expect(shader?.values['k1']).toBe(0.5);
        expect(shader?.values['k3']).toBe(0.75);
        expect(shader?.sources['k2']).toBe('saw');
    });

    it('drops the link of a knob it had to spread, whose signal would now mean something else', () => {
        const kaleido = reducePedal(defaultPedal('kaleido'), {
            kind: 'source',
            param: 'segments',
            source: 'saw',
        });

        expect(shaderOf(kaleido)?.sources['k1']).toBeNull();
    });

    it('writes a knob past the fourth as a constant, and keeps a colour map theme', () => {
        const noise = shaderOf(set(defaultPedal('noise'), 'seed', 12));
        const colourmap = shaderOf(
            reducePedal(defaultPedal('colourmap'), { kind: 'choice', choice: 'ember' }),
        );

        expect(noise?.kind === 'shader' && noise.code).toMatch(/k4, 0\.0, 1\.0, 12\.0, 0\);/);
        expect(colourmap?.choice).toBe('ember');
    });

    it('blurs both ways in one pass, since a Shader has one', () => {
        const blur = shaderOf(defaultPedal('blur'));

        expect(blur?.kind === 'shader' && blur.code).toContain('return blurred(uv, k1);');
    });

    it('is nothing for the Shader itself or a sound pedal', () => {
        expect(shaderOf(defaultPedal('shader'))).toBeNull();
        expect(shaderOf(defaultPedal('echo'))).toBeNull();
    });

    it('writes numbers WGSL reads as floats', () => {
        expect(literal(2)).toBe('2.0');
        expect(literal(-0.05)).toBe('-0.05');
    });
});

describe('the scripts a Shader can follow', () => {
    const scripts = codeScriptsOf(
        [
            {
                id: 'store-1',
                program: 'script',
                name: 'Tunnel',
                kept: true,
                copy: null,
                clock: null,
            },
            {
                id: 'store-2',
                program: 'script',
                name: 'Melody',
                kept: true,
                copy: null,
                clock: null,
            },
            { id: 'store-3', program: 'signal', name: 'Wave', kept: true, copy: null, clock: null },
        ],
        new Map([
            ['store-1', { mode: 'wgsl' }],
            ['store-2', { mode: 'lua' }],
        ]),
    );

    it('are the WGSL scripts, after its own code', () => {
        expect(codeChoicesOf(scripts, null)).toEqual({
            choices: [
                { value: OWN_CODE, label: 'its own code' },
                { value: 'store-1', label: 'Tunnel' },
            ],
            current: OWN_CODE,
            follows: null,
        });
    });

    it('keep the one it follows even once it is no longer WGSL', () => {
        const chosen = codeChoicesOf(scripts, 'store-2');

        expect(chosen.choices.map(({ value }) => value)).toEqual([OWN_CODE, 'store-1', 'store-2']);
        expect(chosen.follows).toBe('Melody');
    });
});
