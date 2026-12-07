export const ROLL_STEPS = [8, 16, 32, 64] as const;
type RollSteps = (typeof ROLL_STEPS)[number];
export const isRollSteps = (value: number): value is RollSteps =>
    ROLL_STEPS.some(steps => steps === value);

export const PITCHES = { low: 24, high: 96 } as const;
export const SOFT = 0.6;
export const HARD = 1;

export type RollNote = {
    readonly step: number;
    readonly length: number;
    readonly pitch: number;
    readonly velocity: number;
};

export type Roll = { readonly steps: RollSteps; readonly notes: readonly RollNote[] };

export const emptyRoll: Roll = { steps: 16, notes: [] };

type At = { readonly step: number; readonly pitch: number };

export type RollCommand =
    | (At & { readonly kind: 'add'; readonly length: number; readonly velocity: number })
    | (At & { readonly kind: 'remove' })
    | (At & { readonly kind: 'move'; readonly to: At })
    | (At & { readonly kind: 'length'; readonly length: number })
    | (At & { readonly kind: 'velocity'; readonly velocity: number })
    | { readonly kind: 'steps'; readonly steps: number }
    | { readonly kind: 'notes'; readonly notes: readonly RollNote[] }
    | { readonly kind: 'clear' };

const ordered = (notes: readonly RollNote[]) =>
    [...notes].sort((a, b) => a.step - b.step || a.pitch - b.pitch);

const startsAt = (note: RollNote, { step, pitch }: At) =>
    note.step === step && note.pitch === pitch;

export const noteAt = (roll: Roll, { step, pitch }: At): RollNote | null =>
    roll.notes.find(
        note => note.pitch === pitch && note.step <= step && step < note.step + note.length,
    ) ?? null;

const fitted = (steps: number, note: RollNote): RollNote | null => {
    const step = Math.round(note.step);
    const pitch = Math.round(note.pitch);

    return Number.isFinite(step) &&
        Number.isFinite(pitch) &&
        step >= 0 &&
        step < steps &&
        pitch >= PITCHES.low &&
        pitch <= PITCHES.high
        ? {
              step,
              pitch,
              length: Math.min(steps - step, Math.max(1, Math.round(note.length) || 1)),
              velocity: Math.min(
                  1,
                  Math.max(0.05, Number.isFinite(note.velocity) ? note.velocity : SOFT),
              ),
          }
        : null;
};

const placed = (roll: Roll, notes: readonly RollNote[]): Roll => ({
    ...roll,
    notes: ordered(
        notes.flatMap(note => {
            const fit = fitted(roll.steps, note);

            return fit === null ? [] : [fit];
        }),
    ),
});

const without = (roll: Roll, at: At) => roll.notes.filter(note => !startsAt(note, at));

const free = (notes: readonly RollNote[], { step, pitch, length }: RollNote) =>
    !notes.some(
        note => note.pitch === pitch && note.step < step + length && step < note.step + note.length,
    );

const edited = (roll: Roll, at: At, edit: (note: RollNote) => RollNote): Roll => {
    const note = roll.notes.find(each => startsAt(each, at));

    if (note === undefined) {
        return roll;
    }

    const next = fitted(roll.steps, edit(note));
    const others = without(roll, at);

    return next === null || !free(others, next)
        ? roll
        : { ...roll, notes: ordered([...others, next]) };
};

const resampled = (roll: Roll, steps: RollSteps): Roll =>
    placed(
        { steps, notes: [] },
        roll.notes.map(note => ({
            ...note,
            step: Math.floor((note.step * steps) / roll.steps),
            length: Math.max(1, Math.round((note.length * steps) / roll.steps)),
        })),
    ).notes.reduce(
        (kept: Roll, note) =>
            free(kept.notes, note) ? { ...kept, notes: [...kept.notes, note] } : kept,
        { steps, notes: [] },
    );

export const reduceRoll = (roll: Roll, command: RollCommand): Roll => {
    switch (command.kind) {
        case 'add': {
            const note = fitted(roll.steps, command);

            return note === null || !free(roll.notes, note)
                ? roll
                : { ...roll, notes: ordered([...roll.notes, note]) };
        }
        case 'remove': {
            const note = noteAt(roll, command);

            return note === null ? roll : { ...roll, notes: without(roll, note) };
        }
        case 'move':
            return startsAt({ ...command, length: 1, velocity: 1 }, command.to)
                ? roll
                : edited(roll, command, note => ({ ...note, ...command.to }));
        case 'length':
            return edited(roll, command, note => ({ ...note, length: command.length }));
        case 'velocity':
            return edited(roll, command, note => ({ ...note, velocity: command.velocity }));
        case 'steps':
            return isRollSteps(command.steps) && command.steps !== roll.steps
                ? resampled(roll, command.steps)
                : roll;
        case 'notes':
            return placed({ ...roll, notes: [] }, command.notes).notes.reduce(
                (kept: Roll, note) =>
                    free(kept.notes, note) ? { ...kept, notes: [...kept.notes, note] } : kept,
                { ...roll, notes: [] },
            );
        case 'clear':
            return roll.notes.length === 0 ? roll : { ...roll, notes: [] };
    }
};

const NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'] as const;

const pitchName = (pitch: number) =>
    `${NAMES[((pitch % 12) + 12) % 12] ?? 'C'}${Math.floor(pitch / 12) - 1}`;

export const pitchOf = (name: string): number | null => {
    const match = /^([A-Ga-g])([#b]?)(-?\d)$/.exec(name);

    if (match === null) {
        return null;
    }

    const [, letter = 'C', accidental = '', octave = '0'] = match;
    const base = NAMES.findIndex(name => name === letter.toUpperCase());
    const shift = accidental === '#' ? 1 : accidental === 'b' ? -1 : 0;

    return base < 0 ? null : (Number(octave) + 1) * 12 + base + shift;
};

export const rollText = ({ notes }: Roll): string =>
    notes
        .map(
            ({ step, length, pitch, velocity }) =>
                `${pitchName(pitch)}@${step}${length > 1 ? `+${length}` : ''}${velocity >= HARD ? '!' : ''}`,
        )
        .join(' ');

export const notesOfText = (text: string): readonly RollNote[] | null => {
    const words = text.split(/[\s,]+/).filter(word => word !== '');
    const notes = words.map(word => {
        const match = /^([A-Ga-g][#b]?-?\d)@(\d+)(?:\+(\d+))?(!?)$/.exec(word);
        const pitch = match === null ? null : pitchOf(match[1] ?? '');

        return match === null || pitch === null
            ? null
            : {
                  pitch,
                  step: Number(match[2]),
                  length: Number(match[3] ?? '1'),
                  velocity: match[4] === '!' ? HARD : SOFT,
              };
    });

    return notes.every(note => note !== null)
        ? notes.flatMap(note => (note === null ? [] : [note]))
        : null;
};

const field = (value: object, key: string): unknown =>
    Object.entries(value).find(([name]) => name === key)?.[1];

export const parseRoll = (value: unknown): Roll => {
    if (typeof value !== 'object' || value === null) {
        return emptyRoll;
    }

    const steps = field(value, 'steps');
    const notes = field(value, 'notes');
    const read = Array.isArray(notes)
        ? notes.flatMap((note: unknown): RollNote[] =>
              typeof note === 'object' && note !== null
                  ? [
                        {
                            step: Number(field(note, 'step')),
                            length: Number(field(note, 'length')),
                            pitch: Number(field(note, 'pitch')),
                            velocity: Number(field(note, 'velocity')),
                        },
                    ]
                  : [],
          )
        : [];

    return reduceRoll(
        {
            steps: typeof steps === 'number' && isRollSteps(steps) ? steps : emptyRoll.steps,
            notes: [],
        },
        { kind: 'notes', notes: read },
    );
};
