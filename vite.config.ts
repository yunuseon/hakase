import { mkdir, writeFile } from 'node:fs/promises';
import process from 'node:process';
import type { Plugin, WebSocketClient } from 'vite';
import { answerOf, type Answer } from './src/door.ts';
import { defineConfig } from 'vitest/config';

const flag = (name: string, fallback: boolean): boolean => {
    const value = process.env[name];
    return value === undefined ? fallback : value === 'true';
};

const RECORDINGS = '/__hakase/recordings/';
const LOOPBACK = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);

// hakase.stop(name) in the console saves its recording here, for a test to replay.
const recordings = (): Plugin => ({
    name: 'hakase-recordings',
    apply: 'serve',
    configureServer: server => {
        server.middlewares.use(RECORDINGS, (request, response) => {
            const name = (request.url ?? '').replace(/^\//, '');
            // The server listens on every interface; only this machine may write into src.
            const local = LOOPBACK.has(request.socket.remoteAddress ?? '');

            if (request.method !== 'POST' || !local || !/^[a-z0-9-]{1,64}$/.test(name)) {
                response.statusCode = 403;
                response.end();
                return;
            }
            const chunks: Buffer[] = [];
            request.on('data', (chunk: Buffer) => chunks.push(chunk));
            request.on('end', () => {
                const path = `src/recordings/${name}.ts`;
                void mkdir('src/recordings', { recursive: true })
                    .then(() => writeFile(path, Buffer.concat(chunks)))
                    .then(() => {
                        response.end(path);
                    });
            });
        });
    },
});

const SAY = '/__hakase/say';
const PATIENCE = 5000;

// npm run say -- <command> sends a line to the page last loaded or focused, and prints its terminal's reply.
const door = (): Plugin => ({
    name: 'hakase-door',
    apply: 'serve',
    configureServer: server => {
        const waiting = new Map<string, (answer: Answer) => void>();
        let here: WebSocketClient | null = null;
        let asked = 0;

        server.ws.on('hakase:here', (_: unknown, client: WebSocketClient) => {
            here = client;
        });
        server.ws.on('hakase:said', (data: unknown) => {
            const answer = answerOf(data);

            if (answer !== null) waiting.get(answer.id)?.(answer);
        });
        server.middlewares.use(SAY, (request, response) => {
            if (request.method !== 'POST' || !LOOPBACK.has(request.socket.remoteAddress ?? '')) {
                response.statusCode = 403;
                response.end();
                return;
            }
            const chunks: Buffer[] = [];
            request.on('data', (chunk: Buffer) => chunks.push(chunk));
            request.on('end', () => {
                const reply = (status: number, text: string) => {
                    response.statusCode = status;
                    response.setHeader('content-type', 'text/plain; charset=utf-8');
                    response.end(text);
                };
                // A page that closed is still remembered; it would never answer.
                const page = [...server.ws.clients].some(client => client === here) ? here : null;

                if (page === null) {
                    reply(503, 'no hakase page is open; open http://127.0.0.1:5173/');
                    return;
                }
                asked += 1;
                const id = String(asked);
                const timer = setTimeout(() => {
                    waiting.delete(id);
                    reply(504, 'the page did not answer');
                }, PATIENCE);

                waiting.set(id, ({ lines, error }) => {
                    clearTimeout(timer);
                    waiting.delete(id);
                    reply(error ? 422 : 200, lines.join('\n'));
                });
                page.send('hakase:say', { id, text: Buffer.concat(chunks).toString('utf8') });
            });
        });
    },
});

export default defineConfig({
    plugins: [recordings(), door()],
    test: {
        projects: [
            {
                extends: true,
                test: {
                    name: 'logic',
                    environment: 'node',
                    include: ['src/**/*.test.ts'],
                    exclude: ['src/**/*.render.test.ts'],
                },
            },
            {
                extends: true,
                test: {
                    name: 'ui',
                    environment: 'happy-dom',
                    include: ['src/**/*.render.test.ts'],
                },
            },
        ],
    },
    server: {
        // Listen on all interfaces so the server is reachable from outside a container.
        host: true,
        // Opening a browser makes sense on a laptop, not inside one.
        open: flag('VITE_OPEN', true),
        watch: {
            // Bind mounts do not forward filesystem events reliably; polling does.
            usePolling: flag('VITE_POLL', false),
        },
    },
    build: {
        target: 'es2022',
        sourcemap: true,
    },
});
