import type { Property, PropertyChange, Section } from '../shared/properties.ts';

type Setting = {
    readonly name: string;
    readonly label: string;
    readonly section: string | null;
    readonly value: string;
    readonly accepts: string;
    readonly property: Property;
    readonly end?: 'low' | 'high';
};

type Told =
    | {
          readonly ok: true;
          readonly change: PropertyChange;
          readonly setting: Setting;
          readonly shown: string;
      }
    | { readonly ok: false; readonly lines: readonly string[] };

const squeezed = (text: string) => text.toLowerCase().replace(/[^a-z0-9]/g, '');

const shortNumber = (value: number) => String(Number(value.toFixed(4)));

const LISTED = 8;

const choices = (options: readonly { readonly value: string; readonly label: string }[]) =>
    options.length > LISTED
        ? `${options[0]?.label ?? ''} … ${options.at(-1)?.label ?? ''} (${String(options.length)} choices)`
        : options.map(({ label }) => label).join(' | ');

const labelOf = (
    options: readonly { readonly value: string; readonly label: string }[],
    value: string,
) => options.find(option => option.value === value)?.label ?? value;

const settingsIn = (section: Section, property: Property): readonly Setting[] => {
    const base = { label: property.label, section: section.title, property };

    switch (property.kind) {
        case 'choice':
            return [
                {
                    ...base,
                    name: property.id,
                    value: labelOf(property.options, property.value),
                    accepts: choices(property.options),
                },
            ];
        case 'range':
            return [
                {
                    ...base,
                    name: property.id,
                    value:
                        property.driven === undefined
                            ? property.text
                            : (property.driven.text ?? 'follows'),
                    accepts: `${shortNumber(property.min)} to ${shortNumber(property.max)}`,
                },
                ...(property.aside === undefined
                    ? []
                    : [
                          {
                              ...base,
                              name: property.aside.id,
                              label: `${property.label} ${property.aside.label}`,
                              value: labelOf(property.aside.options, property.aside.value),
                              accepts: choices(property.aside.options),
                          },
                      ]),
            ];
        case 'number':
            return [
                {
                    ...base,
                    name: property.id,
                    value: `${shortNumber(property.value)}${property.unit ?? ''}`,
                    accepts: 'a number',
                },
            ];
        case 'span':
            return [property.low, property.high].map((end, index): Setting => ({
                ...base,
                name: end.id,
                label: `${property.label} ${end.label}`,
                value: shortNumber(end.value),
                accepts: 'a number',
                end: index === 0 ? 'low' : 'high',
            }));
        case 'toggle':
            return [
                {
                    ...base,
                    name: property.id,
                    value: property.value ? 'on' : 'off',
                    accepts: 'on | off',
                },
            ];
        case 'colour':
            return [{ ...base, name: property.id, value: property.value, accepts: '#rrggbb' }];
        case 'drag':
            return [
                {
                    ...base,
                    name: property.id,
                    value:
                        property.driven === undefined
                            ? property.text
                            : (property.driven.text ?? 'follows'),
                    accepts: 'a number',
                },
            ];
        case 'text':
            return [{ ...base, name: property.id, value: property.value, accepts: 'text' }];
        case 'action':
            return [];
    }
};

export const settingsOf = (sections: readonly Section[]): readonly Setting[] =>
    sections.flatMap(section =>
        section.properties.flatMap(property => settingsIn(section, property)),
    );

export const settingCalled = (sections: readonly Section[], name: string): Setting | undefined => {
    const settings = settingsOf(sections);

    return (
        settings.find(setting => setting.name === name) ??
        settings.find(setting => squeezed(setting.name) === squeezed(name)) ??
        settings.find(setting => squeezed(setting.label) === squeezed(name))
    );
};

const ON = new Set(['on', 'true', 'yes', '1']);
const OFF = new Set(['off', 'false', 'no', '0']);

const optionOf = (
    options: readonly { readonly value: string; readonly label: string }[],
    text: string,
) =>
    options.find(({ value }) => value === text) ??
    options.find(
        ({ value, label }) =>
            squeezed(value) === squeezed(text) || squeezed(label) === squeezed(text),
    );

const numeric = (text: string): number | null => {
    const value = Number(text);

    return text.trim() !== '' && Number.isFinite(value) ? value : null;
};

const valueFor = (setting: Setting, text: string): PropertyChange['value'] | null => {
    const { property } = setting;

    switch (property.kind) {
        case 'choice':
            return optionOf(property.options, text)?.value ?? null;
        case 'range': {
            if (setting.name !== property.id) {
                return property.aside === undefined
                    ? null
                    : (optionOf(property.aside.options, text)?.value ?? null);
            }
            const value = numeric(text);

            return value === null ? null : Math.min(property.max, Math.max(property.min, value));
        }
        case 'number':
        case 'span':
            return numeric(text);
        case 'toggle':
            return ON.has(text.toLowerCase()) ? true : OFF.has(text.toLowerCase()) ? false : null;
        case 'colour':
            return /^#[0-9a-f]{6}$/i.test(text) ? text.toLowerCase() : null;
        case 'drag': {
            const bare = text.trim().replace(/\s*[°%]$/, '');

            return numeric(bare) === null ? null : bare;
        }
        case 'text':
            return text;
        case 'action':
            return null;
    }
};

const shownValue = (setting: Setting, value: PropertyChange['value']): string => {
    const { property } = setting;
    const options =
        property.kind === 'choice'
            ? property.options
            : property.kind === 'range' && setting.name !== property.id
              ? (property.aside?.options ?? [])
              : [];

    return typeof value === 'boolean'
        ? value
            ? 'on'
            : 'off'
        : typeof value === 'number'
          ? shortNumber(value)
          : labelOf(options, value);
};

export const toldOf = (sections: readonly Section[], name: string, text: string): Told => {
    const setting = settingCalled(sections, name);

    if (setting === undefined) {
        return {
            ok: false,
            lines: [
                `nothing called ${name} to set`,
                `settings: ${settingsOf(sections)
                    .map(each => each.name)
                    .join(', ')}`,
            ],
        };
    }
    const driven =
        (setting.property.kind === 'range' || setting.property.kind === 'drag') &&
        setting.name === setting.property.id
            ? setting.property.driven
            : undefined;

    if (driven !== undefined) {
        return {
            ok: false,
            lines: [`${driven.chain}: it follows; let it go first`],
        };
    }
    const value = valueFor(setting, text);

    return value === null
        ? { ok: false, lines: [`${setting.label} takes ${setting.accepts}, not ${text}`] }
        : {
              ok: true,
              change: { id: setting.name, value },
              setting,
              shown: shownValue(setting, value),
          };
};

const PAD = 18;

export const shownOf = (sections: readonly Section[]): readonly string[] =>
    sections.flatMap(section => {
        const settings = section.properties.flatMap(property => settingsIn(section, property));

        return settings.length === 0
            ? []
            : [
                  ...(section.title === null ? [] : [section.title]),
                  ...settings.map(
                      ({ name, label, value, accepts }) =>
                          `  ${name.padEnd(PAD)} ${value.padEnd(PAD)} ${accepts}${
                              squeezed(label) === squeezed(name) ? '' : ` · ${label}`
                          }`,
                  ),
              ];
    });

type Action = { readonly name: string; readonly label: string; readonly disabled: boolean };

export const actionsOf = (sections: readonly Section[]): readonly Action[] =>
    sections.flatMap(section => [
        ...(section.action === undefined
            ? []
            : [
                  {
                      name: section.action.id,
                      label: section.action.label,
                      disabled: section.action.disabled,
                  },
              ]),
        ...section.properties.flatMap(property =>
            property.kind === 'action'
                ? [
                      {
                          name: property.id,
                          label: property.label,
                          disabled: property.disabled === true,
                      },
                  ]
                : [],
        ),
    ]);

type Pressed =
    | { readonly ok: true; readonly change: PropertyChange; readonly shown: string }
    | { readonly ok: false; readonly lines: readonly string[] };

export const pressedOf = (sections: readonly Section[], name: string): Pressed => {
    const actions = actionsOf(sections);
    const action =
        actions.find(each => each.name === name) ??
        actions.find(
            each =>
                squeezed(each.name) === squeezed(name) || squeezed(each.label) === squeezed(name),
        );

    return action === undefined
        ? {
              ok: false,
              lines: [
                  `nothing called ${name} to press`,
                  `actions: ${actions.map(each => each.label).join(', ') || 'none'}`,
              ],
          }
        : action.disabled
          ? { ok: false, lines: [`${action.label} would change nothing now`] }
          : {
                ok: true,
                change: { id: action.name, value: true },
                shown: action.label,
            };
};

const readingOf = (property: Property): number | string | null => {
    switch (property.kind) {
        case 'range':
        case 'number':
        case 'choice':
        case 'colour':
        case 'text':
            return property.value;
        case 'toggle':
            return property.value ? 1 : 0;
        case 'drag': {
            const value = parseFloat(property.typed ?? property.text);

            return Number.isFinite(value) ? value : property.text;
        }
        case 'span':
            return `${String(property.low.value)} to ${String(property.high.value)}`;
        case 'action':
            return null;
    }
};

export const settingReading = (
    sections: readonly Section[],
    part: string,
): number | string | null => {
    const property = sections.flatMap(({ properties }) => properties).find(({ id }) => id === part);

    return property === undefined ? null : readingOf(property);
};
