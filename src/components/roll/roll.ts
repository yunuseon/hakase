import { HARD, PITCHES, SOFT, type RollCommand, type RollNote } from '../../model/roll.ts';

export const ROWS = PITCHES.high - PITCHES.low + 1;

export type Cell = { readonly step: number; readonly pitch: number };

type Box = {
    readonly left: number;
    readonly top: number;
    readonly width: number;
    readonly height: number;
};

const clamped = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

export const cellAt = (x: number, y: number, box: Box, steps: number): Cell => ({
    step: clamped(Math.floor(((x - box.left) / box.width) * steps), 0, steps - 1),
    pitch: clamped(
        PITCHES.high - Math.floor(((y - box.top) / box.height) * ROWS),
        PITCHES.low,
        PITCHES.high,
    ),
});

export type Grab =
    | { readonly kind: 'draw'; readonly at: Cell; readonly hard: boolean }
    | { readonly kind: 'move'; readonly note: RollNote; readonly offset: number }
    | { readonly kind: 'stretch'; readonly note: RollNote };

export type RollEdit = { readonly command: RollCommand; readonly start: boolean };

export type Stroke = {
    readonly grab: Grab;
    readonly at: Cell;
    readonly moved: boolean;
    readonly edits: readonly RollEdit[];
};

export const strokeOf = (grab: Grab): Stroke => ({
    grab,
    at: grab.kind === 'draw' ? grab.at : { step: grab.note.step, pitch: grab.note.pitch },
    moved: false,
    edits: [],
});

const lengthTo = (from: number, cell: Cell) => Math.max(1, cell.step - from + 1);

export const stroked = (stroke: Stroke, cell: Cell, done: boolean): Stroke => {
    const { grab, at, moved } = stroke;

    switch (grab.kind) {
        case 'draw': {
            const length = lengthTo(grab.at.step, cell);
            const command: RollCommand = moved
                ? { kind: 'length', ...grab.at, length }
                : {
                      kind: 'add',
                      ...grab.at,
                      length,
                      velocity: grab.hard ? HARD : SOFT,
                  };

            return { ...stroke, moved: true, edits: [{ command, start: !moved }] };
        }
        case 'stretch':
            return done && !moved && cell.step <= grab.note.step + grab.note.length - 1
                ? { ...stroke, edits: [] }
                : {
                      ...stroke,
                      moved: true,
                      edits: [
                          {
                              command: {
                                  kind: 'length',
                                  step: grab.note.step,
                                  pitch: grab.note.pitch,
                                  length: lengthTo(grab.note.step, cell),
                              },
                              start: !moved,
                          },
                      ],
                  };
        case 'move': {
            const to = { step: Math.max(0, cell.step - grab.offset), pitch: cell.pitch };

            if (to.step === at.step && to.pitch === at.pitch) {
                return {
                    ...stroke,
                    edits:
                        done && !moved
                            ? [
                                  {
                                      command: {
                                          kind: 'remove',
                                          step: grab.note.step,
                                          pitch: grab.note.pitch,
                                      },
                                      start: true,
                                  },
                              ]
                            : [],
                };
            }

            return {
                ...stroke,
                at: to,
                moved: true,
                edits: [{ command: { kind: 'move', ...at, to }, start: !moved }],
            };
        }
    }
};

const BLACK = [1, 3, 6, 8, 10];

export const lanesOf = (root: number) =>
    Array.from({ length: ROWS }, (_, index) => {
        const pitch = PITCHES.high - index;
        const degree = ((pitch % 12) + 12) % 12;

        return {
            pitch,
            black: BLACK.includes(degree),
            c: degree === 0,
            root: pitch === root,
            label: degree === 0 ? `C${Math.floor(pitch / 12) - 1}` : '',
        };
    });

export const focusOf = (notes: readonly RollNote[], root: number) =>
    notes.length === 0
        ? root + 6
        : Math.round(notes.reduce((sum, { pitch }) => sum + pitch, 0) / notes.length);
