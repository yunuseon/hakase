import { describe, expect, it } from 'vitest';
import {
    duckOf,
    keyBeats,
    tickBeats,
    crushCurve,
    cutoffOf,
    driveCurve,
    echoSecondsOf,
    routesOf,
    sameRoutes,
} from './effects.ts';

describe('the routes', () => {
    it('send a sound to the effects that take it, or to the room', () => {
        const routes = routesOf(
            ['lead', 'bass'],
            [
                { store: 'filter', input: 'lead' },
                { store: 'echo', input: 'filter' },
                { store: 'spare', input: null },
            ],
        );

        expect(routes.get('lead')).toEqual(['filter']);
        expect(routes.get('filter')).toEqual(['echo']);
        expect(routes.get('echo')).toBe('room');
        expect(routes.get('bass')).toBe('room');
        expect(routes.get('spare')).toBe('room');
    });

    it('give two effects on one sound a copy each', () => {
        const routes = routesOf(
            ['lead'],
            [
                { store: 'a', input: 'lead' },
                { store: 'b', input: 'lead' },
            ],
        );

        expect(routes.get('lead')).toEqual(['a', 'b']);
        expect(
            sameRoutes(
                routes,
                routesOf(
                    ['lead'],
                    [
                        { store: 'a', input: 'lead' },
                        { store: 'b', input: 'lead' },
                    ],
                ),
            ),
        ).toBe(true);
    });
});

describe('the knobs', () => {
    it('sweep a cutoff over the hearing range, evenly by octave', () => {
        expect(cutoffOf(0)).toBe(40);
        expect(cutoffOf(1)).toBeCloseTo(16000);
        expect(cutoffOf(0.5)).toBeCloseTo(800);
    });

    it("time an echo in the clock's ticks", () => {
        expect(echoSecondsOf(4, 8, 16)).toBe(2);
        expect(echoSecondsOf(16, 32, 16)).toBe(4);
    });

    it('bend the sound into the chosen curve', () => {
        const soft = driveCurve('soft', 0.5);
        const crush = crushCurve(2);

        expect(soft[0]).toBeCloseTo(-1);
        expect(soft.at(-1)).toBeCloseTo(1);
        expect(new Set(crush).size).toBeLessThanOrEqual(5);
    });
});

describe('the pump', () => {
    it('ducks once a tick when nothing keys it', () => {
        const beats = tickBeats(16);

        expect(beats).toHaveLength(16);
        expect(beats[4]?.from).toBe(0.25);
        expect(beats.every(({ velocity }) => velocity === 1)).toBe(true);
    });

    it('is keyed by the kicks alone of a drum machine', () => {
        const beats = keyBeats([
            { from: 0, to: 0.1, carried: false, velocity: 1, drum: 'kick' },
            { from: 0.1, to: 0.2, carried: false, velocity: 1, drum: 'hat' },
            { from: 0.5, to: 0.6, carried: false, velocity: 0.5, drum: 'kick' },
        ]);

        expect(beats.map(({ from, velocity }) => [from, velocity])).toEqual([
            [0, 1],
            [0.5, 0.5],
        ]);
    });

    it('is keyed by every note of a voice, a carried note left carried', () => {
        expect(keyBeats([{ from: 0.3, to: 0.4, carried: true, velocity: 0.8 }])).toEqual([
            { from: 0.3, to: 0.4, carried: true, velocity: 0.8 },
        ]);
    });

    it('ducks as deep as the depth and the strike, and no deeper than silence', () => {
        expect(duckOf(0.75, 0.2, 1).floor).toBeCloseTo(0.25);
        expect(duckOf(0.75, 0.2, 0.5).floor).toBeCloseTo(0.625);
        expect(duckOf(2, 0.2, 1).floor).toBe(0);
        expect(duckOf(0.5, 0.4, 1).recover).toBeCloseTo(0.1);
    });
});
