import type { Sampling } from '../model/script.ts';
import { newQuickJSAsyncWASMModuleFromVariant, newVariant } from 'quickjs-emscripten-core';
import variant from '@jitl/quickjs-wasmfile-release-asyncify';
import wasm from '@jitl/quickjs-wasmfile-release-asyncify/wasm?url';
import { startJavaScript } from './javascript.ts';

const located = newVariant(variant, { wasmLocation: wasm });

export const startBrowserJavaScript = (
    source: string,
    commands: readonly string[],
    sampling: Sampling | null,
) =>
    startJavaScript(
        () => newQuickJSAsyncWASMModuleFromVariant(located),
        source,
        commands,
        sampling,
    );
