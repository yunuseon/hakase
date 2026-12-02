import { BUFFER, STAGE, TEXTURE } from '../lib/gpu.ts';
import type { Evolved, Front } from '../components/sketch/evolution.ts';
import {
    checkpointEvery,
    chunksOf,
    flightStart,
    FLOCK_COLOURINGS,
    FLOCK_DRIVES,
    fittedFlock,
    flockMoment,
} from '../model/flock.ts';
import { flockAt, sameFlight, type FlockImage } from '../image.ts';
import { driverAt } from '../shared/signal.ts';
import simulation from './shaders/flock.wgsl?raw';
import drawing from './shaders/flock-draw.wgsl?raw';

const SAMPLES = 256;
const SETTINGS_BYTES = 48;
const LOOK_BYTES = 32;
const SLOT = 256;
const STEPS_PER_SUBMIT = 256;
const BIRD_BYTES = 16;
const WORKGROUP = 256;
const REFERENCE_PIXELS = 512;

export type FlockPass = {
    readonly seed: GPUComputePipeline;
    readonly advance: GPUComputePipeline;
    readonly stepping: GPUBindGroupLayout;
    readonly drawing: GPUBindGroupLayout;
    readonly draws: (format: GPUTextureFormat) => GPURenderPipeline;
    readonly ring: GPUBuffer;
    readonly still: GPUTextureView;
};

export const createFlockPass = (device: GPUDevice): FlockPass => {
    const stepping = device.createBindGroupLayout({
        entries: [
            { binding: 0, visibility: STAGE.COMPUTE, buffer: { type: 'uniform' } },
            {
                binding: 1,
                visibility: STAGE.COMPUTE,
                buffer: { type: 'uniform', hasDynamicOffset: true },
            },
            { binding: 2, visibility: STAGE.COMPUTE, buffer: { type: 'read-only-storage' } },
            {
                binding: 3,
                visibility: STAGE.COMPUTE,
                texture: { sampleType: 'float', viewDimension: '2d-array' },
            },
            { binding: 4, visibility: STAGE.COMPUTE, sampler: { type: 'filtering' } },
            { binding: 5, visibility: STAGE.COMPUTE, buffer: { type: 'read-only-storage' } },
            { binding: 6, visibility: STAGE.COMPUTE, buffer: { type: 'storage' } },
        ],
    });
    const drawingLayout = device.createBindGroupLayout({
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
    const module = device.createShaderModule({ code: simulation });
    const drawModule = device.createShaderModule({ code: drawing });
    const layout = device.createPipelineLayout({ bindGroupLayouts: [stepping] });
    const made = new Map<GPUTextureFormat, GPURenderPipeline>();
    const still = device.createTexture({
        size: { width: 1, height: 1, depthOrArrayLayers: 1 },
        format: 'rgba8unorm',
        usage: TEXTURE.TEXTURE_BINDING,
    });

    return {
        seed: device.createComputePipeline({ layout, compute: { module, entryPoint: 'seed' } }),
        advance: device.createComputePipeline({
            layout,
            compute: { module, entryPoint: 'advance' },
        }),
        stepping,
        drawing: drawingLayout,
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
                layout: device.createPipelineLayout({ bindGroupLayouts: [drawingLayout] }),
                vertex: { module: drawModule, entryPoint: 'bird' },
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
        ring: device.createBuffer({
            size: SLOT * STEPS_PER_SUBMIT,
            usage: BUFFER.UNIFORM | BUFFER.COPY_DST,
        }),
        still: still.createView({ dimension: '2d-array' }),
    };
};

export const releaseFlockPass = ({ ring }: FlockPass): void => {
    ring.destroy();
};

type Track = { buffers: readonly [GPUBuffer, GPUBuffer] | null; evolved: Evolved | null };

export type Flight = {
    image: FlockImage | null;
    seconds: number;
    readonly main: Track;
    readonly ghost: Track;
    readonly settings: GPUBuffer;
    readonly curves: GPUBuffer;
    readonly looks: readonly [GPUBuffer, GPUBuffer];
    readonly checkpoints: Map<number, GPUBuffer>;
    every: number;
    used: number;
};

const lookBuffer = (device: GPUDevice) =>
    device.createBuffer({ size: LOOK_BYTES, usage: BUFFER.UNIFORM | BUFFER.COPY_DST });

export const createFlight = (device: GPUDevice): Flight => ({
    image: null,
    seconds: 0,
    main: { buffers: null, evolved: null },
    ghost: { buffers: null, evolved: null },
    settings: device.createBuffer({
        size: SETTINGS_BYTES,
        usage: BUFFER.UNIFORM | BUFFER.COPY_DST,
    }),
    curves: device.createBuffer({
        size: SAMPLES * FLOCK_DRIVES.length * 4,
        usage: BUFFER.STORAGE | BUFFER.COPY_DST,
    }),
    looks: [lookBuffer(device), lookBuffer(device)],
    checkpoints: new Map(),
    every: 60,
    used: 0,
});

const forgotten = (flight: Flight): void => {
    flight.checkpoints.forEach(buffer => {
        buffer.destroy();
    });
    flight.checkpoints.clear();
};

export const releaseFlight = (flight: Flight): void => {
    [flight.main, flight.ghost].forEach(track => {
        track.buffers?.forEach(buffer => {
            buffer.destroy();
        });
    });
    forgotten(flight);
    flight.settings.destroy();
    flight.curves.destroy();
    flight.looks.forEach(buffer => {
        buffer.destroy();
    });
};

// Must match struct Settings in flock.wgsl, field for field.
const settingsOf = (image: FlockImage, seconds: number, pictured: boolean, layers: number) => {
    const { flock } = image;
    const bytes = new ArrayBuffer(SETTINGS_BYTES);
    const floats = new Float32Array(bytes);
    const ints = new Uint32Array(bytes);
    const perLoop = Math.max(1, seconds * flock.rate);

    ints[0] = flock.count;
    floats.set([1 / flock.rate, flock.radius, flock.turn, flock.wander], 1);
    ints.set([pictured ? 1 : 0, Math.max(1, layers), SAMPLES], 5);
    floats.set([perLoop, Math.round(flock.warm * perLoop)], 8);

    return bytes;
};

const curvesOf = ({ drivers, flock }: FlockImage): Float32Array<ArrayBuffer> =>
    Float32Array.from(
        FLOCK_DRIVES.flatMap(drive =>
            Array.from({ length: SAMPLES }, (_, index) => {
                const driver = drivers[drive];

                return driver === null
                    ? flock[drive]
                    : fittedFlock(drive, driverAt(driver, (index + 0.5) / SAMPLES));
            }),
        ),
    );

const tracked = (device: GPUDevice, track: Track, count: number) => {
    const size = Math.max(count, 1) * BIRD_BYTES;

    if (track.buffers === null || track.buffers[0].size !== size) {
        track.buffers?.forEach(buffer => {
            buffer.destroy();
        });
        const made = () => device.createBuffer({ size, usage: BUFFER.STORAGE | BUFFER.COPY_SRC });
        track.buffers = [made(), made()];
        track.evolved = null;
    }

    return track.buffers;
};

const other = (front: Front): Front => (front === 0 ? 1 : 0);

const savedAt = (device: GPUDevice, flight: Flight, step: number, size: number): GPUBuffer => {
    const known = flight.checkpoints.get(step);

    if (known !== undefined) {
        return known;
    }

    const made = device.createBuffer({
        size,
        usage: BUFFER.STORAGE | BUFFER.COPY_DST | BUFFER.COPY_SRC,
    });
    flight.checkpoints.set(step, made);

    return made;
};

const stepped = (
    device: GPUDevice,
    pass: FlockPass,
    flight: Flight,
    track: Track,
    count: number,
    field: GPUTextureView,
    bilinear: GPUSampler,
    target: number,
): GPUBuffer => {
    const buffers = tracked(device, track, count);
    const begin = flightStart(track.evolved?.step ?? null, flight.checkpoints.keys(), target);
    const front: Front = begin.kind === 'own' ? (track.evolved?.front ?? 0) : 0;
    const from = begin.kind === 'seed' ? -1 : begin.step;

    if (from === target && begin.kind === 'own') {
        return buffers[front];
    }

    const groups = ([0, 1] as const).map(at =>
        device.createBindGroup({
            layout: pass.stepping,
            entries: [
                { binding: 0, resource: { buffer: flight.settings } },
                { binding: 1, resource: { buffer: pass.ring, size: 16 } },
                { binding: 2, resource: { buffer: flight.curves } },
                { binding: 3, resource: field },
                { binding: 4, resource: bilinear },
                { binding: 5, resource: { buffer: buffers[at] } },
                { binding: 6, resource: { buffer: buffers[other(at)] } },
            ],
        }),
    );
    const steps = Array.from({ length: target - from }, (_, index) => from + 1 + index);
    const workgroups = Math.ceil(count / WORKGROUP);
    const size = buffers[0].size;
    const saved = begin.kind === 'saved' ? flight.checkpoints.get(begin.step) : undefined;

    const end = chunksOf(steps, flight.every, STEPS_PER_SUBMIT).reduce<Front>(
        (at, chunk, index) => {
            const slots = new Uint32Array((SLOT / 4) * chunk.length);
            chunk.forEach((step, slot) => {
                slots[(SLOT / 4) * slot] = step;
            });
            device.queue.writeBuffer(pass.ring, 0, slots);

            const encoder = device.createCommandEncoder();

            if (index === 0 && saved !== undefined) {
                encoder.copyBufferToBuffer(saved, 0, buffers[0], 0, size);
            }

            const compute = encoder.beginComputePass();
            const after = chunk.reduce<Front>((reading, step, slot) => {
                compute.setPipeline(step === 0 ? pass.seed : pass.advance);
                compute.setBindGroup(0, groups[reading] ?? null, [slot * SLOT]);
                compute.dispatchWorkgroups(workgroups);

                return other(reading);
            }, at);
            compute.end();

            const last = chunk[chunk.length - 1] ?? 0;

            if (last % flight.every === 0 && !flight.checkpoints.has(last)) {
                encoder.copyBufferToBuffer(
                    buffers[after],
                    0,
                    savedAt(device, flight, last, size),
                    0,
                    size,
                );
            }
            device.queue.submit([encoder.finish()]);

            return after;
        },
        front,
    );

    if (steps.length === 0 && saved !== undefined) {
        const encoder = device.createCommandEncoder();
        encoder.copyBufferToBuffer(saved, 0, buffers[0], 0, size);
        device.queue.submit([encoder.finish()]);
    }

    track.evolved = { step: target, front: end };

    return buffers[end];
};

const reaches = (track: Track, target: number) =>
    track.evolved !== null && track.evolved.step <= target ? track.evolved.step : -1;

const handedOver = (flight: Flight, target: number): void => {
    if (reaches(flight.ghost, target) > reaches(flight.main, target)) {
        const { buffers, evolved } = flight.main;
        flight.main.buffers = flight.ghost.buffers;
        flight.main.evolved = flight.ghost.evolved;
        flight.ghost.buffers = buffers;
        flight.ghost.evolved = evolved;
    }
};

export type Flying = {
    readonly image: FlockImage;
    readonly t: number;
    readonly seconds: number;
    readonly into: { readonly view: GPUTextureView; readonly format: GPUTextureFormat };
    readonly width: number;
    readonly height: number;
    readonly palette: GPUTextureView;
    readonly nearest: GPUSampler;
    readonly bilinear: GPUSampler;
    readonly field: { readonly view: GPUTextureView; readonly layers: number } | null;
    readonly backdrop: readonly [number, number, number];
};

// Must match struct Look in flock-draw.wgsl, field for field.
const lookOf = (
    image: FlockImage,
    t: number,
    width: number,
    height: number,
    weight: number,
): ArrayBuffer => {
    const { flock } = image;
    const bytes = new ArrayBuffer(LOOK_BYTES);
    const floats = new Float32Array(bytes);
    const ints = new Uint32Array(bytes);

    floats.set(
        [
            width,
            height,
            (flock.size * Math.min(width, height)) / REFERENCE_PIXELS,
            flock.streak,
            flock.opacity * weight,
        ],
        0,
    );
    ints[5] = Math.max(0, FLOCK_COLOURINGS.indexOf(flock.colouring));
    floats.set([flockAt(image, 'speed', t), Math.max(width, height) / 2], 6);

    return bytes;
};

export const flown = (
    device: GPUDevice,
    pass: FlockPass,
    flight: Flight,
    { image, t, seconds, into, width, height, palette, nearest, bilinear, field, backdrop }: Flying,
): void => {
    const { flock } = image;
    const pictured =
        field !== null &&
        image.input.kind !== 'none' &&
        (flock.pull !== 0 || image.drivers.pull !== null);

    if (flight.image === null || !sameFlight(flight.image, image, seconds, flight.seconds)) {
        device.queue.writeBuffer(
            flight.settings,
            0,
            settingsOf(image, seconds, pictured, field?.layers ?? 0),
        );
        device.queue.writeBuffer(flight.curves, 0, curvesOf(image));
        flight.main.evolved = null;
        flight.ghost.evolved = null;
        forgotten(flight);
        flight.every = checkpointEvery(seconds, flock);
    }
    flight.image = image;
    flight.seconds = seconds;

    const moment = flockMoment(t, seconds, flock);
    handedOver(flight, moment.step);
    const fieldView = field?.view ?? pass.still;
    const flocks = [
        {
            birds: stepped(
                device,
                pass,
                flight,
                flight.main,
                flock.count,
                fieldView,
                bilinear,
                moment.step,
            ),
            weight: 1 - moment.weight,
        },
        ...(moment.ghost === null
            ? []
            : [
                  {
                      birds: stepped(
                          device,
                          pass,
                          flight,
                          flight.ghost,
                          flock.count,
                          fieldView,
                          bilinear,
                          moment.ghost,
                      ),
                      weight: moment.weight,
                  },
              ]),
    ];

    flocks.forEach(({ weight }, index) => {
        const look = flight.looks[index];

        if (look !== undefined) {
            device.queue.writeBuffer(look, 0, lookOf(image, t, width, height, weight));
        }
    });

    const encoder = device.createCommandEncoder();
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
    flocks.forEach(({ birds }, index) => {
        const look = flight.looks[index];

        if (look !== undefined) {
            render.setBindGroup(
                0,
                device.createBindGroup({
                    layout: pass.drawing,
                    entries: [
                        { binding: 0, resource: { buffer: look } },
                        { binding: 1, resource: { buffer: birds } },
                        { binding: 2, resource: palette },
                        { binding: 3, resource: nearest },
                    ],
                }),
            );
            render.draw(6, flock.count);
        }
    });
    render.end();
    device.queue.submit([encoder.finish()]);
};
