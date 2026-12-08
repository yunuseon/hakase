import type { Harmonics } from '../../../model/timbre.ts';
import { arpAt, CHIP_HARMONICS } from '../../../model/chip.ts';
import {
    ringOf,
    STAGE,
    type Instrument,
    type Source,
    type Touch,
} from '../../../model/instruments.ts';
import { plucked } from '../string.ts';

const hashed = (index: number, seed: number) => {
    const value = Math.sin((index + 1) * 12.9898 + seed * 78.233) * 43758.5453;

    return 2 * (value - Math.floor(value)) - 1;
};

const bufferOf = (context: BaseAudioContext, samples: Float32Array<ArrayBuffer>) => {
    const buffer = context.createBuffer(1, samples.length, context.sampleRate);

    buffer.copyToChannel(samples, 0);

    return buffer;
};

const faded = (context: BaseAudioContext, level: number, start: number, fade: number | null) => {
    const gain = context.createGain();

    gain.gain.setValueAtTime(level, start);
    if (fade !== null) {
        gain.gain.setTargetAtTime(0, start, fade / STAGE);
    }

    return gain;
};

const driven = (context: BaseAudioContext, drive: number): readonly WaveShaperNode[] => {
    if (drive <= 0) {
        return [];
    }
    const push = 1 + 8 * drive;
    const shaper = context.createWaveShaper();

    shaper.curve = Float32Array.from({ length: 1024 }, (_, index) => {
        const x = (index / 1023) * 2 - 1;

        return Math.tanh(x * push) / Math.tanh(push);
    });
    shaper.oversample = '4x';

    return [shaper];
};

type Sounded = {
    readonly sources: readonly AudioScheduledSourceNode[];
    readonly tuned: readonly OscillatorNode[];
};

const sourceInto = (
    context: BaseAudioContext,
    source: Source,
    frequency: number,
    start: number,
    length: number,
    into: AudioNode,
    touch: Touch,
    wave: Harmonics | null,
): Sounded => {
    switch (source.kind) {
        case 'partials': {
            const oscillators = source.partials.map(({ shape, ratio, level, detune, fade }) => {
                const oscillator = context.createOscillator();

                oscillator.type = shape;
                oscillator.frequency.value = frequency * ratio;
                oscillator.detune.value = detune + touch.cents;
                const struck = ratio > 1 ? level * touch.overtones ** Math.log2(ratio) : level;

                oscillator.connect(faded(context, struck, start, fade)).connect(into);

                return oscillator;
            });

            return { sources: oscillators, tuned: oscillators };
        }
        case 'chip': {
            const oscillator = context.createOscillator();
            const { real, imag } = CHIP_HARMONICS[source.wave];

            oscillator.setPeriodicWave(context.createPeriodicWave(real, imag));
            oscillator.frequency.value = frequency * source.ratio;
            oscillator.detune.value = source.detune + touch.cents;
            oscillator.connect(faded(context, source.level, start, null)).connect(into);

            return { sources: [oscillator], tuned: [oscillator] };
        }
        case 'scan': {
            const oscillator = context.createOscillator();

            if (wave !== null) {
                oscillator.setPeriodicWave(context.createPeriodicWave(wave.real, wave.imag));
            }
            oscillator.frequency.value = frequency * source.ratio;
            oscillator.detune.value = source.detune + touch.cents;
            oscillator.connect(faded(context, source.level, start, null)).connect(into);

            return { sources: [oscillator], tuned: [oscillator] };
        }
        case 'fm': {
            const carrier = context.createOscillator();
            const modulator = context.createOscillator();
            const depth = context.createGain();

            carrier.frequency.value = frequency;
            carrier.detune.value = touch.cents;
            modulator.frequency.value = frequency * source.ratio;
            modulator.detune.value = touch.cents;
            depth.gain.setValueAtTime(source.index * touch.index * frequency * source.ratio, start);
            depth.gain.setTargetAtTime(0, start, source.fade / STAGE);
            modulator.connect(depth).connect(carrier.frequency);
            carrier.connect(faded(context, source.level, start, null)).connect(into);

            return { sources: [carrier, modulator], tuned: [carrier, modulator] };
        }
        case 'string': {
            const string = context.createBufferSource();

            string.buffer = bufferOf(
                context,
                plucked(context.sampleRate, frequency, length, source, Math.round(frequency)),
            );
            string.playbackRate.value = 2 ** (touch.cents / 1200);
            string.connect(faded(context, source.level, start, null)).connect(into);

            return { sources: [string], tuned: [] };
        }
        case 'noise': {
            const noise = context.createBufferSource();
            const band = context.createBiquadFilter();
            const samples = Float32Array.from(
                { length: Math.max(1, Math.round(length * context.sampleRate)) },
                (_, index) => hashed(index, frequency),
            );

            noise.buffer = bufferOf(context, samples);
            band.type = 'bandpass';
            band.frequency.value = Math.min(18000, frequency * source.band);
            band.Q.value = source.q;
            noise
                .connect(band)
                .connect(faded(context, source.level * touch.overtones ** 2, start, source.fade))
                .connect(into);

            return { sources: [noise], tuned: [] };
        }
    }
};

export const strike = (
    context: BaseAudioContext,
    bus: AudioNode,
    instrument: Instrument,
    frequency: number,
    at: number,
    held: number,
    touch: Touch,
    wave: Harmonics | null,
): void => {
    const start = Math.max(at + touch.delay, context.currentTime);
    const { sustain, release } = instrument.amp;
    const attack = instrument.amp.attack * touch.attack;
    const decay = instrument.amp.decay * touch.decay;
    const peak = touch.level;
    // At least its attack: a release that began before the rise ended would fight it.
    const holding = Math.max(held, attack);
    const length = ringOf(instrument, holding);
    const end = start + length;
    const envelope = context.createGain();
    const gain = envelope.gain;

    gain.setValueAtTime(0, start);
    if (attack > 0) {
        gain.linearRampToValueAtTime(peak, start + attack);
    } else {
        gain.setValueAtTime(peak, start);
    }
    gain.setTargetAtTime(sustain * peak, start + attack, Math.max(decay, 1e-3) / STAGE);
    if (holding < length) {
        gain.setTargetAtTime(0, start + holding, Math.max(release, 1e-3) / STAGE);
    }

    const tone = context.createBiquadFilter();
    const body = instrument.body.map(({ frequency: centre, q, gain: boost }) => {
        const peak = context.createBiquadFilter();

        peak.type = 'peaking';
        peak.frequency.value = centre;
        peak.Q.value = q;
        peak.gain.value = boost;

        return peak;
    });
    const trembling = context.createGain();
    const shaper = driven(context, instrument.drive ?? 0);

    trembling.gain.value = instrument.gain;

    tone.type = 'lowpass';
    tone.Q.value = 0.5;
    tone.frequency.value = Math.min(18000, frequency * touch.tone);
    [...shaper, ...body, trembling].reduce<AudioNode>((from, to) => from.connect(to), tone);
    trembling.connect(bus);

    if (instrument.filter === null) {
        envelope.connect(tone);
    } else {
        const lowpass = context.createBiquadFilter();
        const cutoff = Math.min(18000, frequency * instrument.filter.cutoff);

        lowpass.type = 'lowpass';
        lowpass.Q.value = instrument.filter.q ?? 0.7;
        lowpass.frequency.setValueAtTime(
            Math.min(18000, cutoff * 2 ** instrument.filter.sweep),
            start,
        );
        lowpass.frequency.setTargetAtTime(cutoff, start, instrument.filter.fade / STAGE);
        envelope.connect(lowpass).connect(tone);
    }

    const sounded = instrument.sources.map(source =>
        sourceInto(context, source, frequency, start, length, envelope, touch, wave),
    );
    const sources = sounded.flatMap(({ sources: made }) => made);

    if (instrument.tremolo !== null) {
        const lfo = context.createOscillator();
        const depth = context.createGain();
        const { rate, depth: swing } = instrument.tremolo;

        trembling.gain.value = instrument.gain * (1 - swing / 2);
        lfo.frequency.value = rate * touch.vibrato;
        depth.gain.value = (instrument.gain * swing) / 2;
        lfo.connect(depth).connect(trembling.gain);
        lfo.start(start);
        lfo.stop(end);
    }

    if (instrument.arp !== undefined) {
        const steps = arpAt(instrument.arp.semitones, instrument.arp.rate, length);

        sounded
            .flatMap(({ tuned }) => tuned)
            .forEach(oscillator => {
                const base = oscillator.detune.value;

                steps.forEach(({ at: offset, cents }) => {
                    oscillator.detune.setValueAtTime(base + cents, start + offset);
                });
            });
    }

    if (instrument.vibrato !== null) {
        const lfo = context.createOscillator();
        const depth = context.createGain();
        const { rate, cents, delay } = instrument.vibrato;

        lfo.frequency.value = rate * touch.vibrato;
        depth.gain.setValueAtTime(0, start);
        depth.gain.linearRampToValueAtTime(0, start + delay);
        depth.gain.linearRampToValueAtTime(cents * 0.6, start + delay + 0.4);
        depth.gain.linearRampToValueAtTime(cents * 1.2, start + delay + 1.6);
        lfo.connect(depth);
        sounded
            .flatMap(({ tuned }) => tuned)
            .forEach(oscillator => {
                depth.connect(oscillator.detune);
            });
        lfo.start(start);
        lfo.stop(end);
    }

    sources.forEach(source => {
        source.start(start);
        source.stop(end);
    });
    // Its nodes go when its first source ends; everything in a note stops at the same moment.
    const [first] = sources;

    if (first !== undefined) {
        first.onended = () => {
            envelope.disconnect();
            tone.disconnect();
            [...shaper, ...body].forEach(peak => {
                peak.disconnect();
            });
            trembling.disconnect();
        };
    }
};
