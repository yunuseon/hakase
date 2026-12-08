import type { MenuGroup } from './menu.ts';
import { ICONS } from './ui/icons.ts';

export const PRESENT = 'present';

export const presentMenu: MenuGroup = {
    id: PRESENT,
    items: [
        { id: PRESENT, label: 'Present full screen', glyph: ICONS.present, hint: 'Esc to leave' },
    ],
};

export const OPEN_OUTPUT = 'open-output';

export const outputMenu = (glyph: string): MenuGroup => ({
    id: OPEN_OUTPUT,
    items: [
        {
            id: OPEN_OUTPUT,
            label: 'Open in Output',
            glyph,
            hint: 'its frames and export',
        },
    ],
});

export const HEADLESS = 'headless';

export const headlessMenu = (headless: boolean): MenuGroup => ({
    id: HEADLESS,
    items: [
        {
            id: HEADLESS,
            label: headless ? 'Show picture' : 'Hide picture',
            glyph: ICONS.headless,
            hint: headless ? 'the stage again' : 'leaves the controls',
        },
    ],
});

export const pictureMenus = (headless: boolean): MenuGroup[] =>
    headless ? [headlessMenu(true)] : [headlessMenu(false), presentMenu];
