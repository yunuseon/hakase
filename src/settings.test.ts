import { describe, expect, it } from 'vitest';
import { DEFAULT_ORBIT } from './model/sketch/space.ts';
import {
    controlsView,
    defaultSketch,
    headlessOf,
    parseSettings,
    viewOnly,
    withControl,
    withHeadless,
} from './settings.ts';

describe('withControl', () => {
    const turned = { ...defaultSketch, orbit: { ...DEFAULT_ORBIT, yaw: 1.2 } };

    it('resets the view along with the rest of the camera', () => {
        expect(withControl(turned, { field: 'reset', group: 'camera' }).orbit).toEqual(
            DEFAULT_ORBIT,
        );
    });

    it('leaves the view alone when another group is reset', () => {
        expect(withControl(turned, { field: 'reset', group: 'drawing' }).orbit).toEqual(
            turned.orbit,
        );
    });
});

describe('controlsView', () => {
    it('counts a turned camera as something to reset', () => {
        expect(controlsView(defaultSketch).changed.camera).toBe(false);
        expect(
            controlsView({ ...defaultSketch, orbit: { ...DEFAULT_ORBIT, yaw: 1 } }).changed.camera,
        ).toBe(true);
    });
});

describe('headless pictures', () => {
    it('hides a picture window with no settings, and a sketch keeps its own', () => {
        const pedal = withHeadless(undefined, true);
        const sketch = withHeadless(defaultSketch, true);

        expect(headlessOf(pedal)).toBe(true);
        expect(sketch).toEqual({ ...defaultSketch, headless: true });
        expect(parseSettings(JSON.parse(JSON.stringify(pedal)))).toEqual(pedal);
        expect(parseSettings(JSON.parse(JSON.stringify(sketch)))).toEqual(sketch);
    });

    it('is a view, never an undo step', () => {
        expect(viewOnly(undefined, withHeadless(undefined, true))).toBe(true);
        expect(viewOnly(defaultSketch, withHeadless(defaultSketch, true))).toBe(true);
    });

    it('reads a saved Animation tab as Parameters', () => {
        expect(parseSettings({ ...defaultSketch, tab: 'animation' })).toMatchObject({
            tab: 'parameters',
            headless: false,
        });
    });
});
