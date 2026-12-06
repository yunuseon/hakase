export type NoticeView = { readonly text: string; readonly shown: boolean };

export const quiet: NoticeView = { text: '', shown: false };

export const noticed = (last: NoticeView, text: string | null): NoticeView =>
    text === null ? { ...last, shown: false } : { text, shown: true };
