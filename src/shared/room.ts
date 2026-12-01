export const RT60 = 1.7;
const PREDELAY = 0.012;
const EARLY = 0.08;
const REFLECTIONS = 9;

const hashed = (index: number, salt: number) => {
    const value = Math.sin((index + 1) * 12.9898 + salt * 78.233) * 43758.5453;

    return 2 * (value - Math.floor(value)) - 1;
};

export const roomImpulse = (
    sampleRate: number,
    rt60 = RT60,
    brightness = 0.5,
): readonly [Float32Array<ArrayBuffer>, Float32Array<ArrayBuffer>] => {
    const length = Math.max(1, Math.round(sampleRate * (rt60 * 1.4 + PREDELAY + 0.1)));
    const closing = 0.4 + 1.2 * (1 - brightness);
    const darkest = 0.55 + 0.4 * (1 - brightness);
    const channel = (side: number) => {
        const samples = new Float32Array(length);
        const start = Math.round(PREDELAY * sampleRate);
        let low = 0;

        for (let index = start; index < length; index++) {
            const t = (index - start) / sampleRate;
            const damping = Math.min(darkest, (t / rt60) * closing);
            low = low * damping + hashed(index, side + 1) * (1 - damping);
            samples[index] = low * 10 ** ((-3 * t) / rt60);
        }

        for (let reflection = 0; reflection < REFLECTIONS; reflection++) {
            const at =
                start + Math.round(((hashed(reflection, side + 7) + 1) / 2) * EARLY * sampleRate);
            const level =
                0.6 * (1 - reflection / REFLECTIONS) * Math.sign(hashed(reflection, side + 13));

            samples[at] = (samples[at] ?? 0) + level;
        }

        const energy = Math.sqrt(samples.reduce((sum, value) => sum + value * value, 0));

        return samples.map(value => value / energy);
    };

    return [channel(0), channel(1)];
};
