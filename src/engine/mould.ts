import { BUFFER, STAGE, TEXTURE } from '../lib/gpu.ts';
import type { Front } from '../components/sketch/evolution.ts';
import { fittedMould, MOULD_STARTS, MOULD_STEERING } from '../model/mould.ts';
import { checkpointEvery, replayMoment } from '../model/replay.ts';
import { mouldAt, sameColony, type MouldImage } from '../image.ts';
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
import simulation from './shaders/mould.wgsl?raw';
import drawing from './shaders/mould-draw.wgsl?raw';

const SAMPLES = 256;
const SETTINGS_BYTES = 32;
const LOOK_BYTES = 32;
const WORKGROUP = 256;

export type MouldPass = {
    readonly seed: GPUComputePipeline;
    readonly clear: GPUComputePipeline;
    readonly crawl: GPUComputePipeline;
    readonly diffuse: GPUComputePipeline;
    readonly stepping: GPUBindGroupLayout;
    readonly depositing: GPUBindGroupLayout;
    readonly drawing: GPUBindGroupLayout;
    readonly draws: (format: GPUTextureFormat) => GPURenderPipeline;
    readonly ring: GPUBuffer;
    readonly still: GPUTextureView;
};

export const createMouldPass = (device: GPUDevice): MouldPass => {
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
    const depositing = device.createBindGroupLayout({
        entries: [{ binding: 0, visibility: STAGE.COMPUTE, buffer: { type: 'storage' } }],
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
    const layout = device.createPipelineLayout({ bindGroupLayouts: [stepping, depositing] });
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
        crawl: entry('crawl'),
        diffuse: entry('diffuse'),
        stepping,
        depositing,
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

export const releaseMouldPass = ({ ring }: MouldPass): void => {
    ring.destroy();
};

export type Colony = {
    image: MouldImage | null;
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
    deposits: {
        readonly cells: number;
        readonly group: GPUBindGroup;
        readonly buffer: GPUBuffer;
    } | null;
    used: number;
};

export const createColony = (device: GPUDevice): Colony => ({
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
        size: SAMPLES * MOULD_STEERING.length * 4,
        usage: BUFFER.STORAGE | BUFFER.COPY_DST,
    }),
    look: device.createBuffer({ size: LOOK_BYTES, usage: BUFFER.UNIFORM | BUFFER.COPY_DST }),
    checkpoints: { saved: new Map(), every: 60 },
    deposits: null,
    used: 0,
});

export const releaseColony = (colony: Colony): void => {
    [colony.main, colony.ghost, colony.draft].forEach(releaseTrack);
    forgotten(colony.checkpoints);
    colony.deposits?.buffer.destroy();
    colony.settings.destroy();
    colony.curves.destroy();
    colony.look.destroy();
};

const depositsFor = (device: GPUDevice, pass: MouldPass, colony: Colony, cells: number) => {
    if (colony.deposits !== null && colony.deposits.cells === cells) {
        return colony.deposits.group;
    }

    colony.deposits?.buffer.destroy();
    const buffer = device.createBuffer({ size: cells * 4, usage: BUFFER.STORAGE });
    const group = device.createBindGroup({
        layout: pass.depositing,
        entries: [{ binding: 0, resource: { buffer } }],
    });
    colony.deposits = { cells, group, buffer };

    return group;
};

const settingsOf = ({ mould }: MouldImage, seconds: number, pictured: boolean, layers: number) => {
    const bytes = new ArrayBuffer(SETTINGS_BYTES);
    const floats = new Float32Array(bytes);
    const ints = new Uint32Array(bytes);
    const perLoop = Math.max(1, seconds * mould.rate);

    ints.set([mould.count, mould.grain], 0);
    floats.set([perLoop, Math.round(mould.warm * perLoop)], 2);
    ints.set(
        [pictured ? 1 : 0, Math.max(1, layers), SAMPLES, MOULD_STARTS.indexOf(mould.start)],
        4,
    );

    return bytes;
};

const curvesOf = ({ drivers, mould }: MouldImage): Float32Array<ArrayBuffer> =>
    Float32Array.from(
        MOULD_STEERING.flatMap(drive =>
            Array.from({ length: SAMPLES }, (_, index) => {
                const driver = drivers[drive];

                return driver === null
                    ? mould[drive]
                    : fittedMould(drive, driverAt(driver, (index + 0.5) / SAMPLES));
            }),
        ),
    );

const stateBytes = ({ count, grain }: { readonly count: number; readonly grain: number }) =>
    (count * 4 + grain * grain) * 4;

const stepped = (
    device: GPUDevice,
    pass: MouldPass,
    colony: Colony,
    track: Track,
    mould: MouldImage['mould'],
    field: GPUTextureView,
    bilinear: GPUSampler,
    target: number,
    most: number,
): { readonly state: GPUBuffer; readonly step: number } => {
    const size = stateBytes(mould);
    const buffers = tracked(device, track, size);
    const groups = ([0, 1] as const).map(at =>
        device.createBindGroup({
            layout: pass.stepping,
            entries: [
                { binding: 0, resource: { buffer: colony.settings } },
                { binding: 1, resource: { buffer: pass.ring, size: 16 } },
                { binding: 2, resource: { buffer: colony.curves } },
                { binding: 3, resource: field },
                { binding: 4, resource: bilinear },
                { binding: 5, resource: { buffer: buffers[at] } },
                { binding: 6, resource: { buffer: buffers[other(at)] } },
            ],
        }),
    );
    const cells = mould.grain * mould.grain;
    const deposits = depositsFor(device, pass, colony, cells);
    const agents = Math.ceil(mould.count / WORKGROUP);
    const across = Math.ceil(cells / WORKGROUP);

    return replayed(
        device,
        pass.ring,
        colony.checkpoints,
        track,
        size,
        target,
        most,
        (compute, step, reading: Front, slot) => {
            compute.setBindGroup(0, groups[reading] ?? null, [slot * SLOT]);
            compute.setBindGroup(1, deposits);

            if (step === 0) {
                compute.setPipeline(pass.seed);
                compute.dispatchWorkgroups(Math.max(agents, across));
            } else {
                compute.setPipeline(pass.clear);
                compute.dispatchWorkgroups(across);
                compute.setPipeline(pass.crawl);
                compute.dispatchWorkgroups(agents);
                compute.setPipeline(pass.diffuse);
                compute.dispatchWorkgroups(across);
            }
        },
    );
};

type Growing = {
    readonly image: MouldImage;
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

const lookOf = (image: MouldImage, t: number, width: number, height: number, weight: number) => {
    const bytes = new ArrayBuffer(LOOK_BYTES);
    const floats = new Float32Array(bytes);
    const ints = new Uint32Array(bytes);

    floats.set([width, height, mouldAt(image, 'exposure', t), weight], 0);
    ints.set([image.mould.count, image.mould.grain], 4);

    return bytes;
};

export const grown = (
    device: GPUDevice,
    pass: MouldPass,
    colony: Colony,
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
    }: Growing,
): void => {
    const { mould } = image;
    const pictured =
        field !== null &&
        image.input.kind !== 'none' &&
        (mould.pull !== 0 || image.drivers.pull !== null);

    if (colony.image === null || !sameColony(colony.image, image, seconds, colony.seconds)) {
        device.queue.writeBuffer(
            colony.settings,
            0,
            settingsOf(image, seconds, pictured, field?.layers ?? 0),
        );
        device.queue.writeBuffer(colony.curves, 0, curvesOf(image));
        if (colony.main.evolved !== null && !colony.behind) {
            swapped(colony.main, colony.draft);
        }
        colony.main.evolved = null;
        colony.ghost.evolved = null;
        forgotten(colony.checkpoints);
        colony.checkpoints.every = checkpointEvery(seconds, mould);
    }
    colony.image = image;
    colony.seconds = seconds;

    const moment = replayMoment(t, seconds, mould);
    handedOver(colony.main, colony.ghost, moment.step);
    const fieldView = field?.view ?? pass.still;
    const spent = budget !== null && frame !== null && colony.spentIn === frame;
    const most =
        budget === null
            ? Infinity
            : spent
              ? 0
              : Math.max(1, Math.floor(budget / (mould.count + mould.grain * mould.grain)));
    colony.spentIn = frame;
    const step = (track: Track, target: number, limit: number) =>
        stepped(device, pass, colony, track, mould, fieldView, bilinear, target, limit);
    const main = step(colony.main, moment.step, most);
    const ghost =
        moment.ghost === null || main.step < moment.step
            ? null
            : step(colony.ghost, moment.ghost, most);
    const caught = main.step === moment.step && (ghost === null || ghost.step === moment.ghost);
    const draft =
        caught || colony.draft.evolved === null ? null : step(colony.draft, moment.step, most);
    const drafted = draft?.state ?? main.state;

    colony.behind = !caught;
    if (caught) {
        colony.draft.evolved = null;
    }

    device.queue.writeBuffer(
        colony.look,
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
                { binding: 0, resource: { buffer: colony.look } },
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
