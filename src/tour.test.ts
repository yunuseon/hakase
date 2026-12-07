import { describe, expect, it } from 'vitest';
import { COMMANDS } from './language.ts';
import { whenOf } from './model/script.ts';
import { TOUR } from './tour.ts';

describe('the tour', () => {
    const lines = TOUR.split('\n').filter(line => line.trim() !== '' && !line.startsWith('#'));

    it('speaks only commands the language knows, and every when parses', () => {
        const known = new Set(COMMANDS.flatMap(({ name, aliases }) => [name, ...aliases]));

        expect(lines.filter(line => !known.has(line.split(' ')[0] ?? ''))).toEqual([]);
        expect(lines.filter(line => line.startsWith('when ') && whenOf(line) === null)).toEqual([]);
    });

    it('stops between its parts, and waits on the visitor at least three times', () => {
        expect(lines.filter(line => line === 'next').length).toBeGreaterThanOrEqual(6);
        expect(lines.filter(line => line.startsWith('when ')).length).toBeGreaterThanOrEqual(3);
    });
});
