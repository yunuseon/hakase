type Frame = {
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
};

export type Placeable = {
    readonly id: string;
    readonly name: string;
    readonly size: { readonly width: number; readonly height: number };
    readonly windows: readonly { readonly frame: Frame }[];
};

export const STARTER_KINDS = ['daily', 'create', 'learn'] as const;
export type StarterKind = (typeof STARTER_KINDS)[number];

export const MEDIA = ['sound', 'picture', 'motion'] as const;
export type Medium = (typeof MEDIA)[number];

export const GALLERY_TABS = [...STARTER_KINDS, 'mine'] as const;
export type GalleryTab = (typeof GALLERY_TABS)[number];
export const isGalleryTab = (value: string): value is GalleryTab =>
    GALLERY_TABS.some(tab => tab === value);
export const isMedium = (value: string): value is Medium => MEDIA.some(each => each === value);

export const TAB_TITLES: Readonly<Record<GalleryTab, string>> = {
    daily: 'Daily',
    create: 'Create',
    learn: 'Learn',
    mine: 'Mine',
};

export const SIZES = ['small', 'medium', 'large'] as const;
export type SizeClass = (typeof SIZES)[number];

export const sizeClassOf = (windows: number): SizeClass =>
    windows <= 4 ? 'small' : windows <= 9 ? 'medium' : 'large';

export type Shelved = Placeable & {
    readonly summary: string;
    readonly kind: StarterKind;
    readonly medium: Medium | null;
};

export type GalleryState = { readonly tab: GalleryTab; readonly medium: Medium | null };

export const startGallery: GalleryState = { tab: 'create', medium: null };

export type GalleryEvent =
    | { readonly kind: 'tab'; readonly tab: GalleryTab }
    | { readonly kind: 'medium'; readonly medium: Medium | null }
    | { readonly kind: 'pick'; readonly id: string };

export const reduceGallery = (state: GalleryState, event: GalleryEvent): GalleryState =>
    event.kind === 'tab'
        ? event.tab === state.tab
            ? state
            : { tab: event.tab, medium: null }
        : event.kind === 'medium'
          ? event.medium === state.medium
              ? state
              : { ...state, medium: event.medium }
          : state;

export type GalleryCard = {
    readonly id: string;
    readonly name: string;
    readonly summary: string;
    readonly sizeClass: SizeClass;
    readonly count: number;
    readonly medium: Medium | null;
    readonly size: { readonly width: number; readonly height: number };
    readonly windows: readonly {
        readonly x: number;
        readonly y: number;
        readonly width: number;
        readonly height: number;
    }[];
};

export type GalleryView = {
    readonly tab: GalleryTab;
    readonly medium: Medium | null;
    readonly tabs: readonly {
        readonly id: GalleryTab;
        readonly title: string;
        readonly count: number;
    }[];
    readonly media: readonly Medium[];
    readonly cards: readonly GalleryCard[];
    readonly empty: string | null;
};

const cardOf = (blueprint: Placeable, summary: string, medium: Medium | null): GalleryCard => ({
    id: blueprint.id,
    name: blueprint.name,
    summary,
    sizeClass: sizeClassOf(blueprint.windows.length),
    count: blueprint.windows.length,
    medium,
    size: blueprint.size,
    windows: blueprint.windows.map(({ frame }) => ({
        x: frame.x,
        y: frame.y,
        width: frame.width,
        height: frame.height,
    })),
});

const bySize = (a: GalleryCard, b: GalleryCard) =>
    SIZES.indexOf(a.sizeClass) - SIZES.indexOf(b.sizeClass);

export const galleryView = (
    { tab, medium }: GalleryState,
    shelved: readonly Shelved[],
    saved: readonly Placeable[],
): GalleryView => {
    const inTab = (each: GalleryTab) =>
        each === 'mine'
            ? saved.map(blueprint => cardOf(blueprint, `${blueprint.windows.length} windows`, null))
            : shelved
                  .filter(({ kind }) => kind === each)
                  .map(starter => cardOf(starter, starter.summary, starter.medium));
    const all = inTab(tab);
    const media = MEDIA.filter(each => all.some(card => card.medium === each));
    const cards = all.filter(card => medium === null || card.medium === medium).sort(bySize);

    return {
        tab,
        medium,
        tabs: GALLERY_TABS.map(id => ({ id, title: TAB_TITLES[id], count: inTab(id).length })),
        media,
        cards,
        empty:
            cards.length > 0
                ? null
                : tab === 'mine'
                  ? 'Select programs and choose Save as blueprint, and they will be here to place again.'
                  : 'Nothing here yet.',
    };
};
