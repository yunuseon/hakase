import { declarationOf } from './declarations.ts';
import type { Bindings } from './inputs.ts';
import { isProgramId, type ProcessId } from './protocol.ts';
import type { Property, Section } from './shared/properties.ts';
import type { Linked } from './shared/signal.ts';
import { HOLDING, type StoreId } from './stores.ts';
import type { Workspace } from './workspace.ts';

type Copyable = {
    readonly workspace: Pick<Workspace, 'processes' | 'stores'>;
    readonly surfaces: ReadonlyMap<ProcessId, readonly Section[]>;
    readonly linked: ReadonlyMap<StoreId, Linked>;
};

const followed = (follows: Bindings) => Object.entries(follows);

const number = (value: number) => String(Number(value.toFixed(6)));

const wrapped = (word: string) => (word.includes('"') ? `'${word}'` : `"${word}"`);

export const quoted = (word: string) =>
    word !== '' && !/[\s"'.]/.test(word) ? word : wrapped(word);

export const said = (value: string) =>
    value !== '' && !/[\s"']/.test(value) ? value : wrapped(value);

export const valuesOf = (property: Property): readonly (readonly [string, string])[] => {
    switch (property.kind) {
        case 'choice':
            return [[property.id, property.value]];
        case 'range':
            return [
                [property.id, number(property.value)],
                ...(property.aside === undefined
                    ? []
                    : [[property.aside.id, property.aside.value] as const]),
            ];
        case 'number':
            return [[property.id, number(property.value)]];
        case 'span':
            return [
                [property.low.id, number(property.low.value)],
                [property.high.id, number(property.high.value)],
            ];
        case 'toggle':
            return [[property.id, property.value ? 'on' : 'off']];
        case 'colour':
        case 'text':
            return [[property.id, property.value]];
        case 'drag':
            return [[property.id, property.typed ?? property.text]];
        case 'action':
            return [];
    }
};

const unique = (wanted: string, taken: ReadonlySet<string>): string =>
    taken.has(wanted.toLowerCase())
        ? (Array.from(
              { length: taken.size + 1 },
              (_, index) => `${wanted} ${String(index + 2)}`,
          ).find(name => !taken.has(name.toLowerCase())) ?? wanted)
        : wanted;

export const scriptOf = (
    { workspace, surfaces, linked }: Copyable,
    ids: readonly ProcessId[],
    title: string,
): string => {
    const chosen = workspace.processes.filter(({ id }) => ids.includes(id));
    const storeName = (id: StoreId) => workspace.stores.find(store => store.id === id)?.name;
    const named = chosen.reduce((names: ReadonlyMap<StoreId, string>, { program, store }) => {
        if (names.has(store) || HOLDING[program] === null) return names;
        const own = storeName(store);
        const wanted = own === undefined || isProgramId(store) ? declarationOf(program).title : own;

        return new Map([
            ...names,
            [store, unique(wanted, new Set([...names.values()].map(name => name.toLowerCase())))],
        ]);
    }, new Map());
    const nameOf = (store: StoreId) => named.get(store) ?? storeName(store) ?? store;
    const first = (id: ProcessId, store: StoreId) =>
        chosen.find(each => each.store === store)?.id === id;
    const opens = chosen.map(({ id, program, store }) =>
        !named.has(store)
            ? `open ${program}`
            : first(id, store)
              ? `open ${program} as ${quoted(nameOf(store))}`
              : `# another ${program} shows ${nameOf(store)}`,
    );
    const sets = chosen.flatMap(({ id, store }) =>
        named.has(store) && first(id, store)
            ? (surfaces.get(id) ?? []).flatMap(section =>
                  section.properties
                      .flatMap(valuesOf)
                      .map(
                          ([setting, value]) =>
                              `set ${quoted(nameOf(store))}.${setting} ${said(value)}`,
                      ),
              )
            : [],
    );
    const links = [...named.keys()].flatMap(store =>
        Object.entries(linked.get(store)?.sources ?? {}).flatMap(([input, source]) =>
            source === null
                ? []
                : [`link ${quoted(nameOf(store))}.${input} ${quoted(nameOf(source))}`],
        ),
    );
    const follows = chosen.flatMap(({ id, store, follows: bindings }) =>
        named.has(store) && first(id, store)
            ? followed(bindings).flatMap(([input, binding]) =>
                  isProgramId(binding.store) && !named.has(binding.store)
                      ? []
                      : [
                            `follow ${quoted(nameOf(store))}.${input} ${quoted(nameOf(binding.store))}`,
                        ],
              )
            : [],
    );

    return [
        `# ${title}, as commands: Run builds it again`,
        ...opens,
        ...(sets.length + links.length + follows.length === 0
            ? []
            : ['', '# the windows open before they can be set', 'wait 1', ...sets]),
        ...(links.length + follows.length === 0 ? [] : ['', ...links, ...follows]),
        '',
    ].join('\n');
};
