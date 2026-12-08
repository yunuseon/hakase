import { CHIP_HARMONICS, lfsr, type ChipWave } from '../../../model/chip.ts';
import { decayOf, kickHertz, type Drum, type Drums, type KitName } from '../../../model/drums.ts';

type Sound = Pick<Drums, 'kit' | 'tune' | 'length'>;

// From offline renders, to a drum machine's balance: the kick leads, snare, clap and tom a step under, hats and bell light.
const GAINS: Readonly<Record<KitName, Readonly<Record<Drum, number>>>> = {
    classic: {
        kick: 1,
        snare: 1,
        clap: 5,
        rim: 1.2,
        hat: 0.6,
        open: 0.6,
        shaker: 0.8,
        tom: 0.7,
        bell: 0.45,
    },
    chip: {
        kick: 1.6,
        snare: 0.35,
        clap: 1,
        rim: 0.52,
        hat: 0.33,
        open: 0.29,
        shaker: 0.36,
        tom: 0.7,
        bell: 0.3,
    },
    house: {
        kick: 1,
        snare: 0.6,
        clap: 3.6,
        rim: 1.4,
        hat: 0.55,
        open: 0.5,
        shaker: 0.6,
        tom: 0.7,
        bell: 0.45,
    },
};

const METAL = [205.3, 304.4, 369.6, 522.7, 540, 800] as const;

const noiseOf = (context: BaseAudioContext, seconds: number) => {
    const length = Math.max(1, Math.round(seconds * context.sampleRate));
    const buffer = context.createBuffer(1, length, context.sampleRate);
    const samples = Float32Array.from({ length }, (_, index) => {
        const value = Math.sin((index + 1) * 12.9898) * 43758.5453;

        return 2 * (value - Math.floor(value)) - 1;
    });

    buffer.copyToChannel(samples, 0);

    const source = context.createBufferSource();
    source.buffer = buffer;

    return source;
};

const filterOf = (
    context: BaseAudioContext,
    type: BiquadFilterType,
    frequency: number,
    q = 0.7,
) => {
    const filter = context.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = frequency;
    filter.Q.value = q;

    return filter;
};

const decaying = (context: BaseAudioContext, level: number, start: number, decay: number) => {
    const gain = context.createGain();
    gain.gain.setValueAtTime(level, start);
    gain.gain.setTargetAtTime(0, start, decay / 3);

    return gain;
};

const sweep = (
    oscillator: OscillatorNode,
    from: number,
    to: number,
    start: number,
    time: number,
) => {
    oscillator.frequency.setValueAtTime(from, start);
    oscillator.frequency.setTargetAtTime(to, start, time);
};

const toneOf = (context: BaseAudioContext, type: OscillatorType, frequency: number) => {
    const oscillator = context.createOscillator();

    oscillator.type = type;
    oscillator.frequency.value = frequency;

    return oscillator;
};

const wired = <N extends AudioNode>(node: N, into: AudioNode) => {
    node.connect(into);

    return node;
};

const saturated = (context: BaseAudioContext, push: number, into: AudioNode) => {
    const shaper = context.createWaveShaper();

    shaper.curve = Float32Array.from({ length: 1024 }, (_, index) => {
        const x = (index / 1023) * 2 - 1;

        return Math.tanh(x * push) / Math.tanh(push);
    });
    shaper.oversample = '2x';

    return wired(shaper, into);
};

const bursts = (context: BaseAudioContext, start: number, tail: number, into: AudioNode) => {
    const gain = wired(context.createGain(), into);

    [0, 0.008, 0.016, 0.024].forEach(offset => {
        gain.gain.setValueAtTime(1, start + offset);
        gain.gain.setTargetAtTime(0.08, start + offset, 0.0025);
    });
    gain.gain.setValueAtTime(0.9, start + 0.032);
    gain.gain.setTargetAtTime(0, start + 0.032, tail / 3);

    return gain;
};

const classic = (
    context: BaseAudioContext,
    drum: Drum,
    start: number,
    decay: number,
    out: AudioNode,
): readonly AudioScheduledSourceNode[] => {
    switch (drum) {
        case 'kick': {
            const body = context.createOscillator();
            const click = wired(
                filterOf(context, 'highpass', 1200),
                wired(decaying(context, 0.4, start, 0.01), out),
            );

            sweep(body, 160, 45, start, 0.03);

            return [wired(body, out), wired(noiseOf(context, 0.02), click)];
        }
        case 'snare': {
            const tone = wired(decaying(context, 0.5, start, 0.08), out);

            return [
                wired(
                    noiseOf(context, decay * 2 + 0.05),
                    wired(filterOf(context, 'highpass', 1000), out),
                ),
                ...[185, 330].map(frequency => wired(toneOf(context, 'triangle', frequency), tone)),
            ];
        }
        case 'clap': {
            const burst = wired(context.createGain(), out);

            [0, 0.011, 0.023].forEach(offset => {
                burst.gain.setValueAtTime(1, start + offset);
                burst.gain.setTargetAtTime(0.15, start + offset, 0.003);
            });
            burst.gain.setValueAtTime(1, start + 0.034);

            return [
                wired(
                    noiseOf(context, decay * 2 + 0.05),
                    wired(filterOf(context, 'bandpass', 1200, 1.2), burst),
                ),
            ];
        }
        case 'rim':
            return [
                wired(noiseOf(context, 0.02), wired(filterOf(context, 'bandpass', 1700, 6), out)),
            ];
        case 'hat':
        case 'open': {
            const high = wired(
                filterOf(context, 'highpass', 7000),
                wired(filterOf(context, 'bandpass', 10000, 0.8), out),
            );

            return METAL.map(frequency => wired(toneOf(context, 'square', frequency), high));
        }
        case 'shaker':
            return [
                wired(
                    noiseOf(context, decay * 2 + 0.05),
                    wired(filterOf(context, 'bandpass', 6000, 1), out),
                ),
            ];
        case 'tom': {
            const body = context.createOscillator();

            sweep(body, 130, 88, start, 0.08);

            return [wired(body, out)];
        }
        case 'bell': {
            const band = wired(filterOf(context, 'bandpass', 800, 1.5), out);

            return [540, 800].map(frequency => wired(toneOf(context, 'square', frequency), band));
        }
    }
};

const house = (
    context: BaseAudioContext,
    { tune }: Sound,
    drum: Drum,
    start: number,
    decay: number,
    out: AudioNode,
): readonly AudioScheduledSourceNode[] => {
    const tail = decay * 3 + 0.05;

    switch (drum) {
        case 'kick': {
            const root = kickHertz(tune);
            const body = context.createOscillator();
            const amp = context.createGain();
            const click = wired(
                filterOf(context, 'highpass', 2500),
                wired(decaying(context, 0.35, start, 0.004), out),
            );

            body.frequency.setValueAtTime(root * 6, start);
            body.frequency.exponentialRampToValueAtTime(root * 1.8, start + 0.012);
            body.frequency.exponentialRampToValueAtTime(root, start + 0.08);
            amp.gain.setValueAtTime(0, start);
            amp.gain.linearRampToValueAtTime(1, start + 0.0015);
            amp.gain.setValueAtTime(1, start + 0.03);
            amp.gain.setTargetAtTime(0, start + 0.03, decay / 4);
            body.connect(amp).connect(saturated(context, 2.5, out));

            return [body, wired(noiseOf(context, 0.006), click)];
        }
        case 'snare': {
            const tone = wired(decaying(context, 0.55, start, 0.06), out);
            const rattle = wired(
                filterOf(context, 'highpass', 1500),
                wired(
                    filterOf(context, 'lowpass', 10000),
                    wired(decaying(context, 0.8, start, decay), out),
                ),
            );

            return [
                wired(noiseOf(context, tail), rattle),
                ...[190, 340].map(frequency => {
                    const body = toneOf(context, 'sine', frequency * 1.35);

                    body.frequency.exponentialRampToValueAtTime(frequency, start + 0.02);

                    return wired(body, tone);
                }),
            ];
        }
        case 'clap':
            return [
                wired(
                    noiseOf(context, tail),
                    wired(
                        filterOf(context, 'highpass', 800),
                        wired(
                            filterOf(context, 'bandpass', 1300, 1.4),
                            bursts(context, start, decay, out),
                        ),
                    ),
                ),
            ];
        case 'rim': {
            const ring = wired(decaying(context, 1, start, decay), out);

            return [
                wired(noiseOf(context, 0.01), wired(filterOf(context, 'bandpass', 1800, 6), ring)),
                wired(
                    toneOf(context, 'triangle', 1700),
                    wired(decaying(context, 0.4, start, 0.012), out),
                ),
            ];
        }
        case 'hat':
        case 'open': {
            const level = wired(decaying(context, 1, start, decay), out);
            const air = wired(
                filterOf(context, 'highpass', 7000),
                wired(filterOf(context, 'bandpass', 10000, 0.7), level),
            );
            const metal = wired(
                filterOf(context, 'highpass', 8000),
                wired(decaying(context, 0.35, start, decay), level),
            );

            return [
                wired(noiseOf(context, tail), air),
                ...METAL.map(frequency => wired(toneOf(context, 'square', frequency * 1.5), metal)),
            ];
        }
        case 'shaker': {
            const swell = context.createGain();

            swell.gain.setValueAtTime(0, start);
            swell.gain.linearRampToValueAtTime(1, start + 0.012);
            swell.gain.setTargetAtTime(0, start + 0.012, decay / 3);
            wired(swell, out);

            return [
                wired(
                    noiseOf(context, tail),
                    wired(
                        filterOf(context, 'bandpass', 6000, 1),
                        wired(filterOf(context, 'highpass', 3500), swell),
                    ),
                ),
            ];
        }
        case 'tom': {
            const body = toneOf(context, 'sine', 176);

            body.frequency.exponentialRampToValueAtTime(110, start + 0.06);

            return [wired(body, wired(decaying(context, 1, start, decay), out))];
        }
        case 'bell':
            return classic(
                context,
                drum,
                start,
                decay,
                wired(decaying(context, 1, start, decay), out),
            );
    }
};

const chipTone = (context: BaseAudioContext, wave: ChipWave, frequency: number) => {
    const oscillator = context.createOscillator();
    const { real, imag } = CHIP_HARMONICS[wave];

    oscillator.setPeriodicWave(context.createPeriodicWave(real, imag));
    oscillator.frequency.value = frequency;

    return oscillator;
};

const chipNoise = (context: BaseAudioContext, seconds: number, clock: number, short: boolean) => {
    const length = Math.max(1, Math.round(seconds * context.sampleRate));
    const buffer = context.createBuffer(1, length, context.sampleRate);
    const source = context.createBufferSource();

    buffer.copyToChannel(lfsr(length, context.sampleRate / clock, short), 0);
    source.buffer = buffer;

    return source;
};

const chip = (
    context: BaseAudioContext,
    { tune }: Sound,
    drum: Drum,
    start: number,
    decay: number,
    out: AudioNode,
): readonly AudioScheduledSourceNode[] => {
    const tail = decay * 2 + 0.05;
    const root = kickHertz(tune);

    switch (drum) {
        case 'kick': {
            const body = chipTone(context, 'triangle', root * 2);

            body.frequency.setValueAtTime(root * 10, start);
            body.frequency.exponentialRampToValueAtTime(root * 1.5, start + 0.05);
            body.frequency.exponentialRampToValueAtTime(root, start + decay);

            return [
                wired(body, out),
                wired(
                    chipNoise(context, 0.01, 30000, false),
                    wired(decaying(context, 0.3, start, 0.004), out),
                ),
            ];
        }
        case 'snare': {
            const body = chipTone(context, 'triangle', 220);

            body.frequency.setValueAtTime(260, start);
            body.frequency.exponentialRampToValueAtTime(140, start + 0.04);

            return [
                wired(body, wired(decaying(context, 0.6, start, 0.04), out)),
                wired(chipNoise(context, tail, 14000, false), out),
            ];
        }
        case 'clap':
            return [
                wired(chipNoise(context, tail, 9000, false), bursts(context, start, decay, out)),
            ];
        case 'rim':
            return [wired(chipTone(context, 'pulse25', 1760), out)];
        case 'hat':
        case 'open':
            return [
                wired(
                    chipNoise(context, tail, 44000, true),
                    wired(filterOf(context, 'highpass', 5000), out),
                ),
            ];
        case 'shaker':
            return [
                wired(
                    chipNoise(context, tail, 22000, false),
                    wired(filterOf(context, 'highpass', 6000), out),
                ),
            ];
        case 'tom': {
            const body = chipTone(context, 'triangle', root * 4);

            body.frequency.setValueAtTime(root * 6, start);
            body.frequency.exponentialRampToValueAtTime(root * 3, start + decay);

            return [wired(body, out)];
        }
        case 'bell':
            return [
                wired(chipTone(context, 'pulse50', 540), out),
                wired(chipTone(context, 'pulse50', 800), out),
            ];
    }
};

export const hit = (
    context: BaseAudioContext,
    bus: AudioNode,
    sound: Sound,
    drum: Drum,
    at: number,
    velocity: number,
): void => {
    const start = Math.max(at, context.currentTime);
    const decay = decayOf(sound, drum);
    const level = velocity * GAINS[sound.kit][drum];
    const end = start + (sound.kit === 'house' ? decay * 3 : decay * 2) + 0.05;
    const out = wired(
        sound.kit === 'house'
            ? decaying(context, level, start, Math.max(decay * 3, 0.05) * 3)
            : decaying(context, level, start, decay),
        bus,
    );
    const started =
        sound.kit === 'house'
            ? house(context, sound, drum, start, decay, out)
            : sound.kit === 'chip'
              ? chip(context, sound, drum, start, decay, out)
              : classic(context, drum, start, decay, out);

    started.forEach(source => {
        source.start(start);
        source.stop(end);
    });

    const [first] = started;

    if (first !== undefined) {
        first.onended = () => {
            out.disconnect();
        };
    }
};
