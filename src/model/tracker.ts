import type { Drum } from './drums.ts';
import { isThemeName, type ThemeName } from './sketch/themes/registry.ts';

export const TRACKER_ROWS = [16, 32, 64] as const;
type TrackerRows = (typeof TRACKER_ROWS)[number];
export const isTrackerRows = (value: number): value is TrackerRows =>
    TRACKER_ROWS.some(rows => rows === value);

export const TRACKER_REPEATS = [1, 2, 4] as const;
type TrackerRepeat = (typeof TRACKER_REPEATS)[number];
export const isTrackerRepeat = (value: number): value is TrackerRepeat =>
    TRACKER_REPEATS.some(repeat => repeat === value);

export const TRACKER_CHANNELS = ['a', 'b', 'c', 'd'] as const;
type TrackerChannel = (typeof TRACKER_CHANNELS)[number];
export const isTrackerSource = (value: string): value is TrackerChannel =>
    TRACKER_CHANNELS.some(channel => channel === value);

export type Tracker = {
    readonly rows: TrackerRows;
    readonly repeat: TrackerRepeat;
    readonly theme: ThemeName;
    readonly sources: Readonly<Record<TrackerChannel, string | null>>;
};

export const defaultTracker: Tracker = {
    rows: 64,
    repeat: 1,
    theme: 'ice',
    sources: { a: null, b: null, c: null, d: null },
};

export type TrackerCommand =
    | { readonly kind: 'rows'; readonly rows: TrackerRows }
    | { readonly kind: 'repeat'; readonly repeat: TrackerRepeat }
    | { readonly kind: 'theme'; readonly theme: ThemeName }
    | { readonly kind: 'source'; readonly param: TrackerChannel; readonly source: string | null };

export const reduceTracker = (tracker: Tracker, command: TrackerCommand): Tracker => {
    switch (command.kind) {
        case 'rows':
            return command.rows === tracker.rows ? tracker : { ...tracker, rows: command.rows };
        case 'repeat':
            return command.repeat === tracker.repeat
                ? tracker
                : { ...tracker, repeat: command.repeat };
        case 'theme':
            return command.theme === tracker.theme ? tracker : { ...tracker, theme: command.theme };
        case 'source':
            return tracker.sources[command.param] === command.source
                ? tracker
                : { ...tracker, sources: { ...tracker.sources, [command.param]: command.source } };
    }
};

const field = (value: object, key: string): unknown =>
    Object.entries(value).find(([name]) => name === key)?.[1];

export const parseTracker = (value: unknown): Tracker => {
    if (typeof value !== 'object' || value === null) {
        return defaultTracker;
    }

    const rows = field(value, 'rows');
    const repeat = field(value, 'repeat');
    const theme = field(value, 'theme');
    const sources = field(value, 'sources');
    const source = (name: TrackerChannel) => {
        const read = typeof sources === 'object' && sources !== null ? field(sources, name) : null;

        return typeof read === 'string' ? read : null;
    };

    return {
        rows: typeof rows === 'number' && isTrackerRows(rows) ? rows : defaultTracker.rows,
        repeat:
            typeof repeat === 'number' && isTrackerRepeat(repeat) ? repeat : defaultTracker.repeat,
        theme: typeof theme === 'string' && isThemeName(theme) ? theme : defaultTracker.theme,
        sources: { a: source('a'), b: source('b'), c: source('c'), d: source('d') },
    };
};

type Played = { readonly from: number; readonly velocity: number };

export type Lane =
    | {
          readonly kind: 'notes';
          readonly notes: readonly (Played & { readonly to: number; readonly pitch: number })[];
      }
    | { readonly kind: 'hits'; readonly hits: readonly (Played & { readonly drum: Drum })[] };

export const CELL = { empty: 0, start: 1, held: 2, drums: 3 } as const;

const SLOTS: Readonly<Record<Drum, readonly [slot: number, code: number]>> = {
    kick: [0, 1],
    tom: [0, 2],
    snare: [1, 1],
    clap: [1, 2],
    rim: [1, 3],
    hat: [2, 1],
    open: [2, 2],
    shaker: [2, 3],
    bell: [2, 4],
};

const SHIFT = { slot: [2, 4, 6], velocity: 9 } as const;
const EPSILON = 1e-6;

const rowOf = (from: number, rows: number) =>
    Math.floor((((from % 1) + 1) % 1) * rows + EPSILON) % rows;

const nibble = (velocity: number) => Math.round(Math.min(1, Math.max(0, velocity)) * 15);

const laneCells = (lane: Lane | null, rows: number): readonly number[] => {
    if (lane === null) {
        return Array.from({ length: rows }, () => CELL.empty);
    }

    if (lane.kind === 'hits') {
        return Array.from({ length: rows }, (_, row) => {
            const hits = lane.hits.filter(({ from }) => rowOf(from, rows) === row);

            return hits.length === 0
                ? CELL.empty
                : hits.reduce(
                      (cell, { drum }) => {
                          const [slot, code] = SLOTS[drum];
                          const at = SHIFT.slot[slot] ?? 0;
                          const width = slot === 2 ? 7 : 3;

                          return ((cell >> at) & width) === 0 ? cell | (code << at) : cell;
                      },
                      CELL.drums |
                          (nibble(Math.max(...hits.map(({ velocity }) => velocity))) <<
                              SHIFT.velocity),
                  );
        });
    }

    return Array.from({ length: rows }, (_, row) => {
        const start = row / rows;
        const struck = lane.notes
            .filter(({ from }) => rowOf(from, rows) === row)
            .reduce<(typeof lane.notes)[number] | null>(
                (best, note) => (best === null || note.velocity > best.velocity ? note : best),
                null,
            );

        if (struck !== null) {
            const pitch = Math.min(127, Math.max(0, Math.round(struck.pitch)));

            return CELL.start | (pitch << 2) | (nibble(struck.velocity) << SHIFT.velocity);
        }

        return lane.notes.some(({ from, to }) => from < start && to > start + EPSILON)
            ? CELL.held
            : CELL.empty;
    });
};

export const cellsOf = (lanes: readonly (Lane | null)[], rows: number): Uint32Array =>
    Uint32Array.from(
        Array.from({ length: rows }, (_, row) =>
            TRACKER_CHANNELS.map((_, channel) => laneCells(lanes[channel] ?? null, rows)[row] ?? 0),
        ).flat(),
    );

export const sameCells = (a: Uint32Array, b: Uint32Array) =>
    a.length === b.length && a.every((cell, index) => cell === b[index]);

const NAMES = ['C-', 'C#', 'D-', 'D#', 'E-', 'F-', 'F#', 'G-', 'G#', 'A-', 'A#', 'B-'] as const;

export const cellText = (cell: number): string => {
    const kind = cell & 3;
    const velocity = ((cell >> SHIFT.velocity) & 15).toString(16).toUpperCase();

    switch (kind) {
        case CELL.start: {
            const pitch = (cell >> 2) & 127;

            return `${NAMES[pitch % 12] ?? '--'}${Math.floor(pitch / 12) - 1} ${velocity}`;
        }
        case CELL.held:
            return ' |   ';
        case CELL.drums:
            return `${' KT'[(cell >> 2) & 3] ?? ' '}${' SCR'[(cell >> 4) & 3] ?? ' '}${' HOXB'[(cell >> 6) & 7] ?? ' '} ${velocity}`;
        default:
            return '... .';
    }
};
