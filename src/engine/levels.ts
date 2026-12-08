import type { PictureFrames } from '../ports.ts';
import { animationFrameScheduler, combineLatest, concat, defer, from, of, scheduled } from 'rxjs';
import { concatMap, debounceTime, finalize, ignoreElements, switchMap, tap } from 'rxjs/operators';
import { centre } from '../model/sketch/params.ts';
import { hasHistory, type Image } from '../image.ts';
import { averagedCell, cook, readyFor, type Engine } from './engine.ts';
import { readOut, reducedInto, releaseReading, startReading, type Reading } from './readings.ts';
import { engine$ } from './view.ts';

const SIDE = 128;
const CELL = 32;
const MOMENTS = 64;
const PER_FRAME = 8;
const REFERENCE_SIDE = 640;
const SETTLE_MS = 250;

type Step = { readonly t: number; readonly pass: number; readonly cell: number | null };

const stepsOf = (image: Image): readonly (readonly Step[])[] => {
    const moments = Array.from({ length: MOMENTS }, (_, index) => index);
    // In order, so a simulation replays forward; a picture with history plays the loop once unkept first.
    const steps = [
        ...(hasHistory(image)
            ? moments.map(index => ({ t: index / MOMENTS, pass: 1, cell: null }))
            : []),
        ...moments.map(index => ({ t: index / MOMENTS, pass: 2, cell: index })),
    ];

    return Array.from({ length: Math.ceil(steps.length / PER_FRAME) }, (_, index) =>
        steps.slice(index * PER_FRAME, (index + 1) * PER_FRAME),
    );
};

const LEVEL_SAMPLES = 2;

const drawSteps = (
    engine: Engine,
    reading: Reading,
    image: Image,
    seconds: number,
    steps: readonly Step[],
) => {
    const now = performance.now();

    steps.forEach(({ t, pass, cell }) => {
        const picture = cook(
            engine,
            image,
            {
                t,
                seconds,
                width: SIDE,
                height: SIDE,
                pointer: centre,
                pass,
                frame: null,
                dotScale: SIDE / REFERENCE_SIDE,
                lane: 'level',
                samples: LEVEL_SAMPLES,
                traceSide: null,
                budget: null,
            },
            now,
        );

        if (cell !== null) {
            reducedInto(
                engine.device,
                engine.readings,
                reading,
                cell,
                averagedCell(engine, picture, CELL, now).view,
                picture?.view ?? engine.blank.view,
            );
        }
    });
};

// A few moments a frame, then one read of five numbers each: 64 draws in one go held the page for 100 ms.
const framesOf$ = (engine: Engine, image: Image, seconds: number) =>
    defer(() => {
        const reading = startReading(engine.device, CELL, MOMENTS);

        return concat(
            from(stepsOf(image)).pipe(
                concatMap(steps => scheduled([steps], animationFrameScheduler)),
                tap(steps => {
                    drawSteps(engine, reading, image, seconds, steps);
                }),
                ignoreElements(),
            ),
            defer(() => from(readOut(engine.device, engine.readings, reading, engine.blank.view))),
        ).pipe(
            finalize(() => {
                releaseReading(reading);
            }),
        );
    });

export const pictureFrames$: PictureFrames = (image$, seconds$) =>
    engine$.pipe(
        switchMap(engine =>
            engine instanceof Error
                ? of(null)
                : combineLatest([image$, seconds$]).pipe(
                      debounceTime(SETTLE_MS),
                      switchMap(([image, seconds]) =>
                          image.kind === 'none'
                              ? of(null)
                              : from(readyFor(engine, image, 'level')).pipe(
                                    switchMap(() => framesOf$(engine, image, seconds)),
                                ),
                      ),
                  ),
        ),
    );
