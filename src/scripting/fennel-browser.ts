import type { Sampling } from '../model/script.ts';
import compiler from './fennel.lua?raw';
import { factory } from './lua-browser.ts';
import { startFennel } from './fennel.ts';

export const startBrowserFennel = (
    source: string,
    commands: readonly string[],
    sampling: Sampling | null,
) => startFennel(factory, compiler, source, commands, sampling);
