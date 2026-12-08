import { sameCells } from './model/tracker.ts';
import { DRIVES, samePanel, type Panel, type Signals } from './model/sketch/params.ts';
import { sameOrbit, type Orbit } from './model/sketch/space.ts';
import { sameTheme, type Theme } from './model/sketch/theme.ts';
import { PEDALS, valueOf, type Pedal } from './pedals.ts';
import { type Driver } from './shared/curve.ts';
import { driverAt, sameDriver } from './shared/signal.ts';
import type { Sheet } from './shared/stroke.ts';
import { SCENE_KNOBS, type Scene, type SceneKnob } from './model/scene.ts';
import {
    fittedParticle,
    PARTICLE_DRIVES,
    PARTICLE_MODES,
    type ParticleDrive,
    type ParticleMode,
    type Particles,
} from './model/particles.ts';
import {
    FLOCK_DRIVES,
    FLOCK_STEERING,
    fittedFlock,
    type Flock,
    type FlockDrive,
} from './model/flock.ts';
import {
    fittedMould,
    MOULD_DRIVES,
    MOULD_STEERING,
    type Mould,
    type MouldDrive,
} from './model/mould.ts';
import { fittedLife, LIFE_DRIVES, LIFE_STEERING, type Life, type LifeDrive } from './model/life.ts';

export type PointsImage = {
    readonly kind: 'points';
    readonly store: string;
    readonly source: string;
    readonly panel: Panel;
    readonly theme: Theme;
    readonly orbit: Orbit;
    readonly drivers: Signals;
    readonly sheet: Sheet | null;
};

export type PedalImage = {
    readonly kind: 'pedal';
    readonly store: string;
    readonly pedal: Pedal;
    readonly code: string;
    readonly theme: Theme | null;
    readonly drivers: Readonly<Record<string, Driver | null>>;
    readonly inputs: readonly Image[];
};

export type TracedImage = {
    readonly kind: 'traced';
    readonly store: string;
    readonly scene: Scene;
    readonly theme: Theme;
    readonly drivers: Readonly<Record<SceneKnob, Driver | null>>;
};

export type ParticlesImage = {
    readonly kind: 'particles';
    readonly store: string;
    readonly particles: Particles;
    readonly theme: Theme;
    readonly drivers: Readonly<Record<ParticleDrive | ParticleMode | 'burst', Driver | null>>;
    readonly input: Image;
};

export type FlockImage = {
    readonly kind: 'flock';
    readonly store: string;
    readonly flock: Flock;
    readonly theme: Theme;
    readonly drivers: Readonly<Record<FlockDrive, Driver | null>>;
    readonly input: Image;
};

export type MouldImage = {
    readonly kind: 'mould';
    readonly store: string;
    readonly mould: Mould;
    readonly theme: Theme;
    readonly drivers: Readonly<Record<MouldDrive, Driver | null>>;
    readonly input: Image;
};

export type LifeImage = {
    readonly kind: 'life';
    readonly store: string;
    readonly life: Life;
    readonly theme: Theme;
    readonly drivers: Readonly<Record<LifeDrive | 'drop', Driver | null>>;
    readonly input: Image;
};

export type TrackerImage = {
    readonly kind: 'tracker';
    readonly store: string;
    readonly rows: number;
    readonly repeat: number;
    readonly theme: Theme;
    readonly cells: Uint32Array;
};

export type Stage =
    | PointsImage
    | PedalImage
    | TracedImage
    | ParticlesImage
    | FlockImage
    | MouldImage
    | LifeImage
    | TrackerImage;

export type Image = { readonly kind: 'none' } | Stage;

export const NONE: Image = { kind: 'none' };

export const sameImage = (a: Image, b: Image): boolean => {
    if (a === b) {
        return true;
    }

    switch (a.kind) {
        case 'none':
            return b.kind === 'none';
        case 'points':
            return (
                b.kind === 'points' &&
                a.store === b.store &&
                a.source === b.source &&
                samePanel(a.panel, b.panel) &&
                sameTheme(a.theme, b.theme) &&
                sameOrbit(a.orbit, b.orbit) &&
                a.sheet === b.sheet &&
                DRIVES.every(drive => sameDriver(a.drivers[drive], b.drivers[drive]))
            );
        case 'traced':
            return (
                b.kind === 'traced' &&
                a.store === b.store &&
                a.scene === b.scene &&
                sameTheme(a.theme, b.theme) &&
                SCENE_KNOBS.every(knob => sameDriver(a.drivers[knob], b.drivers[knob]))
            );
        case 'particles':
            return (
                b.kind === 'particles' &&
                a.store === b.store &&
                a.particles === b.particles &&
                sameTheme(a.theme, b.theme) &&
                [...PARTICLE_DRIVES, ...PARTICLE_MODES, 'burst' as const].every(drive =>
                    sameDriver(a.drivers[drive], b.drivers[drive]),
                ) &&
                sameImage(a.input, b.input)
            );
        case 'tracker':
            return (
                b.kind === 'tracker' &&
                a.store === b.store &&
                a.rows === b.rows &&
                a.repeat === b.repeat &&
                sameTheme(a.theme, b.theme) &&
                sameCells(a.cells, b.cells)
            );
        case 'flock':
            return (
                b.kind === 'flock' &&
                a.store === b.store &&
                a.flock === b.flock &&
                sameTheme(a.theme, b.theme) &&
                FLOCK_DRIVES.every(drive => sameDriver(a.drivers[drive], b.drivers[drive])) &&
                sameImage(a.input, b.input)
            );
        case 'mould':
            return (
                b.kind === 'mould' &&
                a.store === b.store &&
                a.mould === b.mould &&
                sameTheme(a.theme, b.theme) &&
                MOULD_DRIVES.every(drive => sameDriver(a.drivers[drive], b.drivers[drive])) &&
                sameImage(a.input, b.input)
            );
        case 'life':
            return (
                b.kind === 'life' &&
                a.store === b.store &&
                a.life === b.life &&
                sameTheme(a.theme, b.theme) &&
                [...LIFE_DRIVES, 'drop' as const].every(drive =>
                    sameDriver(a.drivers[drive], b.drivers[drive]),
                ) &&
                sameImage(a.input, b.input)
            );
        case 'pedal':
            return (
                b.kind === 'pedal' &&
                a.store === b.store &&
                a.pedal === b.pedal &&
                a.code === b.code &&
                (a.theme === null || b.theme === null
                    ? a.theme === b.theme
                    : sameTheme(a.theme, b.theme)) &&
                PEDALS[a.pedal.kind].knobs.every(({ name }) =>
                    sameDriver(a.drivers[name] ?? null, b.drivers[name] ?? null),
                ) &&
                a.inputs.length === b.inputs.length &&
                a.inputs.every((input, index) => {
                    const other = b.inputs[index];

                    return other !== undefined && sameImage(input, other);
                })
            );
    }
};

export const stagesOf = (image: Image): readonly Stage[] => {
    const visit = (stages: readonly Stage[], node: Image): readonly Stage[] => {
        if (node.kind === 'none' || stages.some(({ store }) => store === node.store)) {
            return stages;
        }

        return node.kind === 'pedal'
            ? [...node.inputs.reduce(visit, stages), node]
            : node.kind === 'particles' ||
                node.kind === 'flock' ||
                node.kind === 'mould' ||
                node.kind === 'life'
              ? [...visit(stages, node.input), node]
              : [...stages, node];
    };

    return visit([], image);
};

// What a cook draws at the moment's size: a field-following stage reads its input through a small field of its own, so it is not drawn here.
export const drawnStagesOf = (image: Image): readonly Stage[] => {
    const visit = (stages: readonly Stage[], node: Image): readonly Stage[] =>
        node.kind === 'none' || stages.some(({ store }) => store === node.store)
            ? stages
            : node.kind === 'pedal'
              ? [...node.inputs.reduce(visit, stages), node]
              : [...stages, node];

    return visit([], image);
};

export const knobAt = (image: PedalImage, name: string, t: number): number => {
    const spec = PEDALS[image.pedal.kind].knobs.find(knob => knob.name === name);
    const driver = image.drivers[name] ?? null;

    if (spec === undefined) {
        return 0;
    }

    return driver === null
        ? valueOf(image.pedal, name)
        : Math.min(spec.max, Math.max(spec.min, driverAt(driver, t)));
};

export const stillOf = (image: Image): Image => {
    switch (image.kind) {
        case 'none':
        case 'traced':
        case 'tracker':
            return image;
        case 'points':
            return {
                ...image,
                panel: { ...image.panel, trails: 0 },
                drivers: { ...image.drivers, trails: null },
            };
        case 'pedal':
            return { ...image, inputs: image.inputs.map(stillOf) };
        case 'particles':
        case 'flock':
        case 'mould':
        case 'life':
            return { ...image, input: stillOf(image.input) };
    }
};

const READS_PAST = /\bpast\s*\(/;

export const hasHistory = (image: Image): boolean =>
    stagesOf(image).some(stage =>
        stage.kind === 'pedal'
            ? stage.pedal.kind === 'feedback' || READS_PAST.test(stage.code)
            : stage.kind === 'points' && (stage.panel.trails > 0 || stage.drivers.trails !== null),
    );

export const particleAt = (image: ParticlesImage, drive: ParticleDrive, t: number): number => {
    const driver = image.drivers[drive];

    return driver === null ? image.particles[drive] : fittedParticle(drive, driverAt(driver, t));
};

export const flockAt = (image: FlockImage, drive: FlockDrive, t: number): number => {
    const driver = image.drivers[drive];

    return driver === null ? image.flock[drive] : fittedFlock(drive, driverAt(driver, t));
};

export const sameFlight = (a: FlockImage, b: FlockImage, seconds: number, was: number): boolean =>
    seconds === was &&
    a.store === b.store &&
    (['count', 'rate', 'warm', ...FLOCK_STEERING] as const).every(
        field => a.flock[field] === b.flock[field],
    ) &&
    FLOCK_STEERING.every(drive => sameDriver(a.drivers[drive], b.drivers[drive])) &&
    sameImage(a.input, b.input);

export const mouldAt = (image: MouldImage, drive: MouldDrive, t: number): number => {
    const driver = image.drivers[drive];

    return driver === null ? image.mould[drive] : fittedMould(drive, driverAt(driver, t));
};

export const sameColony = (a: MouldImage, b: MouldImage, seconds: number, was: number): boolean =>
    seconds === was &&
    a.store === b.store &&
    a.mould.start === b.mould.start &&
    (['count', 'grain', 'rate', 'warm', ...MOULD_STEERING] as const).every(
        field => a.mould[field] === b.mould[field],
    ) &&
    MOULD_STEERING.every(drive => sameDriver(a.drivers[drive], b.drivers[drive])) &&
    sameImage(a.input, b.input);

export const lifeAt = (image: LifeImage, drive: LifeDrive, t: number): number => {
    const driver = image.drivers[drive];

    return driver === null ? image.life[drive] : fittedLife(drive, driverAt(driver, t));
};

export const sameGeneration = (a: LifeImage, b: LifeImage, seconds: number, was: number): boolean =>
    seconds === was &&
    a.store === b.store &&
    a.life.rule === b.life.rule &&
    a.life.seed === b.life.seed &&
    (['grain', 'rate', 'warm', ...LIFE_STEERING] as const).every(
        field => a.life[field] === b.life[field],
    ) &&
    [...LIFE_STEERING, 'drop' as const].every(drive =>
        sameDriver(a.drivers[drive], b.drivers[drive]),
    ) &&
    sameImage(a.input, b.input);

export const sceneKnobAt = (image: TracedImage, knob: SceneKnob, t: number): number => {
    const driver = image.drivers[knob];

    return driver === null ? image.scene.knobs[knob] : driverAt(driver, t);
};

export const samplesWanted = (image: Image, purpose: 'preview' | 'export'): number =>
    stagesOf(image).reduce(
        (most, stage) => (stage.kind === 'traced' ? Math.max(most, stage.scene[purpose]) : most),
        1,
    );
