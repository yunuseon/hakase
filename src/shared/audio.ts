import { Observable } from 'rxjs';
import { shareReplay, switchMap } from 'rxjs/operators';
import { roomImpulse } from './room.ts';

// One context for every voice and drum machine: a browser allows only a few, and it is closed when the last voice stops listening.
export const context$ = new Observable<AudioContext>(subscriber => {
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
};

export const hall$ = context$.pipe(
    switchMap(
        context =>
            new Observable<Hall>(subscriber => {
                const dry = context.createGain();
                const wet = context.createGain();
                const amount = context.createGain();
                const convolver = context.createConvolver();
                const compressor = context.createDynamicsCompressor();

                convolver.normalize = false;
                amount.gain.value = 0;
                compressor.threshold.value = -16;
                compressor.knee.value = 10;
                compressor.ratio.value = 2.5;
                compressor.attack.value = 0.008;
                compressor.release.value = 0.25;
                dry.connect(compressor);
                wet.connect(convolver).connect(amount).connect(compressor);
                compressor.connect(context.destination);
                subscriber.next({ context, dry, wet, amount, convolver });

                return () => {
                    setTimeout(() => {
                        compressor.disconnect();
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
