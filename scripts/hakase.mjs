#!/usr/bin/env node
// Says a command to the open hakase page through the dev server: `npm run say -- place groovebox`.
// With no arguments, says each line read from stdin in turn.
import process from 'node:process';
import { createInterface } from 'node:readline';

const { fetch } = globalThis;
const URL = `${process.env.HAKASE_URL ?? 'http://127.0.0.1:5173'}/__hakase/say`;

// The shell has already taken the quotes off; a word with a space in it was quoted.
const lineOf = words => words.map(word => (/\s/.test(word) ? `"${word}"` : word)).join(' ');

const say = async line => {
    const response = await fetch(URL, { method: 'POST', body: line }).catch(error => ({
        ok: false,
        status: 0,
        text: async () => `no dev server at ${URL}: ${error.message}`,
    }));
    const text = await response.text();

    if (text !== '') (response.ok ? process.stdout : process.stderr).write(`${text}\n`);
    return response.ok;
};

const words = process.argv.slice(2);

if (words.length > 0) {
    process.exitCode = (await say(lineOf(words))) ? 0 : 1;
} else {
    let failed = false;
    for await (const line of createInterface({ input: process.stdin })) {
        if (line.trim() !== '') failed = !(await say(line)) || failed;
    }
    process.exitCode = failed ? 1 : 0;
}
