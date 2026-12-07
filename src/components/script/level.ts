export type LevelView = {
    readonly shown: boolean;
    readonly path: string;
    readonly at: number;
    readonly value: string;
    readonly low: string;
    readonly high: string;
    readonly error: string | null;
};

export const LEVEL_BOX = { width: 100, height: 24, points: 128 } as const;

export const NO_LEVEL = 'this script defines no level(t, inputs)';

export const hiddenLevel: LevelView = {
    shown: false,
    path: '',
    at: 0,
    value: '',
    low: '',
    high: '',
    error: null,
};

const shown = (value: number) => (Math.abs(value) >= 100 ? value.toFixed(0) : value.toFixed(2));

const sampleAt = (samples: Float32Array, t: number) =>
    samples[Math.min(samples.length - 1, Math.floor(t * samples.length))] ?? 0;

export const levelView = (
    level: { readonly samples: Float32Array | null; readonly error: string | null },
    at: number,
): LevelView => {
    const { samples, error } = level;

    if (samples === null || samples.length === 0) {
        return error === null || error === NO_LEVEL
            ? hiddenLevel
            : { ...hiddenLevel, shown: true, error };
    }
    const values = Array.from({ length: LEVEL_BOX.points }, (_, index) =>
        sampleAt(samples, index / LEVEL_BOX.points),
    );
    const low = Math.min(...values, 0);
    const high = Math.max(...values, 1);
    const y = (value: number) =>
        LEVEL_BOX.height - 1 - ((value - low) / (high - low)) * (LEVEL_BOX.height - 2);

    return {
        shown: true,
        path: values
            .map(
                (value, index) =>
                    `${index === 0 ? 'M' : 'L'}${((index / (values.length - 1)) * LEVEL_BOX.width).toFixed(2)} ${y(value).toFixed(2)}`,
            )
            .join(' '),
        at: at * LEVEL_BOX.width,
        value: shown(sampleAt(samples, at)),
        low: shown(low),
        high: shown(high),
        error,
    };
};
