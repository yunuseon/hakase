import { describe, expect, it } from 'vitest';
import { inputsFor } from './declarations.ts';
import {
    completed,
    hereOf,
    namedWindows,
    said,
    tokensOf,
    whenTargetOf,
    type World,
} from './language.ts';
import { settingReading } from './model/surface.ts';
import { initialClock } from './shared/playhead.ts';
import { defaultWorkspace, reduceWorkspace } from './workspace.ts';

const base = defaultWorkspace({ width: 1400, height: 900 }, inputsFor);

const store = (id: string, program: 'filter' | 'signal' | 'timeline' | 'script', name: string) => ({
    id,
    program,
    name,
    kept: true,
    copy: null,
    clock: null,
});

const world: World = {
    workspace: {
        ...base,
        stores: [
            ...base.stores,
            store('store-1', 'filter', 'Tone'),
            store('store-2', 'signal', 'Sweep'),
            store('store-3', 'timeline', 'Groove'),
            store('store-4', 'script', 'Set'),
        ],
    },
    clocks: new Map([
        ['timeline', initialClock],
        ['store-3', { ...initialClock, playing: true }],
    ]),
    blueprints: [
        { id: 'starter-groovebox', name: 'Groovebox' },
        { id: 'starter-lfo', name: 'LFO on a knob', end: { programs: ['sketch', 'scene'] } },
    ],
    surfaces: new Map(),
    documents: {
        tickets: new Map(),
        agendas: new Map(),
        paintings: new Map(),
        settings: new Map(),
        terminals: new Map(),
        notes: new Map(),
    },
    now: Date.UTC(2026, 11, 6, 12),
    steps: { labels: ['Opened sketch', 'Placed blueprint Groovebox'], cursor: 2 },
};

const lines = (text: string) => said(text, world).reply.lines;

describe('the command language', () => {
    it('keeps a quoted name with spaces as one word', () => {
        expect(tokensOf('rename "light show" Lights  on')).toEqual([
            'rename',
            'light show',
            'Lights',
            'on',
        ]);
    });

    it('lists the windows by the names the task manager gives them, the front one starred', () => {
        const named = namedWindows(world.workspace);

        expect(lines('ls')).toHaveLength(named.length);
        expect(lines('ls').filter(line => line.startsWith('*'))).toHaveLength(1);
        expect(named.map(({ name }) => name)).toContain('sketch 1');
    });

    it('turns a command into what the palette or a window already sends, and says what it did', () => {
        expect(said('open sketch', world)).toEqual({
            requests: [{ kind: 'run', id: 'launch:sketch', text: null }],
            reply: { lines: ['opened sketch'], error: false },
        });
        expect(said('place groovebox', world).requests).toEqual([
            { kind: 'place', blueprint: 'starter-groovebox' },
        ]);
        expect(said('place lfo on a knob onto "sketch 1"', world).requests).toEqual([
            {
                kind: 'place',
                blueprint: 'starter-lfo',
                onto: namedWindows(world.workspace).find(({ name }) => name === 'sketch 1')?.id,
            },
        ]);
        expect(said('place groovebox onto "sketch 1"', world).reply.error).toBe(true);
        expect(said('place groovebox onto nowhere', world).reply.error).toBe(true);
        expect(said('undo 3', world)).toMatchObject({
            requests: [{ kind: 'run' }, { kind: 'run' }],
            reply: { lines: ['undid: Placed blueprint Groovebox', 'undid: Opened sketch'] },
        });
        expect(said('redo', world).reply.lines).toEqual(['nothing to redo']);
        expect(said('tour', world).requests).toEqual([{ kind: 'tour' }]);
        expect(said('todo oat milk', world).requests).toEqual([
            { kind: 'run', id: 'capture:todo:tickets', text: 'oat milk' },
        ]);
    });

    it('closes windows by name, and refuses a name that means more than one', () => {
        const sketch = namedWindows(world.workspace).find(({ name }) => name === 'sketch 1');
        const closing = said('close "sketch 1"', world).requests[0];

        expect(closing?.kind === 'signal' ? closing.signal.input : null).toEqual({
            kind: 'task',
            command: 'close',
            id: sketch?.id,
        });
        expect(said('close nowhere', world).reply.error).toBe(true);
    });

    it('links an input by state and input name, lists the inputs when the name is wrong, and lets go', () => {
        expect(said('link tone.cutoff sweep', world).requests).toEqual([
            {
                kind: 'document',
                action: { kind: 'link', store: 'store-1', param: 'cutoff', source: 'store-2' },
            },
        ]);
        const unlike = said('link tone.cutoff groove', world).reply;

        expect(unlike.error).toBe(true);
        expect(unlike.lines.join(' ')).toContain('takes a level');
        const wrong = said('link tone.wobble sweep', world).reply;

        expect(wrong.error).toBe(true);
        expect(wrong.lines.join(' ')).toContain('cutoff');
        expect(said('link tone.cutoff none', world).requests).toEqual([
            {
                kind: 'document',
                action: { kind: 'link', store: 'store-1', param: 'cutoff', source: null },
            },
        ]);
    });

    it("turns a pedal's knob or picks its choice, and names the knobs when one is wrong", () => {
        expect(said('set tone.cutoff 0.3', world)).toEqual({
            requests: [
                {
                    kind: 'document',
                    action: {
                        kind: 'pedals',
                        store: 'store-1',
                        command: { kind: 'value', name: 'cutoff', value: 0.3 },
                    },
                },
            ],
            reply: { lines: ['Tone.cutoff = 0.3'], error: false },
        });
        expect(said('set tone highpass', world).requests).toEqual([
            {
                kind: 'document',
                action: {
                    kind: 'pedals',
                    store: 'store-1',
                    command: { kind: 'choice', choice: 'highpass' },
                },
            },
        ]);
        expect(lines('set tone.wobble 1').join(' ')).toContain('resonance');
        expect(said('set tone.cutoff loud', world).reply.error).toBe(true);
        expect(said('set sweep.depth 2', world).reply.error).toBe(true);
    });

    it('lists the states one name means, and takes a window name to settle it', () => {
        const twice: World = {
            ...world,
            workspace: {
                ...world.workspace,
                stores: [...world.workspace.stores, store('store-9', 'filter', 'Tone')],
            },
        };
        const sketch = namedWindows(twice.workspace).find(({ name }) => name === 'sketch 1');
        const shown = twice.workspace.processes.find(({ id }) => id === sketch?.id)?.store;
        const refusal = said('link tone.cutoff none', twice).reply;

        expect(refusal.error).toBe(true);
        expect(refusal.lines.join(' ')).toContain('store-1 (no window)');
        expect(refusal.lines.join(' ')).toContain('store-9 (no window)');
        expect(said('link "sketch 1.k1" sweep', twice).requests).toEqual([
            {
                kind: 'document',
                action: { kind: 'link', store: shown, param: 'k1', source: 'store-2' },
            },
        ]);
    });

    it('opens a window on a state of its own name, and a name the session gave settles which state', () => {
        expect(said('open voice as "Bass line"', world).requests).toEqual([
            { kind: 'open', program: 'voice', name: 'Bass line' },
        ]);
        expect(said('open voice as', world).reply.error).toBe(true);
        expect(said('open voice', world).requests).toEqual([
            { kind: 'run', id: 'launch:voice', text: null },
        ]);
        const twice: World = {
            ...world,
            workspace: {
                ...world.workspace,
                stores: [...world.workspace.stores, store('store-9', 'filter', 'Tone')],
            },
            names: { tone: 'store-9' },
        };

        expect(said('set tone.cutoff 0.3', twice).requests).toEqual([
            {
                kind: 'document',
                action: {
                    kind: 'pedals',
                    store: 'store-9',
                    command: { kind: 'value', name: 'cutoff', value: 0.3 },
                },
            },
        ]);
        expect(said('set tone.cutoff 0.3', { ...twice, names: {} }).reply.error).toBe(true);
    });

    it('plays a clock only if it is paused, and pauses it only if it plays', () => {
        expect(said('play', world).requests).toHaveLength(1);
        expect(said('play groove', world)).toEqual({
            requests: [],
            reply: { lines: ['Groove is already playing'], error: false },
        });
        expect(said('pause groove', world).requests).toHaveLength(1);
    });

    it('runs and stops a script by its name, as its own buttons would', () => {
        expect(said('run set', world).requests).toEqual([
            {
                kind: 'signal',
                signal: {
                    to: 'app',
                    from: 'terminal',
                    store: 'store-4',
                    clock: null,
                    program: 'script',
                    input: { kind: 'script-run', run: { kind: 'run' } },
                },
            },
        ]);
        expect(said('stop set', world).reply.lines).toEqual(['stopped Set']);
        expect(said('stop groove', world).requests[0]).toMatchObject({
            signal: { input: { kind: 'transport' } },
        });
        expect(said('run groove', world).reply.error).toBe(true);
    });

    it('allows a remote only where the dev server gave it an address, and says where', () => {
        expect(said('remote on', world).reply.error).toBe(true);
        const lan = { ...world, lan: ['http://10.0.0.2:5173/__hakase/remote?key=k'] };

        expect(said('remote on', lan)).toEqual({
            requests: [{ kind: 'remote', allowed: true }],
            reply: {
                lines: [
                    'open this on a phone on the same network, until remote off or a reload:',
                    'http://10.0.0.2:5173/__hakase/remote?key=k',
                ],
                error: false,
            },
        });
        expect(said('remote off', world).requests).toEqual([{ kind: 'remote', allowed: false }]);
    });

    it('refuses what it does not know, and says where to look', () => {
        expect(said('fly away', world).reply).toEqual({
            lines: ['no command fly; help lists them'],
            error: true,
        });
        expect(said('undo lots', world).reply.error).toBe(true);
        expect(said('', world)).toEqual({ requests: [], reply: { lines: [], error: false } });
    });
});

describe('a terminal in a window', () => {
    const sketch = namedWindows(world.workspace).find(({ name }) => name === 'sketch 1');
    const inSketch = { at: sketch?.id ?? null, speaker: 'terminal-1' };
    const shown = world.workspace.processes.find(({ id }) => id === sketch?.id)?.store ?? '';
    const speaking: World = {
        ...world,
        surfaces: new Map([
            [
                sketch?.id ?? '',
                [
                    {
                        id: 'drawing',
                        title: 'Drawing',
                        fold: true,
                        properties: [
                            {
                                kind: 'range',
                                id: 'baseSize',
                                label: 'dot size',
                                value: 3,
                                min: 1,
                                max: 20,
                                step: 0.1,
                                text: '3.0',
                            },
                        ],
                    },
                ],
            ],
        ]),
    };

    it('waits on a level by its state, or on a setting by its window, and reads the setting', () => {
        expect(whenTargetOf(speaking, 'Sweep')).toEqual({
            kind: 'level',
            program: 'signal',
            store: 'store-2',
        });
        expect(whenTargetOf(speaking, '"sketch 1".dot size')).toEqual({
            kind: 'setting',
            window: sketch?.id,
            part: 'baseSize',
        });
        expect(whenTargetOf(speaking, 'Tone').kind).toBe('refused');
        expect(settingReading(speaking.surfaces.get(sketch?.id ?? '') ?? [], 'baseSize')).toBe(3);
        expect(said('when Sweep > 0.8 within 5', speaking).reply).toEqual({
            lines: ['waiting until Sweep > 0.8, 5 s at most'],
            error: false,
        });
        expect(said('when Sweep sometimes', speaking).reply.error).toBe(true);
    });

    it('spots a window, one of its settings or a section, and lets go', () => {
        const id = sketch?.id ?? null;

        expect(said('spot "sketch 1"', speaking).requests.at(-1)).toEqual({
            kind: 'spot',
            window: id,
            part: null,
        });
        expect(said('spot "sketch 1".dot size', speaking).requests.at(-1)).toEqual({
            kind: 'spot',
            window: id,
            part: 'baseSize',
        });
        expect(said('spot "sketch 1".Drawing', speaking).requests.at(-1)).toEqual({
            kind: 'spot',
            window: id,
            part: 'drawing',
        });
        expect(said('spot "sketch 1".nothing', speaking).reply.lines[0]).toContain('show sketch 1');
        expect(said('spot', speaking).requests).toEqual([
            { kind: 'spot', window: null, part: null },
        ]);
    });

    it('speaks to the window it is in, with no name needed', () => {
        expect(hereOf(speaking, sketch?.id ?? null)?.window?.name).toBe('sketch 1');
        expect(said('set dot size 4', speaking, inSketch).requests.at(-1)).toEqual({
            kind: 'told',
            to: sketch?.id,
            change: { id: 'baseSize', value: 4 },
        });
        expect(said('show', speaking, inSketch).reply.lines[0]).toContain('sketch 1');
        expect(completed('set do', speaking, inSketch).candidates).toEqual(['"dot size"']);
    });

    it("offers only what acts on its state, and points the session's commands elsewhere", () => {
        const fit = said('fit', speaking, inSketch).reply;

        expect(fit.error).toBe(true);
        expect(fit.lines[0]).toContain('cd ..');
        expect(said('help', speaking, inSketch).reply.lines.join(' ')).not.toContain('place');
        expect(said('play', speaking, inSketch).reply.lines[0]).toContain('is for a timeline');
        expect(completed('', speaking, inSketch).candidates).toEqual([
            'help',
            'cd',
            'show',
            'set',
            'link',
            'follow',
            'press',
            'rename',
        ]);
    });

    it('names its own state and window without being told which', () => {
        expect(said('link k1 sweep', speaking, inSketch).requests).toEqual([
            {
                kind: 'document',
                action: { kind: 'link', store: shown, param: 'k1', source: 'store-2' },
            },
        ]);
        expect(said('rename Waves', speaking, inSketch).requests).toEqual([
            {
                kind: 'document',
                action: {
                    kind: 'stores',
                    command: { kind: 'rename', store: shown, name: 'Waves' },
                },
            },
        ]);
        expect(completed('link k', speaking, inSketch).candidates).toContain('k1');
    });

    it('speaks to the session while it is in no window', () => {
        expect(said('fit', world).requests).toHaveLength(1);
    });

    it('needs a name like any other in the session, and nowhere is no window', () => {
        expect(hereOf(world, 'nowhere')).toBe(null);
        expect(said('set dot size 4', world).reply.error).toBe(true);
    });
});

describe('cd', () => {
    it('moves a terminal into a window by its name, and back out to the session', () => {
        const sketch = namedWindows(world.workspace).find(({ name }) => name === 'sketch 1');

        expect(said('cd "sketch 1"', world).requests).toEqual([{ kind: 'cd', at: sketch?.id }]);
        expect(said('cd ..', world, { at: sketch?.id ?? null, speaker: null }).requests).toEqual([
            { kind: 'cd', at: null },
        ]);
        expect(said('cd nowhere', world).reply.error).toBe(true);
    });
});

describe('verbs of their own', () => {
    const aimedAt = (program: 'agenda' | 'tickets' | 'paint'): World => ({
        ...world,
        workspace: reduceWorkspace(
            world.workspace,
            {
                kind: 'launch',
                program,
                size: { width: 300, height: 300 },
                viewport: { width: 1400, height: 900 },
            },
            inputsFor,
        ),
    });
    const inside = (aimed: World) => ({
        at: aimed.workspace.processes.at(-1)?.id ?? null,
        speaker: 'terminal-2',
    });
    const signalled = (text: string, aimed: World) =>
        said(text, aimed, inside(aimed)).requests.map(request =>
            request.kind === 'signal' ? request.signal.input : request,
        );

    it('adds a block today, with its title, in one command', () => {
        expect(signalled('block 9:30-11 Deep work', aimedAt('agenda'))).toEqual([
            {
                kind: 'agenda',
                command: {
                    kind: 'add',
                    id: 'block-1',
                    day: '2026-12-06',
                    start: 570,
                    end: 660,
                    title: 'Deep work',
                },
            },
        ]);
        expect(
            said('block 11-9 Backwards', aimedAt('agenda'), inside(aimedAt('agenda'))).reply.error,
        ).toBe(true);
    });

    it('adds a ticket with its tags and priority in one command', () => {
        expect(signalled('ticket Fix the seams #UI #canvas !high', aimedAt('tickets'))).toEqual([
            {
                kind: 'ticket',
                command: {
                    kind: 'add',
                    status: null,
                    title: 'Fix the seams',
                    parent: null,
                    tags: ['ui', 'canvas'],
                    priority: 'high',
                },
            },
        ]);
    });

    it('draws a stroke through points as one gesture, and acts on the frame', () => {
        const stroke = signalled('stroke 0.1,0.1 0.5,0.5 0.9,0.1', aimedAt('paint'));

        expect(stroke).toHaveLength(2);
        expect(
            stroke.map(input =>
                input.kind === 'paint' && input.command.kind === 'stroke'
                    ? input.command.start
                    : null,
            ),
        ).toEqual([true, false]);
        expect(signalled('invert', aimedAt('paint'))).toEqual([
            { kind: 'paint', command: { kind: 'invert', frame: 0 } },
        ]);
        expect(said('stroke 0.1', aimedAt('paint'), inside(aimedAt('paint'))).reply.error).toBe(
            true,
        );
    });

    it('offers a verb only to the program it is for', () => {
        expect(
            said('block 9-10 x', aimedAt('tickets'), inside(aimedAt('tickets'))).reply.lines[0],
        ).toContain('agenda');
        expect(completed('', aimedAt('paint'), inside(aimedAt('paint'))).candidates).toContain(
            'stroke',
        );
        expect(completed('', aimedAt('paint'), inside(aimedAt('paint'))).candidates).not.toContain(
            'block',
        );
    });
});

describe('completing a command', () => {
    it('offers commands first, then what each argument can be', () => {
        expect(completed('pl', world).candidates).toEqual(['place', 'play']);
        expect(completed('open sk', world)).toEqual({ from: 5, candidates: ['sketch'] });
        expect(completed('place gr', world).candidates).toEqual(['Groovebox']);
        expect(completed('play gr', world).candidates).toEqual(['Groove']);
    });

    it('completes a link from a state to its inputs', () => {
        expect(completed('link to', world).candidates).toEqual(['Tone.']);
        expect(completed('link Tone.cu', world).candidates).toEqual(['Tone.cutoff']);
        expect(completed('set Tone.re', world).candidates).toEqual(['Tone.resonance']);
    });
});
