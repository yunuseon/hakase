import { clamp } from '../lib/math.ts';

type Timing = { readonly rate: number; readonly warm: number; readonly fade: number };

type ReplayMoment = {
    readonly step: number;
    readonly ghost: number | null;
    readonly weight: number;
};

const stepsPerLoop = (seconds: number, rate: number) => Math.max(1, seconds * rate);

// One floor for both sides of zero, or the ghost would reach the loop's start a step early or late.
const stepOf = (t: number, perLoop: number) => Math.floor(t * perLoop + 1e-6);

export const replayMoment = (
    t: number,
    seconds: number,
    { rate, warm, fade }: Timing,
): ReplayMoment => {
    const perLoop = stepsPerLoop(seconds, rate);
    const warmSteps = Math.round(warm * perLoop);
    const at = clamp(t, 0, 1);
    const step = warmSteps + Math.max(0, stepOf(at, perLoop));
    const weight = fade <= 0 ? 0 : clamp((at - (1 - fade)) / fade, 0, 1);

    return {
        step,
        ghost: weight > 0 ? Math.max(0, warmSteps + stepOf(at - 1, perLoop)) : null,
        weight,
    };
};

type ReplayStart =
    | { readonly kind: 'seed' }
    | { readonly kind: 'own'; readonly step: number }
    | { readonly kind: 'saved'; readonly step: number };

export const replayStart = (
    own: number | null,
    saved: Iterable<number>,
    target: number,
): ReplayStart => {
    const best = Math.max(-1, ...[...saved].filter(step => step <= target));
    const mine = own !== null && own <= target ? own : -1;

    return mine >= 0 && mine >= best
        ? { kind: 'own', step: mine }
        : best >= 0
          ? { kind: 'saved', step: best }
          : { kind: 'seed' };
};

const CHECKPOINTS = 24;

export const checkpointEvery = (
    seconds: number,
    { rate, warm }: Pick<Timing, 'rate' | 'warm'>,
): number => Math.max(60, Math.ceil(((warm + 1) * stepsPerLoop(seconds, rate)) / CHECKPOINTS));

export const chunksOf = (
    steps: readonly number[],
    every: number,
    longest: number,
): readonly (readonly number[])[] =>
    steps.reduce<(readonly number[])[]>((chunks, step) => {
        const last = chunks[chunks.length - 1];
        const open =
            last !== undefined &&
            last.length < longest &&
            (last[last.length - 1] ?? 0) % every !== 0;

        return open ? [...chunks.slice(0, -1), [...last, step]] : [...chunks, [step]];
    }, []);
