export type TerminalLine = { readonly kind: 'in' | 'out' | 'error'; readonly text: string };

export type TerminalView = {
    readonly open: boolean;
    readonly log: readonly TerminalLine[];
    readonly draft: { readonly text: string; readonly version: number };
};

export type TerminalAsk =
    | { readonly kind: 'toggle' }
    | { readonly kind: 'close' }
    | { readonly kind: 'submit'; readonly text: string }
    | { readonly kind: 'recall'; readonly direction: 'up' | 'down' }
    | { readonly kind: 'complete'; readonly text: string };

export const shut: TerminalView = { open: false, log: [], draft: { text: '', version: 0 } };
