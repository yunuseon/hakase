import {
    crushCurve,
    cutoffOf,
    driveCurve,
    echoSecondsOf,
    LONGEST_ECHO,
    qOf,
    type Duck,
} from './model/effects.ts';
import type { SoundPedalKind } from './pedals.ts';

type Ends = {
    readonly context: AudioContext;
    readonly input: GainNode;
    readonly out: GainNode;
    readonly send: GainNode;
    readonly dry: GainNode;
    readonly wet: GainNode;
};

export type EffectGraph = Ends &
    (
        | { readonly kind: 'filter'; readonly filter: BiquadFilterNode }
        | {
              readonly kind: 'echo';
              readonly left: DelayNode;
              readonly right: DelayNode;
              readonly own: GainNode;
              readonly across: GainNode;
              readonly back: GainNode;
              readonly tones: readonly BiquadFilterNode[];
              readonly pans: readonly StereoPannerNode[];
          }
        | {
              readonly kind: 'chorus';
              readonly delay: DelayNode;
              readonly lfo: OscillatorNode;
              readonly depth: GainNode;
              readonly feedback: GainNode;
          }
        | {
              readonly kind: 'drive';
              readonly shaper: WaveShaperNode;
              readonly tone: BiquadFilterNode;
              readonly level: GainNode;
          }
        | { readonly kind: 'crush'; readonly shaper: WaveShaperNode }
        | {
              readonly kind: 'tremolo';
              readonly lfo: OscillatorNode;
              readonly depth: GainNode;
              readonly swing: GainNode;
              readonly amp: GainNode;
              readonly panner: StereoPannerNode;
          }
        | { readonly kind: 'pump'; readonly amp: GainNode }
    );

const SEND = 0.5;

const endsOf = (context: AudioContext): Ends => {
    const ends = {
        context,
        input: context.createGain(),
        out: context.createGain(),
        send: context.createGain(),
        dry: context.createGain(),
        wet: context.createGain(),
    };

    ends.send.gain.value = SEND;
    ends.input.connect(ends.dry).connect(ends.out);
    ends.wet.connect(ends.out);

    return ends;
};

export const effectGraph = (context: AudioContext, kind: SoundPedalKind): EffectGraph => {
    const ends = endsOf(context);
    const { input, wet } = ends;

    switch (kind) {
        case 'filter': {
            const filter = context.createBiquadFilter();

            input.connect(filter).connect(wet);

            return { ...ends, kind, filter };
        }
        case 'echo': {
            const left = context.createDelay(LONGEST_ECHO);
            const right = context.createDelay(LONGEST_ECHO);
            const toneLeft = context.createBiquadFilter();
            const toneRight = context.createBiquadFilter();
            const panLeft = context.createStereoPanner();
            const panRight = context.createStereoPanner();
            const tones = [toneLeft, toneRight];
            const pans = [panLeft, panRight];
            const own = context.createGain();
            const across = context.createGain();
            const back = context.createGain();

            tones.forEach(tone => {
                tone.type = 'lowpass';
            });
            input.connect(left);
            left.connect(panLeft).connect(wet);
            right.connect(panRight).connect(wet);
            left.connect(toneLeft);
            toneLeft.connect(own).connect(left);
            toneLeft.connect(across).connect(right);
            right.connect(toneRight).connect(back).connect(left);

            return { ...ends, kind, left, right, own, across, back, tones, pans };
        }
        case 'chorus': {
            const delay = context.createDelay(0.1);
            const lfo = context.createOscillator();
            const depth = context.createGain();
            const feedback = context.createGain();

            input.connect(delay).connect(wet);
            delay.connect(feedback).connect(delay);
            lfo.connect(depth).connect(delay.delayTime);
            lfo.start();

            return { ...ends, kind, delay, lfo, depth, feedback };
        }
        case 'drive': {
            const shaper = context.createWaveShaper();
            const tone = context.createBiquadFilter();
            const level = context.createGain();

            shaper.oversample = '4x';
            tone.type = 'lowpass';
            input.connect(shaper).connect(tone).connect(level).connect(wet);

            return { ...ends, kind, shaper, tone, level };
        }
        case 'crush': {
            const shaper = context.createWaveShaper();

            input.connect(shaper).connect(wet);

            return { ...ends, kind, shaper };
        }
        case 'tremolo': {
            const lfo = context.createOscillator();
            const depth = context.createGain();
            const swing = context.createGain();
            const amp = context.createGain();
            const panner = context.createStereoPanner();

            input.connect(amp).connect(panner).connect(wet);
            lfo.connect(depth).connect(amp.gain);
            lfo.connect(swing).connect(panner.pan);
            lfo.start();

            return { ...ends, kind, lfo, depth, swing, amp, panner };
        }
        case 'pump': {
            const amp = context.createGain();

            input.connect(amp).connect(wet);

            return { ...ends, kind, amp };
        }
    }
};

export const duck = (graph: EffectGraph, at: number, { floor, hold, recover }: Duck): void => {
    if (graph.kind === 'pump') {
        const gain = graph.amp.gain;

        gain.cancelScheduledValues(at);
        gain.setTargetAtTime(floor, at, 0.003);
        gain.setTargetAtTime(1, at + hold, recover);
    }
};

export const releaseEffect = (graph: EffectGraph): void => {
    if (graph.kind === 'chorus' || graph.kind === 'tremolo') {
        graph.lfo.stop();
    }
    graph.out.disconnect();
    graph.send.disconnect();
    graph.input.disconnect();
};

const glide = (param: AudioParam, value: number, context: AudioContext, time = 0.02) => {
    param.setTargetAtTime(value, context.currentTime, time);
};

export type EffectSettings = {
    readonly values: Readonly<Record<string, number>>;
    readonly choice: string;
    readonly seconds: number;
    readonly ticks: number;
};

const valueIn = (values: Readonly<Record<string, number>>, name: string) =>
    Object.entries(values).find(([key]) => key === name)?.[1] ?? 0;

export const applyEffect = (
    graph: EffectGraph,
    { values, choice, seconds, ticks }: EffectSettings,
): void => {
    const { context } = graph;
    const value = (name: string) => valueIn(values, name);
    const mix = graph.kind === 'tremolo' || graph.kind === 'pump' ? 1 : value('mix');

    glide(graph.dry.gain, 1 - mix, context);
    glide(graph.wet.gain, mix, context);

    switch (graph.kind) {
        case 'filter':
            if (choice === 'lowpass' || choice === 'highpass' || choice === 'bandpass') {
                graph.filter.type = choice;
            }
            glide(graph.filter.frequency, cutoffOf(value('cutoff')), context);
            glide(graph.filter.Q, qOf(value('resonance')), context);
            break;
        case 'echo': {
            const time = echoSecondsOf(value('ticks'), seconds, ticks);
            const feedback = value('feedback');
            const ping = choice === 'ping-pong';

            glide(graph.left.delayTime, time, context, 0.05);
            glide(graph.right.delayTime, time, context, 0.05);
            glide(graph.own.gain, ping ? 0 : feedback, context);
            glide(graph.across.gain, ping ? feedback : 0, context);
            glide(graph.back.gain, ping ? feedback : 0, context);
            graph.tones.forEach(tone => {
                glide(tone.frequency, cutoffOf(0.35 + 0.65 * value('tone')), context);
            });
            graph.pans.forEach((pan, index) => {
                glide(pan.pan, ping ? (index === 0 ? -0.8 : 0.8) : 0, context);
            });
            break;
        }
        case 'chorus': {
            const flanger = choice === 'flanger';

            glide(graph.lfo.frequency, value('rate'), context);
            glide(graph.delay.delayTime, flanger ? 0.003 : 0.018, context);
            glide(graph.depth.gain, value('depth') * (flanger ? 0.0025 : 0.007), context);
            glide(graph.feedback.gain, flanger ? 0.6 : 0, context);
            break;
        }
        case 'drive':
            glide(graph.tone.frequency, cutoffOf(0.45 + 0.55 * value('tone')), context);
            glide(graph.level.gain, 1 / (1 + 1.5 * value('amount')), context);
            break;
        case 'crush':
            break;
        case 'tremolo':
            glide(graph.lfo.frequency, value('rate'), context);
            glide(graph.amp.gain, 1 - value('depth') / 2, context);
            glide(graph.depth.gain, value('depth') / 2, context);
            glide(graph.swing.gain, value('pan'), context);
            break;
        case 'pump':
            break;
    }
};

// Curves are rebuilt only when what shapes them changes: a new curve on every frame would click.
export const shapeOf = ({ values, choice }: EffectSettings, kind: SoundPedalKind): string =>
    kind === 'drive'
        ? `${choice}:${valueIn(values, 'amount').toFixed(3)}`
        : kind === 'crush'
          ? String(Math.round(valueIn(values, 'bits')))
          : '';

export const applyShape = (graph: EffectGraph, settings: EffectSettings): void => {
    if (graph.kind === 'drive') {
        graph.shaper.curve = driveCurve(settings.choice, valueIn(settings.values, 'amount'));
    }
    if (graph.kind === 'crush') {
        graph.shaper.curve = crushCurve(valueIn(settings.values, 'bits'));
    }
};
