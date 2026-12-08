import { describe, expect, it } from 'vitest';
import { SHADER_EXAMPLES } from './shader-examples.ts';
import {
    builtinCode,
    codeChoicesOf,
    codePickOf,
    codeScriptsOf,
    literal,
    OWN_CODE,
    shaderOf,
} from './pedal-code.ts';
import { codeOf, defaultPedal, parsePedal, reducePedal, type Pedal } from './pedals.ts';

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

    it('are its own code, the WGSL scripts, then every built-in example', () => {
        const { choices, current, follows } = codeChoicesOf(scripts, null, null);

        expect(choices.slice(0, 2)).toEqual([
            { value: OWN_CODE, label: 'its own code' },
            { value: 'store-1', label: 'Tunnel' },
        ]);
        expect(choices).toContainEqual({ value: 'example:ascii', label: 'example · ASCII' });
        expect(current).toBe(OWN_CODE);
        expect(follows).toBeNull();
    });

    it('keep the script it follows even once it is no longer WGSL', () => {
        const chosen = codeChoicesOf(scripts, 'store-2', null);

        expect(chosen.choices.map(({ value }) => value).slice(0, 3)).toEqual([
            OWN_CODE,
            'store-1',
            'store-2',
        ]);
        expect(chosen.follows).toEqual({ kind: 'script', name: 'Melody' });
    });

    it('say which example it follows', () => {
        const chosen = codeChoicesOf(scripts, null, 'crt');

        expect(chosen.current).toBe('example:crt');
        expect(chosen.follows).toEqual({ kind: 'example', name: 'CRT' });
    });

    it('read a pick back as own code, an example or a script', () => {
        expect(codePickOf(OWN_CODE)).toEqual({ kind: 'own' });
        expect(codePickOf('example:glitch')).toEqual({ kind: 'example', example: 'glitch' });
        expect(codePickOf('example:nothing')).toEqual({ kind: 'script', store: 'example:nothing' });
        expect(codePickOf('store-1')).toEqual({ kind: 'script', store: 'store-1' });
    });
});

describe('a Shader that follows an example', () => {
    const shader = defaultPedal('shader');
    const following = reducePedal(
        reducePedal(shader, { kind: 'source', param: 'code', source: 'store-1' }),
        { kind: 'example', example: 'ascii' },
    );

    it('draws the example and lets go of any script, keeping its own code', () => {
        expect(codeOf(following)).toBe(SHADER_EXAMPLES.ascii.code);
        expect(following.sources['code']).toBeNull();
        expect(following.kind === 'shader' && following.code).toBe(codeOf(shader));
    });

    it('does not take typing while it follows, and a copy makes it its own', () => {
        expect(reducePedal(following, { kind: 'code', code: 'typed' })).toBe(following);

        const copied = reducePedal(following, { kind: 'own', code: 'copied' });

        expect(codeOf(copied)).toBe('copied');
        expect(copied.kind === 'shader' && copied.example).toBeNull();
    });

    it('lets go of the example when a script is followed', () => {
        const scripted = reducePedal(following, {
            kind: 'source',
            param: 'code',
            source: 'store-1',
        });

        expect(scripted.kind === 'shader' && scripted.example).toBeNull();
    });

    it('is read back from storage, and an unknown example is dropped', () => {
        expect(parsePedal('shader', following)).toEqual(following);
        expect(parsePedal('shader', { ...following, example: 'nothing' })).toMatchObject({
            example: null,
        });
    });
});
