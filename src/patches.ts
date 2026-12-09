import { defaultTracker } from './model/tracker.ts';
import { defaultSignal } from './shared/signal.ts';
import { defaultTickets, type Ticket, type Tickets } from './shared/tickets.ts';
import { defaultDrums, PRESETS, type Drums } from './model/drums.ts';
import { emptyScript } from './model/script.ts';
import { defaultPanel } from './model/sketch/params.ts';
import { unlinkedSketch } from './model/sketch/links.ts';
import { defaultPen } from './model/pen.ts';
import { defaultMould } from './model/mould.ts';
import { defaultLife } from './model/life.ts';
import { SHADER_EXAMPLES } from './shader-examples.ts';
import { emptyRoll, HARD, reduceRoll, SOFT, type RollNote } from './model/roll.ts';
import { GATES } from './gates.ts';
import { CONVERTER_DEFAULTS } from './converters.ts';
import { defaultSketch } from './settings.ts';
import {
    bits,
    gate,
    hits,
    reading,
    held,
    opened,
    own,
    pedal,
    playing,
    shaping,
    sources,
    tune,
    voice,
} from './starter-kit.ts';
import type { Starter } from './starters.ts';

const ticket = (
    number: number,
    title: string,
    tags: readonly string[],
    rest: Partial<Ticket> = {},
): Ticket => ({
    id: `ticket-${number}`,
    number,
    title,
    description: '',
    priority: 'medium',
    tags,
    parent: null,
    blockedBy: [],
    ...rest,
});

const [open, active, done] = defaultTickets.statuses;

const PROJECT: Tickets = {
    statuses: [
        {
            ...(open ?? { id: 'status-1', title: 'To do', stage: 'open' }),
            tickets: [
                ticket(4, 'Write the launch note', ['writing'], {
                    blockedBy: ['ticket-3'],
                    priority: 'high',
                }),
                ticket(5, 'Record a demo', ['video'], { blockedBy: ['ticket-3'] }),
                ticket(6, 'Pick a name', ['writing'], { parent: 'ticket-4' }),
            ],
        },
        {
            ...(active ?? { id: 'status-2', title: 'In progress', stage: 'active' }),
            tickets: [
                ticket(3, 'Build the first version', ['build'], { priority: 'high' }),
                ticket(7, 'Sketch the icons', ['design'], { parent: 'ticket-3' }),
            ],
        },
        {
            ...(done ?? { id: 'status-3', title: 'Done', stage: 'done' }),
            tickets: [
                ticket(1, 'Agree on the scope', ['planning']),
                ticket(2, 'Gather references', ['design']),
            ],
        },
    ],
    made: 10,
    numbered: 7,
};

const create = (medium: 'sound' | 'picture' | 'motion') => ({ kind: 'create', medium }) as const;

const GROOVE = playing('groove');
const DROP = playing('drop');

const BARS = [
    { root: 36, up: 48 },
    { root: 36, up: 43 },
    { root: 32, up: 44 },
    { root: 34, up: 46 },
] as const;

export const RIFF = [
    { step: 2, hard: true, up: false },
    { step: 5, hard: false, up: false },
    { step: 7, hard: true, up: false },
    { step: 10, hard: true, up: false },
    { step: 12, hard: false, up: true },
    { step: 14, hard: true, up: true },
] as const;

const rolled = (notes: readonly RollNote[]) =>
    reduceRoll({ ...emptyRoll, steps: 64 }, { kind: 'notes', notes });

const CHORDS = [45, 41, 48, 43] as const;

const bounced = (roots: readonly number[]) =>
    rolled(
        roots.flatMap((root, bar) =>
            Array.from({ length: 8 }, (_, eighth) => ({
                step: bar * 16 + eighth * 2,
                length: 2,
                pitch: eighth % 2 === 0 ? root : root + 12,
                velocity: eighth % 4 === 0 ? HARD : SOFT,
            })),
        ),
    );

const beaten = (roots: readonly number[]) =>
    rolled(
        roots.flatMap((root, bar) =>
            Array.from({ length: 4 }, (_, beat) => ({
                step: bar * 16 + beat * 4,
                length: 3,
                pitch: root,
                velocity: beat === 0 ? HARD : SOFT,
            })),
        ),
    );

const TRI = bounced(CHORDS);
const ARP = beaten(CHORDS.map(root => root + 12));

const MELODY = [
    [64, 0, 2],
    [69, 2, 2],
    [72, 4, 2],
    [71, 6, 2],
    [69, 8, 4],
    [64, 12, 2],
    [67, 14, 2],
    [65, 16, 4],
    [69, 20, 2],
    [72, 22, 2],
    [69, 24, 4],
    [65, 28, 2],
    [67, 30, 2],
    [64, 32, 2],
    [67, 34, 2],
    [72, 36, 4],
    [74, 40, 2],
    [76, 42, 2],
    [74, 44, 2],
    [72, 46, 2],
    [71, 48, 4],
    [67, 52, 2],
    [74, 54, 2],
    [71, 56, 4],
    [69, 60, 4],
] as const;

const sung = (melody: readonly (readonly [pitch: number, step: number, length: number])[]) =>
    rolled(
        melody.map(([pitch, step, length]) => ({
            step,
            length,
            pitch,
            velocity: step % 4 === 0 ? HARD : SOFT,
        })),
    );

const LEAD = sung(MELODY);

const MINOR = [50, 46, 48, 45] as const;

const TUNE = [
    [74, 0, 2],
    [77, 2, 2],
    [81, 4, 4],
    [79, 8, 2],
    [77, 10, 2],
    [76, 12, 2],
    [74, 14, 2],
    [77, 16, 4],
    [74, 20, 2],
    [70, 22, 2],
    [74, 24, 4],
    [77, 28, 2],
    [79, 30, 2],
    [76, 32, 2],
    [79, 34, 2],
    [84, 36, 4],
    [82, 40, 2],
    [81, 42, 2],
    [79, 44, 2],
    [76, 46, 2],
    [73, 48, 4],
    [76, 52, 2],
    [81, 54, 2],
    [79, 56, 2],
    [77, 58, 2],
    [76, 60, 2],
    [73, 62, 2],
] as const;

const GROWL = rolled(
    BARS.flatMap(({ root, up }, bar) =>
        RIFF.map(hit => ({
            step: bar * 16 + hit.step,
            length: 1,
            pitch: hit.up ? up : root,
            velocity: hit.hard ? HARD : SOFT,
        })),
    ),
);

const STABS = rolled(
    BARS.map(({ root }, bar) => ({
        step: bar * 16 + 6,
        length: 2,
        pitch: root + 24,
        velocity: HARD,
    })),
);

const SQUARE = voice({
    instrument: 'chip lead',
    scale: 'chromatic',
    root: 62,
    volume: 0.5,
    send: 0.15,
    plays: 'roll',
    roll: sung(TUNE),
});

const PULSE = voice({
    instrument: 'chip arp',
    scale: 'chromatic',
    root: 50,
    volume: 0.3,
    send: 0.2,
    plays: 'roll',
    roll: beaten(MINOR.map(root => root + 12)),
});

const TRIANGLE = voice({
    instrument: 'chip bass',
    scale: 'chromatic',
    root: 38,
    volume: 0.75,
    send: 0.05,
    plays: 'roll',
    roll: bounced(MINOR.map(root => root - 12)),
});

const NOISE = {
    ...defaultDrums,
    kit: 'chip',
    repeat: 4,
    send: 0.1,
    volume: 0.8,
    pattern: PRESETS.chiptune,
} as const satisfies Drums;

const CHIP_LOOP = (16 * 60) / 140;

const INTRO = `# Start the music and the show together, from the top, so they stay in step.
stop Tempo
stop Show
play Tempo
play Show`;

const WORLD = playing('world');

const twoBars = (row: string) => hits(row.repeat(2));

const GENERATIONS: Drums = {
    ...defaultDrums,
    kit: 'chip',
    steps: 32,
    repeat: 4,
    send: 0.12,
    volume: 0.7,
    pattern: {
        kick: twoBars('X.....X...X.....'),
        snare: hits('....X.......X.......X.......X.xx'),
        clap: hits('.'.repeat(28) + '..X.'),
        rim: hits('.'.repeat(32)),
        hat: twoBars('x.x.x.x.x.x.x.x.'),
        open: hits('.'.repeat(14) + 'X.' + '.'.repeat(16)),
        shaker: hits('.'.repeat(32)),
        tom: hits('.'.repeat(24) + '..x..x.x'),
        bell: hits('.'.repeat(32)),
    },
};

const CHORDS_OF_LIFE = [0, -4, -2, -5] as const;

const INK = playing('ink');
const DECK = playing('deck');
const REEL = playing('reel');
const TEMPO = playing('tempo');
const SHOW = playing('show');
const GROW = playing('grow');
const CREEP = playing('creep');
const FLY = playing('fly');

export const PATCHES = {
    daily: [
        {
            id: 'starter-project-board',
            name: 'Project board',
            kind: 'daily',
            medium: null,
            summary:
                'One ticket list seen as a board and as a list, with tags, sub-tickets and blockers, and how much of it is done.',
            size: { width: 1124, height: 552 },
            windows: [
                opened(
                    'board',
                    'tickets',
                    'project',
                    { x: 24, y: 48, width: 720, height: 480 },
                    {},
                    { kind: 'tickets', view: 'board' },
                ),
                opened(
                    'list',
                    'tickets',
                    'project',
                    { x: 760, y: 48, width: 340, height: 334 },
                    {},
                    { kind: 'tickets', view: 'list' },
                ),
                opened(
                    'done',
                    'progress',
                    'progress',
                    { x: 760, y: 398, width: 340, height: 130 },
                    { source: { kind: 'tickets', store: 'project' } },
                ),
            ],
            stores: [own('project', 'tickets', 'Project')],
            held: { ...held, tickets: [['project', PROJECT]] },
            formulas: [],
            links: [],
        },
        {
            id: 'starter-world-desk',
            name: 'World desk',
            kind: 'daily',
            medium: null,
            summary:
                'World clocks, and a lamp that is lit while the Tokyo office is open: a city’s hours are a bit, read on a clock that runs on the time of day.',
            size: { width: 1020, height: 452 },
            windows: [
                opened('day', 'timeline', 'day', { x: 24, y: 48, width: 360, height: 120 }),
                opened('cities', 'clocks', 'cities', { x: 24, y: 184, width: 360, height: 240 }),
                opened(
                    'office',
                    'zones-bit',
                    'office',
                    { x: 400, y: 48, width: 300, height: 340 },
                    playing('day'),
                ),
                opened('open', 'lamp', 'open', { x: 716, y: 48, ...GATES.lamp.size }),
            ],
            stores: [
                {
                    ...own('day', 'timeline', 'Day'),
                    clock: { duration: 8, looping: true, day: true },
                },
                own('cities', 'clocks', 'Cities'),
                own('office', 'zones-bit', 'Tokyo office'),
                own('open', 'lamp', 'Tokyo is open'),
            ],
            held: {
                ...held,
                clocks: [
                    ['cities', { zones: ['Europe/London', 'America/New_York', 'Asia/Tokyo'] }],
                ],
                converters: [
                    [
                        'office',
                        {
                            ...CONVERTER_DEFAULTS['zones-bit'],
                            choice: 'office',
                            item: 'Asia/Tokyo',
                            sources: { in: 'cities', time: 'day' },
                        },
                    ],
                ],
                gates: [['open', gate('lamp', { in: 'office' })]],
            },
            formulas: [],
            links: [],
        },
    ],
    sound: [
        {
            ...create('sound'),
            id: 'starter-bass-house',
            name: 'Bass house',
            summary:
                'Four bars at 126 bpm: a house kit on four to the floor, a growling bass on a syncopated riff, wobbled by a filter and pumped by the kick, a stab on the offbeat, and the mixer.',
            size: { width: 1356, height: 1060 },
            windows: [
                opened('drop', 'timeline', 'drop', { x: 24, y: 48, width: 360, height: 120 }),
                opened('kit', 'drums', 'kit', { x: 24, y: 184, width: 560, height: 400 }, DROP),
                opened('bass', 'voice', 'bass', { x: 600, y: 48, width: 400, height: 480 }, DROP),
                opened(
                    'wobble',
                    'signal',
                    'wobble',
                    { x: 1016, y: 48, width: 300, height: 236 },
                    DROP,
                ),
                opened(
                    'tone',
                    'filter',
                    'tone',
                    { x: 1016, y: 300, width: 300, height: 340 },
                    DROP,
                ),
                opened('duck', 'pump', 'duck', { x: 1016, y: 656, width: 300, height: 260 }, DROP),
                opened('stab', 'voice', 'stab', { x: 600, y: 544, width: 400, height: 480 }, DROP),
                opened('mix', 'mixer', 'mix', { x: 24, y: 600, width: 560, height: 320 }),
            ],
            stores: [
                {
                    ...own('drop', 'timeline', 'Drop'),
                    clock: { duration: (16 * 60) / 126, looping: true, ticks: 16 },
                },
                own('kit', 'drums', 'Kit'),
                own('bass', 'voice', 'Growl'),
                own('wobble', 'signal', 'Wobble'),
                own('tone', 'filter', 'Tone'),
                own('duck', 'pump', 'Pump'),
                own('stab', 'voice', 'Stab'),
            ],
            held: {
                ...held,
                signals: [['wobble', { ...defaultSignal, rate: 8, offset: 0.5, depth: 0.22 }]],
                voices: [
                    [
                        'bass',
                        voice({
                            instrument: 'growl',
                            scale: 'minor',
                            root: 36,
                            volume: 0.8,
                            send: 0.15,
                            plays: 'roll',
                            roll: GROWL,
                        }),
                    ],
                    [
                        'stab',
                        voice({
                            instrument: 'stab',
                            scale: 'minor',
                            root: 60,
                            volume: 0.45,
                            send: 0.6,
                            plays: 'roll',
                            roll: STABS,
                        }),
                    ],
                ],
                pedals: [
                    [
                        'tone',
                        pedal(
                            'filter',
                            { resonance: 0.55, mix: 1 },
                            { in: 'bass', cutoff: 'wobble' },
                            'lowpass',
                        ),
                    ],
                    [
                        'duck',
                        pedal('pump', { depth: 0.7, release: 0.2 }, { in: 'tone', key: 'kit' }),
                    ],
                ],
                drums: [
                    [
                        'kit',
                        {
                            ...defaultDrums,
                            tune: -1,
                            length: 0.6,
                            repeat: 4,
                            volume: 0.85,
                            pattern: PRESETS['bass house'],
                        },
                    ],
                ],
            },
            formulas: [],
            links: [],
        },
        {
            ...create('sound'),
            id: 'starter-groovebox',
            name: 'Groovebox',
            summary:
                'The smallest whole band: a drum machine, a bass line struck by a pattern gate through a filter a slow sine sweeps, and the mixer that balances them.',
            size: { width: 1356, height: 1060 },
            windows: [
                opened('groove', 'timeline', 'groove', { x: 24, y: 48, width: 360, height: 120 }),
                opened('kit', 'drums', 'kit', { x: 24, y: 300, width: 560, height: 400 }, GROOVE),
                opened(
                    'line',
                    'signal',
                    'line',
                    { x: 400, y: 48, width: 300, height: 236 },
                    GROOVE,
                ),
                opened(
                    'pluck',
                    'pattern',
                    'pluck',
                    { x: 716, y: 48, ...GATES.pattern.size },
                    GROOVE,
                ),
                opened(
                    'bass',
                    'voice',
                    'bass',
                    { x: 600, y: 300, width: 400, height: 360 },
                    GROOVE,
                ),
                opened(
                    'sweep',
                    'signal',
                    'sweep',
                    { x: 1032, y: 48, width: 300, height: 236 },
                    GROOVE,
                ),
                opened(
                    'tone',
                    'filter',
                    'tone',
                    { x: 1016, y: 300, width: 300, height: 340 },
                    GROOVE,
                ),
                opened('mix', 'mixer', 'mix', { x: 24, y: 716, width: 420, height: 320 }),
            ],
            stores: [
                {
                    ...own('groove', 'timeline', 'Groovebox'),
                    clock: { duration: 8, looping: true, ticks: 32 },
                },
                own('kit', 'drums', 'Kit'),
                own('line', 'signal', 'Bass line'),
                own('pluck', 'pattern', 'Pluck'),
                own('bass', 'voice', 'Bass'),
                own('sweep', 'signal', 'Sweep'),
                own('tone', 'filter', 'Tone'),
            ],
            held: {
                ...held,
                signals: [
                    ['line', tune([0, 0, 3, 5, 0, 7, 5, 3], 2)],
                    ['sweep', { ...defaultSignal, offset: 0.55, depth: 0.3 }],
                ],
                gates: [
                    ['pluck', gate('pattern', {}, { steps: bits('1011001010110010'.repeat(2)) })],
                ],
                voices: [
                    [
                        'bass',
                        voice({
                            instrument: 'bass',
                            scale: 'minor',
                            root: 36,
                            volume: 0.75,
                            sources: sources({ pitch: 'line', volume: 'pluck' }),
                        }),
                    ],
                ],
                pedals: [
                    [
                        'tone',
                        pedal(
                            'filter',
                            { resonance: 0.5, mix: 1 },
                            { in: 'bass', cutoff: 'sweep' },
                            'lowpass',
                        ),
                    ],
                ],
                drums: [['kit', { ...defaultDrums, volume: 0.65, pattern: PRESETS.breakbeat }]],
            },
            formulas: [],
            links: [],
        },
        {
            ...create('sound'),
            id: 'starter-tracker',
            name: 'Tracker',
            summary:
                'A chiptune in D minor at 140 bpm on four channels named as an old console named them, square, pulse, triangle and noise, and the same notes scrolling up a green screen as a tracker shows them, a row a sixteenth, through a bloom and an old screen into an Output. The music and the picture are one pattern: edit a roll and the screen changes with it.',
            size: { width: 1872, height: 1484 },
            windows: [
                opened('reel', 'timeline', 'reel', { x: 24, y: 48, width: 360, height: 120 }),
                opened(
                    'sheet',
                    'tracker',
                    'sheet',
                    { x: 400, y: 48, width: 380, height: 600 },
                    REEL,
                ),
                opened('glow', 'shader', 'glow', { x: 796, y: 48, width: 300, height: 600 }, REEL),
                opened(
                    'screen',
                    'shader',
                    'screen',
                    { x: 1112, y: 48, width: 300, height: 600 },
                    REEL,
                ),
                opened(
                    'out',
                    'output',
                    'output',
                    { x: 1428, y: 48, width: 340, height: 620 },
                    { ...REEL, in: { kind: 'shader', store: 'screen' } },
                ),
                opened('noise', 'drums', 'noise', { x: 24, y: 728, width: 560, height: 400 }, REEL),
                opened('mix', 'mixer', 'mix', { x: 24, y: 1144, width: 560, height: 320 }),
                opened(
                    'square',
                    'voice',
                    'square',
                    { x: 600, y: 728, width: 400, height: 480 },
                    REEL,
                ),
                opened(
                    'pulse',
                    'voice',
                    'pulse',
                    { x: 1016, y: 728, width: 400, height: 480 },
                    REEL,
                ),
                opened(
                    'triangle',
                    'voice',
                    'triangle',
                    { x: 1432, y: 728, width: 400, height: 480 },
                    REEL,
                ),
            ],
            stores: [
                {
                    ...own('reel', 'timeline', 'Reel'),
                    clock: { duration: CHIP_LOOP, looping: true },
                },
                own('sheet', 'tracker', 'Sheet'),
                own('glow', 'shader', 'Glow'),
                own('screen', 'shader', 'Screen'),
                own('noise', 'drums', 'Noise'),
                own('square', 'voice', 'Square'),
                own('pulse', 'voice', 'Pulse'),
                own('triangle', 'voice', 'Triangle'),
            ],
            held: {
                ...held,
                trackers: [
                    [
                        'sheet',
                        {
                            ...defaultTracker,
                            theme: 'phosphor',
                            sources: { a: 'square', b: 'pulse', c: 'triangle', d: 'noise' },
                        },
                    ],
                ],
                voices: [
                    ['square', SQUARE],
                    ['pulse', PULSE],
                    ['triangle', TRIANGLE],
                ],
                drums: [['noise', NOISE]],
                pedals: [
                    [
                        'glow',
                        {
                            ...pedal('shader', { k1: 0.35, k2: 0.5, k3: 0.3 }, { a: 'sheet' }),
                            kind: 'shader',
                            code: SHADER_EXAMPLES.bloom.code,
                            example: 'bloom',
                        },
                    ],
                    [
                        'screen',
                        {
                            ...pedal(
                                'shader',
                                { k1: 0.4, k2: 0.55, k3: 0.3, k4: 0.7 },
                                { a: 'glow' },
                            ),
                            kind: 'shader',
                            code: SHADER_EXAMPLES.crt.code,
                            example: 'crt',
                        },
                    ],
                ],
            },
            formulas: [],
            links: [],
        },
    ],
    picture: [
        {
            ...create('picture'),
            lead: true,
            id: 'starter-life',
            name: 'Life',
            summary:
                'The Game of Life in the shape of the spinning ASCII doughnut: its glyphs seed the cells, feed them as it turns and starve whatever strays into the dark, while every drum hit drops a splash of new cells. Cells flash green as they are born and fade as they die, through a bloom and an old screen. Life plays its own song: how much changes picks the notes of a lead whose wave is a ring of the board itself, and how many live sets how loud. Replayed exactly, and the loop closes on itself.',
            size: { width: 2068, height: 1336 },
            windows: [
                opened('world', 'timeline', 'world', { x: 24, y: 48, width: 360, height: 120 }),
                opened(
                    'donut',
                    'sketch',
                    'donut',
                    { x: 24, y: 184, width: 360, height: 452 },
                    WORLD,
                    {
                        ...defaultSketch,
                        formula: 'donut',
                        theme: 'ice',
                        panel: { ...defaultPanel, mode: 'surface', dimension: 72 },
                    },
                ),
                opened(
                    'ascii',
                    'shader',
                    'ascii',
                    { x: 400, y: 48, width: 300, height: 588 },
                    WORLD,
                ),
                opened('cells', 'life', 'cells', { x: 716, y: 48, width: 420, height: 588 }, WORLD),
                opened(
                    'glow',
                    'shader',
                    'glow',
                    { x: 1152, y: 48, width: 300, height: 588 },
                    WORLD,
                ),
                opened(
                    'tube',
                    'shader',
                    'tube',
                    { x: 1468, y: 48, width: 300, height: 588 },
                    WORLD,
                ),
                opened(
                    'out',
                    'output',
                    'output',
                    { x: 1784, y: 48, width: 260, height: 588 },
                    { ...WORLD, in: { kind: 'shader', store: 'tube' } },
                ),
                opened('kit', 'drums', 'kit', { x: 24, y: 652, width: 560, height: 400 }, WORLD),
                opened(
                    'drops',
                    'sound-bit',
                    'drops',
                    { x: 24, y: 1068, width: 320, height: 244 },
                    WORLD,
                ),
                opened('mix', 'mixer', 'mix', { x: 360, y: 1068, width: 520, height: 244 }),
                opened(
                    'births',
                    'picture-level',
                    'births',
                    { x: 600, y: 652, width: 320, height: 400 },
                    WORLD,
                ),
                opened(
                    'crowd',
                    'picture-level',
                    'crowd',
                    { x: 936, y: 652, width: 320, height: 400 },
                    WORLD,
                ),
                opened(
                    'lead',
                    'voice',
                    'lead',
                    { x: 1272, y: 652, width: 380, height: 480 },
                    WORLD,
                ),
                opened(
                    'chords',
                    'signal',
                    'chords',
                    { x: 1668, y: 652, width: 376, height: 200 },
                    WORLD,
                ),
                opened(
                    'thump',
                    'signal',
                    'thump',
                    { x: 1668, y: 868, width: 376, height: 200 },
                    WORLD,
                ),
                opened(
                    'bass',
                    'voice',
                    'bass',
                    { x: 896, y: 1148, width: 380, height: 180 },
                    WORLD,
                ),
                opened('arp', 'voice', 'arp', { x: 1292, y: 1148, width: 380, height: 180 }, WORLD),
                opened(
                    'chaos',
                    'level-level',
                    'chaos',
                    { x: 0, y: 0, width: 552, height: 260 },
                    WORLD,
                ),
            ],
            stores: [
                {
                    ...own('world', 'timeline', 'Life'),
                    clock: { duration: CHIP_LOOP * 2, looping: true, ticks: 32 },
                },
                own('donut', 'sketch', 'Donut'),
                own('ascii', 'shader', 'ASCII'),
                own('cells', 'life', 'Cells'),
                own('glow', 'shader', 'Glow'),
                own('tube', 'shader', 'Tube'),
                own('kit', 'drums', 'Kit'),
                own('drops', 'sound-bit', 'Drops'),
                own('births', 'picture-level', 'Births'),
                own('crowd', 'picture-level', 'Crowd'),
                own('lead', 'voice', 'Lead'),
                own('chords', 'signal', 'Chords'),
                own('thump', 'signal', 'Thump'),
                own('bass', 'voice', 'Bass'),
                own('arp', 'voice', 'Arp'),
                own('chaos', 'level-level', 'Chaos'),
                own('feeding', 'level-level', 'Feeding'),
                own('starving', 'level-level', 'Starving'),
                own('glowing', 'level-level', 'Glowing'),
            ],
            held: {
                ...held,
                lives: [
                    [
                        'cells',
                        {
                            ...defaultLife,
                            seed: 'picture',
                            density: 0.85,
                            feed: 0.4,
                            starve: 0.25,
                            threshold: 0.06,
                            splash: 3,
                            sources: {
                                ...defaultLife.sources,
                                in: 'ascii',
                                drop: 'drops',
                                feed: 'feeding',
                                starve: 'starving',
                                glow: 'glowing',
                            },
                        },
                    ],
                ],
                signals: [
                    ['chords', tune([...CHORDS_OF_LIFE], 2)],
                    [
                        'thump',
                        {
                            ...defaultSignal,
                            shape: 'steps',
                            rate: 16,
                            offset: 0.5,
                            depth: 0.5,
                            steps: [1, 0, 0.45, 0, 0.8, 0, 0.45, 0.3],
                        },
                    ],
                ],
                converters: [
                    ['chaos', { ...CONVERTER_DEFAULTS['level-level'], hand: 0.35 }],
                    ['feeding', shaping('chaos', { low: 0.1, high: 0.9 })],
                    ['starving', shaping('chaos', { low: 0.05, high: 0.6, invert: true })],
                    ['glowing', shaping('chaos', { low: 0.3, high: 1 })],
                    [
                        'drops',
                        {
                            ...CONVERTER_DEFAULTS['sound-bit'],
                            choice: 'hit',
                            sources: { in: 'kit', time: null },
                        },
                    ],
                    [
                        'births',
                        reading('cells', 'motion', { low: 0, high: 1.25, fit: true, grid: 32 }),
                    ],
                    [
                        'crowd',
                        reading('cells', 'brightness', {
                            low: 0.35,
                            high: 1,
                            fit: true,
                            smooth: 0.2,
                        }),
                    ],
                ],
                voices: [
                    [
                        'lead',
                        voice({
                            instrument: 'scan pluck',
                            scale: 'minor',
                            root: 62,
                            volume: 0.5,
                            send: 0.25,
                            scan: 0.5,
                            sources: sources({ pitch: 'births', volume: 'crowd', timbre: 'cells' }),
                        }),
                    ],
                    [
                        'bass',
                        voice({
                            instrument: 'chip bass',
                            scale: 'chromatic',
                            root: 38,
                            volume: 0.7,
                            send: 0.05,
                            sources: sources({ pitch: 'chords', volume: 'thump' }),
                        }),
                    ],
                    [
                        'arp',
                        voice({
                            instrument: 'chip arp',
                            scale: 'chromatic',
                            root: 62,
                            volume: 0.22,
                            send: 0.2,
                            sources: sources({ pitch: 'chords' }),
                        }),
                    ],
                ],
                drums: [['kit', GENERATIONS]],
                pedals: [
                    [
                        'ascii',
                        {
                            ...pedal('shader', { k1: 0.35, k2: 0, k3: 0, k4: 0.3 }, { a: 'donut' }),
                            kind: 'shader',
                            code: SHADER_EXAMPLES.ascii.code,
                            example: 'ascii',
                        },
                    ],
                    [
                        'glow',
                        {
                            ...pedal('shader', { k1: 0.45, k2: 0.55, k3: 0.25 }, { a: 'cells' }),
                            kind: 'shader',
                            code: SHADER_EXAMPLES.bloom.code,
                            example: 'bloom',
                        },
                    ],
                    [
                        'tube',
                        {
                            ...pedal(
                                'shader',
                                { k1: 0.45, k2: 0.6, k3: 0.3, k4: 0.75 },
                                { a: 'glow' },
                            ),
                            kind: 'shader',
                            code: SHADER_EXAMPLES.crt.code,
                            example: 'crt',
                        },
                    ],
                ],
            },
            formulas: [],
            links: [],
        },
        {
            ...create('picture'),
            id: 'starter-reaction',
            name: 'Reaction',
            summary:
                'Coral, a Gray-Scott reaction that evolves step by step and still scrubs exactly, its feed rate drifting with a slow sine, coloured and sent to an Output.',
            size: { width: 1456, height: 692 },
            windows: [
                opened('grow', 'timeline', 'grow', { x: 24, y: 48, width: 360, height: 120 }),
                opened('feed', 'signal', 'feed', { x: 24, y: 184, width: 360, height: 236 }, GROW),
                opened(
                    'coral',
                    'sketch',
                    'coral',
                    { x: 400, y: 48, width: 360, height: 452 },
                    GROW,
                    {
                        ...defaultSketch,
                        formula: 'coral',
                        theme: 'paper',
                        panel: { ...defaultPanel, dimension: 96 },
                    },
                ),
                opened(
                    'tint',
                    'colourmap',
                    'tint',
                    { x: 776, y: 48, width: 300, height: 452 },
                    GROW,
                ),
                opened(
                    'out',
                    'output',
                    'output',
                    { x: 1092, y: 48, width: 340, height: 620 },
                    { ...GROW, in: { kind: 'colourmap', store: 'tint' } },
                ),
            ],
            stores: [
                {
                    ...own('grow', 'timeline', 'Reaction'),
                    clock: { duration: 12, looping: true },
                },
                own('feed', 'signal', 'Feed'),
                own('coral', 'sketch', 'Coral'),
                own('tint', 'colourmap', 'Tint'),
            ],
            held: {
                ...held,
                signals: [['feed', { ...defaultSignal, offset: 0.5, depth: 0.15 }]],
                sketchLinks: [['coral', { sources: { ...unlinkedSketch.sources, k1: 'feed' } }]],
                pedals: [['tint', pedal('colourmap', {}, { in: 'coral' }, 'ice')]],
            },
            formulas: [],
            links: [],
        },
        {
            ...create('picture'),
            id: 'starter-pen-plotter',
            name: 'Pen plotter',
            summary:
                'Two sines move a pen through a Lissajous figure, and a sketch reads the line as paint, a relief that rises along it as it is drawn.',
            size: { width: 1180, height: 696 },
            windows: [
                opened('ink', 'timeline', 'ink', { x: 24, y: 48, width: 360, height: 120 }),
                opened(
                    'across',
                    'signal',
                    'across',
                    { x: 24, y: 184, width: 360, height: 236 },
                    INK,
                ),
                opened('up', 'signal', 'up', { x: 24, y: 436, width: 360, height: 236 }, INK),
                opened('pen', 'pen', 'pen', { x: 400, y: 48, width: 380, height: 480 }, INK),
                opened(
                    'relief',
                    'sketch',
                    'relief',
                    { x: 796, y: 48, width: 360, height: 452 },
                    INK,
                    {
                        ...defaultSketch,
                        formula: 'relief',
                        theme: 'dusk',
                        panel: { ...defaultPanel, mode: 'surface', dimension: 72 },
                    },
                ),
            ],
            stores: [
                {
                    ...own('ink', 'timeline', 'Pen plotter'),
                    clock: { duration: 10, looping: true },
                },
                own('across', 'signal', 'Across'),
                own('up', 'signal', 'Up'),
                own('pen', 'pen', 'Plotter'),
                own('relief', 'sketch', 'Relief'),
            ],
            held: {
                ...held,
                signals: [
                    ['across', { ...defaultSignal, rate: 3, offset: 0, depth: 0.8 }],
                    ['up', { ...defaultSignal, rate: 2, phase: 0.25, offset: 0, depth: 0.8 }],
                ],
                pens: [
                    [
                        'pen',
                        {
                            ...defaultPen,
                            weight: 3,
                            sources: { ...defaultPen.sources, x: 'across', y: 'up' },
                        },
                    ],
                ],
                sketchLinks: [['relief', { sources: { ...unlinkedSketch.sources, paint: 'pen' } }]],
            },
            formulas: [],
            links: [],
        },
        {
            ...create('picture'),
            id: 'starter-neon-tunnel',
            name: 'Neon tunnel',
            summary:
                'A chain of four Shader pedals written for it: a spiral of dots wrapped round a tunnel flying past, its twist swung by a triangle, lit in a hue that goes round the colour wheel and leaves rings streaming outward, a bloom that breathes with a sine, and an old screen for a finish, into an Output.',
            size: { width: 2384, height: 692 },
            windows: [
                opened('fly', 'timeline', 'fly', { x: 24, y: 48, width: 360, height: 120 }),
                opened('swing', 'signal', 'swing', { x: 24, y: 184, width: 360, height: 236 }, FLY),
                opened(
                    'breathe',
                    'signal',
                    'breathe',
                    { x: 24, y: 436, width: 360, height: 236 },
                    FLY,
                ),
                opened(
                    'lines',
                    'sketch',
                    'lines',
                    { x: 400, y: 48, width: 340, height: 452 },
                    FLY,
                    {
                        ...defaultSketch,
                        formula: 'spiral',
                        theme: 'dusk',
                        panel: {
                            ...defaultPanel,
                            dimension: 16,
                            baseSize: 9,
                            fit: 'cover',
                        },
                    },
                ),
                opened(
                    'tunnel',
                    'shader',
                    'tunnel',
                    { x: 756, y: 48, width: 300, height: 600 },
                    FLY,
                ),
                opened(
                    'prism',
                    'shader',
                    'prism',
                    { x: 1072, y: 48, width: 300, height: 600 },
                    FLY,
                ),
                opened(
                    'bloom',
                    'shader',
                    'bloom',
                    { x: 1388, y: 48, width: 300, height: 600 },
                    FLY,
                ),
                opened(
                    'screen',
                    'shader',
                    'screen',
                    { x: 1704, y: 48, width: 300, height: 600 },
                    FLY,
                ),
                opened(
                    'out',
                    'output',
                    'output',
                    { x: 2020, y: 48, width: 340, height: 620 },
                    { ...FLY, in: { kind: 'shader', store: 'screen' } },
                ),
            ],
            stores: [
                {
                    ...own('fly', 'timeline', 'Neon tunnel'),
                    clock: { duration: 16, looping: true },
                },
                own('swing', 'signal', 'Swing'),
                own('breathe', 'signal', 'Breathe'),
                own('lines', 'sketch', 'Lines'),
                own('tunnel', 'shader', 'Tunnel'),
                own('prism', 'shader', 'Prism'),
                own('bloom', 'shader', 'Bloom'),
                own('screen', 'shader', 'Screen'),
            ],
            held: {
                ...held,
                signals: [
                    [
                        'swing',
                        { ...defaultSignal, shape: 'triangle', rate: 1, offset: 0.5, depth: 0.35 },
                    ],
                    [
                        'breathe',
                        { ...defaultSignal, shape: 'sine', rate: 4, offset: 0.6, depth: 0.3 },
                    ],
                ],
                pedals: [
                    [
                        'tunnel',
                        {
                            ...pedal('shader', { k1: 0.25, k3: 0.45 }, { a: 'lines', k2: 'swing' }),
                            kind: 'shader',
                            code: SHADER_EXAMPLES.tunnel.code,
                            example: 'tunnel',
                        },
                    ],
                    [
                        'prism',
                        {
                            ...pedal('shader', { k1: 0.75, k2: 0.5, k3: 0.35 }, { a: 'tunnel' }),
                            kind: 'shader',
                            code: SHADER_EXAMPLES.prism.code,
                            example: 'prism',
                        },
                    ],
                    [
                        'bloom',
                        {
                            ...pedal(
                                'shader',
                                { k1: 0.35, k3: 0.6 },
                                { a: 'prism', k2: 'breathe' },
                            ),
                            kind: 'shader',
                            code: SHADER_EXAMPLES.bloom.code,
                            example: 'bloom',
                        },
                    ],
                    [
                        'screen',
                        {
                            ...pedal(
                                'shader',
                                { k1: 0.35, k2: 0.5, k3: 0.25, k4: 0.7 },
                                { a: 'bloom' },
                            ),
                            kind: 'shader',
                            code: SHADER_EXAMPLES.crt.code,
                            example: 'crt',
                        },
                    ],
                ],
            },
            formulas: [],
            links: [],
        },
        {
            ...create('picture'),
            id: 'starter-phosphor',
            name: 'Phosphor',
            summary:
                'The spinning ASCII doughnut, in green phosphor: a torus tumbles and catches a lamp, and each cell of the screen picks one of ten glyphs by how bright it is there, drawn from bitmaps in the shader. A triangle swings how many columns there are, a step pattern tears the picture in bursts, a bloom hums with a sine, and an old screen bends it all, into an Output.',
            size: { width: 2384, height: 1488 },
            windows: [
                opened('deck', 'timeline', 'deck', { x: 24, y: 48, width: 360, height: 120 }),
                opened('hum', 'signal', 'hum', { x: 24, y: 184, width: 360, height: 160 }, DECK),
                opened('zoom', 'signal', 'zoom', { x: 24, y: 360, width: 360, height: 160 }, DECK),
                opened(
                    'burst',
                    'signal',
                    'burst',
                    { x: 24, y: 536, width: 360, height: 160 },
                    DECK,
                ),
                opened(
                    'donut',
                    'sketch',
                    'donut',
                    { x: 400, y: 48, width: 340, height: 452 },
                    DECK,
                    {
                        ...defaultSketch,
                        formula: 'donut',
                        theme: 'ice',
                        panel: { ...defaultPanel, mode: 'surface', dimension: 72 },
                    },
                ),
                opened(
                    'ascii',
                    'shader',
                    'ascii',
                    { x: 756, y: 48, width: 300, height: 600 },
                    DECK,
                ),
                opened(
                    'glitch',
                    'shader',
                    'glitch',
                    { x: 1072, y: 48, width: 300, height: 600 },
                    DECK,
                ),
                opened('glow', 'shader', 'glow', { x: 1388, y: 48, width: 300, height: 600 }, DECK),
                opened('tube', 'shader', 'tube', { x: 1704, y: 48, width: 300, height: 600 }, DECK),
                opened(
                    'out',
                    'output',
                    'output',
                    { x: 2020, y: 48, width: 340, height: 620 },
                    { ...DECK, in: { kind: 'shader', store: 'tube' } },
                ),
                opened('beat', 'drums', 'beat', { x: 24, y: 728, width: 560, height: 400 }, DECK),
                opened('mix', 'mixer', 'mix', { x: 24, y: 1144, width: 560, height: 320 }),
                opened('lead', 'voice', 'lead', { x: 600, y: 728, width: 400, height: 480 }, DECK),
                opened('grit', 'crush', 'grit', { x: 1016, y: 728, width: 300, height: 300 }, DECK),
                opened('arp', 'voice', 'arp', { x: 1332, y: 728, width: 400, height: 480 }, DECK),
                opened('tri', 'voice', 'tri', { x: 1748, y: 728, width: 400, height: 480 }, DECK),
            ],
            stores: [
                { ...own('deck', 'timeline', 'Phosphor'), clock: { duration: 8, looping: true } },
                own('beat', 'drums', 'Beat'),
                own('lead', 'voice', 'Lead'),
                own('grit', 'crush', 'Grit'),
                own('arp', 'voice', 'Arp'),
                own('tri', 'voice', 'Tri'),
                own('hum', 'signal', 'Hum'),
                own('zoom', 'signal', 'Zoom'),
                own('burst', 'signal', 'Burst'),
                own('donut', 'sketch', 'Donut'),
                own('ascii', 'shader', 'ASCII'),
                own('glitch', 'shader', 'Glitch'),
                own('glow', 'shader', 'Glow'),
                own('tube', 'shader', 'Tube'),
            ],
            held: {
                ...held,
                signals: [
                    ['hum', { ...defaultSignal, shape: 'sine', rate: 4, offset: 0.6, depth: 0.25 }],
                    [
                        'zoom',
                        { ...defaultSignal, shape: 'triangle', rate: 1, offset: 0.35, depth: 0.2 },
                    ],
                    [
                        'burst',
                        {
                            ...defaultSignal,
                            shape: 'steps',
                            rate: 1,
                            steps: [0, 0, 0, 0.8, 0, 0, 0, 0, 0, 0, 0.4, 0, 0, 0, 1, 0.3],
                        },
                    ],
                ],
                voices: [
                    [
                        'lead',
                        voice({
                            instrument: 'scan',
                            scale: 'minor',
                            root: 57,
                            volume: 0.5,
                            send: 0.18,
                            scan: 0.4,
                            plays: 'roll',
                            roll: LEAD,
                            sources: sources({ timbre: 'donut' }),
                        }),
                    ],
                    [
                        'arp',
                        voice({
                            instrument: 'chip arp',
                            scale: 'minor',
                            root: 45,
                            volume: 0.32,
                            send: 0.2,
                            plays: 'roll',
                            roll: ARP,
                        }),
                    ],
                    [
                        'tri',
                        voice({
                            instrument: 'chip bass',
                            scale: 'minor',
                            root: 33,
                            volume: 0.75,
                            send: 0.05,
                            plays: 'roll',
                            roll: TRI,
                        }),
                    ],
                ],
                drums: [
                    [
                        'beat',
                        {
                            ...defaultDrums,
                            kit: 'chip',
                            repeat: 4,
                            send: 0.1,
                            volume: 0.8,
                            pattern: PRESETS.chiptune,
                        },
                    ],
                ],
                pedals: [
                    ['grit', pedal('crush', { bits: 5, mix: 0.55 }, { in: 'lead' })],
                    [
                        'ascii',
                        {
                            ...pedal(
                                'shader',
                                { k2: 0, k3: 0, k4: 0.3 },
                                { a: 'donut', k1: 'zoom' },
                            ),
                            kind: 'shader',
                            code: SHADER_EXAMPLES.ascii.code,
                            example: 'ascii',
                        },
                    ],
                    [
                        'glitch',
                        {
                            ...pedal(
                                'shader',
                                { k2: 0.5, k3: 0.4, k4: 0.3 },
                                { a: 'ascii', k1: 'burst' },
                            ),
                            kind: 'shader',
                            code: SHADER_EXAMPLES.glitch.code,
                            example: 'glitch',
                        },
                    ],
                    [
                        'glow',
                        {
                            ...pedal('shader', { k1: 0.4, k3: 0.25 }, { a: 'glitch', k2: 'hum' }),
                            kind: 'shader',
                            code: SHADER_EXAMPLES.bloom.code,
                            example: 'bloom',
                        },
                    ],
                    [
                        'tube',
                        {
                            ...pedal(
                                'shader',
                                { k1: 0.45, k2: 0.6, k3: 0.3, k4: 0.75 },
                                { a: 'glow' },
                            ),
                            kind: 'shader',
                            code: SHADER_EXAMPLES.crt.code,
                            example: 'crt',
                        },
                    ],
                ],
            },
            formulas: [],
            links: [],
        },
        {
            ...create('picture'),
            id: 'starter-intro',
            name: 'Intro',
            summary:
                'A demoscene intro in one loop of four parts: the ASCII doughnut, the tracker flying down a tunnel, the tracker flat on the screen, and the doughnut again, cut by two step signals on a show clock four times as long as the music, under a sine scroller of greetings and an old screen. Its script starts the music and the show together; an Output exports the whole of it.',
            size: { width: 3096, height: 1760 },
            windows: [
                opened('tempo', 'timeline', 'tempo', { x: 24, y: 48, width: 360, height: 120 }),
                opened('show', 'timeline', 'show', { x: 24, y: 184, width: 360, height: 120 }),
                opened(
                    'tunnel-in',
                    'signal',
                    'tunnel-in',
                    { x: 24, y: 320, width: 360, height: 200 },
                    SHOW,
                ),
                opened(
                    'sheet-in',
                    'signal',
                    'sheet-in',
                    { x: 24, y: 536, width: 360, height: 200 },
                    SHOW,
                ),
                opened('run', 'script', 'run', { x: 24, y: 752, width: 360, height: 320 }, SHOW),
                opened(
                    'donut',
                    'sketch',
                    'donut',
                    { x: 400, y: 48, width: 340, height: 452 },
                    SHOW,
                    {
                        ...defaultSketch,
                        formula: 'donut',
                        theme: 'ice',
                        panel: { ...defaultPanel, mode: 'surface', dimension: 72 },
                    },
                ),
                opened(
                    'ascii',
                    'shader',
                    'ascii',
                    { x: 756, y: 48, width: 300, height: 600 },
                    SHOW,
                ),
                opened(
                    'sheet',
                    'tracker',
                    'sheet',
                    { x: 1072, y: 48, width: 380, height: 600 },
                    SHOW,
                ),
                opened(
                    'tunnel',
                    'shader',
                    'tunnel',
                    { x: 1468, y: 48, width: 300, height: 600 },
                    SHOW,
                ),
                opened('cut', 'mix', 'cut', { x: 1784, y: 48, width: 300, height: 300 }, SHOW),
                opened('flat', 'mix', 'flat', { x: 1784, y: 364, width: 300, height: 300 }, SHOW),
                opened(
                    'scroll',
                    'shader',
                    'scroll',
                    { x: 2100, y: 48, width: 300, height: 600 },
                    SHOW,
                ),
                opened(
                    'screen',
                    'shader',
                    'screen',
                    { x: 2416, y: 48, width: 300, height: 600 },
                    SHOW,
                ),
                opened(
                    'out',
                    'output',
                    'output',
                    { x: 2732, y: 48, width: 340, height: 620 },
                    { ...SHOW, in: { kind: 'shader', store: 'screen' } },
                ),
                opened('kit', 'drums', 'kit', { x: 400, y: 1096, width: 560, height: 400 }, TEMPO),
                opened('mix', 'mixer', 'mix', { x: 400, y: 1512, width: 560, height: 224 }),
                opened(
                    'melody',
                    'voice',
                    'melody',
                    { x: 976, y: 1096, width: 400, height: 480 },
                    TEMPO,
                ),
                opened(
                    'chords',
                    'voice',
                    'chords',
                    { x: 1392, y: 1096, width: 400, height: 480 },
                    TEMPO,
                ),
                opened(
                    'bassline',
                    'voice',
                    'bassline',
                    { x: 1808, y: 1096, width: 400, height: 480 },
                    TEMPO,
                ),
            ],
            stores: [
                {
                    ...own('tempo', 'timeline', 'Tempo'),
                    clock: { duration: CHIP_LOOP, looping: true },
                },
                {
                    ...own('show', 'timeline', 'Show'),
                    clock: { duration: CHIP_LOOP * 4, looping: true },
                },
                own('tunnel-in', 'signal', 'Tunnel in'),
                own('sheet-in', 'signal', 'Sheet in'),
                own('run', 'script', 'Run the intro'),
                own('donut', 'sketch', 'Doughnut'),
                own('ascii', 'shader', 'Glyphs'),
                own('sheet', 'tracker', 'Pattern'),
                own('tunnel', 'shader', 'Tunnel'),
                own('cut', 'mix', 'Cut'),
                own('flat', 'mix', 'Flat'),
                own('scroll', 'shader', 'Scroller'),
                own('screen', 'shader', 'Tube'),
                own('kit', 'drums', 'Kit'),
                own('melody', 'voice', 'Melody'),
                own('chords', 'voice', 'Chords'),
                own('bassline', 'voice', 'Bassline'),
            ],
            held: {
                ...held,
                signals: [
                    [
                        'tunnel-in',
                        {
                            ...defaultSignal,
                            shape: 'steps',
                            rate: 1,
                            glide: 0.15,
                            steps: [0, 0, 0, 0, 1, 1, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0],
                        },
                    ],
                    [
                        'sheet-in',
                        {
                            ...defaultSignal,
                            shape: 'steps',
                            rate: 1,
                            glide: 0.15,
                            steps: [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 0, 0, 0, 0],
                        },
                    ],
                ],
                scripts: [['run', { ...emptyScript, text: INTRO }]],
                trackers: [
                    [
                        'sheet',
                        {
                            ...defaultTracker,
                            theme: 'phosphor',
                            repeat: 4,
                            sources: { a: 'melody', b: 'chords', c: 'bassline', d: 'kit' },
                        },
                    ],
                ],
                voices: [
                    ['melody', SQUARE],
                    ['chords', PULSE],
                    ['bassline', TRIANGLE],
                ],
                drums: [['kit', NOISE]],
                pedals: [
                    [
                        'ascii',
                        {
                            ...pedal('shader', { k1: 0.3, k2: 0, k3: 0, k4: 0.3 }, { a: 'donut' }),
                            kind: 'shader',
                            code: SHADER_EXAMPLES.ascii.code,
                            example: 'ascii',
                        },
                    ],
                    [
                        'tunnel',
                        {
                            ...pedal('shader', { k1: 0.5, k2: 0.6, k3: 0.7 }, { a: 'sheet' }),
                            kind: 'shader',
                            code: SHADER_EXAMPLES.tunnel.code,
                            example: 'tunnel',
                        },
                    ],
                    [
                        'cut',
                        pedal(
                            'mix',
                            { amount: 0 },
                            { a: 'ascii', b: 'tunnel', amount: 'tunnel-in' },
                        ),
                    ],
                    [
                        'flat',
                        pedal('mix', { amount: 0 }, { a: 'cut', b: 'sheet', amount: 'sheet-in' }),
                    ],
                    [
                        'scroll',
                        {
                            ...pedal(
                                'shader',
                                { k1: 0.45, k2: 0.6, k3: 0.25, k4: 0.25 },
                                { a: 'flat' },
                                'ember',
                            ),
                            kind: 'shader',
                            code: SHADER_EXAMPLES.scroller.code,
                            example: 'scroller',
                        },
                    ],
                    [
                        'screen',
                        {
                            ...pedal(
                                'shader',
                                { k1: 0.4, k2: 0.55, k3: 0.3, k4: 0.7 },
                                { a: 'scroll' },
                            ),
                            kind: 'shader',
                            code: SHADER_EXAMPLES.crt.code,
                            example: 'crt',
                        },
                    ],
                ],
            },
            formulas: [],
            links: [],
        },
    ],
    motion: [
        {
            ...create('motion'),
            id: 'starter-slime-mould',
            name: 'Slime mould',
            summary:
                'A hundred thousand agents that follow and lay a trail, so veins grow and join, drawn towards the bright parts of a drifting noise while a slow sine lets the trail linger and fade. Through a Shader pedal that leaves zooming trails, into an Output. Replayed exactly, so it scrubs.',
            size: { width: 1468, height: 752 },
            windows: [
                opened('creep', 'timeline', 'creep', { x: 24, y: 48, width: 360, height: 120 }),
                opened(
                    'linger',
                    'signal',
                    'linger',
                    { x: 24, y: 184, width: 360, height: 236 },
                    CREEP,
                ),
                opened(
                    'slime',
                    'mould',
                    'slime',
                    { x: 400, y: 48, width: 420, height: 680 },
                    CREEP,
                ),
                opened('glow', 'shader', 'glow', { x: 836, y: 48, width: 300, height: 640 }, CREEP),
                opened(
                    'out',
                    'output',
                    'output',
                    { x: 1152, y: 48, width: 300, height: 620 },
                    { ...CREEP, in: { kind: 'shader', store: 'glow' } },
                ),
            ],
            stores: [
                {
                    ...own('creep', 'timeline', 'Slime mould'),
                    clock: { duration: 12, looping: true },
                },
                own('linger', 'signal', 'Linger'),
                own('field', 'noise', 'Field'),
                own('slime', 'mould', 'Slime'),
                own('glow', 'shader', 'Glow'),
            ],
            held: {
                ...held,
                signals: [
                    [
                        'linger',
                        { ...defaultSignal, shape: 'sine', rate: 1, offset: 0.9, depth: 0.05 },
                    ],
                ],
                pedals: [
                    [
                        'field',
                        pedal(
                            'noise',
                            { scale: 1.2, octaves: 2, warp: 0.2, speed: 1, seed: 7 },
                            {},
                            'perlin',
                        ),
                    ],
                    [
                        'glow',
                        {
                            ...pedal('shader', { k1: 0.7, k2: 0.6, k3: 0.55 }, { a: 'slime' }),
                            kind: 'shader',
                            code: SHADER_EXAMPLES.trails.code,
                            example: 'trails',
                        },
                    ],
                ],
                moulds: [
                    [
                        'slime',
                        {
                            ...defaultMould,
                            start: 'scatter',
                            pull: 1.5,
                            warm: 0.5,
                            sources: { ...defaultMould.sources, in: 'field', decay: 'linger' },
                        },
                    ],
                ],
            },
            formulas: [],
            links: [],
        },
    ],
} as const satisfies Readonly<Record<string, readonly Starter[]>>;
