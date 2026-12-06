import type { MenuGroup } from './menu.ts';
import { ICONS } from './ui/icons.ts';

export const PRESENT = 'present';

export const presentMenu: MenuGroup = {
    id: PRESENT,
    items: [
        { id: PRESENT, label: 'Present full screen', glyph: ICONS.present, hint: 'Esc to leave' },
    ],
};
