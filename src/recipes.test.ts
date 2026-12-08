import { LuaFactory } from 'wasmoon';
import { newQuickJSAsyncWASMModuleFromVariant } from 'quickjs-emscripten-core';
import variant from '@jitl/quickjs-wasmfile-release-asyncify';
import { describe, expect, it } from 'vitest';
import { RECIPES } from './recipes.ts';
import { startLua } from './scripting/lua.ts';
import { startJavaScript } from './scripting/javascript.ts';
import { sampledBy } from './scripting/run.ts';
import type { Sampling } from './model/script.ts';
import { CURVE_SAMPLES } from './shared/curve.ts';
import { notesOf } from './model/voice.ts';
import { waveAt, waveOf } from './shared/signal.ts';

describe('Code a rhythm', () => {
    const recipe = RECIPES.find(({ id }) => id === 'starter-code');
    const scripts = new Map(recipe?.held.scripts);
    const voice = new Map(recipe?.held.voices).get('keys');
    const swell = waveOf(new Map(recipe?.held.signals), 'swell');
    const rhythm = scripts.get('rhythm');
    const tune = scripts.get('tune');
    const sampling = (a: (t: number) => number): Sampling => ({
        count: CURVE_SAMPLES,
        inputs: {
            a: Array.from({ length: CURVE_SAMPLES }, (_, index) => a(index / CURVE_SAMPLES)),
        },
    });
    const curve = (sampled: readonly number[] | string) => {
        if (typeof sampled === 'string') {
            throw new Error(sampled);
        }
        return { samples: Float32Array.from(sampled) };
    };

    it('plays its Lua rhythm on the marimba, three hits in eight, each on the JavaScript tune', async () => {
        if (rhythm === undefined || tune === undefined || voice === undefined || swell === null) {
            throw new Error('Code a rhythm is missing a part');
        }
        const volume = curve(
            await sampledBy(
                await startLua(
                    new LuaFactory(),
                    rhythm.text,
                    [],
                    sampling(t => waveAt(swell, t)),
                ),
            ),
        );
        const pitch = curve(
            await sampledBy(
                await startJavaScript(
                    () => newQuickJSAsyncWASMModuleFromVariant(variant),
                    tune.text,
                    [],
                    sampling(() => 0),
                ),
            ),
        );
        const played = notesOf({
            voice,
            waves: { pitch, volume, filter: null, pan: null },
            timbre: null,
        });
        const hits = Array.from({ length: 16 }, (_, step) => step)
            .filter(step => (step * 3) % 8 < 3)
            .map(step => step / 16);

        expect(played.map(({ from }) => Number(from.toFixed(4)))).toEqual(hits);
        expect(new Set(played.map(({ semitones }) => semitones)).size).toBe(6);
        expect(Math.max(...played.map(({ velocity }) => velocity))).toBeGreaterThan(
            Math.min(...played.map(({ velocity }) => velocity)) + 0.2,
        );
    });
});
