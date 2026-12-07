import { describe, expect, it } from 'vitest';
import { section, type Section } from '../shared/properties.ts';
import { actionsOf, pressedOf, settingsOf, shownOf, toldOf } from './surface.ts';

const sections: readonly Section[] = [
    section('sound', 'Sound', [
        {
            kind: 'choice',
            id: 'instrument',
            label: 'instrument',
            value: 'synth',
            options: [
                { value: 'synth', label: 'synth' },
                { value: 'piano', label: 'grand piano' },
            ],
        },
        {
            kind: 'range',
            id: 'baseSize',
            label: 'dot size',
            value: 3,
            min: 0.5,
            max: 12,
            step: 0.1,
            text: '3.0',
            aside: {
                id: 'motion',
                label: 'motion',
                value: 'still',
                options: [
                    { value: 'still', label: 'still' },
                    { value: '2', label: '2' },
                ],
            },
        },
        {
            kind: 'range',
            id: 'depth',
            label: 'depth',
            value: 1,
            min: 0,
            max: 2,
            step: 0.1,
            text: '1.0',
            driven: { why: 'depth', chain: 'depth ← Breath' },
        },
        { kind: 'toggle', id: 'axes', label: 'axes', value: false },
        { kind: 'action', id: 'reset', label: 'reset' },
    ]),
];

describe("a window's surface", () => {
    it('lists every setting under its section, with what it takes; actions are not settings', () => {
        expect(settingsOf(sections).map(({ name }) => name)).toEqual([
            'instrument',
            'baseSize',
            'motion',
            'depth',
            'axes',
        ]);
        expect(shownOf(sections)[0]).toBe('Sound');
        expect(shownOf(sections)[1]).toContain('synth | grand piano');
    });

    it('finds a setting by its id or its label, and turns text into what the control reports', () => {
        expect(toldOf(sections, 'instrument', 'grand piano')).toMatchObject({
            ok: true,
            change: { id: 'instrument', value: 'piano' },
        });
        expect(toldOf(sections, 'dot size', '4.5')).toMatchObject({
            ok: true,
            change: { id: 'baseSize', value: 4.5 },
        });
        expect(toldOf(sections, 'basesize', '40')).toMatchObject({
            change: { id: 'baseSize', value: 12 },
        });
        expect(toldOf(sections, 'motion', '2')).toMatchObject({
            change: { id: 'motion', value: '2' },
        });
        expect(toldOf(sections, 'axes', 'on')).toMatchObject({
            change: { id: 'axes', value: true },
        });
    });

    it('takes a dragged value back as show prints it, unit and all', () => {
        const phase: readonly Section[] = [
            section(
                'wave',
                null,
                [{ kind: 'drag', id: 'phase', label: 'phase', text: '90°', step: 1, fine: 0.1 }],
                false,
            ),
        ];
        const told = toldOf(phase, 'phase', '90°');

        expect(told.ok && told.change).toEqual({ id: 'phase', value: '90' });
        expect(toldOf(phase, 'phase', '25 %').ok).toBe(true);
        expect(toldOf(phase, 'phase', 'ninety').ok).toBe(false);
    });

    it('refuses an unknown name, a value of the wrong kind and a setting another state plays', () => {
        expect(toldOf(sections, 'wobble', '1')).toMatchObject({ ok: false });
        expect(toldOf(sections, 'instrument', 'kazoo')).toEqual({
            ok: false,
            lines: ['instrument takes synth | grand piano, not kazoo'],
        });
        expect(toldOf(sections, 'dot size', 'big')).toMatchObject({ ok: false });
        expect(toldOf(sections, 'depth', '1')).toEqual({
            ok: false,
            lines: ['depth ← Breath: it follows; let it go first'],
        });
    });

    it('presses an action by its id or label, and refuses one that would change nothing', () => {
        const reset: readonly Section[] = [
            {
                ...section('camera', 'Camera', []),
                action: { id: 'reset.camera', label: 'reset camera', glyph: '', disabled: false },
            },
            {
                ...section('look', 'Look', []),
                action: { id: 'reset.look', label: 'reset look', glyph: '', disabled: true },
            },
        ];

        expect(actionsOf([...sections, ...reset]).map(({ name }) => name)).toEqual([
            'reset',
            'reset.camera',
            'reset.look',
        ]);
        expect(pressedOf(reset, 'reset camera')).toEqual({
            ok: true,
            change: { id: 'reset.camera', value: true },
            shown: 'reset camera',
        });
        expect(pressedOf(reset, 'reset look')).toMatchObject({ ok: false });
        expect(pressedOf(reset, 'launch')).toMatchObject({ ok: false });
    });
});
