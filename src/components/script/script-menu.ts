import type { MenuGroup } from '../../shared/menu.ts';
import { ICONS } from '../../shared/ui/icons.ts';

export const scriptMenu = (copied: boolean): readonly MenuGroup[] => [
    {
        id: 'script',
        items: [
            {
                id: 'share',
                label: copied ? 'Link copied' : 'Copy share link',
                glyph: copied ? ICONS.check : ICONS.link,
                hint: 'a link that opens this script in anyone’s hakase, to read before it runs',
            },
        ],
    },
];
