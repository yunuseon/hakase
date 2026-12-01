import { clamp } from '../lib/math.ts';

type Range = { readonly min: number; readonly max: number; readonly step: number };

export const ROOM_FIELDS = {
    size: { min: 0.2, max: 6, step: 0.05 },
    amount: { min: 0, max: 1, step: 0.01 },
    brightness: { min: 0, max: 1, step: 0.01 },
} as const satisfies Record<string, Range>;
export type RoomField = keyof typeof ROOM_FIELDS;
export const ROOM_FIELD_NAMES = [
    'size',
    'amount',
    'brightness',
] as const satisfies readonly RoomField[];
export const isRoomField = (value: string): value is RoomField =>
    ROOM_FIELD_NAMES.some(name => name === value);

export type Room = Readonly<Record<RoomField, number>>;

export const DEFAULT_ROOM: Room = { size: 1.7, amount: 0.4, brightness: 0.5 };

export const fittedRoom = (field: RoomField, value: number): number =>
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

    return { size: read('size'), amount: read('amount'), brightness: read('brightness') };
};

export const sameRoom = (a: Room, b: Room): boolean =>
    a.size === b.size && a.amount === b.amount && a.brightness === b.brightness;
