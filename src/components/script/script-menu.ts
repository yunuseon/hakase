import type { StoreOption } from '../../layout/frame.ts';
import type { MenuGroup } from '../../shared/menu.ts';
import { ICONS } from '../../shared/ui/icons.ts';

export const SCRIPT_PICKS = { new: 'new', duplicate: 'duplicate', save: 'save', share: 'share' };

const savedIn = (states: readonly StoreOption[] | null): boolean =>
    states?.find(({ current }) => current)?.kept ?? false;

export const scriptChoices = (
    states: readonly StoreOption[] | null,
): readonly { readonly value: string; readonly label: string }[] =>
    (states ?? []).map(({ id, name, kept }) => ({
        value: id,
        label: kept ? name : `${name} · unsaved`,
    }));

export const scriptMenu = (
    copied: boolean,
    states: readonly StoreOption[] | null,
): readonly MenuGroup[] => [
    {
        id: 'scripts',
        items: [
            {
                id: SCRIPT_PICKS.save,
                label: savedIn(states) ? 'Rename' : 'Save as',
                glyph: ICONS.check,
                field: { placeholder: savedIn(states) ? 'Rename to…' : 'Save as…' },
                hint: 'a named script stays in the list when no window shows it',
            },
            { id: SCRIPT_PICKS.new, label: 'New script', glyph: ICONS.add },
            {
                id: SCRIPT_PICKS.duplicate,
                label: 'Duplicate',
                glyph: ICONS.fork,
                hint: 'go on in a copy of this script',
            },
        ],
    },
    {
        id: 'script',
        items: [
            {
                id: SCRIPT_PICKS.share,
                label: copied ? 'Link copied' : 'Copy share link',
                glyph: copied ? ICONS.check : ICONS.link,
                hint: 'a link that opens this script in anyone’s hakase, to read before it runs',
            },
        ],
    },
];
