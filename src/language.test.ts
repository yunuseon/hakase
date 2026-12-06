import { describe, expect, it } from 'vitest';
import { inputsFor } from './declarations.ts';
import { completed, hereOf, namedWindows, said, tokensOf, type World } from './language.ts';
import { initialClock } from './shared/playhead.ts';
import { defaultWorkspace } from './workspace.ts';

const base = defaultWorkspace({ width: 1400, height: 900 }, inputsFor);

const store = (id: string, program: 'filter' | 'signal' | 'timeline', name: string) => ({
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
        ],
    },
    clocks: new Map([
        ['timeline', initialClock],
        ['store-3', { ...initialClock, playing: true }],
    ]),
    blueprints: [{ id: 'starter-groovebox', name: 'Groovebox' }],
    surfaces: new Map(),
    documents: {
        tickets: new Map(),
        agendas: new Map(),
        paintings: new Map(),
        settings: new Map(),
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
        expect(said('undo 3', world)).toMatchObject({
            requests: [{ kind: 'run' }, { kind: 'run' }],
            reply: { lines: ['undid: Placed blueprint Groovebox', 'undid: Opened sketch'] },
        });
        expect(said('redo', world).reply.lines).toEqual(['nothing to redo']);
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

    it('plays a clock only if it is paused, and pauses it only if it plays', () => {
        expect(said('play', world).requests).toHaveLength(1);
        expect(said('play groove', world)).toEqual({
            requests: [],
            reply: { lines: ['Groove is already playing'], error: false },
        });
        expect(said('pause groove', world).requests).toHaveLength(1);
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

describe('a terminal window', () => {
    const sketch = namedWindows(world.workspace).find(({ name }) => name === 'sketch 1');
    const shown = world.workspace.processes.find(({ id }) => id === sketch?.id)?.store ?? '';
    const speaking: World = {
        ...world,
        workspace: {
            ...world.workspace,
            processes: [
                ...world.workspace.processes,
                {
                    id: 'terminal-1',
                    program: 'terminal',
                    store: 'terminal',
                    frame: { x: 0, y: 0, z: 0, width: 400, height: 300 },
                    measured: { width: 400, height: 300 },
                    follows: { target: { kind: 'sketch', store: shown } },
                },
            ],
        },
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

    it('speaks to the window in front on the state it follows, with no name needed', () => {
        expect(hereOf(speaking, 'terminal-1')?.window?.name).toBe('sketch 1');
        expect(said('set dot size 4', speaking, 'terminal-1').requests.at(-1)).toEqual({
            kind: 'told',
            to: sketch?.id,
            change: { id: 'baseSize', value: 4 },
        });
        expect(said('show', speaking, 'terminal-1').reply.lines[0]).toContain('sketch 1');
        expect(completed('set do', speaking, 'terminal-1').candidates).toEqual(['"dot size"']);
    });

    it("offers only what acts on its state, and points the session's commands elsewhere", () => {
        const fit = said('fit', speaking, 'terminal-1').reply;

        expect(fit.error).toBe(true);
        expect(fit.lines[0]).toContain('drop-down');
        expect(said('help', speaking, 'terminal-1').reply.lines.join(' ')).not.toContain('place');
        expect(said('play', speaking, 'terminal-1').reply.lines[0]).toContain('is for a timeline');
        expect(completed('', speaking, 'terminal-1').candidates).toEqual([
            'help',
            'show',
            'set',
            'link',
            'follow',
            'press',
            'rename',
        ]);
    });

    it('names its own state and window without being told which', () => {
        expect(said('link k1 sweep', speaking, 'terminal-1').requests).toEqual([
            {
                kind: 'document',
                action: { kind: 'link', store: shown, param: 'k1', source: 'store-2' },
            },
        ]);
        expect(said('rename Waves', speaking, 'terminal-1').requests).toEqual([
            {
                kind: 'document',
                action: {
                    kind: 'stores',
                    command: { kind: 'rename', store: shown, name: 'Waves' },
                },
            },
        ]);
        expect(completed('link k', speaking, 'terminal-1').candidates).toContain('k1');
    });

    it('speaks to the session while it follows nothing', () => {
        expect(said('fit', world, 'terminal-1').requests).toHaveLength(1);
    });

    it('needs a name like any other, while it follows nothing', () => {
        expect(hereOf(world, 'terminal-1')).toBe(null);
        expect(said('set dot size 4', world, 'terminal-1').reply.error).toBe(true);
    });
});

describe('verbs of their own', () => {
    const aimedAt = (kind: 'agenda' | 'tickets' | 'paint', store: string): World => ({
        ...world,
        workspace: {
            ...world.workspace,
            processes: [
                ...world.workspace.processes,
                {
                    id: 'terminal-2',
                    program: 'terminal',
                    store: 'terminal',
                    frame: { x: 0, y: 0, z: 0, width: 400, height: 300 },
                    measured: { width: 400, height: 300 },
                    follows: { target: { kind, store } },
                },
            ],
        },
    });
    const signalled = (text: string, aimed: World) =>
        said(text, aimed, 'terminal-2').requests.map(request =>
            request.kind === 'signal' ? request.signal.input : request,
        );

    it('adds a block today, with its title, in one command', () => {
        expect(signalled('block 9:30-11 Deep work', aimedAt('agenda', 'agenda'))).toEqual([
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
            said('block 11-9 Backwards', aimedAt('agenda', 'agenda'), 'terminal-2').reply.error,
        ).toBe(true);
    });

    it('adds a ticket with its tags and priority in one command', () => {
        expect(
            signalled('ticket Fix the seams #UI #canvas !high', aimedAt('tickets', 'tickets')),
        ).toEqual([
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
        const stroke = signalled('stroke 0.1,0.1 0.5,0.5 0.9,0.1', aimedAt('paint', 'paint'));

        expect(stroke).toHaveLength(2);
        expect(
            stroke.map(input =>
                input.kind === 'paint' && input.command.kind === 'stroke'
                    ? input.command.start
                    : null,
            ),
        ).toEqual([true, false]);
        expect(signalled('invert', aimedAt('paint', 'paint'))).toEqual([
            { kind: 'paint', command: { kind: 'invert', frame: 0 } },
        ]);
        expect(said('stroke 0.1', aimedAt('paint', 'paint'), 'terminal-2').reply.error).toBe(true);
    });

    it('offers a verb only to the program it is for', () => {
        expect(
            said('block 9-10 x', aimedAt('tickets', 'tickets'), 'terminal-2').reply.lines[0],
        ).toContain('agenda');
        expect(completed('', aimedAt('paint', 'paint'), 'terminal-2').candidates).toContain(
            'stroke',
        );
        expect(completed('', aimedAt('paint', 'paint'), 'terminal-2').candidates).not.toContain(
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
