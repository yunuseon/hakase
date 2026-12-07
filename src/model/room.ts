import { clamp } from '../lib/math.ts';
import { curved } from './effects.ts';

type Range = { readonly min: number; readonly max: number; readonly step: number };

export const ROOM_FIELDS = {
    size: { min: 0.2, max: 6, step: 0.05 },
    amount: { min: 0, max: 1, step: 0.01 },
    brightness: { min: 0, max: 1, step: 0.01 },
    glue: { min: 0, max: 1, step: 0.01 },
    drive: { min: 0, max: 1, step: 0.01 },
} as const satisfies Record<string, Range>;
export type RoomField = keyof typeof ROOM_FIELDS;
export const ROOM_FIELD_NAMES = [
    'size',
    'amount',
    'brightness',
    'glue',
    'drive',
] as const satisfies readonly RoomField[];
export const isRoomField = (value: string): value is RoomField =>
    ROOM_FIELD_NAMES.some(name => name === value);

export type Room = Readonly<Record<RoomField, number>>;

export const DEFAULT_ROOM: Room = {
    size: 1.7,
    amount: 0.4,
    brightness: 0.5,
    glue: 0.3,
    drive: 0.2,
};

export const glueOf = (glue: number) => {
    const threshold = -10 - 20 * glue;
    const ratio = 1.5 + 4 * glue;

    return { threshold, ratio, makeup: 10 ** ((-threshold * (1 - 1 / ratio) * 0.4) / 20) };
};

export const masterCurve = (drive: number) => {
    const push = 0.01 + 4 * drive;

    return curved(x => Math.tanh(x * push) / Math.tanh(push));
};

const fittedRoom = (field: RoomField, value: number): number =>
    clamp(value, ROOM_FIELDS[field].min, ROOM_FIELDS[field].max);

export const reduceRoom = (room: Room, field: RoomField, value: number): Room => {
    const fitted = fittedRoom(field, value);

    return !Number.isFinite(value) || room[field] === fitted ? room : { ...room, [field]: fitted };
};

const field = (value: object, key: string): unknown =>
    Object.entries(value).find(([name]) => name === key)?.[1];

export const parseRoom = (value: unknown): Room => {
    if (typeof value !== 'object' || value === null) {
        return DEFAULT_ROOM;
    }

    const read = (name: RoomField) => {
        const found = field(value, name);

        return typeof found === 'number' && Number.isFinite(found)
            ? fittedRoom(name, found)
            : DEFAULT_ROOM[name];
    };

    return {
        size: read('size'),
        amount: read('amount'),
        brightness: read('brightness'),
        glue: read('glue'),
        drive: read('drive'),
    };
};
