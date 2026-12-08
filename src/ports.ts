import type { Sampling, ScriptMode } from './model/script.ts';
import type { Observable } from 'rxjs';
import type { Image } from './image.ts';

export type Storage = {
    readonly read: (key: string) => unknown;
    readonly write: (key: string, value: unknown) => void;
};

export type Ports = {
    readonly frames$: Observable<number>;
    readonly wall$: Observable<number>;
    readonly storage: Storage;
    readonly now: () => number;
};

export type PictureReading = {
    readonly red: number;
    readonly green: number;
    readonly blue: number;
    readonly brightness: number;
    readonly motion: number;
    readonly rings: readonly Float32Array[];
};

export type ScriptLevels = (
    mode: Exclude<ScriptMode, 'commands' | 'wgsl'>,
    source: string,
    sampling: Sampling,
) => Observable<readonly number[] | string>;

export type PictureFrames = (
    image$: Observable<Image>,
    seconds$: Observable<number>,
) => Observable<readonly PictureReading[] | null>;
