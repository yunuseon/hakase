export type Say = { readonly text: string; readonly id: string | null };

export type Answer = {
    readonly id: string;
    readonly lines: readonly string[];
    readonly error: boolean;
};

export type Remote = { readonly allowed: boolean; readonly pads: readonly string[] };

export type Lan = { readonly urls: readonly string[] };

declare module 'vite/types/customEvent.d.ts' {
    interface CustomEventMap {
        'hakase:say': { readonly id: string; readonly text: string };
        'hakase:said': Answer;
        'hakase:here': undefined;
        'hakase:remote': Remote;
        'hakase:lan': Lan;
    }
}

export const answerOf = (data: unknown): Answer | null =>
    typeof data === 'object' &&
    data !== null &&
    'id' in data &&
    typeof data.id === 'string' &&
    'lines' in data &&
    Array.isArray(data.lines) &&
    'error' in data &&
    typeof data.error === 'boolean'
        ? {
              id: data.id,
              lines: data.lines.filter(line => typeof line === 'string'),
              error: data.error,
          }
        : null;

export const lanOf = (data: unknown): Lan | null =>
    typeof data === 'object' && data !== null && 'urls' in data && Array.isArray(data.urls)
        ? { urls: data.urls.filter(url => typeof url === 'string') }
        : null;

export const remoteOf = (data: unknown): Remote | null =>
    typeof data === 'object' &&
    data !== null &&
    'allowed' in data &&
    typeof data.allowed === 'boolean' &&
    'pads' in data &&
    Array.isArray(data.pads)
        ? { allowed: data.allowed, pads: data.pads.filter(pad => typeof pad === 'string') }
        : null;
