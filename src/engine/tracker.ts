import { BUFFER, STAGE } from '../lib/gpu.ts';
import type { TrackerImage } from '../image.ts';
import shader from './shaders/tracker.wgsl?raw';

export type TrackerPass = {
    readonly layout: GPUBindGroupLayout;
    readonly draws: (format: GPUTextureFormat) => GPURenderPipeline;
};

export const createTrackerPass = (device: GPUDevice): TrackerPass => {
    const layout = device.createBindGroupLayout({
        entries: [
            { binding: 0, visibility: STAGE.FRAGMENT, buffer: { type: 'uniform' } },
            { binding: 1, visibility: STAGE.FRAGMENT, buffer: { type: 'read-only-storage' } },
            { binding: 2, visibility: STAGE.FRAGMENT, texture: { sampleType: 'float' } },
            { binding: 3, visibility: STAGE.FRAGMENT, sampler: { type: 'filtering' } },
        ],
    });
    const module = device.createShaderModule({ code: shader });
    const made = new Map<GPUTextureFormat, GPURenderPipeline>();

    return {
        layout,
        draws: format => {
            const known = made.get(format);

            if (known !== undefined) {
                return known;
            }

            const pipeline = device.createRenderPipeline({
                layout: device.createPipelineLayout({ bindGroupLayouts: [layout] }),
                vertex: { module, entryPoint: 'fullscreen' },
                fragment: { module, entryPoint: 'shade', targets: [{ format }] },
            });
            made.set(format, pipeline);

            return pipeline;
        },
    };
};

type Tracked = {
    readonly image: TrackerImage;
    readonly t: number;
    readonly into: { readonly view: GPUTextureView; readonly format: GPUTextureFormat };
    readonly width: number;
    readonly height: number;
    readonly palette: GPUTextureView;
    readonly bilinear: GPUSampler;
};

export const tracked = (
    device: GPUDevice,
    pass: TrackerPass,
    { image, t, into, width, height, palette, bilinear }: Tracked,
): void => {
    const look = device.createBuffer({ size: 16, usage: BUFFER.UNIFORM | BUFFER.COPY_DST });
    const cells = device.createBuffer({
        size: Math.max(16, image.cells.byteLength),
        usage: BUFFER.STORAGE | BUFFER.COPY_DST,
    });
    const header = new ArrayBuffer(16);
    new Float32Array(header, 0, 3).set([width, height, t]);
    new Uint32Array(header, 12, 1).set([image.rows]);
    device.queue.writeBuffer(look, 0, header);
    device.queue.writeBuffer(cells, 0, image.cells);

    const encoder = device.createCommandEncoder();
    const render = encoder.beginRenderPass({
        colorAttachments: [
            {
                view: into.view,
                loadOp: 'clear',
                clearValue: { r: 0, g: 0, b: 0, a: 1 },
                storeOp: 'store',
            },
        ],
    });
    render.setPipeline(pass.draws(into.format));
    render.setBindGroup(
        0,
        device.createBindGroup({
            layout: pass.layout,
            entries: [
                { binding: 0, resource: { buffer: look } },
                { binding: 1, resource: { buffer: cells } },
                { binding: 2, resource: palette },
                { binding: 3, resource: bilinear },
            ],
        }),
    );
    render.draw(3);
    render.end();
    device.queue.submit([encoder.finish()]);
    look.destroy();
    cells.destroy();
};
