import type { MenuGroup } from '../../shared/menu.ts';
import { ICONS } from '../../shared/ui/icons.ts';
import type { HistoryEntry } from './history.component.ts';

export const historyMenu = (copied: boolean): readonly MenuGroup[] => [
    {
        id: 'history',
        items: [
            {
                id: 'copy-script',
                label: copied ? 'Script copied' : 'Copy as script',
                glyph: copied ? ICONS.check : ICONS.script,
                hint: 'the commands of every step up to now, to paste into a script and run again',
            },
        ],
    },
];

export const historyScript = (entries: readonly HistoryEntry[]): string =>
    [
        '# the history, as commands: Run does it again',
        ...entries
            .filter(({ offset, taken }) => offset <= 0 && !taken)
            .flatMap(({ label, spoken }) => (spoken.length === 0 ? [] : [`# ${label}`, ...spoken])),
        '',
    ].join('\n');
