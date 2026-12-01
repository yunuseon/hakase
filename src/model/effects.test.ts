import { describe, expect, it } from 'vitest';
import {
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
