import { BUFFER, STAGE, TEXTURE } from '../lib/gpu.ts';
import { COLOURINGS, EMITTERS, FIELDS, fittedParticle, FLOWS } from '../model/particles.ts';
import type { Driver } from '../shared/curve.ts';
import { particleAt, type ParticlesImage } from '../image.ts';
import { driverAt } from '../shared/signal.ts';
import header from './shaders/particles.wgsl?raw';
import paths from './shaders/particle-paths.wgsl?raw';
import draw from './shaders/particle-draw.wgsl?raw';

export const FIELD_LAYERS = 32;
export const FIELD_SIDE = 96;
const SAMPLES = 256;
const CURVES = 3;
const SETTINGS_BYTES = 112;
const PARTICLE_BYTES = 80;
const SEGMENTS = 7;
const REFERENCE_PIXELS = 512;

export type ParticlePass = {
    readonly advance: GPUComputePipeline;
    readonly advancing: GPUBindGroupLayout;
    readonly drawing: GPUBindGroupLayout;
    readonly draws: (format: GPUTextureFormat) => GPURenderPipeline;
    readonly settings: GPUBuffer;
    readonly curves: GPUBuffer;
    readonly still: GPUTextureView;
};

export const createParticlePass = (device: GPUDevice): ParticlePass => {
    const advancing = device.createBindGroupLayout({
        entries: [
            { binding: 0, visibility: STAGE.COMPUTE, buffer: { type: 'uniform' } },
            {
                binding: 1,
                visibility: STAGE.COMPUTE,
                texture: { sampleType: 'float', viewDimension: '2d-array' },
            },
            { binding: 2, visibility: STAGE.COMPUTE, sampler: { type: 'filtering' } },
            { binding: 3, visibility: STAGE.COMPUTE, buffer: { type: 'read-only-storage' } },
            { binding: 4, visibility: STAGE.COMPUTE, buffer: { type: 'storage' } },
        ],
    });
    const drawing = device.createBindGroupLayout({
        entries: [
            {
                binding: 0,
                visibility: STAGE.VERTEX | STAGE.FRAGMENT,
                buffer: { type: 'uniform' },
            },
            { binding: 1, visibility: STAGE.VERTEX, buffer: { type: 'read-only-storage' } },
            { binding: 2, visibility: STAGE.FRAGMENT, texture: { sampleType: 'float' } },
            { binding: 3, visibility: STAGE.FRAGMENT, sampler: { type: 'filtering' } },
        ],
    });
    const drawModule = device.createShaderModule({ code: `${header}\n${draw}` });
    const made = new Map<GPUTextureFormat, GPURenderPipeline>();
    const still = device.createTexture({
        size: { width: 1, height: 1, depthOrArrayLayers: 1 },
        format: 'rgba8unorm',
        usage: TEXTURE.TEXTURE_BINDING,
    });

    return {
        advance: device.createComputePipeline({
            layout: device.createPipelineLayout({ bindGroupLayouts: [advancing] }),
            compute: {
                module: device.createShaderModule({ code: `${header}\n${paths}` }),
                entryPoint: 'advance',
            },
        }),
        advancing,
        drawing,
        draws: format => {
            const known = made.get(format);

            if (known !== undefined) {
                return known;
            }

            const blend: GPUBlendComponent = {
                srcFactor: 'one',
                dstFactor: 'one-minus-src-alpha',
                operation: 'add',
            };
            const pipeline = device.createRenderPipeline({
                layout: device.createPipelineLayout({ bindGroupLayouts: [drawing] }),
                vertex: { module: drawModule, entryPoint: 'segment' },
                fragment: {
                    module: drawModule,
                    entryPoint: 'dab',
                    targets: [{ format, blend: { color: blend, alpha: blend } }],
                },
                primitive: { topology: 'triangle-list' },
            });
            made.set(format, pipeline);

            return pipeline;
        },
        settings: device.createBuffer({
            size: SETTINGS_BYTES,
            usage: BUFFER.UNIFORM | BUFFER.COPY_DST,
        }),
        curves: device.createBuffer({
            size: SAMPLES * CURVES * 4,
            usage: BUFFER.STORAGE | BUFFER.COPY_DST,
        }),
        still: still.createView({ dimension: '2d-array' }),
    };
};

export const releaseParticlePass = ({ settings, curves }: ParticlePass): void => {
    settings.destroy();
    curves.destroy();
};

export const swarmFor = (device: GPUDevice, held: GPUBuffer | null, count: number): GPUBuffer =>
    held !== null && held.size >= count * PARTICLE_BYTES
        ? held
        : (() => {
              held?.destroy();

              return device.createBuffer({
                  size: Math.max(count, 1) * PARTICLE_BYTES,
                  usage: BUFFER.STORAGE | BUFFER.COPY_SRC,
              });
          })();

const indexOf = (options: readonly string[], value: string): number =>
    Math.max(0, options.indexOf(value));

// Must match struct Settings in particles.wgsl, field for field.
const settingsOf = (
    image: ParticlesImage,
    t: number,
    width: number,
    height: number,
    layers: number,
): ArrayBuffer => {
    const { particles } = image;
    const bytes = new ArrayBuffer(SETTINGS_BYTES);
    const floats = new Float32Array(bytes);
    const ints = new Uint32Array(bytes);
    const aspect = width / height;
    const scale = Math.min(width, height) / REFERENCE_PIXELS;

    floats[0] = t;
    ints[1] = particles.count;
    floats[2] = particleAt(image, 'life', t);
    floats[3] = particleAt(image, 'force', t);
    floats.set(
        [
            particleAt(image, 'scale', t),
            particleAt(image, 'turns', t),
            particleAt(image, 'fall', t),
            particleAt(image, 'spread', t),
        ],
        4,
    );
    floats.set(
        [
            particleAt(image, 'size', t) * scale,
            particleAt(image, 'opacity', t),
            particleAt(image, 'streak', t),
        ],
        8,
    );
    ints[11] = particles.steps;
    floats.set([Math.max(1, aspect), Math.max(1, 1 / aspect), width, height], 12);
    ints.set(
        [
            indexOf(FIELDS, particles.field),
            indexOf(FLOWS, particles.flow),
            indexOf(EMITTERS, particles.emitter),
            indexOf(COLOURINGS, particles.colouring),
            layers > 0 ? 1 : 0,
            image.drivers.burst === null ? 0 : 1,
            Math.max(1, layers),
            SAMPLES,
        ],
        16,
    );
    floats.set([particleAt(image, 'spray', t), particleAt(image, 'shake', t)], 24);

    return bytes;
};

const curveOf = (driver: Driver | null, fallback: number, read: (value: number) => number) =>
    Array.from({ length: SAMPLES }, (_, index) =>
        driver === null ? fallback : read(driverAt(driver, (index + 0.5) / SAMPLES)),
    );

// Over the whole loop, not now: a grain's path reads the mode at each of its steps, so a new note moves the sand.
const curvesOf = ({ drivers, particles }: ParticlesImage): Float32Array =>
    Float32Array.from([
        ...curveOf(drivers.burst, 1, value => value),
        ...curveOf(drivers.m, particles.m, value => fittedParticle('m', value)),
        ...curveOf(drivers.n, particles.n, value => fittedParticle('n', value)),
    ]);

export type Swarming = {
    readonly image: ParticlesImage;
    readonly swarm: GPUBuffer;
    readonly into: { readonly view: GPUTextureView; readonly format: GPUTextureFormat };
    readonly width: number;
    readonly height: number;
    readonly t: number;
    readonly palette: GPUTextureView;
    readonly sampler: GPUSampler;
    readonly bilinear: GPUSampler;
    readonly field: { readonly view: GPUTextureView; readonly layers: number } | null;
    readonly backdrop: readonly [number, number, number];
};

export const swarmed = (
    device: GPUDevice,
    pass: ParticlePass,
    { image, swarm, into, width, height, t, palette, sampler, bilinear, field, backdrop }: Swarming,
): void => {
    const { count, streak } = image.particles;
    device.queue.writeBuffer(
        pass.settings,
        0,
        settingsOf(image, t, width, height, field?.layers ?? 0),
    );
    device.queue.writeBuffer(pass.curves, 0, curvesOf(image));

    const encoder = device.createCommandEncoder();
    const compute = encoder.beginComputePass();
    compute.setPipeline(pass.advance);
    compute.setBindGroup(
        0,
        device.createBindGroup({
            layout: pass.advancing,
            entries: [
                { binding: 0, resource: { buffer: pass.settings } },
                { binding: 1, resource: field?.view ?? pass.still },
                { binding: 2, resource: bilinear },
                { binding: 3, resource: { buffer: pass.curves } },
                { binding: 4, resource: { buffer: swarm } },
            ],
        }),
    );
    compute.dispatchWorkgroups(Math.ceil(count / 64));
    compute.end();

    const render = encoder.beginRenderPass({
        colorAttachments: [
            {
                view: into.view,
                loadOp: 'clear',
                clearValue: { r: backdrop[0], g: backdrop[1], b: backdrop[2], a: 1 },
                storeOp: 'store',
            },
        ],
    });
    render.setPipeline(pass.draws(into.format));
    render.setBindGroup(
        0,
        device.createBindGroup({
            layout: pass.drawing,
            entries: [
                { binding: 0, resource: { buffer: pass.settings } },
                { binding: 1, resource: { buffer: swarm } },
                { binding: 2, resource: palette },
                { binding: 3, resource: sampler },
            ],
        }),
    );
    render.draw(6, count * (streak > 0 ? SEGMENTS : 1));
    render.end();
    device.queue.submit([encoder.finish()]);
};
