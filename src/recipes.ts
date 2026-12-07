import { defaultSignal } from './shared/signal.ts';
import { emptyScript } from './model/script.ts';
import { defaultDrums, PRESETS } from './model/drums.ts';
import { defaultPanel } from './model/sketch/params.ts';
import { unlinkedSketch } from './model/sketch/links.ts';
import { GATES } from './gates.ts';
import { CONVERTER_DEFAULTS, UNSHAPED } from './converters.ts';
import { defaultPicture } from './shared/picture.ts';
import { defaultSketch } from './settings.ts';
import {
    bits,
    gate,
    held,
    opened,
    own,
    pedal,
    playing,
    reading,
    sources,
    tune,
    voice,
} from './starter-kit.ts';
import type { Starter } from './starters.ts';

const LOOP = playing('loop');

const loop = (name: string, duration = 8, ticks = 16) => ({
    ...own('loop', 'timeline', name),
    clock: { duration, looping: true, ticks },
});

const linked = (rest: Partial<(typeof unlinkedSketch)['sources']>) => ({
    sources: { ...unlinkedSketch.sources, ...rest },
});

const learn = { kind: 'learn', medium: null } as const;

const LFO_TOUR = [
    '# A tour: press Run, then Next (or →) to go on. End (or Esc) stops it.',
    'play LFO',
    'go Swirl',
    'spot Swirl',
    'say This vortex breathes: it swells and settles once a loop, and nothing in its formula moves by itself.',
    'next',
    'go Swing',
    'spot Swing',
    'say What moves it is this signal: a slow sine, set at 0.5 with a depth of 0.45, one cycle a loop.',
    'next',
    'go Swirl',
    'spot Swirl.k1',
    "say The sketch's first knob, k1, follows Swing. Its formula reads k1 to size the vortex, so the vortex plays the wave.",
    'next',
    'cd Swing',
    'set depth 0.15',
    'cd ..',
    'spot Swing.depth',
    'say Smaller swings, smaller breaths: depth is now 0.15. ⌘Z takes it back.',
    'next',
    'spot',
    'say Any level can stand where the signal is: a gate, a converter, another signal. That is the whole idea.',
].join('\n');

const RHYTHM = [
    '-- A level the loop is sampled from: 3 hits in every 8 sixteenths,',
    '-- each a strike that decays, louder as the swell on a rises.',
    'function level(t, inputs)',
    '  local step = math.floor(t * 16)',
    '  if (step * 3) % 8 >= 3 then return 0 end',
    '  local into = t * 16 - step',
    '  return math.exp(-into * 5) * (0.35 + 0.65 * inputs.a)',
    'end',
].join('\n');

const TUNE = [
    '// The note each hit plays, in octaves above the root. It moves only on a hit,',
    '// so a fading note is never struck again by its pitch.',
    'const NOTES = [0, 7, 4, 9, 2, 12].map(semitones => semitones / 12);',
    'const hit = step => (step * 3) % 8 < 3;',
    '',
    'function level(t) {',
    '  const step = Math.floor(t * 16);',
    '  const hits = Array.from({ length: step + 1 }, (_, s) => s).filter(hit).length;',
    '  return NOTES[(hits - 1) % NOTES.length];',
    '}',
].join('\n');

export const RECIPES: readonly Starter[] = [
    {
        ...learn,
        id: 'starter-lfo',
        end: { store: 'swirl', programs: ['sketch', 'scene'], params: ['k1'] },
        name: 'LFO on a knob',
        summary:
            'A slow sine plays a sketch knob, so the vortex breathes in and out. Any level can stand where the signal is: try a gate, a converter, another signal.',
        size: { width: 784, height: 820 },
        windows: [
            opened('loop', 'timeline', 'loop', { x: 24, y: 48, width: 360, height: 120 }),
            opened('swing', 'signal', 'swing', { x: 24, y: 184, width: 360, height: 236 }, LOOP),
            opened('swirl', 'sketch', 'swirl', { x: 400, y: 48, width: 360, height: 452 }, LOOP, {
                ...defaultSketch,
                formula: 'vortex',
                theme: 'ice',
            }),
            opened('tour', 'script', 'tour', { x: 24, y: 436, width: 360, height: 360 }, LOOP),
        ],
        stores: [
            loop('LFO'),
            own('swing', 'signal', 'Swing'),
            own('swirl', 'sketch', 'Swirl'),
            own('tour', 'script', 'Tour'),
        ],
        held: {
            ...held,
            signals: [['swing', { ...defaultSignal, offset: 0.5, depth: 0.45 }]],
            scripts: [['tour', { ...emptyScript, text: LFO_TOUR }]],
            sketchLinks: [['swirl', linked({ k1: 'swing' })]],
        },
        formulas: [],
        links: [],
    },
    {
        ...learn,
        id: 'starter-strobe',
        end: { store: 'tint', programs: ['colourmap'], params: ['amount'] },
        name: 'Strobe',
        summary:
            'A pattern gate switches a colour map on and off on the beat: a bit is a level of 0 or 1, so anything that takes a level takes a gate.',
        size: { width: 1100, height: 524 },
        windows: [
            opened('loop', 'timeline', 'loop', { x: 24, y: 48, width: 360, height: 120 }),
            opened('flash', 'pattern', 'flash', { x: 24, y: 184, ...GATES.pattern.size }, LOOP),
            opened('rings', 'sketch', 'rings', { x: 400, y: 48, width: 360, height: 452 }, LOOP, {
                ...defaultSketch,
                formula: 'ripple',
                theme: 'paper',
                panel: { ...defaultPanel, dimension: 64 },
            }),
            opened('tint', 'colourmap', 'tint', { x: 776, y: 48, width: 300, height: 452 }, LOOP),
        ],
        stores: [
            loop('Strobe', 4),
            own('flash', 'pattern', 'Flash'),
            own('rings', 'sketch', 'Rings'),
            own('tint', 'colourmap', 'Tint'),
        ],
        held: {
            ...held,
            gates: [['flash', gate('pattern', {}, { steps: bits('1000100010101000') })]],
            pedals: [['tint', pedal('colourmap', {}, { in: 'rings', amount: 'flash' }, 'ember')]],
        },
        formulas: [],
        links: [],
    },
    {
        ...learn,
        id: 'starter-melody',
        end: { store: 'keys', programs: ['voice'], params: ['pitch'] },
        name: 'Picture to melody',
        summary:
            'How bright a ripple is becomes the note a marimba plays, gridded to sixteen steps so every note lands on the beat.',
        size: { width: 1140, height: 660 },
        windows: [
            opened('loop', 'timeline', 'loop', { x: 24, y: 48, width: 360, height: 120 }),
            opened('water', 'sketch', 'water', { x: 24, y: 184, width: 360, height: 452 }, LOOP, {
                ...defaultSketch,
                formula: 'ripple',
                theme: 'ember',
                panel: { ...defaultPanel, mode: 'surface', dimension: 64 },
            }),
            opened(
                'bright',
                'picture-level',
                'bright',
                { x: 400, y: 48, width: 300, height: 340 },
                LOOP,
            ),
            opened('keys', 'voice', 'keys', { x: 716, y: 48, width: 400, height: 360 }, LOOP),
        ],
        stores: [
            loop('Melody'),
            own('water', 'sketch', 'Water'),
            own('bright', 'picture-level', 'Brightness'),
            own('keys', 'voice', 'Marimba'),
        ],
        held: {
            ...held,
            converters: [
                [
                    'bright',
                    reading('water', 'brightness', { low: 0, high: 1.5, fit: true, grid: 16 }),
                ],
            ],
            voices: [
                [
                    'keys',
                    voice({
                        instrument: 'marimba',
                        scale: 'pentatonic',
                        root: 60,
                        sources: sources({ pitch: 'bright' }),
                    }),
                ],
            ],
        },
        formulas: [],
        links: [],
    },
    {
        ...learn,
        id: 'starter-echo',
        end: { store: 'bell', programs: ['voice', 'drums'], params: [] },
        name: 'Echo send',
        summary:
            'A bell melody through a ping-pong echo timed in the clock’s ticks: an effect is a pedal between a sound and the room.',
        size: { width: 1140, height: 444 },
        windows: [
            opened('loop', 'timeline', 'loop', { x: 24, y: 48, width: 360, height: 120 }),
            opened('notes', 'signal', 'notes', { x: 24, y: 184, width: 360, height: 236 }, LOOP),
            opened('bell', 'voice', 'bell', { x: 400, y: 48, width: 400, height: 360 }, LOOP),
            opened('space', 'echo', 'space', { x: 816, y: 48, width: 300, height: 340 }, LOOP),
        ],
        stores: [
            loop('Echo'),
            own('notes', 'signal', 'Notes'),
            own('bell', 'voice', 'Bell'),
            own('space', 'echo', 'Space'),
        ],
        held: {
            ...held,
            signals: [['notes', tune([0, 4, 7, 12, 7, 9, 4, 2], 1)]],
            voices: [
                [
                    'bell',
                    voice({ instrument: 'bell', root: 72, sources: sources({ pitch: 'notes' }) }),
                ],
            ],
            pedals: [
                [
                    'space',
                    pedal(
                        'echo',
                        { ticks: 3, feedback: 0.5, tone: 0.55, mix: 0.45 },
                        { in: 'bell' },
                        'ping-pong',
                    ),
                ],
            ],
        },
        formulas: [],
        links: [],
    },
    {
        ...learn,
        id: 'starter-day-light',
        end: { store: 'sky', programs: ['sketch'], params: ['colour'] },
        name: 'Day light',
        medium: null,
        summary:
            'A clock that runs on the time of day, and a signal read on it that shifts a sketch’s colours from night to noon and back, whatever its own loop is doing.',
        size: { width: 784, height: 580 },
        windows: [
            opened('day', 'timeline', 'day', { x: 24, y: 48, width: 360, height: 120 }),
            opened(
                'sun',
                'signal',
                'sun',
                { x: 24, y: 184, width: 360, height: 236 },
                playing('day'),
            ),
            opened('sky', 'sketch', 'sky', { x: 400, y: 48, width: 360, height: 452 }, LOOP, {
                ...defaultSketch,
                formula: 'interference',
                theme: 'dusk',
            }),
            opened('loop', 'timeline', 'loop', { x: 24, y: 436, width: 360, height: 120 }),
        ],
        stores: [
            { ...own('day', 'timeline', 'Day'), clock: { duration: 8, looping: true, day: true } },
            loop('Sky loop'),
            own('sun', 'signal', 'Sun'),
            own('sky', 'sketch', 'Sky'),
        ],
        held: {
            ...held,
            signals: [
                [
                    'sun',
                    {
                        ...defaultSignal,
                        phase: 0.75,
                        offset: 0.4,
                        depth: 0.4,
                        sources: { ...defaultSignal.sources, time: 'day' },
                    },
                ],
            ],
            sketchLinks: [['sky', linked({ colour: 'sun' })]],
        },
        formulas: [],
        links: [],
    },
    {
        ...learn,
        id: 'starter-paint-field',
        end: { store: 'hills', programs: ['sketch'], params: ['paint'] },
        name: 'Paint a field',
        summary:
            'Paint on the left, and the relief on the right rises where the ink is: a formula reads a painting through paint(x, y).',
        size: { width: 884, height: 652 },
        windows: [
            opened(
                'ground',
                'paint',
                'ground',
                { x: 24, y: 48, width: 460, height: 580 },
                playing('timeline'),
            ),
            opened(
                'hills',
                'sketch',
                'hills',
                { x: 500, y: 48, width: 360, height: 452 },
                playing('timeline'),
                {
                    ...defaultSketch,
                    formula: 'relief',
                    theme: 'ice',
                    panel: { ...defaultPanel, mode: 'surface', dimension: 64 },
                },
            ),
        ],
        stores: [own('ground', 'paint', 'Ground'), own('hills', 'sketch', 'Hills')],
        held: {
            ...held,
            paintings: [['ground', defaultPicture]],
            sketchLinks: [['hills', linked({ paint: 'ground' })]],
        },
        formulas: [],
        links: [],
    },
    {
        ...learn,
        id: 'starter-sidechain',
        end: { store: 'hum', programs: ['voice', 'drums'], params: ['volume'] },
        name: 'Sidechain',
        medium: null,
        summary:
            'A kick ducks a held synth: an Envelope reads the kick alone, inverted, as the synth’s volume, so it breathes out on every beat.',
        size: { width: 1176, height: 836 },
        windows: [
            opened('loop', 'timeline', 'loop', { x: 24, y: 48, width: 360, height: 120 }),
            opened('kit', 'drums', 'kit', { x: 24, y: 184, width: 560, height: 400 }, LOOP),
            opened('duck', 'sound-level', 'duck', { x: 600, y: 48, width: 300, height: 340 }, LOOP),
            opened('hum', 'voice', 'hum', { x: 600, y: 404, width: 400, height: 360 }, LOOP),
        ],
        stores: [
            loop('Sidechain'),
            own('kit', 'drums', 'Kit'),
            own('duck', 'sound-level', 'Duck'),
            own('hum', 'voice', 'Hum'),
        ],
        held: {
            ...held,
            drums: [
                ['kit', { ...defaultDrums, volume: 0.7, pattern: PRESETS['four on the floor'] }],
            ],
            converters: [
                [
                    'duck',
                    {
                        ...CONVERTER_DEFAULTS['sound-level'],
                        choice: 'kick',
                        shape: { ...UNSHAPED, invert: true, smooth: 0.1 },
                        sources: { in: 'kit', time: null },
                    },
                ],
            ],
            voices: [
                [
                    'hum',
                    voice({
                        shape: 'sawtooth',
                        articulation: 'drone',
                        root: 45,
                        volume: 0.5,
                        sources: sources({ volume: 'duck' }),
                    }),
                ],
            ],
        },
        formulas: [],
        links: [],
    },
    {
        ...learn,
        id: 'starter-code',
        name: 'Code a rhythm',
        summary:
            'A Lua script writes a rhythm and a JavaScript one its tune: a script that defines level(t, inputs) is a level, sampled over the loop, so a marimba plays it and a sketch breathes with it.',
        size: { width: 1240, height: 900 },
        windows: [
            opened('loop', 'timeline', 'loop', { x: 24, y: 48, width: 360, height: 120 }),
            opened('swell', 'signal', 'swell', { x: 24, y: 184, width: 360, height: 236 }, LOOP),
            opened('rhythm', 'script', 'rhythm', { x: 400, y: 48, width: 400, height: 404 }, LOOP),
            opened('tune', 'script', 'tune', { x: 400, y: 468, width: 400, height: 404 }, LOOP),
            opened('keys', 'voice', 'keys', { x: 816, y: 48, width: 400, height: 360 }, LOOP),
            opened('pulse', 'sketch', 'pulse', { x: 816, y: 424, width: 400, height: 452 }, LOOP, {
                ...defaultSketch,
                formula: 'vortex',
                theme: 'ember',
            }),
        ],
        stores: [
            loop('Code', 4),
            own('swell', 'signal', 'Swell'),
            own('rhythm', 'script', 'Rhythm'),
            own('tune', 'script', 'Tune'),
            own('keys', 'voice', 'Marimba'),
            own('pulse', 'sketch', 'Pulse'),
        ],
        held: {
            ...held,
            signals: [['swell', { ...defaultSignal, offset: 0.5, depth: 0.5 }]],
            scripts: [
                [
                    'rhythm',
                    {
                        ...emptyScript,
                        text: RHYTHM,
                        mode: 'lua',
                        sources: { ...emptyScript.sources, a: 'swell' },
                    },
                ],
                ['tune', { ...emptyScript, text: TUNE, mode: 'javascript' }],
            ],
            voices: [
                [
                    'keys',
                    voice({
                        instrument: 'marimba',
                        scale: 'pentatonic',
                        root: 60,
                        sources: sources({ volume: 'rhythm', pitch: 'tune' }),
                    }),
                ],
            ],
            sketchLinks: [['pulse', linked({ k1: 'rhythm' })]],
        },
        formulas: [],
        links: [],
    },
    {
        ...learn,
        id: 'starter-flip-flop',
        name: 'Flip-flop',
        summary:
            'Memory from two NANDs: a reset pulse turns the lamp off and it stays off, a set pulse turns it on and it stays on. The loop runs through a delay, a tick late, which is what lets it hold.',
        size: { width: 720, height: 420 },
        windows: [
            opened('loop', 'timeline', 'loop', { x: 24, y: 48, width: 360, height: 120 }),
            opened('reset', 'pattern', 'reset', { x: 24, y: 184, ...GATES.pattern.size }, LOOP),
            opened('set', 'pattern', 'set', { x: 24, y: 280, ...GATES.pattern.size }, LOOP),
            opened('q', 'nand', 'q', { x: 256, y: 280, ...GATES.nand.size }, LOOP),
            opened('nq', 'nand', 'nq', { x: 256, y: 184, ...GATES.nand.size }, LOOP),
            opened('held', 'delay', 'held', { x: 456, y: 184, ...GATES.delay.size }, LOOP),
            opened('lamp', 'lamp', 'lamp', { x: 456, y: 280, ...GATES.lamp.size }, LOOP),
        ],
        stores: [
            loop('Flip-flop', 4),
            own('reset', 'pattern', 'reset (low)'),
            own('set', 'pattern', 'set (low)'),
            own('q', 'nand', 'q'),
            own('nq', 'nand', 'not q'),
            own('held', 'delay', 'not q, a tick late'),
            own('lamp', 'lamp', 'q'),
        ],
        held: {
            ...held,
            gates: [
                ['reset', gate('pattern', {}, { steps: bits('1111011111111111') })],
                ['set', gate('pattern', {}, { steps: bits('1111111111110111') })],
                ['q', gate('nand', { a: 'set', b: 'held' })],
                ['nq', gate('nand', { a: 'reset', b: 'q' })],
                ['held', gate('delay', { in: 'nq' })],
                ['lamp', gate('lamp', { in: 'q' })],
            ],
        },
        formulas: [],
        links: [],
    },
];
