import { BUFFER } from '../lib/gpu.ts';
import type { Evolved, Front } from '../components/sketch/evolution.ts';
import { chunksOf, replayStart } from '../model/replay.ts';

export const SLOT = 256;
export const STEPS_PER_SUBMIT = 256;

export type Track = { buffers: readonly [GPUBuffer, GPUBuffer] | null; evolved: Evolved | null };

export type Checkpoints = { readonly saved: Map<number, GPUBuffer>; every: number };

export const emptyTrack = (): Track => ({ buffers: null, evolved: null });

export const createRing = (device: GPUDevice): GPUBuffer =>
    device.createBuffer({ size: SLOT * STEPS_PER_SUBMIT, usage: BUFFER.UNIFORM | BUFFER.COPY_DST });

export const tracked = (device: GPUDevice, track: Track, size: number) => {
    if (track.buffers === null || track.buffers[0].size !== size) {
        releaseTrack(track);
        const made = () =>
            device.createBuffer({
                size,
                usage: BUFFER.STORAGE | BUFFER.COPY_SRC | BUFFER.COPY_DST,
            });
        track.buffers = [made(), made()];
        track.evolved = null;
    }

    return track.buffers;
};

export const releaseTrack = (track: Track): void => {
    track.buffers?.forEach(buffer => {
        buffer.destroy();
    });
    track.buffers = null;
};

export const forgotten = ({ saved }: Checkpoints): void => {
    saved.forEach(buffer => {
        buffer.destroy();
    });
    saved.clear();
};

export const other = (front: Front): Front => (front === 0 ? 1 : 0);

const savedAt = (device: GPUDevice, { saved }: Checkpoints, step: number, size: number) => {
    const known = saved.get(step);

    if (known !== undefined) {
        return known;
    }

    const made = device.createBuffer({
        size,
        usage: BUFFER.STORAGE | BUFFER.COPY_DST | BUFFER.COPY_SRC,
    });
    saved.set(step, made);

    return made;
};

export const swapped = (a: Track, b: Track): void => {
    const { buffers, evolved } = a;
    a.buffers = b.buffers;
    a.evolved = b.evolved;
    b.buffers = buffers;
    b.evolved = evolved;
};

const reaches = (track: Track, target: number) =>
    track.evolved !== null && track.evolved.step <= target ? track.evolved.step : -1;

export const handedOver = (main: Track, ghost: Track, target: number): void => {
    if (reaches(ghost, target) > reaches(main, target)) {
        swapped(main, ghost);
    }
};

type Run = (compute: GPUComputePassEncoder, step: number, reading: Front, slot: number) => void;

export const replayed = (
    device: GPUDevice,
    ring: GPUBuffer,
    checkpoints: Checkpoints,
    track: Track,
    size: number,
    target: number,
    most: number,
    run: Run,
): { readonly state: GPUBuffer; readonly step: number } => {
    const buffers = tracked(device, track, size);
    const begin = replayStart(track.evolved?.step ?? null, checkpoints.saved.keys(), target);
    const front: Front = begin.kind === 'own' ? (track.evolved?.front ?? 0) : 0;
    const from = begin.kind === 'seed' ? -1 : begin.step;

    if (from === target && begin.kind === 'own') {
        return { state: buffers[front], step: target };
    }

    const steps = Array.from(
        { length: Math.min(target - from, most) },
        (_, index) => from + 1 + index,
    );
    const saved = begin.kind === 'saved' ? checkpoints.saved.get(begin.step) : undefined;

    const end = chunksOf(steps, checkpoints.every, STEPS_PER_SUBMIT).reduce<Front>(
        (at, chunk, index) => {
            const slots = new Uint32Array((SLOT / 4) * chunk.length);
            chunk.forEach((step, slot) => {
                slots[(SLOT / 4) * slot] = step;
            });
            device.queue.writeBuffer(ring, 0, slots);

            const encoder = device.createCommandEncoder();

            if (index === 0 && saved !== undefined) {
                encoder.copyBufferToBuffer(saved, 0, buffers[0], 0, size);
            }

            const compute = encoder.beginComputePass();
            const after = chunk.reduce<Front>((reading, step, slot) => {
                run(compute, step, reading, slot);

                return other(reading);
            }, at);
            compute.end();

            const last = chunk[chunk.length - 1] ?? 0;

            if (last % checkpoints.every === 0 && !checkpoints.saved.has(last)) {
                encoder.copyBufferToBuffer(
                    buffers[after],
                    0,
                    savedAt(device, checkpoints, last, size),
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

    const reached = from + steps.length;
    track.evolved = { step: reached, front: end };

    return { state: buffers[end], step: reached };
};
