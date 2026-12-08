import { BUFFER, STAGE, TEXTURE } from '../lib/gpu.ts';
import type { Front } from '../components/sketch/evolution.ts';
import { fittedLife, LIFE_SEEDS, LIFE_STEERING, ruleMasks } from '../model/life.ts';
import { checkpointEvery, replayMoment } from '../model/replay.ts';
import { lifeAt, sameGeneration, type LifeImage } from '../image.ts';
import { driverAt } from '../shared/signal.ts';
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
import simulation from './shaders/life.wgsl?raw';
import drawing from './shaders/life-draw.wgsl?raw';

const SAMPLES = 256;
const SETTINGS_BYTES = 48;
const LOOK_BYTES = 32;
const WORKGROUP = 256;
const CURVES = LIFE_STEERING.length + 1;

export type LifePass = {
    readonly seed: GPUComputePipeline;
    readonly grow: GPUComputePipeline;
    readonly stepping: GPUBindGroupLayout;
    readonly drawing: GPUBindGroupLayout;
    readonly draws: (format: GPUTextureFormat) => GPURenderPipeline;
    readonly ring: GPUBuffer;
    readonly still: GPUTextureView;
};

export const createLifePass = (device: GPUDevice): LifePass => {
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
            { binding: 0, visibility: STAGE.FRAGMENT, buffer: { type: 'uniform' } },
            { binding: 1, visibility: STAGE.FRAGMENT, buffer: { type: 'read-only-storage' } },
            { binding: 2, visibility: STAGE.FRAGMENT, buffer: { type: 'read-only-storage' } },
            { binding: 3, visibility: STAGE.FRAGMENT, texture: { sampleType: 'float' } },
            { binding: 4, visibility: STAGE.FRAGMENT, sampler: { type: 'filtering' } },
        ],
    });
    const module = device.createShaderModule({ code: simulation });
    const drawModule = device.createShaderModule({ code: drawing });
    const layout = device.createPipelineLayout({ bindGroupLayouts: [stepping] });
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
        grow: entry('grow'),
        stepping,
        drawing: drawingLayout,
        draws: format => {
            const known = made.get(format);

            if (known !== undefined) {
                return known;
            }

            const pipeline = device.createRenderPipeline({
                layout: device.createPipelineLayout({ bindGroupLayouts: [drawingLayout] }),
                vertex: { module: drawModule, entryPoint: 'fullscreen' },
                fragment: { module: drawModule, entryPoint: 'shade', targets: [{ format }] },
            });
            made.set(format, pipeline);

            return pipeline;
        },
        ring: createRing(device),
        still: still.createView({ dimension: '2d-array' }),
    };
};

export const releaseLifePass = ({ ring }: LifePass): void => {
    ring.destroy();
};

export type Generation = {
    image: LifeImage | null;
    seconds: number;
    readonly main: Track;
    readonly ghost: Track;
    readonly draft: Track;
    behind: boolean;
    spentIn: number | null;
    readonly settings: GPUBuffer;
    readonly curves: GPUBuffer;
    readonly look: GPUBuffer;
    readonly checkpoints: Checkpoints;
    used: number;
};

export const createGeneration = (device: GPUDevice): Generation => ({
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
        size: SAMPLES * CURVES * 4,
        usage: BUFFER.STORAGE | BUFFER.COPY_DST,
    }),
    look: device.createBuffer({ size: LOOK_BYTES, usage: BUFFER.UNIFORM | BUFFER.COPY_DST }),
    checkpoints: { saved: new Map(), every: 60 },
    used: 0,
});

export const releaseGeneration = (generation: Generation): void => {
    [generation.main, generation.ghost, generation.draft].forEach(releaseTrack);
    forgotten(generation.checkpoints);
    generation.settings.destroy();
    generation.curves.destroy();
    generation.look.destroy();
};

const settingsOf = ({ life }: LifeImage, seconds: number, pictured: boolean, layers: number) => {
    const bytes = new ArrayBuffer(SETTINGS_BYTES);
    const floats = new Float32Array(bytes);
    const ints = new Uint32Array(bytes);
    const perLoop = Math.max(1, seconds * life.rate);
    const { born, stays } = ruleMasks(life.rule);

    ints.set([life.grain], 0);
    floats.set([perLoop, Math.round(life.warm * perLoop)], 1);
    ints.set(
        [
            pictured ? 1 : 0,
            Math.max(1, layers),
            SAMPLES,
            LIFE_SEEDS.indexOf(life.seed),
            born,
            stays,
        ],
        3,
    );

    return bytes;
};

const curvesOf = ({ drivers, life }: LifeImage): Float32Array<ArrayBuffer> =>
    Float32Array.from([
        ...LIFE_STEERING.flatMap(drive =>
            Array.from({ length: SAMPLES }, (_, index) => {
                const driver = drivers[drive];

                return driver === null
                    ? life[drive]
                    : fittedLife(drive, driverAt(driver, (index + 0.5) / SAMPLES));
            }),
        ),
        ...Array.from({ length: SAMPLES }, (_, index) =>
            drivers.drop === null ? 0 : driverAt(drivers.drop, (index + 0.5) / SAMPLES),
        ),
    ]);

const stepped = (
    device: GPUDevice,
    pass: LifePass,
    generation: Generation,
    track: Track,
    grain: number,
    field: GPUTextureView,
    bilinear: GPUSampler,
    target: number,
    most: number,
): { readonly state: GPUBuffer; readonly step: number } => {
    const cells = grain * grain;
    const size = cells * 4;
    const buffers = tracked(device, track, size);
    const groups = ([0, 1] as const).map(at =>
        device.createBindGroup({
            layout: pass.stepping,
            entries: [
                { binding: 0, resource: { buffer: generation.settings } },
                { binding: 1, resource: { buffer: pass.ring, size: 16 } },
                { binding: 2, resource: { buffer: generation.curves } },
                { binding: 3, resource: field },
                { binding: 4, resource: bilinear },
                { binding: 5, resource: { buffer: buffers[at] } },
                { binding: 6, resource: { buffer: buffers[other(at)] } },
            ],
        }),
    );
    const across = Math.ceil(cells / WORKGROUP);

    return replayed(
        device,
        pass.ring,
        generation.checkpoints,
        track,
        size,
        target,
        most,
        (compute, step, reading: Front, slot) => {
            compute.setBindGroup(0, groups[reading] ?? null, [slot * SLOT]);
            compute.setPipeline(step === 0 ? pass.seed : pass.grow);
            compute.dispatchWorkgroups(across);
        },
    );
};

type Living = {
    readonly image: LifeImage;
    readonly t: number;
    readonly seconds: number;
    readonly into: { readonly view: GPUTextureView; readonly format: GPUTextureFormat };
    readonly width: number;
    readonly height: number;
    readonly palette: GPUTextureView;
    readonly nearest: GPUSampler;
    readonly bilinear: GPUSampler;
    readonly field: { readonly view: GPUTextureView; readonly layers: number } | null;
    readonly budget: number | null;
    readonly frame: number | null;
};

const lookOf = (image: LifeImage, t: number, width: number, height: number, weight: number) => {
    const bytes = new ArrayBuffer(LOOK_BYTES);
    const floats = new Float32Array(bytes);
    const ints = new Uint32Array(bytes);

    floats.set(
        [
            width,
            height,
            weight,
            lifeAt(image, 'glow', t),
            lifeAt(image, 'trail', t),
            image.life.gap,
        ],
        0,
    );
    ints.set([image.life.grain], 6);

    return bytes;
};

export const lived = (
    device: GPUDevice,
    pass: LifePass,
    generation: Generation,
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
        budget,
        frame,
    }: Living,
): void => {
    const { life } = image;
    const pictured = field !== null && image.input.kind !== 'none';

    if (
        generation.image === null ||
        !sameGeneration(generation.image, image, seconds, generation.seconds)
    ) {
        device.queue.writeBuffer(
            generation.settings,
            0,
            settingsOf(image, seconds, pictured, field?.layers ?? 0),
        );
        device.queue.writeBuffer(generation.curves, 0, curvesOf(image));
        if (generation.main.evolved !== null && !generation.behind) {
            swapped(generation.main, generation.draft);
        }
        generation.main.evolved = null;
        generation.ghost.evolved = null;
        forgotten(generation.checkpoints);
        generation.checkpoints.every = checkpointEvery(seconds, life);
    }
    generation.image = image;
    generation.seconds = seconds;

    const moment = replayMoment(t, seconds, life);
    handedOver(generation.main, generation.ghost, moment.step);
    const fieldView = field?.view ?? pass.still;
    const spent = budget !== null && frame !== null && generation.spentIn === frame;
    const most =
        budget === null
            ? Infinity
            : spent
              ? 0
              : Math.max(1, Math.floor(budget / (life.grain * life.grain)));
    generation.spentIn = frame;
    const step = (track: Track, target: number, limit: number) =>
        stepped(device, pass, generation, track, life.grain, fieldView, bilinear, target, limit);
    const main = step(generation.main, moment.step, most);
    const ghost =
        moment.ghost === null || main.step < moment.step
            ? null
            : step(generation.ghost, moment.ghost, most);
    const caught = main.step === moment.step && (ghost === null || ghost.step === moment.ghost);
    const draft =
        caught || generation.draft.evolved === null
            ? null
            : step(generation.draft, moment.step, most);
    const drafted = draft?.state ?? main.state;

    generation.behind = !caught;
    if (caught) {
        generation.draft.evolved = null;
    }

    device.queue.writeBuffer(
        generation.look,
        0,
        lookOf(image, t, width, height, caught && ghost !== null ? moment.weight : 0),
    );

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
            layout: pass.drawing,
            entries: [
                { binding: 0, resource: { buffer: generation.look } },
                { binding: 1, resource: { buffer: caught ? main.state : drafted } },
                {
                    binding: 2,
                    resource: { buffer: caught && ghost !== null ? ghost.state : main.state },
                },
                { binding: 3, resource: palette },
                { binding: 4, resource: nearest },
            ],
        }),
    );
    render.draw(3);
    render.end();
    device.queue.submit([encoder.finish()]);
};
