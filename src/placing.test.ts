import { describe, expect, it } from 'vitest';
import {
    droppedView,
    footprintAt,
    freeView,
    ghostOf,
    idle,
    reducePlacing,
    type PlacingAction,
} from './placing.ts';

const run = (actions: readonly PlacingAction[]) => actions.reduce(reducePlacing, idle);

describe('placing a blueprint', () => {
    it('follows the pointer until a drop, which keeps the blueprint and where it fell', () => {
        expect(
            run([
                { kind: 'start', blueprint: 'blueprint-1', at: { x: 10, y: 10 } },
                { kind: 'move', at: { x: 40, y: 50 } },
            ]),
        ).toEqual({ mode: 'placing', blueprint: 'blueprint-1', at: { x: 40, y: 50 } });
        expect(
            run([
                { kind: 'start', blueprint: 'blueprint-1', at: { x: 10, y: 10 } },
                { kind: 'drop', at: { x: 70, y: 80 } },
                { kind: 'move', at: { x: 0, y: 0 } },
            ]),
        ).toEqual({
            mode: 'dropped',
            blueprint: 'blueprint-1',
            at: { x: 70, y: 80 },
            view: null,
            onto: null,
        });
    });

    it('places in one step from a welcome card, with nothing to follow first', () => {
        expect(
            reducePlacing(idle, {
                kind: 'place',
                blueprint: 'starter-canon',
                at: { x: 400, y: 300 },
                view: { x: 100, y: 200, width: 400, height: 200 },
                onto: null,
            }),
        ).toEqual({
            mode: 'dropped',
            blueprint: 'starter-canon',
            at: { x: 400, y: 300 },
            view: { x: 100, y: 200, width: 400, height: 200 },
            onto: null,
        });
    });

    it('drops nothing that was not being placed, and a cancel lets go', () => {
        expect(run([{ kind: 'drop', at: { x: 1, y: 1 } }])).toBe(idle);
        expect(
            run([
                { kind: 'start', blueprint: 'blueprint-1', at: { x: 0, y: 0 } },
                { kind: 'cancel' },
            ]),
        ).toEqual(idle);
    });

    it('centres the section under the pointer in world units, and draws the ghost where it will land', () => {
        const camera = { x: 100, y: 50, zoom: 0.5 };
        const blueprint = {
            name: 'Twinkle',
            size: { width: 400, height: 200 },
            windows: [
                {
                    id: 'voice-1',
                    program: 'voice' as const,
                    store: 'voice',
                    follows: {},
                    frame: { x: 20, y: 30, z: 0, width: 100, height: 60 },
                    measured: { width: 100, height: 60 },
                    settings: null,
                },
            ],
        };

        expect(footprintAt(blueprint.size, { x: 300, y: 250 }, camera)).toEqual({
            x: 200,
            y: 300,
            width: 400,
            height: 200,
        });
        expect(ghostOf(blueprint, { x: 300, y: 250 }, camera)).toEqual({
            name: 'Twinkle',
            section: { x: 200, y: 200, width: 200, height: 100 },
            windows: [{ x: 210, y: 215, width: 50, height: 30 }],
        });
    });

    it('puts a placement not aimed by hand beside what is already there, and keeps a dropped ghost where it fell', () => {
        const camera = { x: 0, y: 0, zoom: 1 };
        const taken = {
            id: 'note-1',
            program: 'note' as const,
            store: 'note',
            follows: {},
            frame: { x: 0, y: 0, z: 0, width: 300, height: 200 },
            measured: { width: 300, height: 200 },
        };
        const size = { width: 100, height: 100 };

        expect(freeView(size, { x: 150, y: 100 }, { camera, processes: [taken] })).toEqual({
            x: 0,
            y: 216,
            width: 100,
            height: 100,
        });
        expect(freeView(size, { x: 900, y: 900 }, { camera, processes: [taken] })).toEqual(
            footprintAt(size, { x: 900, y: 900 }, camera),
        );
        expect(
            droppedView(
                size,
                { mode: 'dropped', blueprint: 'b', at: { x: 150, y: 100 }, view: null, onto: null },
                camera,
            ),
        ).toEqual(footprintAt(size, { x: 150, y: 100 }, camera));
    });
});
