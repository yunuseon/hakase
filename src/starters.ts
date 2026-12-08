import { defaultTickets } from './shared/tickets.ts';
import { defaultSignal } from './shared/signal.ts';
import { defaultDrums, PRESETS } from './model/drums.ts';
import { defaultPanel } from './model/sketch/params.ts';
import { defaultScene, sceneObject } from './model/scene.ts';
import { defaultFlock } from './model/flock.ts';
import { defaultParticles, PARTICLE_EXAMPLES, type Particles } from './model/particles.ts';
import { unlinkedSketch } from './model/sketch/links.ts';
import { GATES, type Bit, type GateKind } from './gates.ts';
import { defaultPedal } from './pedals.ts';
import { CONVERTER_DEFAULTS, PLAIN_BITS } from './converters.ts';
import type { Box } from './boxes.ts';
import { defaultSketch, defaultPlot } from './settings.ts';
import type { Blueprint, Blueprints } from './blueprints.ts';
import type { Shelved } from './model/gallery.ts';
import { PATCHES } from './patches.ts';
import { RECIPES } from './recipes.ts';
import {
    bits,
    envelope,
    gate,
    held,
    hits,
    mode,
    opened,
    own,
    pedal,
    reading,
    sources,
    staged,
    tune,
    voice,
} from './starter-kit.ts';
import type { Pin } from './model/stage.ts';
import type { Bindings } from './inputs.ts';

export type Starter = Blueprint & Shelved;

const GROUND = [0, -5, -3, -8, -7, -12, -7, -5];

const LINE = [4, 2, 0, -1, -3, -5, -3, -1, 0, -1, -3, -5, -7, -8, -7, -10];

const SONG = { playback: { kind: 'playback', store: 'song' } } as const;

const LOOP = { playback: { kind: 'playback', store: 'loop' } } as const;

const TICK = { playback: { kind: 'playback', store: 'tick' } } as const;

const SHOW = { playback: { kind: 'playback', store: 'show' } } as const;

const BAND = { playback: { kind: 'playback', store: 'band' } } as const;

const STUDIO = { playback: { kind: 'playback', store: 'studio' } } as const;

const DRIFT = { playback: { kind: 'playback', store: 'drift' } } as const;

const MURMUR = { playback: { kind: 'playback', store: 'murmur' } } as const;

const swarm = (
    example: (typeof PARTICLE_EXAMPLES)[number]['id'],
    sources: Partial<Particles['sources']>,
): Particles => ({
    ...defaultParticles,
    ...(PARTICLE_EXAMPLES.find(({ id }) => id === example)?.particles ?? defaultParticles),
    sources: { ...defaultParticles.sources, ...sources },
});

const ORB = `fn orb() -> vec3f {
    let a = k1 * 6.2832;
    return vec3f(cos(a) * 1.6, 0.4, sin(a) * 1.6);
}

fn custom(p: vec3f, t: f32) -> Hit {
    return glowing(sdSphere(p - orb(), 0.22), 0.95, 9.0);
}

fn bounds(t: f32) -> vec4f {
    return vec4f(orb(), 0.22);
}
`;

const CHORDS = [-3, -7, 0, -5];

// Every hit needs a rest before the next: a voice strikes again only when its volume rises out of silence.
export const RHYTHM = '10100101001001001001010010100100';

const GROOVE = '11011010'.repeat(4);

// A hit on every eighth at its own strength, each followed by a rest, or the next would not strike again.
const ACCENTS = [1, 0, 0.35, 0, 0.7, 0, 0.15, 0, 0.85, 0, 0.3, 0, 0.6, 0, 0.45, 0];

const DOWNBEATS = '10001000'.repeat(4);

const TUNE = { playback: { kind: 'playback', store: 'tune' } } as const;

const inner = (id: string, program: GateKind, x: number, y: number) => {
    const { settings: _, ...draft } = opened(
        id,
        program,
        id,
        { x, y, ...GATES[program].size },
        TICK,
    );

    return draft;
};

const A: readonly Bit[] = [0, 1, 0, 1, 0, 1, 0, 1];
const B: readonly Bit[] = [0, 0, 1, 1, 0, 0, 1, 1];

const ADDER: Box = {
    name: 'half adder',
    inner: [
        inner('pa', 'pin-in', 0, 0),
        inner('pb', 'pin-in', 0, 120),
        inner('n1', 'nand', 224, 60),
        inner('n2', 'nand', 424, 0),
        inner('n3', 'nand', 424, 120),
        inner('n4', 'nand', 624, 0),
        inner('n5', 'nand', 624, 120),
        inner('sum', 'pin-out', 824, 0),
        inner('carry', 'pin-out', 824, 120),
    ],
    inputs: ['pa', 'pb'],
    outputs: ['sum', 'carry'],
    sources: Object.fromEntries(
        ['pa', 'pb', 'n1', 'n2', 'n3', 'n4', 'n5', 'sum', 'carry'].map(id => [id, id]),
    ),
};

const REVIEW = `Daily review

Went well
-

Did not go to plan
-

Tomorrow's top three
1.
2.
3.
`;

// A window on a store the blueprint does not list keeps that id when placed, so these work on the main tickets, agenda, habits and timer.
const BUILT: readonly Starter[] = [
    {
        id: 'starter-today',
        name: 'Today',
        kind: 'daily',
        medium: null,
        summary: 'Your agenda, where you are in it, and how far through your to-dos you are.',
        size: { width: 684, height: 592 },
        windows: [
            opened('agenda', 'agenda', 'agenda', { x: 24, y: 48, width: 320, height: 520 }),
            opened(
                'progress',
                'progress',
                'progress',
                { x: 360, y: 48, width: 300, height: 130 },
                { source: { kind: 'agenda', store: 'agenda' } },
            ),
            opened(
                'todo',
                'tickets',
                'tickets',
                { x: 360, y: 194, width: 300, height: 228 },
                {},
                { kind: 'tickets', view: 'list' },
            ),
            opened(
                'done',
                'progress',
                'progress',
                { x: 360, y: 438, width: 300, height: 130 },
                { source: { kind: 'tickets', store: 'tickets' } },
            ),
        ],
        stores: [],
        held,
        formulas: [],
        links: [],
    },
    {
        id: 'starter-focus-session',
        name: 'Focus session',
        kind: 'daily',
        medium: null,
        summary:
            'A fresh ticket board for the work, the focus timer, and how far the phase has run.',
        size: { width: 1044, height: 558 },
        windows: [
            opened(
                'board',
                'tickets',
                'session',
                { x: 24, y: 48, width: 720, height: 486 },
                {},
                { kind: 'tickets', view: 'board' },
            ),
            opened('focus', 'focus', 'focus', { x: 760, y: 48, width: 260, height: 340 }),
            opened(
                'progress',
                'progress',
                'progress',
                { x: 760, y: 404, width: 260, height: 130 },
                { source: { kind: 'focus', store: 'focus' } },
            ),
        ],
        stores: [own('session', 'tickets', 'Focus session')],
        held: { ...held, tickets: [['session', defaultTickets]] },
        formulas: [],
        links: [],
    },
    {
        id: 'starter-daily-review',
        name: 'Daily review',
        kind: 'daily',
        medium: null,
        summary: 'A fresh review note for tonight, your habits, and what to carry over.',
        size: { width: 864, height: 512 },
        windows: [
            opened(
                'note',
                'note',
                'review',
                { x: 24, y: 48, width: 340, height: 440 },
                {},
                { kind: 'note', note: 'note-1' },
            ),
            opened('habits', 'habits', 'habits', { x: 380, y: 48, width: 460, height: 220 }),
            opened(
                'todo',
                'tickets',
                'tickets',
                { x: 380, y: 284, width: 460, height: 204 },
                {},
                { kind: 'tickets', view: 'list' },
            ),
        ],
        stores: [own('review', 'note', 'Daily review')],
        held: {
            ...held,
            notes: [['review', { items: [{ id: 'note-1', text: REVIEW }], made: 1 }]],
        },
        formulas: [],
        links: [],
    },
    {
        id: 'starter-canon',
        name: 'Canon in D',
        kind: 'create',
        medium: 'sound',
        summary:
            "Pachelbel's Canon on a loop: the ground bass, a harp arpeggio that follows it, two violins a turn apart, drums, and a sketch that plays along. Press play, then Listen on each instrument.",
        size: { width: 1832, height: 1680 },
        windows: [
            opened('timeline', 'timeline', 'song', { x: 24, y: 48, width: 520, height: 120 }),
            opened('sketch', 'sketch', 'canon', { x: 24, y: 184, width: 520, height: 776 }, SONG, {
                ...defaultSketch,
                formula: 'canon',
                theme: 'ember',
                panel: { ...defaultPanel, dimension: 72, baseSize: 5, trails: 0.25 },
            }),
            opened('bass', 'voice', 'bass', { x: 560, y: 48, width: 300, height: 320 }, SONG),
            opened('harp', 'voice', 'harp', { x: 876, y: 48, width: 300, height: 320 }, SONG),
            opened(
                'violin-1',
                'voice',
                'violin-1',
                { x: 1192, y: 48, width: 300, height: 320 },
                SONG,
            ),
            opened(
                'violin-2',
                'voice',
                'violin-2',
                { x: 1508, y: 48, width: 300, height: 320 },
                SONG,
            ),
            opened('ground', 'signal', 'ground', { x: 560, y: 384, width: 300, height: 260 }, SONG),
            opened('arp', 'signal', 'arp', { x: 876, y: 384, width: 300, height: 260 }, SONG),
            opened(
                'line-1',
                'signal',
                'line-1',
                { x: 1192, y: 384, width: 300, height: 260 },
                SONG,
            ),
            opened(
                'line-2',
                'signal',
                'line-2',
                { x: 1508, y: 384, width: 300, height: 260 },
                SONG,
            ),
            opened('beat', 'drums', 'beat', { x: 560, y: 660, width: 440, height: 300 }, SONG),
            opened(
                'bass-level',
                'sound-level',
                'bass-level',
                { x: 24, y: 976, width: 300, height: 360 },
                SONG,
            ),
            opened(
                'harp-level',
                'sound-level',
                'harp-level',
                { x: 340, y: 976, width: 300, height: 360 },
                SONG,
            ),
            opened(
                'beat-level',
                'sound-level',
                'beat-level',
                { x: 656, y: 976, width: 300, height: 360 },
                SONG,
            ),
            opened('sway', 'signal', 'sway', { x: 1016, y: 660, width: 220, height: 300 }, SONG),
            opened(
                'plot',
                'plot',
                'plot',
                { x: 1252, y: 660, width: 556, height: 300 },
                {
                    ...SONG,
                    a: { kind: 'signal', store: 'ground' },
                    b: { kind: 'signal', store: 'arp' },
                    c: { kind: 'signal', store: 'line-1' },
                    d: { kind: 'signal', store: 'line-2' },
                },
                { ...defaultPlot, layout: 'lanes' },
            ),
            opened(
                'plate',
                'particles',
                'plate',
                { x: 972, y: 976, width: 420, height: 620 },
                SONG,
            ),
            opened(
                'mode-m',
                'level-level',
                'mode-m',
                { x: 1408, y: 976, width: 300, height: 340 },
                SONG,
            ),
            opened(
                'mode-n',
                'level-level',
                'mode-n',
                { x: 1408, y: 1316, width: 300, height: 340 },
                SONG,
            ),
        ],
        stores: [
            { ...own('song', 'timeline', 'Canon'), clock: { duration: 12, looping: true } },
            own('plate', 'particles', 'Plate'),
            own('mode-m', 'level-level', 'Mode m'),
            own('mode-n', 'level-level', 'Mode n'),
            own('canon', 'sketch', 'Canon'),
            own('bass', 'voice', 'Bass'),
            own('harp', 'voice', 'Harp'),
            own('violin-1', 'voice', 'Violin I'),
            own('violin-2', 'voice', 'Violin II'),
            own('ground', 'signal', 'Ground'),
            own('arp', 'signal', 'Arpeggio'),
            own('line-1', 'signal', 'Violin I line'),
            own('line-2', 'signal', 'Violin II line'),
            own('sway', 'signal', 'Sway'),
            own('beat', 'drums', 'Beat'),
            own('bass-level', 'sound-level', 'Bass level'),
            own('harp-level', 'sound-level', 'Harp level'),
            own('beat-level', 'sound-level', 'Beat level'),
        ],
        held: {
            ...held,
            sketchLinks: [
                [
                    'canon',
                    {
                        sources: {
                            ...unlinkedSketch.sources,
                            k1: 'bass-level',
                            k2: 'harp-level',
                            k3: 'line-1',
                            k4: 'beat-level',
                        },
                    },
                ],
            ],
            converters: [
                ['bass-level', envelope('bass')],
                ['harp-level', envelope('harp')],
                ['beat-level', envelope('beat')],
                // Apart, never meeting: with m equal to n the plate's figure is zero everywhere.
                ['mode-m', mode('line-1', 1, 4)],
                ['mode-n', mode('line-2', 5, 8)],
            ],
            particles: [
                [
                    'plate',
                    { ...swarm('plate', { m: 'mode-m', n: 'mode-n' }), force: 3, shake: 0.5 },
                ],
            ],
            signals: [
                ['ground', tune(GROUND, 2)],
                [
                    'arp',
                    // The ground replaces offset, so depth must stay 1 for a step of (n + 12) / 24 to sit n semitones above it.
                    {
                        ...defaultSignal,
                        shape: 'steps',
                        rate: 16,
                        offset: 0,
                        depth: 1,
                        steps: [0, 7, 12, 7].map(note => (note + 12) / 24),
                        sources: { ...defaultSignal.sources, offset: 'ground' },
                    },
                ],
                ['line-1', tune(LINE, 1)],
                ['line-2', tune(LINE, 1, { phase: 0.5 })],
                ['sway', { ...defaultSignal, shape: 'sine', rate: 1, offset: 0, depth: 0.6 }],
            ],
            voices: [
                [
                    'bass',
                    voice({
                        instrument: 'bass',
                        root: 50,
                        volume: 0.7,
                        sources: sources({ pitch: 'ground' }),
                    }),
                ],
                [
                    'harp',
                    voice({
                        instrument: 'harp',
                        root: 62,
                        volume: 0.45,
                        sources: sources({ pitch: 'arp', pan: 'sway' }),
                    }),
                ],
                [
                    'violin-1',
                    voice({
                        instrument: 'flute',
                        root: 74,
                        volume: 0.5,
                        sources: sources({ pitch: 'line-1' }),
                    }),
                ],
                [
                    'violin-2',
                    voice({
                        instrument: 'pad',
                        root: 62,
                        volume: 0.4,
                        sources: sources({ pitch: 'line-2' }),
                    }),
                ],
            ],
            drums: [
                [
                    'beat',
                    {
                        ...defaultDrums,
                        repeat: 4,
                        volume: 0.5,
                        pattern: {
                            ...PRESETS.backbeat,
                            open: hits('..............x.'),
                        },
                    },
                ],
            ],
        },
        formulas: [],
        links: [],
    },
    {
        id: 'starter-pedalboard',
        name: 'Pedalboard',
        kind: 'create',
        medium: 'picture',
        summary:
            'A sketch run through pedals like a guitar through effects: a kaleidoscope a signal turns, a colour map, and an output to export. Rewire any stage in state mode.',
        size: { width: 1464, height: 856 },
        windows: [
            opened('loop', 'timeline', 'loop', { x: 24, y: 48, width: 360, height: 120 }),
            opened('source', 'sketch', 'source', { x: 24, y: 168, width: 360, height: 452 }, LOOP, {
                ...defaultSketch,
                formula: 'ripple',
                theme: 'dusk',
                panel: { ...defaultPanel, dimension: 48 },
            }),
            opened('fold', 'kaleido', 'fold', { x: 384, y: 168, width: 300, height: 452 }, LOOP),
            opened('tint', 'colourmap', 'tint', { x: 684, y: 168, width: 300, height: 452 }, LOOP),
            opened(
                'out',
                'output',
                'output',
                { x: 984, y: 168, width: 480, height: 620 },
                { ...LOOP, in: { kind: 'colourmap', store: 'tint' } },
            ),
            opened('spin', 'signal', 'spin', { x: 24, y: 620, width: 360, height: 236 }, LOOP),
        ],
        stores: [
            { ...own('loop', 'timeline', 'Pedalboard'), clock: { duration: 8, looping: true } },
            own('source', 'sketch', 'Source'),
            own('fold', 'kaleido', 'Fold'),
            own('tint', 'colourmap', 'Tint'),
            own('spin', 'signal', 'Spin'),
        ],
        held: {
            ...held,
            signals: [
                ['spin', { ...defaultSignal, shape: 'saw', rate: 1, offset: 0.5, depth: 0.5 }],
            ],
            pedals: [
                [
                    'fold',
                    {
                        ...defaultPedal('kaleido'),
                        values: { ...defaultPedal('kaleido').values, segments: 8 },
                        sources: {
                            ...defaultPedal('kaleido').sources,
                            in: 'source',
                            rotate: 'spin',
                        },
                    },
                ],
                [
                    'tint',
                    {
                        ...defaultPedal('colourmap'),
                        choice: 'ember',
                        sources: { ...defaultPedal('colourmap').sources, in: 'fold' },
                    },
                ],
            ],
        },
        formulas: [],
        links: [
            { a: 'loop', b: 'source' },
            { a: 'source', b: 'fold' },
            { a: 'fold', b: 'tint' },
            { a: 'tint', b: 'out' },
            { a: 'source', b: 'spin' },
        ],
    },
    {
        id: 'starter-still-life',
        name: 'Still life',
        kind: 'create',
        medium: 'picture',
        summary:
            'A path-traced scene: a glass ball, a metal ring and a glowing orb a signal carries round them on k1, written as code beside the objects. Press play to see it noisy and moving; pause, and it refines.',
        size: { width: 1448, height: 752 },
        windows: [
            opened('studio', 'timeline', 'studio', { x: 24, y: 48, width: 360, height: 120 }),
            opened('round', 'signal', 'round', { x: 24, y: 168, width: 360, height: 236 }, STUDIO),
            opened('still', 'scene', 'still', { x: 384, y: 48, width: 560, height: 680 }, STUDIO),
            opened(
                'print',
                'output',
                'output',
                { x: 944, y: 48, width: 480, height: 620 },
                { ...STUDIO, in: { kind: 'scene', store: 'still' } },
            ),
        ],
        stores: [
            { ...own('studio', 'timeline', 'Still life'), clock: { duration: 8, looping: true } },
            own('round', 'signal', 'Round'),
            own('still', 'scene', 'Still life'),
        ],
        held: {
            ...held,
            signals: [
                ['round', { ...defaultSignal, shape: 'saw', rate: 1, offset: 0.5, depth: 0.5 }],
            ],
            scenes: [
                [
                    'still',
                    {
                        ...defaultScene,
                        objects: [
                            ...defaultScene.objects.filter(({ id }) => id !== 'lamp'),
                            sceneObject('orb', 'code', 'light', { y: 0.6 }),
                        ],
                        code: ORB,
                        light: 1.2,
                        sources: { ...defaultScene.sources, k1: 'round' },
                    },
                ],
            ],
        },
        formulas: [],
        links: [
            { a: 'studio', b: 'round' },
            { a: 'studio', b: 'still' },
            { a: 'still', b: 'print' },
        ],
    },
    {
        id: 'starter-particles',
        name: 'Particles',
        kind: 'create',
        medium: 'motion',
        summary:
            'Three swarms, each path worked out from its birth every frame, so they scrub and loop exactly: smoke rising through swirling noise, sand settling downhill on a sketch, and sparks thrown at every kick of a drum machine.',
        size: { width: 1672, height: 1012 },
        windows: [
            opened('drift', 'timeline', 'drift', { x: 24, y: 48, width: 360, height: 120 }),
            opened(
                'ground',
                'sketch',
                'ground',
                { x: 24, y: 168, width: 360, height: 452 },
                DRIFT,
                {
                    ...defaultSketch,
                    formula: 'ripple',
                    theme: 'paper',
                    panel: { ...defaultPanel, dimension: 48 },
                },
            ),
            opened(
                'smoke',
                'particles',
                'smoke',
                { x: 384, y: 48, width: 420, height: 620 },
                DRIFT,
            ),
            opened('sand', 'particles', 'sand', { x: 804, y: 48, width: 420, height: 620 }, DRIFT),
            opened(
                'sparks',
                'particles',
                'sparks',
                { x: 1224, y: 48, width: 420, height: 620 },
                DRIFT,
            ),
            opened('kit', 'drums', 'kit', { x: 804, y: 688, width: 440, height: 300 }, DRIFT),
            opened(
                'hits',
                'sound-bit',
                'hits',
                { x: 1264, y: 688, width: 320, height: 324 },
                DRIFT,
            ),
        ],
        stores: [
            { ...own('drift', 'timeline', 'Particles'), clock: { duration: 8, looping: true } },
            own('ground', 'sketch', 'Ground'),
            own('smoke', 'particles', 'Smoke'),
            own('sand', 'particles', 'Sand'),
            own('sparks', 'particles', 'Sparks'),
            own('kit', 'drums', 'Kit'),
            own('hits', 'sound-bit', 'Hits'),
        ],
        held: {
            ...held,
            particles: [
                ['smoke', swarm('smoke', {})],
                ['sand', swarm('sand', { in: 'ground' })],
                ['sparks', swarm('sparks', { burst: 'hits' })],
            ],
            drums: [
                ['kit', { ...defaultDrums, volume: 0.6, pattern: PRESETS['four on the floor'] }],
            ],
            converters: [
                [
                    'hits',
                    {
                        ...CONVERTER_DEFAULTS['sound-bit'],
                        choice: 'hit',
                        sources: { in: 'kit', time: null },
                    },
                ],
            ],
        },
        formulas: [],
        links: [],
    },
    {
        id: 'starter-murmuration',
        name: 'Murmuration',
        kind: 'create',
        medium: 'motion',
        summary:
            'Four thousand birds that steer by each other, drawn towards the bright parts of a drifting noise, gathering and scattering as a slow sine swells their cohesion. One simulation replayed exactly, so it scrubs, and its loop dissolves into its own start.',
        size: { width: 1448, height: 752 },
        windows: [
            opened('murmur', 'timeline', 'murmur', { x: 24, y: 48, width: 360, height: 120 }),
            opened(
                'gather',
                'signal',
                'gather',
                { x: 24, y: 168, width: 360, height: 236 },
                MURMUR,
            ),
            opened('birds', 'flock', 'birds', { x: 384, y: 48, width: 560, height: 680 }, MURMUR),
            opened(
                'out',
                'output',
                'output',
                { x: 944, y: 48, width: 480, height: 620 },
                { ...MURMUR, in: { kind: 'flock', store: 'birds' } },
            ),
        ],
        stores: [
            { ...own('murmur', 'timeline', 'Murmuration'), clock: { duration: 12, looping: true } },
            own('gather', 'signal', 'Gather'),
            own('sky', 'noise', 'Sky'),
            own('birds', 'flock', 'Birds'),
        ],
        held: {
            ...held,
            signals: [
                ['gather', { ...defaultSignal, shape: 'sine', rate: 1, offset: 1, depth: 0.8 }],
            ],
            pedals: [
                [
                    'sky',
                    pedal(
                        'noise',
                        { scale: 1.5, octaves: 3, warp: 0.3, speed: 1, seed: 3 },
                        {},
                        'perlin',
                    ),
                ],
            ],
            flocks: [
                [
                    'birds',
                    {
                        ...defaultFlock,
                        count: 4096,
                        pull: 1.2,
                        warm: 0.5,
                        sources: { ...defaultFlock.sources, in: 'sky', cohesion: 'gather' },
                    },
                ],
            ],
        },
        formulas: [],
        links: [
            { a: 'murmur', b: 'gather' },
            { a: 'murmur', b: 'birds' },
            { a: 'birds', b: 'out' },
        ],
    },
    {
        id: 'starter-light-show',
        name: 'Light show',
        kind: 'create',
        medium: 'picture',
        summary:
            'Two sketches through six pedals into one picture: a turning knot folded by a kaleidoscope and echoed by feedback, a vortex softened in time with a kick drum, screened together, colour graded and strobed by a gate. Four signals and a plot show what moves what. Press play.',
        size: { width: 2168, height: 1244 },
        windows: [
            opened('show', 'timeline', 'show', { x: 24, y: 48, width: 360, height: 120 }),
            opened('spin', 'signal', 'spin', { x: 400, y: 48, width: 280, height: 236 }, SHOW),
            opened('drift', 'signal', 'drift', { x: 696, y: 48, width: 280, height: 236 }, SHOW),
            opened('swell', 'signal', 'swell', { x: 992, y: 48, width: 280, height: 236 }, SHOW),
            opened('cycle', 'signal', 'cycle', { x: 1288, y: 48, width: 280, height: 236 }, SHOW),
            opened(
                'plot',
                'plot',
                'plot',
                { x: 1584, y: 48, width: 560, height: 236 },
                {
                    ...SHOW,
                    a: { kind: 'signal', store: 'spin' },
                    b: { kind: 'signal', store: 'drift' },
                    c: { kind: 'signal', store: 'swell' },
                    d: { kind: 'signal', store: 'cycle' },
                },
                { ...defaultPlot, layout: 'lanes' },
            ),
            opened('knot', 'sketch', 'knot', { x: 24, y: 300, width: 360, height: 452 }, SHOW, {
                ...defaultSketch,
                formula: 'trefoil',
                theme: 'ice',
                panel: { ...defaultPanel, mode: 'lines', dimension: 64 },
            }),
            opened('fold', 'kaleido', 'fold', { x: 400, y: 300, width: 300, height: 452 }, SHOW),
            opened('echo', 'feedback', 'echo', { x: 716, y: 300, width: 300, height: 452 }, SHOW),
            opened('blend', 'mix', 'blend', { x: 1032, y: 300, width: 300, height: 452 }, SHOW),
            opened(
                'grade',
                'colourmap',
                'grade',
                { x: 1348, y: 300, width: 300, height: 452 },
                SHOW,
            ),
            opened(
                'out',
                'output',
                'output',
                { x: 1664, y: 300, width: 480, height: 620 },
                { ...SHOW, in: { kind: 'colourmap', store: 'grade' } },
            ),
            opened('swirl', 'sketch', 'swirl', { x: 24, y: 768, width: 360, height: 452 }, SHOW, {
                ...defaultSketch,
                formula: 'vortex',
                theme: 'dusk',
                panel: { ...defaultPanel, dimension: 72, trails: 0.4 },
            }),
            opened('haze', 'blur', 'haze', { x: 400, y: 768, width: 300, height: 452 }, SHOW),
            opened('pulse', 'drums', 'pulse', { x: 716, y: 768, width: 440, height: 300 }, SHOW),
            opened('strobe', 'pattern', 'strobe', { x: 1172, y: 768, ...GATES.pattern.size }, SHOW),
            opened(
                'kick',
                'sound-level',
                'kick',
                { x: 1172, y: 848, width: 320, height: 360 },
                SHOW,
            ),
        ],
        stores: [
            {
                ...own('show', 'timeline', 'Light show'),
                clock: { duration: 16, looping: true, ticks: 16 },
            },
            own('spin', 'signal', 'Spin'),
            own('drift', 'signal', 'Drift'),
            own('swell', 'signal', 'Swell'),
            own('cycle', 'signal', 'Cycle'),
            own('knot', 'sketch', 'Knot'),
            own('swirl', 'sketch', 'Swirl'),
            own('fold', 'kaleido', 'Fold'),
            own('echo', 'feedback', 'Echo'),
            own('haze', 'blur', 'Haze'),
            own('blend', 'mix', 'Blend'),
            own('grade', 'colourmap', 'Grade'),
            own('pulse', 'drums', 'Pulse'),
            own('strobe', 'pattern', 'Strobe'),
            own('kick', 'sound-level', 'Kick'),
        ],
        held: {
            ...held,
            signals: [
                ['spin', { ...defaultSignal, shape: 'saw', rate: 1, offset: 0.5, depth: 0.5 }],
                ['drift', { ...defaultSignal, shape: 'sine', rate: 2, offset: 0, depth: 0.02 }],
                ['swell', { ...defaultSignal, shape: 'sine', rate: 1, offset: 0.6, depth: 0.35 }],
                ['cycle', { ...defaultSignal, shape: 'saw', rate: 1, offset: 0, depth: 1 }],
            ],
            sketchLinks: [
                ['knot', { sources: { ...unlinkedSketch.sources, turn: 'spin' } }],
                ['swirl', { sources: { ...unlinkedSketch.sources, k1: 'swell', k4: 'cycle' } }],
            ],
            drums: [
                ['pulse', { ...defaultDrums, volume: 0.6, pattern: PRESETS['four on the floor'] }],
            ],
            gates: [['strobe', gate('pattern', {}, { steps: bits('1111111111110101') })]],
            converters: [['kick', envelope('pulse')]],
            pedals: [
                ['fold', pedal('kaleido', { segments: 8 }, { in: 'knot', rotate: 'spin' })],
                [
                    'echo',
                    pedal('feedback', { decay: 0.9, zoom: 1.025 }, { in: 'fold', rotate: 'drift' }),
                ],
                ['haze', pedal('blur', {}, { in: 'swirl', radius: 'kick' })],
                ['blend', pedal('mix', {}, { a: 'echo', b: 'haze', amount: 'swell' }, 'screen')],
                [
                    'grade',
                    pedal(
                        'colourmap',
                        {},
                        { in: 'blend', offset: 'cycle', amount: 'strobe' },
                        'ember',
                    ),
                ],
            ],
        },
        formulas: [],
        links: [],
    },
    {
        id: 'starter-noise-song',
        name: 'Noise song',
        kind: 'create',
        medium: 'sound',
        summary:
            "A Perlin noise plays a song. Its brightness picks the marimba's notes on a pentatonic scale, eight to a bar, each struck at its own strength by an accent pattern, then through a filter a slow sine sweeps and a ping-pong echo three ticks late; how fast the noise is changing picks the bass, one note a beat; the drums keep time. The noise loops seamlessly, so the song does too. Press play, then Listen on the two voices and the drums.",
        size: { width: 1816, height: 1388 },
        windows: [
            opened('tune', 'timeline', 'tune', { x: 24, y: 48, width: 360, height: 120 }),
            opened(
                'scope',
                'plot',
                'scope',
                { x: 400, y: 48, width: 616, height: 236 },
                {
                    ...TUNE,
                    a: { kind: 'picture-level', store: 'melody' },
                    b: { kind: 'picture-level', store: 'bassline' },
                },
                { ...defaultPlot, layout: 'lanes' },
            ),
            opened('field', 'noise', 'field', { x: 24, y: 184, width: 360, height: 452 }, TUNE),
            opened('tint', 'colourmap', 'tint', { x: 24, y: 636, width: 360, height: 452 }, TUNE),
            opened(
                'melody',
                'picture-level',
                'melody',
                { x: 400, y: 300, width: 300, height: 340 },
                TUNE,
            ),
            opened(
                'bassline',
                'picture-level',
                'bassline',
                { x: 716, y: 300, width: 300, height: 340 },
                TUNE,
            ),
            opened(
                'accents',
                'signal',
                'accents',
                { x: 1032, y: 300, width: 300, height: 260 },
                TUNE,
            ),
            opened(
                'downbeats',
                'pattern',
                'downbeats',
                { x: 1032, y: 576, ...GATES.pattern.size },
                TUNE,
            ),
            opened('lead', 'voice', 'lead', { x: 400, y: 656, width: 400, height: 360 }, TUNE),
            opened('bass', 'voice', 'bass', { x: 816, y: 656, width: 400, height: 360 }, TUNE),
            opened('kit', 'drums', 'kit', { x: 1232, y: 656, width: 560, height: 400 }, TUNE),
            opened('sweep', 'signal', 'sweep', { x: 400, y: 1032, width: 300, height: 260 }, TUNE),
            opened('tone', 'filter', 'tone', { x: 716, y: 1032, width: 300, height: 340 }, TUNE),
            opened('space', 'echo', 'space', { x: 1032, y: 1032, width: 300, height: 340 }, TUNE),
        ],
        stores: [
            {
                ...own('tune', 'timeline', 'Noise song'),
                clock: { duration: 8, looping: true, ticks: 32 },
            },
            own('field', 'noise', 'Field'),
            own('tint', 'colourmap', 'Tint'),
            own('melody', 'picture-level', 'Melody'),
            own('bassline', 'picture-level', 'Bass line'),
            own('accents', 'signal', 'Accents'),
            own('downbeats', 'pattern', 'Downbeats'),
            own('lead', 'voice', 'Marimba'),
            own('bass', 'voice', 'Bass'),
            own('kit', 'drums', 'Kit'),
            own('sweep', 'signal', 'Sweep'),
            own('tone', 'filter', 'Tone'),
            own('space', 'echo', 'Space'),
        ],
        held: {
            ...held,
            pedals: [
                [
                    'field',
                    pedal(
                        'noise',
                        { scale: 1.2, octaves: 3, warp: 0.4, speed: 1, seed: 7 },
                        {},
                        'perlin',
                    ),
                ],
                ['tint', pedal('colourmap', {}, { in: 'field' }, 'ember')],
                [
                    'tone',
                    pedal(
                        'filter',
                        { resonance: 0.45, mix: 1 },
                        { in: 'lead', cutoff: 'sweep' },
                        'lowpass',
                    ),
                ],
                [
                    'space',
                    pedal(
                        'echo',
                        { ticks: 3, feedback: 0.45, tone: 0.5, mix: 0.35 },
                        { in: 'tone' },
                        'ping-pong',
                    ),
                ],
            ],
            signals: [
                ['sweep', { ...defaultSignal, shape: 'sine', rate: 1, offset: 0.62, depth: 0.22 }],
                [
                    'accents',
                    {
                        ...defaultSignal,
                        shape: 'steps',
                        rate: 4,
                        offset: 0.5,
                        depth: 0.5,
                        steps: ACCENTS,
                    },
                ],
            ],
            converters: [
                [
                    'melody',
                    reading('field', 'brightness', { low: 0, high: 1.5, fit: true, grid: 32 }),
                ],
                [
                    'bassline',
                    reading('field', 'motion', {
                        low: 0,
                        high: 0.75,
                        fit: true,
                        smooth: 0.2,
                        grid: 8,
                    }),
                ],
            ],
            gates: [['downbeats', gate('pattern', {}, { steps: bits(DOWNBEATS) })]],
            voices: [
                [
                    'lead',
                    voice({
                        instrument: 'marimba',
                        scale: 'pentatonic',
                        root: 60,
                        volume: 0.55,
                        sources: sources({ pitch: 'melody', volume: 'accents' }),
                    }),
                ],
                [
                    'bass',
                    voice({
                        instrument: 'bass',
                        scale: 'pentatonic',
                        root: 36,
                        volume: 0.7,
                        sources: sources({ pitch: 'bassline', volume: 'downbeats' }),
                    }),
                ],
            ],
            drums: [
                ['kit', { ...defaultDrums, repeat: 4, volume: 0.5, pattern: PRESETS.backbeat }],
            ],
        },
        formulas: [],
        links: [],
    },
    {
        id: 'starter-light-band',
        name: 'Light band',
        kind: 'create',
        medium: 'sound',
        summary:
            'A picture plays a band. Am, F, C and G turn under a bass and a pad; a marimba plucks a syncopated rhythm and the brightness of the sketch picks each note; the more the picture moves, the louder the pad, the wider the marimba swings, and only while it really moves does the drum kit come in. Press play, then Listen on the three voices and the drums.',
        size: { width: 1908, height: 1460 },
        windows: [
            opened('band', 'timeline', 'band', { x: 24, y: 48, width: 360, height: 120 }),
            opened('breath', 'signal', 'breath', { x: 400, y: 48, width: 300, height: 236 }, BAND),
            opened('chords', 'signal', 'chords', { x: 716, y: 48, width: 300, height: 236 }, BAND),
            opened(
                'shimmer',
                'signal',
                'shimmer',
                { x: 1032, y: 48, width: 300, height: 236 },
                BAND,
            ),
            opened(
                'scope',
                'plot',
                'scope',
                { x: 1348, y: 48, width: 536, height: 236 },
                {
                    ...BAND,
                    a: { kind: 'picture-level', store: 'glow' },
                    b: { kind: 'picture-level', store: 'stir' },
                    c: { kind: 'level-bit', store: 'busy' },
                    d: { kind: 'signal', store: 'chords' },
                },
                { ...defaultPlot, layout: 'lanes' },
            ),
            opened('lights', 'sketch', 'lights', { x: 24, y: 300, width: 360, height: 452 }, BAND, {
                ...defaultSketch,
                formula: 'ripple',
                theme: 'ember',
                panel: { ...defaultPanel, mode: 'surface', dimension: 72 },
            }),
            opened(
                'glow',
                'picture-level',
                'glow',
                { x: 400, y: 300, width: 300, height: 340 },
                BAND,
            ),
            opened(
                'stir',
                'picture-level',
                'stir',
                { x: 716, y: 300, width: 300, height: 340 },
                BAND,
            ),
            opened('busy', 'level-bit', 'busy', { x: 1032, y: 300, width: 300, height: 340 }, BAND),
            opened('rhythm', 'pattern', 'rhythm', { x: 1348, y: 300, ...GATES.pattern.size }, BAND),
            opened('groove', 'pattern', 'groove', { x: 1348, y: 380, ...GATES.pattern.size }, BAND),
            opened('lead', 'voice', 'lead', { x: 400, y: 656, width: 400, height: 360 }, BAND),
            opened('bass', 'voice', 'bass', { x: 816, y: 656, width: 400, height: 360 }, BAND),
            opened('pad', 'voice', 'pad', { x: 1232, y: 656, width: 400, height: 360 }, BAND),
            opened('kit', 'drums', 'kit', { x: 400, y: 1032, width: 560, height: 400 }, BAND),
        ],
        stores: [
            {
                ...own('band', 'timeline', 'Light band'),
                clock: { duration: 8, looping: true, ticks: 32 },
            },
            own('breath', 'signal', 'Breath'),
            own('chords', 'signal', 'Chords'),
            own('shimmer', 'signal', 'Shimmer'),
            own('lights', 'sketch', 'Lights'),
            own('glow', 'picture-level', 'Glow'),
            own('stir', 'picture-level', 'Stir'),
            own('busy', 'level-bit', 'Busy'),
            own('rhythm', 'pattern', 'Rhythm'),
            own('groove', 'pattern', 'Groove'),
            own('lead', 'voice', 'Marimba'),
            own('bass', 'voice', 'Bass'),
            own('pad', 'voice', 'Pad'),
            own('kit', 'drums', 'Kit'),
        ],
        held: {
            ...held,
            signals: [
                ['breath', { ...defaultSignal, shape: 'sine', rate: 1, offset: 7, depth: 5 }],
                ['chords', tune(CHORDS, 1)],
                [
                    'shimmer',
                    {
                        ...defaultSignal,
                        shape: 'sine',
                        rate: 4,
                        offset: 0,
                        depth: 0.2,
                        sources: { ...defaultSignal.sources, depth: 'stir' },
                    },
                ],
            ],
            sketchLinks: [
                ['lights', { sources: { ...unlinkedSketch.sources, distance: 'breath' } }],
            ],
            converters: [
                ['glow', reading('lights', 'brightness', { low: -2, high: 10, grid: 32 })],
                ['stir', reading('lights', 'motion', { low: 0, high: 15, smooth: 0.3 })],
                [
                    'busy',
                    {
                        ...CONVERTER_DEFAULTS['level-bit'],
                        choice: 'above',
                        bits: { ...PLAIN_BITS, threshold: 0.35, band: 0.1, hold: 0.25 },
                        sources: { in: 'stir', time: null },
                    },
                ],
            ],
            gates: [
                ['rhythm', gate('pattern', {}, { steps: bits(RHYTHM) })],
                ['groove', gate('pattern', {}, { steps: bits(GROOVE) })],
            ],
            voices: [
                [
                    'lead',
                    voice({
                        instrument: 'marimba',
                        scale: 'pentatonic',
                        root: 60,
                        volume: 0.55,
                        sources: sources({ pitch: 'glow', volume: 'rhythm', pan: 'shimmer' }),
                    }),
                ],
                [
                    'bass',
                    voice({
                        instrument: 'bass',
                        root: 36,
                        volume: 0.7,
                        sources: sources({ pitch: 'chords', volume: 'groove' }),
                    }),
                ],
                [
                    'pad',
                    voice({
                        instrument: 'pad',
                        root: 60,
                        volume: 0.4,
                        sources: sources({ pitch: 'chords', volume: 'stir' }),
                    }),
                ],
            ],
            drums: [
                [
                    'kit',
                    {
                        ...defaultDrums,
                        repeat: 4,
                        volume: 0.5,
                        pattern: PRESETS.backbeat,
                        sources: { ...defaultDrums.sources, volume: 'busy' },
                    },
                ],
            ],
        },
        formulas: [],
        links: [],
    },
    {
        id: 'starter-logic',
        name: 'Logic primer',
        kind: 'learn',
        medium: null,
        summary:
            'Two patterns into a half adder built from NAND gates and boxed into a component, and a one-gate counter that flips every tick through a delay. Open the component to see its gates.',
        size: { width: 720, height: 520 },
        windows: [
            opened('tick', 'timeline', 'tick', { x: 24, y: 48, width: 360, height: 120 }),
            opened('a', 'pattern', 'a', { x: 24, y: 184, ...GATES.pattern.size }, TICK),
            opened('b', 'pattern', 'b', { x: 24, y: 280, ...GATES.pattern.size }, TICK),
            opened('adder', 'box', 'adder', { x: 256, y: 184, width: 240, height: 224 }, TICK),
            opened('lsum', 'lamp', 'lsum', { x: 512, y: 184, ...GATES.lamp.size }, TICK),
            opened('lcarry', 'lamp', 'lcarry', { x: 512, y: 280, ...GATES.lamp.size }, TICK),
            opened('q', 'delay', 'q', { x: 24, y: 440, ...GATES.delay.size }, TICK),
            opened('nq', 'nand', 'nq', { x: 224, y: 440, ...GATES.nand.size }, TICK),
        ],
        stores: [
            {
                ...own('tick', 'timeline', 'Logic'),
                clock: { duration: 4, looping: true, ticks: 8 },
            },
            own('a', 'pattern', 'a'),
            own('b', 'pattern', 'b'),
            own('adder', 'box', 'half adder'),
            own('pa', 'pin-in', 'half adder.a'),
            own('pb', 'pin-in', 'half adder.b'),
            own('n1', 'nand', 'a nand b'),
            own('n2', 'nand', 'n2'),
            own('n3', 'nand', 'n3'),
            own('n4', 'nand', 'a xor b'),
            own('n5', 'nand', 'a and b'),
            own('sum', 'pin-out', 'half adder.sum'),
            own('carry', 'pin-out', 'half adder.carry'),
            own('lsum', 'lamp', 'sum'),
            own('lcarry', 'lamp', 'carry'),
            own('q', 'delay', 'count'),
            own('nq', 'nand', 'not count'),
        ],
        held: {
            ...held,
            gates: [
                ['a', gate('pattern', {}, { steps: A })],
                ['b', gate('pattern', {}, { steps: B })],
                ['pa', gate('pin-in', { in: 'a' }, { name: 'a' })],
                ['pb', gate('pin-in', { in: 'b' }, { name: 'b' })],
                ['n1', gate('nand', { a: 'pa', b: 'pb' })],
                ['n2', gate('nand', { a: 'pa', b: 'n1' })],
                ['n3', gate('nand', { a: 'pb', b: 'n1' })],
                ['n4', gate('nand', { a: 'n2', b: 'n3' })],
                ['n5', gate('nand', { a: 'n1', b: 'n1' })],
                ['sum', gate('pin-out', { in: 'n4' }, { name: 'sum' })],
                ['carry', gate('pin-out', { in: 'n5' }, { name: 'carry' })],
                ['lsum', gate('lamp', { in: 'sum' })],
                ['lcarry', gate('lamp', { in: 'carry' })],
                ['q', gate('delay', { in: 'nq' })],
                ['nq', gate('nand', { a: 'q', b: 'q' })],
            ],
            boxes: [['adder', ADDER]],
        },
        formulas: [],
        links: [],
    },
];

const ofKind = (kind: Starter['kind'], medium: Starter['medium']) =>
    BUILT.filter(starter => starter.kind === kind && starter.medium === medium);

const pin = (store: string, part: string) => ({ store, part });

const STAGES: ReadonlyMap<string, { readonly pins: readonly Pin[]; readonly feed?: Bindings }> =
    new Map([
        [
            'starter-canon',
            {
                pins: [pin('harp', 'instrument'), pin('violin-1', 'volume'), pin('beat', 'swing')],
                feed: {
                    playback: { kind: 'playback', store: 'song' },
                    in: { kind: 'sketch', store: 'canon' },
                },
            },
        ],
        [
            'starter-noise-song',
            {
                pins: [pin('lead', 'instrument'), pin('kit', 'swing'), pin('tint', 'knob.offset')],
                feed: {
                    playback: { kind: 'playback', store: 'tune' },
                    in: { kind: 'colourmap', store: 'tint' },
                },
            },
        ],
        [
            'starter-light-band',
            {
                pins: [pin('lead', 'instrument'), pin('pad', 'volume'), pin('kit', 'swing')],
                feed: {
                    playback: { kind: 'playback', store: 'band' },
                    in: { kind: 'sketch', store: 'lights' },
                },
            },
        ],
        ['starter-tracker', { pins: [pin('glow', 'knob.k2'), pin('screen', 'knob.k2')] }],
        [
            'starter-life',
            {
                pins: [
                    pin('cells', 'feed'),
                    pin('cells', 'starve'),
                    pin('cells', 'glow'),
                    pin('glow', 'knob.k2'),
                ],
            },
        ],
        [
            'starter-reaction',
            { pins: [pin('coral', 'k2'), pin('tint', 'knob.amount'), pin('tint', 'knob.offset')] },
        ],
        [
            'starter-pen-plotter',
            {
                pins: [pin('relief', 'k1'), pin('relief', 'theme')],
                feed: {
                    playback: { kind: 'playback', store: 'ink' },
                    in: { kind: 'sketch', store: 'relief' },
                },
            },
        ],
        [
            'starter-neon-tunnel',
            {
                pins: [
                    pin('tunnel', 'knob.k1'),
                    pin('tunnel', 'knob.k3'),
                    pin('prism', 'knob.k1'),
                    pin('screen', 'knob.k2'),
                ],
            },
        ],
        [
            'starter-phosphor',
            { pins: [pin('glitch', 'knob.k2'), pin('glow', 'knob.k3'), pin('tube', 'knob.k2')] },
        ],
        [
            'starter-intro',
            {
                pins: [
                    pin('tunnel', 'knob.k1'),
                    pin('scroll', 'knob.k2'),
                    pin('screen', 'knob.k2'),
                ],
            },
        ],
        [
            'starter-pedalboard',
            {
                pins: [
                    pin('fold', 'knob.segments'),
                    pin('fold', 'knob.x'),
                    pin('tint', 'knob.offset'),
                ],
            },
        ],
        [
            'starter-still-life',
            { pins: [pin('still', 'set.sun'), pin('still', 'set.height'), pin('still', 'theme')] },
        ],
        [
            'starter-light-show',
            {
                pins: [
                    pin('fold', 'knob.segments'),
                    pin('echo', 'knob.decay'),
                    pin('echo', 'knob.zoom'),
                ],
            },
        ],
        [
            'starter-particles',
            {
                pins: [pin('sparks', 'spray'), pin('sparks', 'streak'), pin('sparks', 'opacity')],
                feed: {
                    playback: { kind: 'playback', store: 'drift' },
                    in: { kind: 'particles', store: 'sparks' },
                },
            },
        ],
        [
            'starter-murmuration',
            {
                pins: [
                    pin('birds', 'separation'),
                    pin('birds', 'alignment'),
                    pin('birds', 'speed'),
                ],
            },
        ],
        [
            'starter-slime-mould',
            { pins: [pin('slime', 'angle'), pin('slime', 'reach'), pin('slime', 'exposure')] },
        ],
    ]);

const onStage = (starter: Starter): Starter => {
    const stage = STAGES.get(starter.id);

    return stage === undefined ? starter : staged(starter, stage.pins, stage.feed);
};

export const STARTERS: readonly Starter[] = [
    ...ofKind('daily', null),
    ...PATCHES.daily,
    ...PATCHES.sound,
    ...ofKind('create', 'sound'),
    ...PATCHES.picture,
    ...ofKind('create', 'picture'),
    ...ofKind('create', 'motion'),
    ...PATCHES.motion,
    ...RECIPES,
    ...ofKind('learn', null),
].map(onStage);

export const blueprintIn = (blueprints: Blueprints, id: string): Blueprint | undefined =>
    STARTERS.find(starter => starter.id === id) ??
    blueprints.items.find(blueprint => blueprint.id === id);
