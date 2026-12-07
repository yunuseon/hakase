import { readableMessages } from '../components/sketch/gpu/sketch-program.ts';
import header from './shaders/pass.wgsl?raw';
import prelude from './shaders/shader-prelude.wgsl?raw';
import main from './shaders/shader-main.wgsl?raw';
import { FORMAT } from './targets.ts';

const PRELUDE = `${header.trimEnd()}\n${prelude.trimEnd()}`;
export const pictured = (code: string): string => `${prelude}\n${code}\n${main}`;

const PRELUDE_LINES = PRELUDE.split('\n').length;

type ShaderResult =
    | { readonly ok: true; readonly pipeline: GPURenderPipeline }
    | { readonly ok: false; readonly message: string };

export const createShaderPass = async (
    device: GPUDevice,
    layout: GPUBindGroupLayout,
    code: string,
): Promise<ShaderResult> => {
    const module = device.createShaderModule({ code: `${PRELUDE}\n${code}\n${main}` });
    const errors = readableMessages((await module.getCompilationInfo()).messages, PRELUDE_LINES);

    if (errors !== '') {
        return { ok: false, message: errors };
    }

    try {
        return {
            ok: true,
            pipeline: await device.createRenderPipelineAsync({
                layout: device.createPipelineLayout({ bindGroupLayouts: [layout] }),
                vertex: { module, entryPoint: 'fullscreen' },
                fragment: { module, entryPoint: 'main', targets: [{ format: FORMAT }] },
            }),
        };
    } catch (error) {
        return { ok: false, message: error instanceof Error ? error.message : String(error) };
    }
};
