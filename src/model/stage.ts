import type { Property, PropertyChange, Section } from '../shared/properties.ts';

export type Pin = { readonly store: string; readonly part: string };

export type PinRow = {
    readonly pin: Pin;
    readonly window: string | null;
    readonly name: string;
    readonly property: Property | null;
};

export const MAX_PINS = 12;

export const STAGE_VIEWS = ['stage', 'export'] as const;
export type StageView = (typeof STAGE_VIEWS)[number];

export const isStageView = (value: string): value is StageView =>
    STAGE_VIEWS.some(view => view === value);

export const samePin = (a: Pin, b: Pin): boolean => a.store === b.store && a.part === b.part;

export const pinned = (pins: readonly Pin[], pin: Pin): readonly Pin[] =>
    pins.some(each => samePin(each, pin)) || pins.length >= MAX_PINS ? pins : [...pins, pin];

export const unpinned = (pins: readonly Pin[], pin: Pin): readonly Pin[] =>
    pins.some(each => samePin(each, pin)) ? pins.filter(each => !samePin(each, pin)) : pins;

const field = (value: object, key: string): unknown =>
    Object.entries(value).find(([name]) => name === key)?.[1];

export const parsePins = (value: unknown): readonly Pin[] =>
    Array.isArray(value)
        ? value
              .flatMap((stored: unknown): Pin[] => {
                  if (typeof stored !== 'object' || stored === null) {
                      return [];
                  }

                  const store = field(stored, 'store');
                  const part = field(stored, 'part');

                  return typeof store === 'string' && typeof part === 'string'
                      ? [{ store, part }]
                      : [];
              })
              .reduce<readonly Pin[]>(pinned, [])
        : [];

const propertyIn = (sections: readonly Section[], part: string): Property | null =>
    sections
        .flatMap(section => section.properties)
        .find(property => property.id === part && property.kind !== 'action') ?? null;

export const pinRowsOf = (
    pins: readonly Pin[],
    windows: readonly { readonly id: string; readonly store: string }[],
    surfaces: ReadonlyMap<string, readonly Section[]>,
    nameOf: (store: string) => string,
): readonly PinRow[] =>
    pins.map(pin => {
        const found = windows
            .filter(window => window.store === pin.store)
            .map(window => ({
                window: window.id,
                property: propertyIn(surfaces.get(window.id) ?? [], pin.part),
            }))
            .find(({ property }) => property !== null);

        return {
            pin,
            window: found?.window ?? null,
            name: nameOf(pin.store),
            property: found?.property ?? null,
        };
    });

export const samePinRows = (a: readonly PinRow[], b: readonly PinRow[]): boolean =>
    a.length === b.length &&
    a.every((row, index) => {
        const other = b[index];

        return (
            other !== undefined &&
            samePin(row.pin, other.pin) &&
            row.window === other.window &&
            row.name === other.name &&
            row.property === other.property
        );
    });

const PREFIX = /^pin(\d+)\/(.*)$/s;

const prefixed = (index: number, property: Property): Property => {
    const id = (inner: string) => `pin${index}/${inner}`;

    switch (property.kind) {
        case 'range':
            return {
                ...property,
                id: id(property.id),
                ...(property.aside === undefined
                    ? {}
                    : { aside: { ...property.aside, id: id(property.aside.id) } }),
            };
        case 'span':
            return {
                ...property,
                id: id(property.id),
                low: { ...property.low, id: id(property.low.id) },
                high: { ...property.high, id: id(property.high.id) },
            };
        default:
            return { ...property, id: id(property.id) };
    }
};

export const pinSections = (rows: readonly PinRow[]): readonly Section[] =>
    rows.reduce<readonly Section[]>((sections, row, index) => {
        const property: Property =
            row.property === null
                ? {
                      kind: 'action',
                      id: `pin${index}/${row.pin.part}`,
                      label: row.pin.part,
                      hint: 'comes back when its window is open',
                      disabled: true,
                  }
                : prefixed(index, row.property);
        const last = sections.at(-1);

        return last !== undefined && last.title === row.name
            ? [...sections.slice(0, -1), { ...last, properties: [...last.properties, property] }]
            : [
                  ...sections,
                  {
                      id: `pins-${index}`,
                      title: row.name,
                      fold: false,
                      properties: [property],
                  },
              ];
    }, []);

export const pinChangeOf = (
    rows: readonly PinRow[],
    change: PropertyChange,
): { readonly to: string; readonly change: PropertyChange } | null => {
    const match = PREFIX.exec(change.id);
    const row = match === null ? undefined : rows[Number(match[1])];

    return match === null || row?.window === null || row?.window === undefined
        ? null
        : { to: row.window, change: { ...change, id: match[2] ?? '' } };
};

export const pinDropOf = (
    windows: readonly { readonly id: string; readonly program: string; readonly store: string }[],
    drag: { readonly from: string; readonly part: string; readonly over: string | null },
): { readonly stage: string; readonly pin: Pin } | null => {
    const stage = windows.find(({ id }) => id === drag.over);
    const source = windows.find(({ id }) => id === drag.from);

    return stage === undefined ||
        source === undefined ||
        stage.program !== 'output' ||
        source.program === 'output'
        ? null
        : { stage: stage.id, pin: { store: source.store, part: drag.part } };
};

export const unpinDropOf = (
    pins: readonly Pin[],
    drag: { readonly from: string; readonly part: string; readonly over: string | null },
): Pin | null => {
    const match = PREFIX.exec(drag.part);

    return match === null || drag.over === drag.from ? null : (pins[Number(match[1])] ?? null);
};
