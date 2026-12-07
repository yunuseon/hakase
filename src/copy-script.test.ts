import { describe, expect, it } from 'vitest';
import { scriptOf, quoted } from './copy-script.ts';
import { tokensOf } from './language.ts';

const frame = { x: 0, y: 0, z: 0, width: 300, height: 200 };
const measured = { width: 300, height: 200 };
const entry = (id: string, program: 'signal' | 'filter' | 'timeline', name: string) => ({
    id,
    program,
    name,
    kept: true,
    copy: null,
    clock: null,
});

const copyable = {
    workspace: {
        processes: [
            {
                id: 'timeline-1',
                program: 'timeline',
                store: 'store-3',
                follows: {},
                frame,
                measured,
            },
            {
                id: 'signal-2',
                program: 'signal',
                store: 'store-1',
                follows: { playback: { kind: 'playback', store: 'store-3' } },
                frame,
                measured,
            },
            {
                id: 'filter-3',
                program: 'filter',
                store: 'store-2',
                follows: { playback: { kind: 'playback', store: 'timeline' } },
                frame,
                measured,
            },
            { id: 'mixer-4', program: 'mixer', store: 'mixer', follows: {}, frame, measured },
        ] as const,
        stores: [
            entry('store-1', 'signal', 'Bass line'),
            entry('store-2', 'filter', 'Tone'),
            entry('store-3', 'timeline', 'Groove'),
        ],
    },
    surfaces: new Map([
        [
            'signal-2',
            [
                {
                    id: 'form',
                    title: 'Form',
                    fold: false,
                    properties: [
                        {
                            kind: 'choice' as const,
                            id: 'shape',
                            label: 'shape',
                            value: 'steps',
                            options: [],
                        },
                        {
                            kind: 'text' as const,
                            id: 'table',
                            label: 'steps',
                            value: '0 0.25 0.5 1',
                            placeholder: '',
                        },
                        { kind: 'action' as const, id: 'reset', label: 'reset' },
                    ],
                },
            ],
        ],
    ]),
    linked: new Map([['store-2', { sources: { cutoff: 'store-1', in: null } }]]),
};

describe('copying windows as commands', () => {
    it('opens each under its state name, sets what its surface says, and wires it as it was', () => {
        const script = scriptOf(
            copyable,
            ['timeline-1', 'signal-2', 'filter-3', 'mixer-4'],
            'Selection',
        ).split('\n');

        expect(script).toEqual([
            '# Selection, as commands: Run builds it again',
            'open timeline as Groove',
            'open signal as "Bass line"',
            'open filter as Tone',
            'open mixer',
            '',
            '# the windows open before they can be set',
            'wait 1',
            'set "Bass line".shape steps',
            'set "Bass line".table "0 0.25 0.5 1"',
            '',
            'link Tone.cutoff "Bass line"',
            'follow "Bass line".playback Groove',
            '',
        ]);
    });

    it('quotes what the language would otherwise split, and the language reads it back', () => {
        expect(quoted('Kit')).toBe('Kit');
        expect(tokensOf(`set ${quoted('Bass line')}.x ${quoted('say "hi"')}`)).toEqual([
            'set',
            'Bass line.x',
            'say "hi"',
        ]);
    });

    it('names two states that share a name apart, and says nothing of a window it did not open', () => {
        const twice = {
            ...copyable,
            workspace: {
                ...copyable.workspace,
                stores: copyable.workspace.stores.map(store =>
                    store.id === 'store-2' ? { ...store, name: 'Bass line' } : store,
                ),
            },
        };

        expect(scriptOf(twice, ['signal-2', 'filter-3'], 'Two')).toContain(
            'open filter as "Bass line 2"',
        );
    });
});
