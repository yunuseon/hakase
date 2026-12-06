export type CaptionView = {
    readonly text: string;
    readonly shown: boolean;
    readonly key: string;
    readonly speaker: string | null;
};

export type CaptionAsk = {
    readonly kind: 'next' | 'end';
    readonly key: string;
    readonly speaker: string | null;
};

export const hidden: CaptionView = { text: '', shown: false, key: '', speaker: null };
