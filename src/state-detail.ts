import { followedStores, type Bindings } from './inputs.ts';
import type { ProgramId } from './protocol.ts';
import type { Linked } from './shared/signal.ts';
import { HOLDING, type StoreEntry, type StoreId } from './stores.ts';

type Shown = {
    readonly program: ProgramId;
    readonly store: StoreId;
    readonly follows: Bindings;
};

const SHOWN = 2;

const listed = (names: readonly string[]): string => {
    const unique = [...new Set(names)];
    const rest = unique.length - SHOWN;

    return unique.slice(0, SHOWN).join(', ') + (rest > 0 ? ` +${rest}` : '');
};

export const stateDetail = (
    id: StoreId,
    stores: readonly StoreEntry[],
    processes: readonly Shown[],
    linked: ReadonlyMap<StoreId, Linked>,
): string => {
    const nameOf = (store: StoreId) => stores.find(entry => entry.id === store)?.name ?? store;
    const from = Object.values(linked.get(id)?.sources ?? {}).flatMap(source =>
        source === null ? [] : [nameOf(source)],
    );
    const to = [
        ...[...linked]
            .filter(([, { sources }]) => Object.values(sources).includes(id))
            .map(([reader]) => nameOf(reader)),
        ...processes
            .filter(process => process.store !== id && followedStores(process.follows).includes(id))
            .map(process =>
                HOLDING[process.program] === null ? process.program : nameOf(process.store),
            ),
    ];

    return [
        ...(from.length > 0 ? [`← ${listed(from)}`] : []),
        ...(to.length > 0 ? [`→ ${listed(to)}`] : []),
    ].join(' · ');
};
