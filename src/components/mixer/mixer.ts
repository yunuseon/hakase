import { isRoomField, ROOM_FIELDS, type Room, type RoomField } from '../../model/room.ts';
import type { AppInput } from '../../protocol.ts';
import { section, type PropertyChange, type Section } from '../../shared/properties.ts';
import { audible } from '../../mix.ts';
import type { MixStrip } from '../../program.ts';

export type StripView = MixStrip & {
    readonly soloed: boolean;
    readonly heard: boolean;
    readonly percent: string;
};

export type MixerView = {
    readonly listening: boolean;
    readonly strips: readonly StripView[];
};

export type MixerEvent =
    | { readonly kind: 'listen' }
    | { readonly kind: 'volume'; readonly store: string; readonly volume: number }
    | { readonly kind: 'mute'; readonly store: string }
    | { readonly kind: 'solo'; readonly store: string };

export const mixerView = (
    strips: readonly MixStrip[],
    listening: boolean,
    soloed: ReadonlySet<string>,
): MixerView => ({
    listening,
    strips: strips.map(strip => ({
        ...strip,
        soloed: soloed.has(strip.store),
        heard: listening && audible(strip.store, strip.muted, soloed),
        percent: `${Math.round(strip.volume * 100)}%`,
    })),
});

// What a meter shows: nothing from a strip nobody hears, and never past the top.
export const meterOf = (level: number, heard: boolean): number =>
    heard ? Math.min(1, Math.max(0, level)) : 0;

const ROOM_HINTS = {
    size: 'how long the room rings: a booth to a cathedral',
    amount: 'how much of the room is heard; each voice also sets its own send',
    brightness: 'how long the room keeps its highs before it darkens',
    glue: 'how hard the whole mix is compressed together, louder as it squeezes',
    drive: 'how much the whole mix saturates before the limiter: warmth, then grit',
} as const;

const rangeOf = (room: Room, field: RoomField) => ({
    kind: 'range' as const,
    id: field,
    label: field,
    value: room[field],
    min: ROOM_FIELDS[field].min,
    max: ROOM_FIELDS[field].max,
    step: ROOM_FIELDS[field].step,
    text: field === 'size' ? `${room.size.toFixed(2)} s` : `${Math.round(room[field] * 100)}%`,
    hint: ROOM_HINTS[field],
});

export const roomSections = (room: Room): readonly Section[] => [
    section(
        'room',
        'Room',
        (['size', 'amount', 'brightness'] as const).map(field => rangeOf(room, field)),
    ),
    section(
        'master',
        'Master',
        (['glue', 'drive'] as const).map(field => rangeOf(room, field)),
    ),
];

export const roomChangeOf = ({ id, value }: PropertyChange): AppInput[] =>
    typeof value === 'number' && isRoomField(id) ? [{ kind: 'room', field: id, value }] : [];
