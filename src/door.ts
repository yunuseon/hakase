export type Say = { readonly text: string; readonly id: string | null };

export type Answer = {
    readonly id: string;
    readonly lines: readonly string[];
    readonly error: boolean;
};

declare module 'vite/types/customEvent.d.ts' {
    interface CustomEventMap {
        'hakase:say': { readonly id: string; readonly text: string };
        'hakase:said': Answer;
        'hakase:here': undefined;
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
