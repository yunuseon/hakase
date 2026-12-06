export type TerminalLine = { readonly kind: 'in' | 'out' | 'error'; readonly text: string };

export type TerminalView = {
    readonly open: boolean;
    readonly log: readonly TerminalLine[];
    readonly draft: { readonly text: string; readonly version: number };
    readonly prompt: string;
};

export const shut: TerminalView = {
    open: false,
    log: [],
    draft: { text: '', version: 0 },
    prompt: '',
};
