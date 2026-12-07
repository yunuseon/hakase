import { describe, expect, it } from 'vitest';
import { historyScript } from './history-menu.ts';

const entry = (id: number, offset: number, spoken: readonly string[], taken = false) => ({
    id,
    label: `step ${String(id)}`,
    offset,
    taken,
    takesBack: false,
    spoken,
});

describe('the history as a script', () => {
    it('keeps the steps up to now that say something, each under its label', () => {
        expect(
            historyScript([
                entry(0, -3, []),
                entry(1, -2, ['open signal']),
                entry(2, -1, ['set "signal 1".rate 4'], true),
                entry(3, 0, ['tidy']),
                entry(4, 1, ['close "signal 1"']),
            ]),
        ).toBe(
            '# the history, as commands: Run does it again\n# step 1\nopen signal\n# step 3\ntidy\n',
        );
    });
});
