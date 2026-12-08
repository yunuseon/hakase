import {
    isTrackerRepeat,
    isTrackerRows,
    TRACKER_REPEATS,
    TRACKER_ROWS,
    type Tracker,
    type TrackerCommand,
} from '../../model/tracker.ts';
import { isThemeName, themes } from '../../model/sketch/themes/registry.ts';
import { section, type PropertyChange, type Section } from '../../shared/properties.ts';

export const trackerSections = (tracker: Tracker): readonly Section[] => [
    section('pattern', null, [
        {
            kind: 'choice',
            id: 'rows',
            label: 'rows',
            value: String(tracker.rows),
            options: TRACKER_ROWS.map(rows => ({ value: String(rows), label: String(rows) })),
            hint: 'how many rows the loop is cut into',
        },
        {
            kind: 'choice',
            id: 'repeat',
            label: 'repeat',
            value: String(tracker.repeat),
            options: TRACKER_REPEATS.map(repeat => ({
                value: String(repeat),
                label: `×${repeat}`,
            })),
            hint: 'how many times the pattern plays in a loop of the clock it is read on',
        },
        {
            kind: 'choice',
            id: 'theme',
            label: 'theme',
            value: tracker.theme,
            options: Object.keys(themes).map(theme => ({ value: theme, label: theme })),
        },
    ]),
];

export const trackerCommandOf = ({ id, value }: PropertyChange): TrackerCommand[] => {
    const text = typeof value === 'string' ? value : String(value);

    switch (id) {
        case 'rows': {
            const rows = Number(text);

            return isTrackerRows(rows) ? [{ kind: 'rows', rows }] : [];
        }
        case 'repeat': {
            const repeat = Number(text);

            return isTrackerRepeat(repeat) ? [{ kind: 'repeat', repeat }] : [];
        }
        case 'theme':
            return isThemeName(text) ? [{ kind: 'theme', theme: text }] : [];
        default:
            return [];
    }
};
