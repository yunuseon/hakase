import { fitted } from '../components/sketch/animation.ts';
import { builtinCode } from '../pedal-code.ts';
import { evolutionTo, stepAt, type Evolved } from '../components/sketch/evolution.ts';
import {
    createSketchResources,
    drawFrame,
    evolve,
    prepare,
    releaseSketchResources,
    type Prepared,
    type Samplers,
    type SketchResources,
} from '../components/sketch/gpu/drawing.ts';
import {
    createSketch,
    createSketchLayouts,
    knobsUsed,
    writtenInGlsl,
    type Sketch,
    type SketchLayouts,
} from '../components/sketch/gpu/sketch-program.ts';
import { centre, panelParams, samePointer, type Pointer } from '../model/sketch/params.ts';
import { buildRamp, RAMP_SIZE, type Theme } from '../model/sketch/theme.ts';
import { themes } from '../model/sketch/themes/registry.ts';
import {
    knobAt,
    sameImage,
    stagesOf,
    drawnStagesOf,
    stillOf,
    type Image,
    type ParticlesImage,
    type FlockImage,
    type MouldImage,
    type LifeImage,
    type PedalImage,
    type PointsImage,
    type Stage,
    type TracedImage,
} from '../image.ts';
import { codeOf, isPicturePedal, PEDALS, type PicturePedalKind } from '../pedals.ts';
import type { Size } from '../layout/frame.ts';
import type { Rgb } from '../lib/color.ts';
import { BUFFER, STAGE, TEXTURE } from '../lib/gpu.ts';
import {
    createInkPass,
    inked,
    loadStroke,
    releaseInkPass,
    type InkPass,
} from '../shared/gpu/ink.ts';
import { dabCount, type Stroke } from '../shared/stroke.ts';
import type { Shape } from '../model/scene.ts';
import downsample from './shaders/downsample.wgsl?raw';
import fill from './shaders/fill.wgsl?raw';
import header from './shaders/pass.wgsl?raw';
import { createShaderPass, pictured } from './shader-pass.ts';
import present from './shaders/present.wgsl?raw';
import sheet from './shaders/sheet.wgsl?raw';
import tonemap from './shaders/tonemap.wgsl?raw';
import {
    createTracer,
    createTracing,
    releaseTracing,
    traceBatch,
    type Tracer,
    type Tracing,
} from './trace.ts';
import { passesTo, partsOf } from './pacing.ts';
import {
    createParticlePass,
    FIELD_LAYERS,
    FIELD_SIDE,
    releaseParticlePass,
    swarmed,
    swarmFor,
    type ParticlePass,
} from './particles.ts';
import { createReadingPass, type ReadingPass } from './readings.ts';
import { createTrackerPass, tracked, type TrackerPass } from './tracker.ts';
import {
    createFlight,
    createFlockPass,
    flown,
    releaseFlight,
    releaseFlockPass,
    type Flight,
    type FlockPass,
} from './flock.ts';
import {
    createColony,
    createMouldPass,
    grown,
    releaseColony,
    releaseMouldPass,
    type Colony,
    type MouldPass,
} from './mould.ts';
import {
    createGeneration,
    createLifePass,
    lived,
    releaseGeneration,
    releaseLifePass,
    type Generation,
    type LifePass,
} from './life.ts';
import {
    createFloatTarget,
    createMultisampled,
    createTarget,
    FORMAT,
    releaseTarget,
    type Multisampled,
    type Target,
} from './targets.ts';

export type Moment = {
    readonly t: number;
    readonly seconds: number;
    readonly width: number;
    readonly height: number;
    readonly pointer: Pointer;
    readonly pass: number;
    // The sketch-unit size the picture stands for, a window's own; null frames it at the reference side.
    readonly frame: Size | null;
    // Target pixels per on-screen pixel of the live sketch: below 1 for a tile, so its small dots keep their soft edge.
    readonly dotScale: number;
    // Readers in different lanes keep apart simulations, or a strip's replay would reset the live one every frame.
    readonly lane: string;
    readonly samples: number;
    readonly traceSide: number | null;
    readonly budget: number | null;
};

export type SceneCheck = { readonly ok: true } | { readonly ok: false; readonly message: string };

export type FormulaCheck =
    | { readonly ok: true; readonly knobs: ReturnType<typeof knobsUsed> }
    | { readonly ok: false; readonly message: string };

type Source = {
    readonly resources: SketchResources;
    text: string | null;
    sketch: Sketch | null;
    prepared:
        | (Prepared & {
              readonly image: PointsImage;
              readonly width: number;
              readonly height: number;
              readonly backdrop: readonly [number, number, number];
          })
        | null;
    evolved: Evolved | null;
    side: number;
    pending: Promise<void>;
    used: number;
};

type Cooked = {
    readonly image: Image;
    readonly t: number;
    readonly pass: number;
    readonly pointer: Pointer;
    readonly frame: Size | null;
    readonly dotScale: number;
};

type Picture = {
    readonly texture: GPUTexture;
    readonly view: GPUTextureView;
    readonly width: number;
    readonly height: number;
};

type Accumulation = {
    front: Target;
    back: Target;
    readonly toned: Target | null;
    parts: number;
};

const traceSizeOf = ({ width, height, traceSide }: Moment) => {
    const scale = traceSide === null ? 1 : Math.min(1, traceSide / Math.max(width, height));

    return {
        width: Math.max(1, Math.round(width * scale)),
        height: Math.max(1, Math.round(height * scale)),
    };
};

type Trace = { code: string | null; tracer: Tracer | null; pending: Promise<void>; used: number };
type Written = {
    code: string | null;
    pipeline: GPURenderPipeline | null;
    pending: Promise<void>;
    used: number;
};

type Palette = { readonly texture: GPUTexture; readonly view: GPUTextureView; theme: Theme | null };

type Field = {
    readonly texture: GPUTexture;
    readonly view: GPUTextureView;
    readonly input: Image;
    readonly seconds: number;
    readonly width: number;
    readonly height: number;
};

type Entry = {
    output: Target;
    swarm: GPUBuffer | null;
    field: Field | null;
    accumulation: Accumulation | null;
    readonly samples: Multisampled | null;
    spare: Target | null;
    palette: Palette | null;
    cooked: Cooked | null;
    fresh: boolean;
    used: number;
};

type PassKind = Exclude<PicturePedalKind, 'shader'> | 'present' | 'sheet' | 'downsample' | 'fill';

type Into = { readonly view: GPUTextureView; readonly format: GPUTextureFormat };

export const into = (target: Target): Into => ({ view: target.view, format: FORMAT });

type Passes = {
    readonly layout: GPUBindGroupLayout;
    readonly pipelines: (kind: PassKind, format: GPUTextureFormat) => GPURenderPipeline;
    readonly settings: GPUBuffer;
    readonly tonemap: GPURenderPipeline;
    readonly exposure: GPUBuffer;
};

type Sheet = {
    readonly whole: Target;
    readonly now: Target;
    drawn: { readonly stroke: Stroke; readonly ink: Rgb } | null;
    used: number;
};

type Film = { readonly target: Target; used: number };

export type Engine = {
    readonly device: GPUDevice;
    readonly canvas: OffscreenCanvas;
    readonly context: GPUCanvasContext;
    // Announces a program that finished compiling, so a paused window draws once more with it.
    readonly events: EventTarget;
    readonly samplers: Samplers;
    readonly layouts: SketchLayouts;
    readonly passes: Passes;
    readonly tracing: Tracing;
    readonly particles: ParticlePass;
    readonly flock: FlockPass;
    readonly flights: Map<string, { readonly flight: Flight; field: Field | null }>;
    readonly mould: MouldPass;
    readonly colonies: Map<string, { readonly colony: Colony; field: Field | null }>;
    readonly life: LifePass;
    readonly generations: Map<string, { readonly generation: Generation; field: Field | null }>;
    readonly blank: Target;
    readonly ink: InkPass;
    readonly sheets: Map<string, Sheet>;
    readonly films: Map<'strip' | 'level-cell', Film>;
    readonly readings: ReadingPass;
    readonly tracker: TrackerPass;
    readonly sources: Map<string, Source>;
    readonly entries: Map<string, Entry>;
    readonly checks: Map<string, Promise<FormulaCheck>>;
    readonly traces: Map<string, Trace>;
    readonly sceneChecks: Map<string, Promise<SceneCheck>>;
    readonly written: Map<string, Written>;
    readonly shaderChecks: Map<string, Promise<SceneCheck>>;
};

export const COMPILED = 'compiled';

const REFERENCE_SIDE = 640;
const KNOB_SLOTS = 8;
const MOULD_BUDGET = 64;
const FORGET_MS = 3000;
const PASS_BYTES = 80;

const SHEET_SIDE = 768;

const FRAGMENTS: Readonly<Record<PassKind, string>> = {
    colourmap: pictured(builtinCode('colourmap')),
    kaleido: pictured(builtinCode('kaleido')),
    feedback: pictured(builtinCode('feedback')),
    mix: pictured(builtinCode('mix')),
    blur: pictured(builtinCode('blur')),
    noise: pictured(builtinCode('noise')),
    present,
    sheet,
    downsample,
    fill,
};

const createPasses = (device: GPUDevice): Passes => {
    const layout = device.createBindGroupLayout({
        entries: [
            {
                binding: 0,
                visibility: STAGE.VERTEX | STAGE.FRAGMENT,
                buffer: { type: 'uniform' },
            },
            ...[1, 2, 3, 4].map(binding => ({
                binding,
                visibility: STAGE.FRAGMENT,
                texture: { sampleType: 'float' as const },
            })),
            { binding: 5, visibility: STAGE.FRAGMENT, sampler: { type: 'filtering' } },
            { binding: 6, visibility: STAGE.FRAGMENT, sampler: { type: 'filtering' } },
        ],
    });
    const pipelineLayout = device.createPipelineLayout({ bindGroupLayouts: [layout] });
    const modules = new Map<PassKind, GPUShaderModule>();
    const built = new Map<string, GPURenderPipeline>();
    const pipelines = (kind: PassKind, format: GPUTextureFormat): GPURenderPipeline => {
        const key = `${kind}:${format}`;
        const known = built.get(key);

        if (known !== undefined) {
            return known;
        }

        const module =
            modules.get(kind) ??
            device.createShaderModule({ code: `${header}\n${FRAGMENTS[kind]}` });
        modules.set(kind, module);
        const pipeline = device.createRenderPipeline({
            layout: pipelineLayout,
            vertex: { module, entryPoint: 'fullscreen' },
            fragment: { module, entryPoint: 'main', targets: [{ format }] },
        });
        built.set(key, pipeline);

        return pipeline;
    };
    const toneModule = device.createShaderModule({ code: tonemap });

    return {
        layout,
        pipelines,
        settings: device.createBuffer({
            size: PASS_BYTES,
            usage: BUFFER.UNIFORM | BUFFER.COPY_DST,
        }),
        tonemap: device.createRenderPipeline({
            layout: 'auto',
            vertex: { module: toneModule, entryPoint: 'fullscreen' },
            fragment: { module: toneModule, entryPoint: 'main', targets: [{ format: FORMAT }] },
        }),
        exposure: device.createBuffer({ size: 16, usage: BUFFER.UNIFORM | BUFFER.COPY_DST }),
    };
};

export const createEngine = async (): Promise<Engine> => {
    const adapter = await navigator.gpu?.requestAdapter();

    if (adapter === null || adapter === undefined) {
        throw new Error('This browser does not support WebGPU');
    }

    const device = await adapter.requestDevice();
    const canvas = new OffscreenCanvas(1, 1);
    const context = canvas.getContext('webgpu');

    if (!(context instanceof GPUCanvasContext)) {
        throw new Error('This browser cannot draw WebGPU into a canvas');
    }

    context.configure({
        device,
        format: navigator.gpu.getPreferredCanvasFormat(),
        alphaMode: 'opaque',
    });

    const blank = createTarget(device, 1, 1);
    device.queue.writeTexture(
        { texture: blank.texture },
        Uint8Array.of(0, 0, 0, 255),
        { bytesPerRow: 4 },
        { width: 1, height: 1 },
    );

    return {
        device,
        canvas,
        context,
        events: new EventTarget(),
        samplers: {
            nearest: device.createSampler({ magFilter: 'nearest', minFilter: 'nearest' }),
            bilinear: device.createSampler({ magFilter: 'linear', minFilter: 'linear' }),
        },
        layouts: createSketchLayouts(device),
        passes: createPasses(device),
        tracing: createTracing(device),
        particles: createParticlePass(device),
        flock: createFlockPass(device),
        flights: new Map(),
        mould: createMouldPass(device),
        colonies: new Map(),
        life: createLifePass(device),
        generations: new Map(),
        blank,
        ink: createInkPass(device, FORMAT),
        sheets: new Map(),
        films: new Map(),
        readings: createReadingPass(device),
        tracker: createTrackerPass(device),
        sources: new Map(),
        entries: new Map(),
        checks: new Map(),
        traces: new Map(),
        sceneChecks: new Map(),
        written: new Map(),
        shaderChecks: new Map(),
    };
};

export const releaseEngine = (engine: Engine): void => {
    releaseInkPass(engine.ink);
    releaseTracing(engine.tracing);
    releaseParticlePass(engine.particles);
    releaseFlockPass(engine.flock);
    releaseMouldPass(engine.mould);
    releaseLifePass(engine.life);
    engine.generations.forEach(({ generation }) => {
        releaseGeneration(generation);
    });
    engine.colonies.forEach(({ colony }) => {
        releaseColony(colony);
    });
    engine.flights.forEach(({ flight }) => {
        releaseFlight(flight);
    });
    engine.device.destroy();
};

const CHECKS_KEPT = 16;

const kept = <T>(cache: Map<string, T>, key: string, make: () => T): T => {
    const known = cache.get(key);

    if (known !== undefined) {
        return known;
    }

    const made = make();
    [...cache.keys()]
        .slice(0, Math.max(0, cache.size - CHECKS_KEPT + 1))
        .forEach(old => cache.delete(old));
    cache.set(key, made);

    return made;
};

export const checkFormula = (engine: Engine, text: string): Promise<FormulaCheck> =>
    kept(engine.checks, text, () =>
        createSketch(engine.device, engine.layouts, text).then((result): FormulaCheck =>
            result.ok
                ? { ok: true, knobs: knobsUsed(result.sketch) }
                : { ok: false, message: result.message },
        ),
    );

export const checkScene = (engine: Engine, code: string): Promise<SceneCheck> =>
    kept(engine.sceneChecks, code, () =>
        createTracer(engine.device, engine.tracing, code).then((result): SceneCheck =>
            result.ok ? { ok: true } : { ok: false, message: result.message },
        ),
    );

export const checkShader = (engine: Engine, code: string): Promise<SceneCheck> =>
    kept(engine.shaderChecks, code, () =>
        createShaderPass(engine.device, engine.passes.layout, code).then((result): SceneCheck =>
            result.ok ? { ok: true } : { ok: false, message: result.message },
        ),
    );

const drawMould = (
    engine: Engine,
    entry: Entry,
    image: MouldImage,
    moment: Moment,
    now: number,
): void => {
    const key = keyOf(image.store, moment.lane);
    const held = engine.colonies.get(key) ?? { colony: createColony(engine.device), field: null };
    engine.colonies.set(key, held);
    held.colony.used = now;
    const pulled = image.mould.pull !== 0 || image.drivers.pull !== null;
    const field =
        image.input.kind === 'none' || !pulled
            ? null
            : fieldFor(
                  engine,
                  held.field,
                  image.input,
                  { width: FIELD_SIDE, height: FIELD_SIDE },
                  moment,
                  now,
              );
    held.field = field;

    grown(engine.device, engine.mould, held.colony, {
        image,
        t: moment.t,
        seconds: moment.seconds,
        into: into(entry.output),
        width: moment.width,
        height: moment.height,
        palette: paletteOf(engine, entry, image.theme),
        nearest: engine.samplers.nearest,
        bilinear: engine.samplers.bilinear,
        field: field === null ? null : { view: field.view, layers: FIELD_LAYERS },
        budget: moment.budget === null ? null : moment.budget * MOULD_BUDGET,
        frame:
            typeof document.timeline.currentTime === 'number'
                ? document.timeline.currentTime
                : null,
    });
};

const LIFE_BUDGET = 64;

const drawLife = (
    engine: Engine,
    entry: Entry,
    image: LifeImage,
    moment: Moment,
    now: number,
): void => {
    const key = keyOf(image.store, moment.lane);
    const held = engine.generations.get(key) ?? {
        generation: createGeneration(engine.device),
        field: null,
    };
    engine.generations.set(key, held);
    held.generation.used = now;
    const field =
        image.input.kind === 'none'
            ? null
            : fieldFor(
                  engine,
                  held.field,
                  image.input,
                  { width: FIELD_SIDE, height: FIELD_SIDE },
                  moment,
                  now,
              );
    held.field = field;

    lived(engine.device, engine.life, held.generation, {
        image,
        t: moment.t,
        seconds: moment.seconds,
        into: into(entry.output),
        width: moment.width,
        height: moment.height,
        palette: paletteOf(engine, entry, image.theme),
        nearest: engine.samplers.nearest,
        bilinear: engine.samplers.bilinear,
        field: field === null ? null : { view: field.view, layers: FIELD_LAYERS },
        budget: moment.budget === null ? null : moment.budget * LIFE_BUDGET,
        frame:
            typeof document.timeline.currentTime === 'number'
                ? document.timeline.currentTime
                : null,
    });
};

const keyOf = (store: string, lane: string): string => (lane === '' ? store : `${store}#${lane}`);

// A program that lands later is drawn by every stage, not only its own: a feedback's past was built on frames that had no picture yet.
const recompiled = (engine: Engine): void => {
    engine.entries.forEach(entry => {
        entry.cooked = null;
        entry.field?.texture.destroy();
        entry.field = null;
    });
    // A flight replayed over a field that had no picture yet would keep it: replay it over the new one.
    engine.flights.forEach(held => {
        held.field?.texture.destroy();
        held.field = null;
        held.flight.image = null;
    });
    engine.colonies.forEach(held => {
        held.field?.texture.destroy();
        held.field = null;
        held.colony.image = null;
    });
    engine.generations.forEach(held => {
        held.field?.texture.destroy();
        held.field = null;
        held.generation.image = null;
    });
    engine.events.dispatchEvent(new Event(COMPILED));
};

const sourceOf = (engine: Engine, key: string): Source => {
    const known = engine.sources.get(key);

    if (known !== undefined) {
        return known;
    }

    const made: Source = {
        resources: createSketchResources(engine.device),
        text: null,
        sketch: null,
        prepared: null,
        evolved: null,
        side: 0,
        pending: Promise.resolve(),
        used: performance.now(),
    };
    engine.sources.set(key, made);

    return made;
};

// A failed edit keeps the last program that compiled, so the picture never blanks while code is typed.
const compiled = (engine: Engine, source: Source, text: string): Sketch | null => {
    source.used = performance.now();

    if (source.text !== text) {
        source.text = text;
        source.pending = createSketch(engine.device, engine.layouts, text).then(result => {
            if (result.ok && source.text === text) {
                source.sketch = result.sketch;
                source.prepared = null;
                source.evolved = null;
                recompiled(engine);
            }
        });
    }

    return source.sketch;
};

const entryKey = (stage: Stage, moment: Moment): string =>
    `${keyOf(stage.store, moment.lane)}@${moment.width}x${moment.height}`;

const entryOf = (engine: Engine, stage: Stage, moment: Moment): Entry => {
    const key = entryKey(stage, moment);
    const known = engine.entries.get(key);

    if (known !== undefined) {
        return known;
    }

    const { device } = engine;
    const samples =
        stage.kind === 'points' ? createMultisampled(device, moment.width, moment.height) : null;
    const made: Entry = {
        output: samples ?? createTarget(device, moment.width, moment.height),
        swarm: null,
        field: null,
        accumulation: null,
        samples,
        spare:
            stage.kind === 'pedal' &&
            (stage.pedal.kind === 'feedback' ||
                stage.pedal.kind === 'blur' ||
                stage.pedal.kind === 'shader')
                ? createTarget(device, moment.width, moment.height)
                : null,
        palette: null,
        cooked: null,
        fresh: true,
        used: 0,
    };
    engine.entries.set(key, made);

    return made;
};

type PassSettings = {
    readonly knobs?: readonly number[];
    readonly resolution?: readonly [number, number];
    readonly direction?: readonly [number, number];
    readonly paper?: readonly [number, number, number, number];
    readonly choice?: number;
    readonly factor?: number;
    readonly time?: number;
};

// Must match struct Settings in pass.wgsl, field for field.
const passData = ({
    knobs,
    resolution,
    direction,
    paper,
    choice,
    factor,
    time,
}: PassSettings): ArrayBuffer => {
    const bytes = new ArrayBuffer(PASS_BYTES);
    const floats = new Float32Array(bytes);
    const ints = new Int32Array(bytes);

    floats.set(knobs ?? [], 0);
    floats.set(resolution ?? [1, 1], 8);
    floats.set(direction ?? [0, 0], 10);
    floats.set(paper ?? [0, 0, 0, 0], 12);
    ints.set([choice ?? 0, factor ?? 1], 16);
    floats[19] = time ?? 0;

    return bytes;
};

type Inputs = {
    readonly in0?: GPUTextureView;
    readonly in1?: GPUTextureView;
    readonly previous?: GPUTextureView;
    readonly palette?: GPUTextureView;
};

type Area = {
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
};

// One pass per submit: its settings are written just before, and the next pass writes over them.
const runPass = (
    engine: Engine,
    kind: PassKind | GPURenderPipeline,
    target: Into,
    settings: PassSettings,
    inputs: Inputs,
    {
        area = null,
        clear = [0, 0, 0],
    }: {
        readonly area?: Area | null;
        readonly clear?: readonly [number, number, number] | null;
    } = {},
): void => {
    const { device, passes, blank, samplers } = engine;
    device.queue.writeBuffer(passes.settings, 0, passData(settings));

    const encoder = device.createCommandEncoder();
    const pass = encoder.beginRenderPass({
        colorAttachments: [
            {
                view: target.view,
                loadOp: clear === null ? 'load' : 'clear',
                clearValue: { r: clear?.[0] ?? 0, g: clear?.[1] ?? 0, b: clear?.[2] ?? 0, a: 1 },
                storeOp: 'store',
            },
        ],
    });
    pass.setPipeline(typeof kind === 'string' ? passes.pipelines(kind, target.format) : kind);
    pass.setBindGroup(
        0,
        device.createBindGroup({
            layout: passes.layout,
            entries: [
                { binding: 0, resource: { buffer: passes.settings } },
                { binding: 1, resource: inputs.in0 ?? blank.view },
                { binding: 2, resource: inputs.in1 ?? blank.view },
                { binding: 3, resource: inputs.previous ?? blank.view },
                { binding: 4, resource: inputs.palette ?? blank.view },
                { binding: 5, resource: samplers.bilinear },
                { binding: 6, resource: samplers.nearest },
            ],
        }),
    );

    if (area !== null) {
        pass.setViewport(area.x, area.y, Math.max(area.width, 1), Math.max(area.height, 1), 0, 1);
    }

    pass.draw(3);
    pass.end();
    device.queue.submit([encoder.finish()]);
};

const clearTarget = (
    engine: Engine,
    into: GPUTextureView,
    colour: readonly [number, number, number, number],
): void => {
    const encoder = engine.device.createCommandEncoder();
    encoder
        .beginRenderPass({
            colorAttachments: [
                {
                    view: into,
                    loadOp: 'clear',
                    clearValue: { r: colour[0], g: colour[1], b: colour[2], a: colour[3] },
                    storeOp: 'store',
                },
            ],
        })
        .end();
    engine.device.queue.submit([encoder.finish()]);
};

const samePrepared = (
    prepared: Source['prepared'],
    next: {
        readonly sketch: Sketch;
        readonly image: PointsImage;
        readonly width: number;
        readonly height: number;
        readonly scale: number;
        readonly dotScale: number;
    },
): boolean =>
    prepared !== null &&
    prepared.sketch === next.sketch &&
    prepared.width === next.width &&
    prepared.height === next.height &&
    prepared.pixelRatio === next.scale &&
    prepared.dotScale === next.dotScale &&
    prepared.image.panel === next.image.panel &&
    prepared.image.theme === next.image.theme &&
    prepared.image.sheet === next.image.sheet;

const drawPoints = (engine: Engine, entry: Entry, image: PointsImage, moment: Moment): void => {
    const { width, height, t, seconds, pointer, dotScale } = moment;
    const scale =
        moment.frame === null
            ? Math.max(width, height) / REFERENCE_SIDE
            : width / Math.max(moment.frame.width, 1);
    const key = keyOf(image.store, moment.lane);
    const source = sourceOf(engine, key);
    const sketch = compiled(engine, source, image.source);
    const { samples } = entry;

    if (sketch === null || samples === null) {
        clearTarget(engine, entry.output.view, [0, 0, 0, 1]);
        return;
    }

    const params = {
        width: width / scale,
        height: height / scale,
        ...panelParams(image.panel, image.drivers, image.sheet),
        theme: image.theme,
    };

    if (!samePrepared(source.prepared, { sketch, image, width, height, scale, dotScale })) {
        const ramp = buildRamp(image.theme);
        source.prepared = {
            ...prepare(source.resources, sketch, params, ramp, scale, dotScale),
            image,
            width,
            height,
            backdrop: [(ramp[0] ?? 0) / 255, (ramp[1] ?? 0) / 255, (ramp[2] ?? 0) / 255],
        };
        engine.entries.forEach(each => {
            each.fresh = true;
        });
    }

    const prepared = source.prepared;

    if (prepared === null) {
        return;
    }

    const side = 2 * image.panel.dimension;

    if (source.side !== side) {
        source.side = side;
        source.evolved = null;
    }

    const evolution = sketch.evolves
        ? evolutionTo(source.evolved, stepAt(t, seconds, sketch.steps))
        : null;

    if (evolution !== null) {
        evolve(source.resources, engine.layouts, engine.samplers, prepared, evolution, {
            params,
            seconds,
            pointer,
            orbit: image.orbit,
            width,
            height,
        });
        source.evolved = evolution.end;
    }

    drawFrame(
        source.resources,
        engine.layouts,
        engine.samplers,
        prepared,
        params,
        t,
        pointer,
        image.orbit,
        evolution === null ? null : evolution.end.front,
        {
            colour: samples.colourView,
            resolve: samples.view,
            depth: samples.depthView,
            backdrop: prepared.backdrop,
            fresh: entry.fresh,
        },
        { width, height },
    );
    entry.fresh = false;
};

// A failed edit keeps the last program that compiled, so the picture never blanks while code is typed.
const traceOf = (
    engine: Engine,
    key: string,
    code: string,
    shapes: readonly Shape[],
): Tracer | null => {
    const trace = engine.traces.get(key) ?? {
        code: null,
        tracer: null,
        pending: Promise.resolve(),
        used: 0,
    };
    const source = `${shapes.join(',')}\n${code}`;
    engine.traces.set(key, trace);
    trace.used = performance.now();

    if (trace.code !== source) {
        trace.code = source;
        trace.pending = createTracer(engine.device, engine.tracing, code, shapes).then(result => {
            if (result.ok && trace.code === source) {
                trace.tracer = result.tracer;
                recompiled(engine);
            }
        });
    }

    return trace.tracer;
};

const tracerOf = (engine: Engine, image: TracedImage, lane: string): Tracer | null =>
    traceOf(
        engine,
        keyOf(image.store, lane),
        // Code saved in GLSL is set aside, not the scene: its objects still draw while the Code tab says why.
        writtenInGlsl(image.scene.code) ? '' : image.scene.code,
        image.scene.objects.map(({ shape }) => shape),
    );

const writtenOf = (engine: Engine, key: string, code: string): GPURenderPipeline | null => {
    const written = engine.written.get(key) ?? {
        code: null,
        pipeline: null,
        pending: Promise.resolve(),
        used: 0,
    };
    engine.written.set(key, written);
    written.used = performance.now();

    if (written.code !== code) {
        written.code = code;
        written.pending = createShaderPass(engine.device, engine.passes.layout, code).then(
            result => {
                if (result.ok && written.code === code) {
                    written.pipeline = result.pipeline;
                    recompiled(engine);
                }
            },
        );
    }

    return written.pipeline;
};

// An engine that has compiled nothing yet would draw its first frames blank: an export or a reading waits for its programs first.
export const readyFor = (engine: Engine, image: Image, lane: string): Promise<void> =>
    Promise.all(
        stagesOf(image).map(stage => {
            const key = keyOf(stage.store, lane);

            if (stage.kind === 'points') {
                const source = sourceOf(engine, key);
                compiled(engine, source, stage.source);

                return source.pending;
            }

            if (stage.kind === 'traced') {
                tracerOf(engine, stage, lane);

                return engine.traces.get(key)?.pending ?? Promise.resolve();
            }

            if (
                stage.kind === 'particles' ||
                stage.kind === 'flock' ||
                stage.kind === 'mould' ||
                stage.kind === 'life'
            ) {
                return readyFor(engine, stage.input, FIELD_LANE);
            }

            if (stage.kind === 'pedal' && stage.pedal.kind === 'shader') {
                writtenOf(engine, key, stage.pedal.code);

                return engine.written.get(key)?.pending ?? Promise.resolve();
            }

            return Promise.resolve();
        }),
    ).then(() => undefined);

const MAX_BATCH = 16;

// Samples in one dispatch stay under this many pixel-samples, or an export at full size could stall the GPU long enough to lose it.
const SAMPLE_BUDGET = 1 << 17;

const releaseAccumulation = (accumulation: Accumulation): void => {
    releaseTarget(accumulation.front);
    releaseTarget(accumulation.back);
    if (accumulation.toned !== null) {
        releaseTarget(accumulation.toned);
    }
};

const paletteOf = (engine: Engine, entry: Entry, theme: Theme): GPUTextureView => {
    const palette =
        entry.palette ??
        (() => {
            const texture = engine.device.createTexture({
                size: { width: RAMP_SIZE, height: 1 },
                format: 'rgba8unorm',
                usage: TEXTURE.TEXTURE_BINDING | TEXTURE.COPY_DST,
            });

            return { texture, view: texture.createView(), theme: null };
        })();
    entry.palette = palette;

    if (palette.theme !== theme) {
        engine.device.queue.writeTexture(
            { texture: palette.texture },
            buildRamp(theme),
            { bytesPerRow: RAMP_SIZE * 4 },
            { width: RAMP_SIZE, height: 1 },
        );
        palette.theme = theme;
    }

    return palette.view;
};

const drawTraced = (
    engine: Engine,
    entry: Entry,
    image: TracedImage,
    moment: Moment,
    restart: boolean,
): void => {
    const { device } = engine;
    const tracer = tracerOf(engine, image, moment.lane);

    if (tracer === null) {
        clearTarget(engine, entry.output.view, [0, 0, 0, 1]);
        return;
    }

    const size = traceSizeOf(moment);
    const known =
        entry.accumulation?.front.width === size.width &&
        entry.accumulation.front.height === size.height
            ? entry.accumulation
            : null;

    if (known === null && entry.accumulation !== null) {
        releaseAccumulation(entry.accumulation);
    }

    const accumulation = known ?? {
        front: createFloatTarget(device, size.width, size.height),
        back: createFloatTarget(device, size.width, size.height),
        toned:
            size.width === moment.width && size.height === moment.height
                ? null
                : createTarget(device, size.width, size.height),
        parts: 0,
    };
    entry.accumulation = accumulation;

    // Each pixel keeps its own count in alpha, so a restart must zero it, not just the colour.
    if (restart || known === null) {
        clearTarget(engine, accumulation.front.view, [0, 0, 0, 0]);
        accumulation.parts = 0;
    }

    const palette = paletteOf(engine, entry, image.theme);
    const pixels = size.width * size.height;
    const each = Math.min(MAX_BATCH, Math.max(1, Math.floor(SAMPLE_BUDGET / pixels)));
    const wanted = partsOf(moment.samples);

    passesTo(accumulation.parts, wanted, each).forEach(pass => {
        traceBatch(
            device,
            engine.tracing,
            tracer,
            image,
            accumulation.back,
            accumulation.front,
            { view: palette, sampler: engine.samplers.nearest },
            moment.t,
            pass,
        );
        const front = accumulation.back;
        accumulation.back = accumulation.front;
        accumulation.front = front;
    });
    accumulation.parts = Math.max(accumulation.parts, wanted);

    const toned = accumulation.toned ?? entry.output;
    device.queue.writeBuffer(
        engine.passes.exposure,
        0,
        Float32Array.of(image.scene.exposure, 0, 0, 0),
    );
    const encoder = device.createCommandEncoder();
    const pass = encoder.beginRenderPass({
        colorAttachments: [{ view: toned.view, loadOp: 'clear', storeOp: 'store' }],
    });
    pass.setPipeline(engine.passes.tonemap);
    pass.setBindGroup(
        0,
        device.createBindGroup({
            layout: engine.passes.tonemap.getBindGroupLayout(0),
            entries: [
                { binding: 0, resource: { buffer: engine.passes.exposure } },
                { binding: 1, resource: accumulation.front.view },
            ],
        }),
    );
    pass.draw(3);
    pass.end();
    device.queue.submit([encoder.finish()]);

    if (accumulation.toned !== null) {
        runPass(engine, 'present', into(entry.output), {}, { in0: accumulation.toned.view });
    }
};

const drawPedal = (
    engine: Engine,
    entry: Entry,
    image: PedalImage,
    inputs: readonly (GPUTextureView | null)[],
    { t, width, height, lane }: Moment,
): void => {
    const { kind } = image.pedal;
    const key = keyOf(image.store, lane);

    if (!isPicturePedal(kind)) {
        return;
    }

    const spec = PEDALS[kind];
    const knobs = Array.from({ length: KNOB_SLOTS }, (_, index) => {
        const knob = spec.knobs[index];

        return knob === undefined ? 0 : knobAt(image, knob.name, t);
    });
    const settings: PassSettings = {
        knobs,
        resolution: [width, height],
        choice: Math.max(
            0,
            spec.choices.findIndex(choice => choice === image.pedal.choice),
        ),
    };
    const given: Inputs = {
        in0: inputs[0] ?? engine.blank.view,
        in1: inputs[1] ?? engine.blank.view,
    };

    switch (kind) {
        case 'colourmap':
            runPass(engine, kind, into(entry.output), settings, {
                ...given,
                palette: paletteOf(engine, entry, image.theme ?? themes.paper),
            });
            break;
        case 'feedback': {
            const spare = entry.spare ?? entry.output;
            runPass(
                engine,
                kind,
                into(spare),
                // A new stage has no past: its first frame is the picture itself, not a fade from black.
                entry.cooked === null ? { ...settings, knobs: [0, ...knobs.slice(1)] } : settings,
                { ...given, previous: entry.output.view },
            );
            entry.spare = entry.output;
            entry.output = spare;
            break;
        }
        case 'blur': {
            const spare = entry.spare ?? entry.output;
            runPass(engine, kind, into(spare), { ...settings, direction: [1, 0] }, given);
            runPass(
                engine,
                kind,
                into(entry.output),
                { ...settings, direction: [0, 1] },
                { in0: spare.view },
            );
            break;
        }
        case 'kaleido':
        case 'mix':
            runPass(engine, kind, into(entry.output), settings, given);
            break;
        case 'noise':
            runPass(engine, kind, into(entry.output), { ...settings, time: t }, given);
            break;
        case 'shader': {
            const pipeline = writtenOf(engine, key, codeOf(image.pedal));
            const spare = entry.spare ?? entry.output;

            if (pipeline === null) {
                break;
            }

            runPass(
                engine,
                pipeline,
                into(spare),
                { ...settings, time: t },
                {
                    ...given,
                    previous: entry.output.view,
                    palette: paletteOf(engine, entry, image.theme ?? themes.paper),
                },
            );
            entry.spare = entry.output;
            entry.output = spare;
            break;
        }
    }
};

const FIELD_LANE = 'field';

const fieldSize = ({ width, height }: Moment) =>
    width >= height
        ? { width: FIELD_SIDE, height: Math.max(1, Math.round((FIELD_SIDE * height) / width)) }
        : { width: Math.max(1, Math.round((FIELD_SIDE * width) / height)), height: FIELD_SIDE };

const fieldFor = (
    engine: Engine,
    known: Field | null,
    input: Image,
    size: Size,
    moment: Moment,
    now: number,
): Field => {
    if (
        known !== null &&
        sameImage(known.input, input) &&
        known.seconds === moment.seconds &&
        known.width === size.width &&
        known.height === size.height
    ) {
        return known;
    }

    known?.texture.destroy();
    const texture = engine.device.createTexture({
        size: { ...size, depthOrArrayLayers: FIELD_LAYERS },
        format: FORMAT,
        usage: TEXTURE.TEXTURE_BINDING | TEXTURE.COPY_DST,
    });
    const still = stillOf(input);

    Array.from({ length: FIELD_LAYERS }, (_, layer) => layer).forEach(layer => {
        const picture = cook(
            engine,
            still,
            {
                ...moment,
                ...size,
                t: layer / FIELD_LAYERS,
                lane: FIELD_LANE,
                pass: 0,
                pointer: centre,
                frame: null,
                dotScale: 1,
                samples: 2,
                traceSide: null,
                budget: null,
            },
            now,
        );

        if (picture !== null) {
            // A copy per layer, submitted before the next cook draws over the same entry.
            const encoder = engine.device.createCommandEncoder();
            encoder.copyTextureToTexture(
                { texture: picture.texture },
                { texture, origin: { x: 0, y: 0, z: layer } },
                size,
            );
            engine.device.queue.submit([encoder.finish()]);
        }
    });

    return {
        texture,
        view: texture.createView({ dimension: '2d-array' }),
        input,
        seconds: moment.seconds,
        ...size,
    };
};

const fieldOf = (
    engine: Engine,
    entry: Entry,
    image: ParticlesImage,
    moment: Moment,
    now: number,
): Field | null => {
    if (
        image.input.kind === 'none' ||
        (image.particles.field !== 'picture' && image.particles.emitter !== 'bright')
    ) {
        return null;
    }

    const made = fieldFor(engine, entry.field, image.input, fieldSize(moment), moment, now);
    entry.field = made;

    return made;
};

const drawParticles = (
    engine: Engine,
    entry: Entry,
    image: ParticlesImage,
    moment: Moment,
    now: number,
): void => {
    const field = fieldOf(engine, entry, image, moment, now);
    const swarm = swarmFor(engine.device, entry.swarm, image.particles.count);
    entry.swarm = swarm;

    swarmed(engine.device, engine.particles, {
        image,
        swarm,
        into: into(entry.output),
        width: moment.width,
        height: moment.height,
        t: moment.t,
        palette: paletteOf(engine, entry, image.theme),
        sampler: engine.samplers.nearest,
        bilinear: engine.samplers.bilinear,
        field: field === null ? null : { view: field.view, layers: FIELD_LAYERS },
        backdrop: backdropOf(image),
    });
};

const drawFlock = (
    engine: Engine,
    entry: Entry,
    image: FlockImage,
    moment: Moment,
    now: number,
): void => {
    const key = keyOf(image.store, moment.lane);
    const held = engine.flights.get(key) ?? { flight: createFlight(engine.device), field: null };
    engine.flights.set(key, held);
    held.flight.used = now;
    const pulled = image.flock.pull !== 0 || image.drivers.pull !== null;
    const field =
        image.input.kind === 'none' || !pulled
            ? null
            : fieldFor(
                  engine,
                  held.field,
                  image.input,
                  { width: FIELD_SIDE, height: FIELD_SIDE },
                  moment,
                  now,
              );
    held.field = field;

    flown(engine.device, engine.flock, held.flight, {
        image,
        t: moment.t,
        seconds: moment.seconds,
        into: into(entry.output),
        width: moment.width,
        height: moment.height,
        palette: paletteOf(engine, entry, image.theme),
        nearest: engine.samplers.nearest,
        bilinear: engine.samplers.bilinear,
        field: field === null ? null : { view: field.view, layers: FIELD_LAYERS },
        backdrop: backdropOf(image),
        budget: moment.budget,
        frame:
            typeof document.timeline.currentTime === 'number'
                ? document.timeline.currentTime
                : null,
    });
};

const forget = (engine: Engine, now: number): void => {
    engine.entries.forEach((entry, key) => {
        if (now - entry.used > FORGET_MS) {
            releaseTarget(entry.samples ?? entry.output);
            if (entry.spare !== null) {
                releaseTarget(entry.spare);
            }
            entry.palette?.texture.destroy();
            entry.swarm?.destroy();
            entry.field?.texture.destroy();
            if (entry.accumulation !== null) {
                releaseAccumulation(entry.accumulation);
            }
            engine.entries.delete(key);
        }
    });
    engine.sheets.forEach((sheet, key) => {
        if (now - sheet.used > FORGET_MS) {
            releaseTarget(sheet.whole);
            releaseTarget(sheet.now);
            engine.sheets.delete(key);
        }
    });
    engine.films.forEach((film, key) => {
        if (now - film.used > FORGET_MS) {
            releaseTarget(film.target);
            engine.films.delete(key);
        }
    });
    engine.written.forEach((written, key) => {
        if (
            now - written.used > FORGET_MS &&
            ![...engine.entries.keys()].some(each => each.startsWith(`${key}@`))
        ) {
            engine.written.delete(key);
        }
    });
    engine.traces.forEach((trace, key) => {
        if (
            now - trace.used > FORGET_MS &&
            ![...engine.entries.keys()].some(each => each.startsWith(`${key}@`))
        ) {
            engine.traces.delete(key);
        }
    });
    engine.sources.forEach((source, key) => {
        if (
            now - source.used > FORGET_MS &&
            ![...engine.entries.keys()].some(each => each.startsWith(`${key}@`))
        ) {
            releaseSketchResources(source.resources);
            engine.sources.delete(key);
        }
    });
    engine.generations.forEach((held, key) => {
        if (
            now - held.generation.used > FORGET_MS &&
            ![...engine.entries.keys()].some(each => each.startsWith(`${key}@`))
        ) {
            releaseGeneration(held.generation);
            held.field?.texture.destroy();
            engine.generations.delete(key);
        }
    });
    engine.colonies.forEach((held, key) => {
        if (
            now - held.colony.used > FORGET_MS &&
            ![...engine.entries.keys()].some(each => each.startsWith(`${key}@`))
        ) {
            releaseColony(held.colony);
            held.field?.texture.destroy();
            engine.colonies.delete(key);
        }
    });
    engine.flights.forEach((held, key) => {
        if (
            now - held.flight.used > FORGET_MS &&
            ![...engine.entries.keys()].some(each => each.startsWith(`${key}@`))
        ) {
            releaseFlight(held.flight);
            held.field?.texture.destroy();
            engine.flights.delete(key);
        }
    });
};

const sameFrame = (a: Size | null, b: Size | null): boolean =>
    a === null || b === null ? a === b : a.width === b.width && a.height === b.height;

type Why =
    | 'new'
    | 'recipe'
    | 'moment'
    | 'pass'
    | 'pointer'
    | 'frame'
    | 'dots'
    | 'samples'
    | 'input'
    | 'catching';

const whyCooked = (
    cooked: Cooked | null,
    stage: Stage,
    moment: Moment,
    parts: number,
): Why | null =>
    cooked === null
        ? 'new'
        : !sameImage(cooked.image, stage)
          ? 'recipe'
          : cooked.t !== moment.t
            ? 'moment'
            : cooked.pass !== moment.pass
              ? 'pass'
              : !samePointer(cooked.pointer, moment.pointer)
                ? 'pointer'
                : !sameFrame(cooked.frame, moment.frame)
                  ? 'frame'
                  : cooked.dotScale !== moment.dotScale
                    ? 'dots'
                    : stage.kind === 'traced' && parts < partsOf(moment.samples)
                      ? 'samples'
                      : null;

const catching = (engine: Engine, stage: Stage, lane: string): boolean =>
    (stage.kind === 'flock' &&
        engine.flights.get(keyOf(stage.store, lane))?.flight.behind === true) ||
    (stage.kind === 'mould' &&
        engine.colonies.get(keyOf(stage.store, lane))?.colony.behind === true) ||
    (stage.kind === 'life' &&
        engine.generations.get(keyOf(stage.store, lane))?.generation.behind === true);

export const behindIn = (engine: Engine, image: Image, lane: string): boolean =>
    drawnStagesOf(image).some(stage => catching(engine, stage, lane));

export const COOKED = 'hakase:cooked';

type Drawn = {
    readonly entry: string;
    readonly lane: string;
    readonly kind: Stage['kind'];
    readonly why: Why;
    readonly frame: number | null;
};

export const cook = (engine: Engine, image: Image, moment: Moment, now: number): Picture | null => {
    const frameTime = document.timeline.currentTime;
    const { pictures: drawn, draws } = drawnStagesOf(image).reduce(
        ({ pictures, draws: before }, stage) => {
            const entry = entryOf(engine, stage, moment);
            // Before drawing: a particle field's own cooks forget whatever looks unused, this entry included.
            entry.used = now;
            // A picture is its inputs' too: one that refined or recompiled leaves the same recipe and the same moment.
            const why =
                whyCooked(entry.cooked, stage, moment, entry.accumulation?.parts ?? 0) ??
                (stage.kind === 'pedal' &&
                stage.inputs.some(
                    input =>
                        input.kind !== 'none' &&
                        before.some(
                            ({ entry: drawnEntry }) => drawnEntry === entryKey(input, moment),
                        ),
                )
                    ? 'input'
                    : catching(engine, stage, moment.lane)
                      ? 'catching'
                      : null);
            const same = why === null || why === 'samples';

            if (why !== null) {
                if (stage.kind === 'traced') {
                    drawTraced(engine, entry, stage, moment, !same);
                } else if (stage.kind === 'particles') {
                    drawParticles(engine, entry, stage, moment, now);
                } else if (stage.kind === 'flock') {
                    drawFlock(engine, entry, stage, moment, now);
                } else if (stage.kind === 'mould') {
                    drawMould(engine, entry, stage, moment, now);
                } else if (stage.kind === 'life') {
                    drawLife(engine, entry, stage, moment, now);
                } else if (stage.kind === 'points') {
                    drawPoints(engine, entry, stage, moment);
                } else if (stage.kind === 'tracker') {
                    tracked(engine.device, engine.tracker, {
                        image: stage,
                        t: (moment.t * stage.repeat) % 1,
                        into: into(entry.output),
                        width: moment.width,
                        height: moment.height,
                        palette: paletteOf(engine, entry, stage.theme),
                        bilinear: engine.samplers.bilinear,
                    });
                } else {
                    drawPedal(
                        engine,
                        entry,
                        stage,
                        stage.inputs.map(input =>
                            input.kind === 'none'
                                ? null
                                : (pictures.get(input.store)?.view ?? null),
                        ),
                        moment,
                    );
                }
                entry.cooked = {
                    image: stage,
                    t: moment.t,
                    pass: moment.pass,
                    pointer: moment.pointer,
                    frame: moment.frame,
                    dotScale: moment.dotScale,
                };
            }

            return {
                pictures: new Map(pictures).set(stage.store, {
                    texture: entry.output.texture,
                    view: entry.output.view,
                    width: moment.width,
                    height: moment.height,
                }),
                draws:
                    why === null
                        ? before
                        : [
                              ...before,
                              {
                                  entry: entryKey(stage, moment),
                                  lane: moment.lane,
                                  kind: stage.kind,
                                  why,
                                  frame: typeof frameTime === 'number' ? frameTime : null,
                              },
                          ],
            };
        },
        { pictures: new Map<string, Picture>(), draws: new Array<Drawn>() },
    );

    forget(engine, now);
    // Announced, not returned: the inspector counts every engine's draws without holding one open.
    if (draws.length > 0) {
        dispatchEvent(new CustomEvent(COOKED, { detail: draws }));
    }

    return image.kind === 'none' ? null : (drawn.get(image.store) ?? null);
};

const GROWTH = 512;

const grownSide = (current: number, needed: number, limit: number): number =>
    needed <= current
        ? current
        : Math.min(limit, Math.ceil(Math.max(needed, current * 1.5) / GROWTH) * GROWTH);

export const textureLimit = (engine: Engine): number => engine.device.limits.maxTextureDimension2D;

// A strip draws into a target of its own: a window's bitmap is the whole canvas, so the canvas is only ever as large as one picture.
// Growing clears it, so a strip reserves its whole width before its first tile; by half at least, or every pinch reallocates.
export const filmFor = (engine: Engine, width: number, height: number, now: number): Target => {
    const limit = textureLimit(engine);
    const known = engine.films.get('strip');
    const next = {
        width: grownSide(known?.target.width ?? 0, width, limit),
        height: grownSide(known?.target.height ?? 0, height, limit),
    };
    const film =
        known !== undefined &&
        known.target.width === next.width &&
        known.target.height === next.height
            ? known
            : { target: createTarget(engine.device, next.width, next.height), used: now };

    if (known !== undefined && film !== known) {
        releaseTarget(known.target);
    }

    film.used = now;
    engine.films.set('strip', film);

    return film.target;
};

const filmOf = (engine: Engine, key: 'level-cell', side: number, now: number): Target => {
    const known = engine.films.get(key);
    const film =
        known !== undefined && known.target.width === side
            ? known
            : { target: createTarget(engine.device, side, side), used: now };

    if (known !== undefined && film !== known) {
        releaseTarget(known.target);
    }

    film.used = now;
    engine.films.set(key, film);

    return film.target;
};

// Averaged into a target of its own, never read from a stage: the reduction reads it after the stage has moved on.
export const averagedCell = (
    engine: Engine,
    picture: Picture | null,
    cell: number,
    now: number,
): Target => {
    const scratch = filmOf(engine, 'level-cell', cell, now);

    runPass(
        engine,
        'downsample',
        into(scratch),
        { factor: Math.max(1, Math.round((picture?.width ?? cell) / cell)) },
        { in0: picture?.view ?? engine.blank.view },
    );

    return scratch;
};

// The canvas is sized to each picture: a window's bitmap takes the whole canvas, and handing it over costs nothing.
const canvasView = (engine: Engine, width: number, height: number): Into => {
    const { canvas } = engine;

    if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
    }

    const texture = engine.context.getCurrentTexture();

    return { view: texture.createView(), format: texture.format };
};

export const backdropOf = (image: Image): readonly [number, number, number] => {
    if (
        image.kind !== 'points' &&
        image.kind !== 'traced' &&
        image.kind !== 'particles' &&
        image.kind !== 'flock' &&
        image.kind !== 'mould' &&
        image.kind !== 'life'
    ) {
        return [0, 0, 0];
    }

    const ramp = buildRamp(image.theme);

    return [(ramp[0] ?? 0) / 255, (ramp[1] ?? 0) / 255, (ramp[2] ?? 0) / 255];
};

export const framedIn = (
    engine: Engine,
    target: Into,
    picture: Picture | null,
    slot: { readonly x: number; readonly width: number; readonly height: number },
    backdrop: readonly [number, number, number],
    clearing: boolean,
): void => {
    const box =
        picture === null
            ? { x: 0, y: 0, width: slot.width, height: slot.height }
            : fitted(slot, picture);

    runPass(
        engine,
        'fill',
        target,
        { paper: [...backdrop, 0] },
        {},
        {
            area: { x: slot.x, y: 0, width: slot.width, height: slot.height },
            clear: clearing ? backdrop : null,
        },
    );
    runPass(
        engine,
        'present',
        target,
        {},
        { in0: picture?.view ?? engine.blank.view },
        {
            area: { x: slot.x + box.x, y: box.y, width: box.width, height: box.height },
            clear: null,
        },
    );
};

export const filmed = (
    engine: Engine,
    film: Target,
    width: number,
    height: number,
    factor: number,
): Promise<ImageBitmap> => {
    runPass(
        engine,
        'downsample',
        canvasView(engine, width, height),
        { factor },
        { in0: film.view },
    );

    return Promise.resolve(engine.canvas.transferToImageBitmap());
};

export const presented = (
    engine: Engine,
    picture: Picture | null,
    width: number,
    height: number,
    backdrop: readonly [number, number, number],
): Promise<ImageBitmap> => {
    framedIn(
        engine,
        canvasView(engine, width, height),
        picture,
        { x: 0, width, height },
        backdrop,
        true,
    );

    return Promise.resolve(engine.canvas.transferToImageBitmap());
};

const sameRgb = (a: Rgb, b: Rgb): boolean => a.r === b.r && a.g === b.g && a.b === b.b;

export const sheetOf = (
    engine: Engine,
    key: string,
    stroke: Stroke,
    count: number,
    { ink, paper, faint }: { readonly ink: Rgb; readonly paper: Rgb; readonly faint: number },
    now: number,
): Promise<ImageBitmap> => {
    const { device } = engine;
    const sheet = engine.sheets.get(key) ?? {
        whole: createTarget(device, SHEET_SIDE, SHEET_SIDE),
        now: createTarget(device, SHEET_SIDE, SHEET_SIDE),
        drawn: null,
        used: now,
    };
    engine.sheets.set(key, sheet);
    sheet.used = now;

    loadStroke(engine.ink, stroke);
    const colour = [ink.r, ink.g, ink.b] as const;

    if (sheet.drawn?.stroke !== stroke || !sameRgb(sheet.drawn.ink, ink)) {
        const encoder = device.createCommandEncoder();
        inked(engine.ink, encoder, sheet.whole.view, stroke, dabCount(stroke), {
            side: SHEET_SIDE,
            colour,
        });
        device.queue.submit([encoder.finish()]);
        sheet.drawn = { stroke, ink };
    }

    const encoder = device.createCommandEncoder();
    inked(engine.ink, encoder, sheet.now.view, stroke, count, { side: SHEET_SIDE, colour });
    device.queue.submit([encoder.finish()]);

    runPass(
        engine,
        'sheet',
        canvasView(engine, SHEET_SIDE, SHEET_SIDE),
        { paper: [paper.r, paper.g, paper.b, faint] },
        { in0: sheet.whole.view, in1: sheet.now.view },
    );
    forget(engine, now);

    return Promise.resolve(engine.canvas.transferToImageBitmap());
};
