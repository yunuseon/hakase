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

export type Room = { readonly context: AudioContext; readonly input: AudioNode };

const WET = 0.22;

export const room$ = context$.pipe(
    switchMap(
        context =>
            new Observable<Room>(subscriber => {
                const input = context.createGain();
                const wet = context.createGain();
                const convolver = context.createConvolver();
                const compressor = context.createDynamicsCompressor();
                const [left, right] = roomImpulse(context.sampleRate);
                const impulse = context.createBuffer(2, left.length, context.sampleRate);

                impulse.copyToChannel(left, 0);
                impulse.copyToChannel(right, 1);
                convolver.normalize = false;
                convolver.buffer = impulse;
                wet.gain.value = WET;
                compressor.threshold.value = -16;
                compressor.knee.value = 10;
                compressor.ratio.value = 2.5;
                compressor.attack.value = 0.008;
                compressor.release.value = 0.25;
                input.connect(compressor);
                input.connect(convolver).connect(wet).connect(compressor);
                compressor.connect(context.destination);
                subscriber.next({ context, input });

                return () => {
                    setTimeout(() => {
                        compressor.disconnect();
                    }, 250);
                };
            }),
    ),
    shareReplay({ bufferSize: 1, refCount: true }),
);
