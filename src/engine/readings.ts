import { BUFFER, MAP, STAGE } from '../lib/gpu.ts';
import type { PictureReading } from '../ports.ts';
import shader from './shaders/reading.wgsl?raw';

const FIELDS = 5;
const SETTINGS_BYTES = 16;

export type ReadingPass = {
    readonly reduce: GPUComputePipeline;
    readonly close: GPUComputePipeline;
    readonly layout: GPUBindGroupLayout;
};

export const createReadingPass = (device: GPUDevice): ReadingPass => {
    const layout = device.createBindGroupLayout({
        entries: [
            { binding: 0, visibility: STAGE.COMPUTE, buffer: { type: 'uniform' } },
            { binding: 1, visibility: STAGE.COMPUTE, texture: { sampleType: 'float' } },
            { binding: 2, visibility: STAGE.COMPUTE, buffer: { type: 'storage' } },
            { binding: 3, visibility: STAGE.COMPUTE, buffer: { type: 'storage' } },
            { binding: 4, visibility: STAGE.COMPUTE, buffer: { type: 'storage' } },
        ],
    });
    const module = device.createShaderModule({ code: shader });
    const pipelineLayout = device.createPipelineLayout({ bindGroupLayouts: [layout] });

    return {
        reduce: device.createComputePipeline({
            layout: pipelineLayout,
            compute: { module, entryPoint: 'reduce' },
        }),
        close: device.createComputePipeline({
            layout: pipelineLayout,
            compute: { module, entryPoint: 'close' },
        }),
        layout,
    };
};

export type Reading = {
    readonly side: number;
    readonly moments: number;
    readonly before: GPUBuffer;
    readonly first: GPUBuffer;
    readonly readings: GPUBuffer;
    readonly settings: GPUBuffer;
};

export const startReading = (device: GPUDevice, side: number, moments: number): Reading => {
    const pixels = side * side * 4;

    return {
        side,
        moments,
        before: device.createBuffer({ size: pixels, usage: BUFFER.STORAGE }),
        first: device.createBuffer({ size: pixels, usage: BUFFER.STORAGE }),
        readings: device.createBuffer({
            size: moments * FIELDS * 4,
            usage: BUFFER.STORAGE | BUFFER.COPY_SRC,
        }),
        settings: device.createBuffer({
            size: SETTINGS_BYTES,
            usage: BUFFER.UNIFORM | BUFFER.COPY_DST,
        }),
    };
};

const run = (
    device: GPUDevice,
    pass: ReadingPass,
    reading: Reading,
    pipeline: GPUComputePipeline,
    moment: number,
    cell: GPUTextureView,
): void => {
    const { settings } = reading;

    // Written before a submit of its own, or every moment's dispatch would read the last moment's number.
    device.queue.writeBuffer(settings, 0, Uint32Array.of(moment, reading.side, 0, 0));
    const encoder = device.createCommandEncoder();
    const compute = encoder.beginComputePass();
    compute.setPipeline(pipeline);
    compute.setBindGroup(
        0,
        device.createBindGroup({
            layout: pass.layout,
            entries: [
                { binding: 0, resource: { buffer: settings } },
                { binding: 1, resource: cell },
                { binding: 2, resource: { buffer: reading.before } },
                { binding: 3, resource: { buffer: reading.first } },
                { binding: 4, resource: { buffer: reading.readings } },
            ],
        }),
    );
    compute.dispatchWorkgroups(1);
    compute.end();
    device.queue.submit([encoder.finish()]);
};

export const reducedInto = (
    device: GPUDevice,
    pass: ReadingPass,
    reading: Reading,
    moment: number,
    cell: GPUTextureView,
): void => {
    run(device, pass, reading, pass.reduce, moment, cell);
};

export const readOut = async (
    device: GPUDevice,
    pass: ReadingPass,
    reading: Reading,
    cell: GPUTextureView,
): Promise<readonly PictureReading[]> => {
    run(device, pass, reading, pass.close, 0, cell);

    const size = reading.moments * FIELDS * 4;
    const staging = device.createBuffer({ size, usage: BUFFER.MAP_READ | BUFFER.COPY_DST });
    const encoder = device.createCommandEncoder();
    encoder.copyBufferToBuffer(reading.readings, 0, staging, 0, size);
    device.queue.submit([encoder.finish()]);
    await staging.mapAsync(MAP.READ);
    const values = new Float32Array(staging.getMappedRange().slice(0));
    staging.unmap();
    staging.destroy();

    return Array.from({ length: reading.moments }, (_, index) => ({
        red: values[index * FIELDS] ?? 0,
        green: values[index * FIELDS + 1] ?? 0,
        blue: values[index * FIELDS + 2] ?? 0,
        brightness: values[index * FIELDS + 3] ?? 0,
        motion: values[index * FIELDS + 4] ?? 0,
    }));
};

export const releaseReading = (reading: Reading): void => {
    [reading.before, reading.first, reading.readings, reading.settings].forEach(buffer => {
        buffer.destroy();
    });
};
