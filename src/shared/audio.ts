import { Observable } from 'rxjs';
import { shareReplay, switchMap } from 'rxjs/operators';
import { roomImpulse } from './room.ts';
import { DEFAULT_ROOM, glueOf, masterCurve } from '../model/room.ts';

// One context for every voice and drum machine: a browser allows only a few, and it is closed when the last voice stops listening.
const context$ = new Observable<AudioContext>(subscriber => {
    const context = new AudioContext();

    void context.resume();
    subscriber.next(context);

    // Not at once: the voices' release fades are scheduled on this context, and closing cuts them off with a click.
    return () => {
        setTimeout(() => {
            void context.close();
        }, 250);
    };
}).pipe(shareReplay({ bufferSize: 1, refCount: true }));

export type Hall = {
    readonly context: AudioContext;
    readonly dry: AudioNode;
    readonly wet: AudioNode;
    readonly amount: GainNode;
    readonly convolver: ConvolverNode;
    readonly glue: DynamicsCompressorNode;
    readonly makeup: GainNode;
    readonly drive: WaveShaperNode;
};

export const hall$ = context$.pipe(
    switchMap(
        context =>
            new Observable<Hall>(subscriber => {
                const dry = context.createGain();
                const wet = context.createGain();
                const amount = context.createGain();
                const convolver = context.createConvolver();
                const glue = context.createDynamicsCompressor();
                const makeup = context.createGain();
                const drive = context.createWaveShaper();
                const limiter = context.createDynamicsCompressor();

                convolver.normalize = false;
                amount.gain.value = 0;
                glue.knee.value = 10;
                glue.attack.value = 0.01;
                glue.release.value = 0.2;
                drive.oversample = '4x';
                limiter.threshold.value = -1.5;
                limiter.knee.value = 0;
                limiter.ratio.value = 20;
                limiter.attack.value = 0.002;
                limiter.release.value = 0.08;
                dry.connect(glue);
                wet.connect(convolver).connect(amount).connect(glue);
                glue.connect(makeup).connect(drive).connect(limiter).connect(context.destination);
                const hall = { context, dry, wet, amount, convolver, glue, makeup, drive };

                applyMaster(hall, DEFAULT_ROOM.glue, DEFAULT_ROOM.drive);
                subscriber.next(hall);

                return () => {
                    setTimeout(() => {
                        limiter.disconnect();
                    }, 250);
                };
            }),
    ),
    shareReplay({ bufferSize: 1, refCount: true }),
);

export const applyAmount = ({ context, amount }: Hall, level: number): void => {
    amount.gain.setTargetAtTime(level, context.currentTime, 0.05);
};

export const applyImpulse = (
    { context, convolver }: Hall,
    size: number,
    brightness: number,
): void => {
    const [left, right] = roomImpulse(context.sampleRate, size, brightness);
    const impulse = context.createBuffer(2, left.length, context.sampleRate);

    impulse.copyToChannel(left, 0);
    impulse.copyToChannel(right, 1);
    convolver.buffer = impulse;
};

export const applyMaster = (
    { context, glue, makeup, drive }: Pick<Hall, 'context' | 'glue' | 'makeup' | 'drive'>,
    amount: number,
    saturation: number,
): void => {
    const { threshold, ratio, makeup: lift } = glueOf(amount);
    const now = context.currentTime;

    glue.threshold.setTargetAtTime(threshold, now, 0.05);
    glue.ratio.setTargetAtTime(ratio, now, 0.05);
    makeup.gain.setTargetAtTime(lift, now, 0.05);
    drive.curve = masterCurve(saturation);
};
