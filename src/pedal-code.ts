import type { Script } from './model/script.ts';
import type { StoreEntry, StoreId } from './stores.ts';
import {
    isShaderExample,
    SHADER_EXAMPLE_NAMES,
    SHADER_EXAMPLES,
    type ShaderExample,
} from './shader-examples.ts';
import blur from './pedal-effects/blur.wgsl?raw';
import colourmap from './pedal-effects/colourmap.wgsl?raw';
import feedback from './pedal-effects/feedback.wgsl?raw';
import kaleido from './pedal-effects/kaleido.wgsl?raw';
import mix from './pedal-effects/mix.wgsl?raw';
import noise from './pedal-effects/noise.wgsl?raw';
import {
    defaultPedal,
    PEDALS,
    sourceOf,
    valueOf,
    type Pedal,
    type PicturePedalKind,
} from './pedals.ts';

export type EffectKind = Exclude<PicturePedalKind, 'shader'>;

type Effect = {
    readonly code: string;
    readonly call: string;
    readonly mode: boolean;
    readonly whole?: string;
};

const EFFECTS = {
    colourmap: { code: colourmap, call: 'colourmap', mode: false },
    kaleido: { code: kaleido, call: 'kaleido', mode: true },
    feedback: { code: feedback, call: 'feedback', mode: false },
    mix: { code: mix, call: 'blend', mode: true },
    blur: { code: blur, call: 'blur', mode: false, whole: 'blurred' },
    noise: { code: noise, call: 'noise', mode: true },
} as const satisfies Record<EffectKind, Effect>;

const EFFECT_KINDS = Object.keys(EFFECTS);

export const isEffectKind = (kind: string): kind is EffectKind =>
    EFFECT_KINDS.some(effect => effect === kind);

const SHADER_KNOBS = 4;

const pictureOf = (call: string, args: readonly string[]): string =>
    `fn picture(uv: vec2f) -> vec3f {\n    return ${call}(${['uv', ...args].join(', ')});\n}\n`;

export const builtinCode = (kind: EffectKind): string => {
    const effect: Effect = EFFECTS[kind];
    const knobs = PEDALS[kind].knobs.map((_, index) => `knob(${index})`);
    const args = [
        ...knobs,
        ...(effect.mode ? ['settings.choice'] : []),
        ...(effect.whole === undefined ? [] : ['settings.direction']),
    ];

    return `${effect.code}\n${pictureOf(effect.call, args)}`;
};

export const literal = (value: number): string => {
    const text = String(value);

    return /[.e]/.test(text) ? text : `${text}.0`;
};

const isUnit = ({ min, max, step }: { min: number; max: number; step: number }) =>
    min === 0 && max === 1 && step < 1;

export const shaderOf = (pedal: Pedal): Pedal | null => {
    const kind = pedal.kind;

    if (!isEffectKind(kind)) {
        return null;
    }

    const effect: Effect = EFFECTS[kind];
    const spec = PEDALS[kind];
    const base = defaultPedal('shader');
    const knobs = spec.knobs.map((knob, index) => {
        const value = valueOf(pedal, knob.name);
        const name = `k${index + 1}`;

        if (index >= SHADER_KNOBS) {
            return { arg: literal(value), label: null, value: null, source: null };
        }

        const unit = isUnit(knob);
        const spread = `mix(${literal(knob.min)}, ${literal(knob.max)}, ${name})`;

        return {
            arg: unit ? name : knob.step >= 1 ? `round(${spread})` : spread,
            label: `// ${name}: ${knob.name}`,
            value: [name, unit ? value : (value - knob.min) / (knob.max - knob.min)] as const,
            source: unit ? ([name, sourceOf(pedal, knob.name)] as const) : null,
        };
    });
    const mode = Math.max(
        0,
        spec.choices.findIndex(choice => choice === pedal.choice),
    );
    const args = [...knobs.map(({ arg }) => arg), ...(effect.mode ? [String(mode)] : [])];
    const inputs = spec.inputs.map((input, index) => [index === 0 ? 'a' : 'b', input] as const);
    const labels = knobs.flatMap(({ label }) => (label === null ? [] : [label]));

    return {
        kind: 'shader',
        example: null,
        values: {
            ...base.values,
            ...Object.fromEntries(knobs.flatMap(({ value }) => (value === null ? [] : [value]))),
        },
        choice: kind === 'colourmap' ? pedal.choice : base.choice,
        sources: {
            ...base.sources,
            ...Object.fromEntries(inputs.map(([to, from]) => [to, sourceOf(pedal, from)])),
            ...Object.fromEntries(knobs.flatMap(({ source }) => (source === null ? [] : [source]))),
        },
        code: `${[`// ${spec.title}, rewritten as a shader.`, ...labels].join('\n')}\n\n${
            effect.code
        }\n${pictureOf(effect.whole ?? effect.call, args)}`,
    };
};

export const OWN_CODE = 'own';

export type CodeScript = { readonly id: StoreId; readonly name: string; readonly wgsl: boolean };

export const codeScriptsOf = (
    stores: readonly StoreEntry[],
    scripts: ReadonlyMap<StoreId, Pick<Script, 'mode'>>,
): readonly CodeScript[] =>
    stores
        .filter(({ program }) => program === 'script')
        .map(({ id, name }) => ({ id, name, wgsl: scripts.get(id)?.mode === 'wgsl' }));

export const sameCodeScripts = (a: readonly CodeScript[], b: readonly CodeScript[]): boolean =>
    a.length === b.length &&
    a.every(
        (each, index) =>
            each.id === b[index]?.id &&
            each.name === b[index]?.name &&
            each.wgsl === b[index]?.wgsl,
    );

export type CodeChoices = {
    readonly choices: readonly { readonly value: string; readonly label: string }[];
    readonly current: string;
    readonly follows: { readonly kind: 'script' | 'example'; readonly name: string } | null;
};

const EXAMPLE = 'example:';

export type CodePick =
    | { readonly kind: 'own' }
    | { readonly kind: 'example'; readonly example: ShaderExample }
    | { readonly kind: 'script'; readonly store: StoreId };

export const codePickOf = (value: string): CodePick => {
    const example = value.startsWith(EXAMPLE) ? value.slice(EXAMPLE.length) : null;

    return value === OWN_CODE
        ? { kind: 'own' }
        : isShaderExample(example)
          ? { kind: 'example', example }
          : { kind: 'script', store: value };
};

export const codeChoicesOf = (
    scripts: readonly CodeScript[],
    current: StoreId | null,
    example: ShaderExample | null,
): CodeChoices => ({
    choices: [
        { value: OWN_CODE, label: 'its own code' },
        ...scripts
            .filter(({ id, wgsl }) => wgsl || id === current)
            .map(({ id, name }) => ({ value: id, label: name })),
        ...SHADER_EXAMPLE_NAMES.map(name => ({
            value: `${EXAMPLE}${name}`,
            label: `example · ${SHADER_EXAMPLES[name].label}`,
        })),
    ],
    current: current ?? (example === null ? OWN_CODE : `${EXAMPLE}${example}`),
    follows:
        current !== null
            ? {
                  kind: 'script',
                  name: scripts.find(({ id }) => id === current)?.name ?? current,
              }
            : example !== null
              ? { kind: 'example', name: SHADER_EXAMPLES[example].label }
              : null,
});
