import { BUFFER, STAGE, TEXTURE } from '../lib/gpu.ts';
import type { Front } from '../components/sketch/evolution.ts';
import { FLOCK_COLOURINGS, FLOCK_STEERING, fittedFlock, gridSide } from '../model/flock.ts';
import { checkpointEvery, replayMoment } from '../model/replay.ts';
import {
    createRing,
    emptyTrack,
    forgotten,
    handedOver,
    other,
    releaseTrack,
    replayed,
    SLOT,
    swapped,
    tracked,
    type Checkpoints,
    type Track,
} from './replay.ts';
import { flockAt, sameFlight, type FlockImage } from '../image.ts';
import { driverAt } from '../shared/signal.ts';
import simulation from './shaders/flock.wgsl?raw';
import drawing from './shaders/flock-draw.wgsl?raw';

const SAMPLES = 256;
const SETTINGS_BYTES = 32;
const LOOK_BYTES = 32;
const BIRD_BYTES = 16;
const WORKGROUP = 256;
const REFERENCE_PIXELS = 512;

export type FlockPass = {
    readonly seed: GPUComputePipeline;
    readonly clear: GPUComputePipeline;
    readonly count: GPUComputePipeline;
    readonly scan: GPUComputePipeline;
    readonly scatter: GPUComputePipeline;
    readonly advance: GPUComputePipeline;
    readonly gridding: GPUBindGroupLayout;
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
    const gridding = device.createBindGroupLayout({
        entries: [0, 1, 2, 3, 4].map(binding => ({
            binding,
            visibility: STAGE.COMPUTE,
            buffer: { type: 'storage' },
        })),
    });
    const layout = device.createPipelineLayout({ bindGroupLayouts: [stepping, gridding] });
    const entry = (entryPoint: string) =>
        device.createComputePipeline({ layout, compute: { module, entryPoint } });
    const made = new Map<GPUTextureFormat, GPURenderPipeline>();
    const still = device.createTexture({
        size: { width: 1, height: 1, depthOrArrayLayers: 1 },
        format: 'rgba8unorm',
        usage: TEXTURE.TEXTURE_BINDING,
    });

    return {
        seed: entry('seed'),
        clear: entry('clear'),
        count: entry('count'),
        scan: entry('scan'),
        scatter: entry('scatter'),
        advance: entry('advance'),
        gridding,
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
        ring: createRing(device),
        still: still.createView({ dimension: '2d-array' }),
    };
};

export const releaseFlockPass = ({ ring }: FlockPass): void => {
    ring.destroy();
};

export type Flight = {
    image: FlockImage | null;
    seconds: number;
    readonly main: Track;
    readonly ghost: Track;
    readonly draft: Track;
    behind: boolean;
    spentIn: number | null;
    readonly settings: GPUBuffer;
    readonly curves: GPUBuffer;
    readonly looks: readonly [GPUBuffer, GPUBuffer];
    readonly checkpoints: Checkpoints;
    grid: Grid | null;
    side: number;
    used: number;
};

type Grid = {
    readonly cells: number;
    readonly count: number;
    readonly buffers: readonly GPUBuffer[];
    readonly group: GPUBindGroup;
};

const lookBuffer = (device: GPUDevice) =>
    device.createBuffer({ size: LOOK_BYTES, usage: BUFFER.UNIFORM | BUFFER.COPY_DST });

export const createFlight = (device: GPUDevice): Flight => ({
    image: null,
    seconds: 0,
    main: emptyTrack(),
    ghost: emptyTrack(),
    draft: emptyTrack(),
    behind: false,
    spentIn: null,
    settings: device.createBuffer({
        size: SETTINGS_BYTES,
        usage: BUFFER.UNIFORM | BUFFER.COPY_DST,
    }),
    curves: device.createBuffer({
        size: SAMPLES * FLOCK_STEERING.length * 4,
        usage: BUFFER.STORAGE | BUFFER.COPY_DST,
    }),
    looks: [lookBuffer(device), lookBuffer(device)],
    checkpoints: { saved: new Map(), every: 60 },
    grid: null,
    side: 1,
    used: 0,
});

const griddedFor = (device: GPUDevice, pass: FlockPass, flight: Flight, count: number): Grid => {
    const cells = flight.side * flight.side;
    const known = flight.grid;

    if (known !== null && known.cells === cells && known.count === count) {
        return known;
    }

    known?.buffers.forEach(buffer => {
        buffer.destroy();
    });
    const buffers = [cells, cells, cells, count, count].map(length =>
        device.createBuffer({ size: Math.max(1, length) * 4, usage: BUFFER.STORAGE }),
    );
    const made: Grid = {
        cells,
        count,
        buffers,
        group: device.createBindGroup({
            layout: pass.gridding,
            entries: buffers.map((buffer, binding) => ({ binding, resource: { buffer } })),
        }),
    };
    flight.grid = made;

    return made;
};

export const releaseFlight = (flight: Flight): void => {
    [flight.main, flight.ghost, flight.draft].forEach(releaseTrack);
    forgotten(flight.checkpoints);
    flight.grid?.buffers.forEach(buffer => {
        buffer.destroy();
    });
    flight.settings.destroy();
    flight.curves.destroy();
    flight.looks.forEach(buffer => {
        buffer.destroy();
    });
};

// Must match struct Settings in flock.wgsl, field for field.
const settingsOf = (
    { flock }: FlockImage,
    seconds: number,
    pictured: boolean,
    layers: number,
    side: number,
) => {
    const bytes = new ArrayBuffer(SETTINGS_BYTES);
    const floats = new Float32Array(bytes);
    const ints = new Uint32Array(bytes);
    const perLoop = Math.max(1, seconds * flock.rate);

    ints[0] = flock.count;
    floats.set([1 / flock.rate, perLoop, Math.round(flock.warm * perLoop)], 1);
    ints.set([pictured ? 1 : 0, Math.max(1, layers), SAMPLES, side], 4);

    return bytes;
};

const curvesOf = ({ drivers, flock }: FlockImage): Float32Array<ArrayBuffer> =>
    Float32Array.from(
        FLOCK_STEERING.flatMap(drive =>
            Array.from({ length: SAMPLES }, (_, index) => {
                const driver = drivers[drive];

                return driver === null
                    ? flock[drive]
                    : fittedFlock(drive, driverAt(driver, (index + 0.5) / SAMPLES));
            }),
        ),
    );

export const STEP_BUDGET = 1 << 17;

type Stepped = { readonly birds: GPUBuffer; readonly step: number };

const stepped = (
    device: GPUDevice,
    pass: FlockPass,
    flight: Flight,
    track: Track,
    count: number,
    field: GPUTextureView,
    bilinear: GPUSampler,
    target: number,
    most: number,
): Stepped => {
    const size = Math.max(count, 1) * BIRD_BYTES;
    const buffers = tracked(device, track, size);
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
    const workgroups = Math.ceil(count / WORKGROUP);
    const grid = griddedFor(device, pass, flight, count);
    const across = Math.ceil(grid.cells / WORKGROUP);
    const { state, step } = replayed(
        device,
        pass.ring,
        flight.checkpoints,
        track,
        size,
        target,
        most,
        (compute, at, reading: Front, slot) => {
            compute.setBindGroup(0, groups[reading] ?? null, [slot * SLOT]);
            compute.setBindGroup(1, grid.group);

            if (at === 0) {
                compute.setPipeline(pass.seed);
                compute.dispatchWorkgroups(workgroups);
            } else {
                compute.setPipeline(pass.clear);
                compute.dispatchWorkgroups(across);
                compute.setPipeline(pass.count);
                compute.dispatchWorkgroups(workgroups);
                compute.setPipeline(pass.scan);
                compute.dispatchWorkgroups(1);
                compute.setPipeline(pass.scatter);
                compute.dispatchWorkgroups(workgroups);
                compute.setPipeline(pass.advance);
                compute.dispatchWorkgroups(workgroups);
            }
        },
    );

    return { birds: state, step };
};

type Flying = {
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
    readonly budget: number | null;
    readonly frame: number | null;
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
            (flockAt(image, 'size', t) * Math.min(width, height)) / REFERENCE_PIXELS,
            flockAt(image, 'streak', t),
            flockAt(image, 'opacity', t) * weight,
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
    {
        image,
        t,
        seconds,
        into,
        width,
        height,
        palette,
        nearest,
        bilinear,
        field,
        backdrop,
        budget,
        frame,
    }: Flying,
): void => {
    const { flock } = image;
    const pictured =
        field !== null &&
        image.input.kind !== 'none' &&
        (flock.pull !== 0 || image.drivers.pull !== null);

    if (flight.image === null || !sameFlight(flight.image, image, seconds, flight.seconds)) {
        const curves = curvesOf(image);
        const radii = FLOCK_STEERING.indexOf('radius') * SAMPLES;
        // Cells as wide as the widest sight over the loop, or a bird seeing further than a cell would miss neighbours.
        const side = gridSide(Math.max(...curves.subarray(radii, radii + SAMPLES)));
        device.queue.writeBuffer(
            flight.settings,
            0,
            settingsOf(image, seconds, pictured, field?.layers ?? 0, side),
        );
        device.queue.writeBuffer(flight.curves, 0, curves);
        // Only from a flock that had caught up: a second edit mid-replay would hand the draft a half-made flock.
        if (flight.main.evolved !== null && !flight.behind) {
            swapped(flight.main, flight.draft);
        }
        flight.main.evolved = null;
        flight.ghost.evolved = null;
        forgotten(flight.checkpoints);
        flight.checkpoints.every = checkpointEvery(seconds, flock);
        flight.side = side;
    }
    flight.image = image;
    flight.seconds = seconds;

    const moment = replayMoment(t, seconds, flock);
    handedOver(flight.main, flight.ghost, moment.step);
    const fieldView = field?.view ?? pass.still;
    // Once a frame: two windows on one flock would otherwise each spend a budget on it.
    const spent = budget !== null && frame !== null && flight.spentIn === frame;
    const most =
        budget === null ? Infinity : spent ? 0 : Math.max(1, Math.floor(budget / flock.count));
    flight.spentIn = frame;
    const step = (track: Track, target: number, limit: number) =>
        stepped(device, pass, flight, track, flock.count, fieldView, bilinear, target, limit);
    const main = step(flight.main, moment.step, most);
    const ghost =
        moment.ghost === null || main.step < moment.step
            ? null
            : step(flight.ghost, moment.ghost, most);
    const caught = main.step === moment.step && (ghost === null || ghost.step === moment.ghost);
    const draft =
        caught || flight.draft.evolved === null ? null : step(flight.draft, moment.step, most);
    const flocks = caught
        ? [
              { birds: main.birds, weight: ghost === null ? 1 : 1 - moment.weight },
              ...(ghost === null ? [] : [{ birds: ghost.birds, weight: moment.weight }]),
          ]
        : [{ birds: draft?.birds ?? main.birds, weight: 1 }];

    flight.behind = !caught;
    if (caught) {
        flight.draft.evolved = null;
    }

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
