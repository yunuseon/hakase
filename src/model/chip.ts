export const CHIP_WAVES = ['pulse12', 'pulse25', 'pulse50', 'triangle'] as const;
export type ChipWave = (typeof CHIP_WAVES)[number];

const TRIANGLE = [
    15, 14, 13, 12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1, 0, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12,
    13, 14, 15,
];

export const STEPS: Readonly<Record<ChipWave, readonly number[]>> = {
    pulse12: [0, 1, 0, 0, 0, 0, 0, 0],
    pulse25: [0, 1, 1, 0, 0, 0, 0, 0],
    pulse50: [0, 1, 1, 1, 1, 0, 0, 0],
    triangle: TRIANGLE,
};

export type Harmonics = { readonly real: Float32Array; readonly imag: Float32Array };

export const harmonicsOf = (steps: readonly number[], count: number): Harmonics => {
    const size = steps.length;
    const low = Math.min(...steps);
    const high = Math.max(...steps);
    const levels = steps.map(step => (2 * (step - low)) / Math.max(high - low, 1) - 1);
    const real = new Float32Array(count + 1);
    const imag = new Float32Array(count + 1);

    for (let n = 1; n <= count; n++) {
        const w = 2 * Math.PI * n;
        let a = 0;
        let b = 0;

        levels.forEach((level, k) => {
            a += level * (Math.sin((w * (k + 1)) / size) - Math.sin((w * k) / size));
            b += level * (Math.cos((w * k) / size) - Math.cos((w * (k + 1)) / size));
        });
        real[n] = (2 * a) / w;
        imag[n] = (2 * b) / w;
    }

    return { real, imag };
};

export const lfsr = (length: number, every: number, short: boolean): Float32Array<ArrayBuffer> => {
    const samples = new Float32Array(Math.max(1, length));
    let register = 1;
    let since = every;

    for (let index = 0; index < samples.length; index++) {
        while (since >= every) {
            const feedback = (register ^ (register >> (short ? 6 : 1))) & 1;

            register = (register >> 1) | (feedback << 14);
            since -= every;
        }
        samples[index] = register & 1 ? -1 : 1;
        since += 1;
    }

    return samples;
};

export const periodOf = (short: boolean): number => {
    const seen = new Map<number, number>();
    let register = 1;

    for (let step = 0; step < 40000; step++) {
        const before = seen.get(register);

        if (before !== undefined) {
            return step - before;
        }
        seen.set(register, step);
        const feedback = (register ^ (register >> (short ? 6 : 1))) & 1;

        register = (register >> 1) | (feedback << 14);
    }

    return 0;
};

export const CHIP_HARMONICS: Readonly<Record<ChipWave, Harmonics>> = {
    pulse12: harmonicsOf(STEPS.pulse12, 256),
    pulse25: harmonicsOf(STEPS.pulse25, 256),
    pulse50: harmonicsOf(STEPS.pulse50, 256),
    triangle: harmonicsOf(STEPS.triangle, 256),
};

export const arpAt = (semitones: readonly number[], rate: number, length: number) =>
    Array.from({ length: Math.max(1, Math.ceil(length * rate)) }, (_, index) => ({
        at: index / rate,
        cents: 100 * (semitones[index % Math.max(semitones.length, 1)] ?? 0),
    }));
