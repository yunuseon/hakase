import compiler from './fennel.lua?raw';
import { factory } from './lua-browser.ts';
import { startFennel } from './fennel.ts';

export const startBrowserFennel = (source: string, commands: readonly string[]) =>
    startFennel(factory, compiler, source, commands);
