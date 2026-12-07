import { LuaFactory } from 'wasmoon';
import wasm from 'wasmoon/dist/glue.wasm?url';
import { startLua } from './lua.ts';

export const factory = new LuaFactory(wasm);

export const startBrowserLua = (source: string, commands: readonly string[]) =>
    startLua(factory, source, commands);
