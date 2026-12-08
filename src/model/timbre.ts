export const RINGS = 4;
export const RING_SAMPLES = 256;
export const TIMBRE_HARMONICS = 64;

export type Rings = readonly (readonly Float32Array[])[];

export type Harmonics = { readonly real: Float32Array; readonly imag: Float32Array };

const SILENT = 1e-4;

export const ringAt = (rings: Rings, t: number, scan: number): Float32Array | null => {
    const moment = rings[Math.floor((((t % 1) + 1) % 1) * rings.length) % rings.length];

    if (moment === undefined) {
        return null;
    }

    const at = Math.min(1, Math.max(0, scan)) * (RINGS - 1);
    const low = Math.floor(at);
    const inner = moment[low];
    const outer = moment[Math.min(RINGS - 1, low + 1)];

    if (inner === undefined || outer === undefined) {
        return null;
    }

    const share = at - low;

    return inner.map((value, index) => value * (1 - share) + (outer[index] ?? value) * share);
};

export const harmonicsOf = (
    samples: Float32Array,
    count: number = TIMBRE_HARMONICS,
): Harmonics | null => {
    const length = samples.length;
    const mean = samples.reduce((sum, value) => sum + value, 0) / Math.max(1, length);
    const real = new Float32Array(count + 1);
    const imag = new Float32Array(count + 1);

    for (let harmonic = 1; harmonic <= count; harmonic += 1) {
        let cos = 0;
        let sin = 0;
        for (let index = 0; index < length; index += 1) {
            const angle = (2 * Math.PI * harmonic * index) / length;
            const value = (samples[index] ?? mean) - mean;
            cos += value * Math.cos(angle);
            sin += value * Math.sin(angle);
        }
        real[harmonic] = (2 * cos) / length;
        imag[harmonic] = (2 * sin) / length;
    }

    const power = real.reduce((sum, value, index) => sum + value ** 2 + (imag[index] ?? 0) ** 2, 0);

    return power < SILENT ** 2 ? null : { real, imag };
};

export const timbreAt = (rings: Rings | null, t: number, scan: number): Harmonics | null => {
    const ring = rings === null ? null : ringAt(rings, t, scan);

    return ring === null ? null : harmonicsOf(ring);
};
