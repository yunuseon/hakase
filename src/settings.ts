import { isView, type View } from './shared/tickets.ts';
import { isTool, MAX_BRUSH, type Tool } from './model/paint.ts';
import { isSymmetry, type Symmetry } from './shared/brush.ts';
import { isLayout, type Layout } from './model/plot.ts';
import {
    defaultExport,
    isExportSize,
    isFormat,
    isFrameRate,
    isLevel,
    isQuality,
    isTab,
    type ExportSettings,
    type Tab,
} from './model/sketch/export.ts';
import {
    groupChanged,
    withChange,
    type ControlChange,
    type ControlsView,
} from './model/sketch/controls.ts';
import { isFormulaId, type FormulaId } from './library.ts';
import {
    DRAW_MODES,
    defaultPanel,
    isCycles,
    isDrawMode,
    samePanel,
    type Cycles,
    type Knob,
    type Knobs,
    type Motion,
    type Panel,
} from './model/sketch/params.ts';
import {
    DEFAULT_ORBIT,
    isFit,
    isLattice,
    isLens,
    isSpace,
    sameOrbit,
    type Fit,
    type Lattice,
    type Lens,
    type Space,
    type Orbit,
} from './model/sketch/space.ts';
import { isThemeName, type ThemeName } from './model/sketch/themes/registry.ts';
import { isDay } from './lib/day.ts';
import { isStageView, parsePins, type Pin, type StageView } from './model/stage.ts';
import { clamp } from './lib/math.ts';

export type SketchSettings = {
    readonly kind: 'sketch';
    readonly formula: FormulaId;
    readonly theme: ThemeName;
    readonly panel: Panel;
    readonly orbit: Orbit;
    readonly tab: Tab;
    readonly headless: boolean;
};

type PictureSettings = {
    readonly kind: 'picture';
    readonly headless: boolean;
};

const defaultPicture: PictureSettings = { kind: 'picture', headless: false };

export const headlessOf = (settings: Settings | undefined): boolean =>
    settings?.kind === 'sketch' || settings?.kind === 'picture' ? settings.headless : false;

export const withHeadless = (settings: Settings | undefined, headless: boolean): Settings =>
    settings?.kind === 'sketch'
        ? { ...settings, headless }
        : { ...(settings?.kind === 'picture' ? settings : defaultPicture), headless };

type FormulaEditorSettings = {
    readonly kind: 'formula';
    readonly formula: FormulaId;
};

type ThemeEditorSettings = {
    readonly kind: 'theme';
    readonly theme: ThemeName;
};

type NoteSettings = {
    readonly kind: 'note';
    readonly note: string | null;
};

type AgendaSettings = {
    readonly kind: 'agenda';
    readonly day: string | null;
};

type Spot = { readonly x: number; readonly y: number };

export type PaintSettings = {
    readonly kind: 'paint';
    readonly tool: Tool;
    readonly size: number;
    readonly hardness: number;
    readonly flow: number;
    readonly symmetry: Symmetry;
    readonly frame: number;
    readonly onion: boolean;
};

export const defaultPaint: PaintSettings = {
    kind: 'paint',
    tool: 'brush',
    size: 4,
    hardness: 0.4,
    flow: 0.6,
    symmetry: 'none',
    frame: 0,
    onion: true,
};

export const asPaint = (settings: Settings | undefined): PaintSettings =>
    settings?.kind === 'paint' ? settings : defaultPaint;

type TicketsSettings = {
    readonly kind: 'tickets';
    readonly view: View;
};

const defaultTicketsView: TicketsSettings = { kind: 'tickets', view: 'list' };

export const asTickets = (settings: Settings | undefined): TicketsSettings =>
    settings?.kind === 'tickets' ? settings : defaultTicketsView;

type PlotSettings = {
    readonly kind: 'plot';
    readonly layout: Layout;
};

export const defaultPlot: PlotSettings = { kind: 'plot', layout: 'overlay' };

export const asPlot = (settings: Settings | undefined): PlotSettings =>
    settings?.kind === 'plot' ? settings : defaultPlot;

export type OutputSettings = {
    readonly kind: 'output';
    readonly export: ExportSettings;
    readonly stripLevel: number;
    readonly view: StageView;
    readonly pins: readonly Pin[];
};

export const defaultOutput: OutputSettings = {
    kind: 'output',
    export: defaultExport,
    stripLevel: 2,
    view: 'stage',
    pins: [],
};

export const asOutput = (settings: Settings | undefined): OutputSettings =>
    settings?.kind === 'output' ? settings : defaultOutput;

type StateMapSettings = {
    readonly kind: 'state-map';
    readonly positions: Readonly<Record<string, Spot>>;
    readonly camera: { readonly x: number; readonly y: number; readonly zoom: number };
};

export const defaultStateMap: StateMapSettings = {
    kind: 'state-map',
    positions: {},
    camera: { x: 0, y: 0, zoom: 1 },
};

export type Settings =
    | SketchSettings
    | FormulaEditorSettings
    | ThemeEditorSettings
    | NoteSettings
    | AgendaSettings
    | StateMapSettings
    | PlotSettings
    | OutputSettings
    | PictureSettings
    | PaintSettings
    | TicketsSettings;

export const asStateMap = (settings: Settings | undefined): StateMapSettings =>
    settings?.kind === 'state-map' ? settings : defaultStateMap;

export const defaultSketch: SketchSettings = {
    kind: 'sketch',
    formula: 'ripple',
    theme: 'paper',
    panel: defaultPanel,
    orbit: DEFAULT_ORBIT,
    tab: 'parameters',
    headless: false,
};

export const viewOnly = (stored: Settings | undefined, after: Settings) => {
    // A window's first change is measured from its program's defaults, or opening a tab would count as an edit.
    const before =
        stored ??
        (after.kind === 'sketch'
            ? defaultSketch
            : after.kind === 'state-map'
              ? defaultStateMap
              : after);

    if (before.kind === 'sketch' && after.kind === 'sketch') {
        return (
            before.formula === after.formula &&
            before.theme === after.theme &&
            samePanel(before.panel, after.panel)
        );
    }

    if (before.kind === 'output' && after.kind === 'output') {
        return before.pins === after.pins;
    }

    if (before.kind === 'state-map' && after.kind === 'state-map') {
        return before.positions === after.positions;
    }

    return before.kind === after.kind && after.kind !== 'sketch' && after.kind !== 'state-map';
};

export const defaultFormulaEditor: FormulaEditorSettings = { kind: 'formula', formula: 'ripple' };

const defaultThemeEditor: ThemeEditorSettings = { kind: 'theme', theme: 'paper' };

export const asSketch = (settings: Settings | undefined): SketchSettings =>
    settings?.kind === 'sketch' ? settings : defaultSketch;

export const asFormulaEditor = (settings: Settings | undefined): FormulaEditorSettings =>
    settings?.kind === 'formula' ? settings : defaultFormulaEditor;

const defaultNote: NoteSettings = { kind: 'note', note: null };

export const asNote = (settings: Settings | undefined): NoteSettings =>
    settings?.kind === 'note' ? settings : defaultNote;

export const asAgenda = (settings: Settings | undefined): AgendaSettings =>
    settings?.kind === 'agenda' ? settings : { kind: 'agenda', day: null };

export const asThemeEditor = (settings: Settings | undefined): ThemeEditorSettings =>
    settings?.kind === 'theme' ? settings : defaultThemeEditor;

export const controlsView = ({
    formula,
    theme,
    panel,
    orbit,
    tab,
}: SketchSettings): ControlsView => {
    const turned = !sameOrbit(orbit, DEFAULT_ORBIT);

    return {
        ...panel,
        formula,
        theme,
        tab,
        turned,
        changed: {
            parameters: groupChanged(panel, 'parameters'),
            sampling: groupChanged(panel, 'sampling'),
            space: groupChanged(panel, 'space'),
            drawing: groupChanged(panel, 'drawing'),
            camera: groupChanged(panel, 'camera') || turned,
        },
    };
};

export const withControl = (sketch: SketchSettings, change: ControlChange): SketchSettings => {
    if (change.field === 'formula') {
        return isFormulaId(change.value) ? { ...sketch, formula: change.value } : sketch;
    }

    if (change.field === 'theme') {
        return isThemeName(change.value) ? { ...sketch, theme: change.value } : sketch;
    }

    if (change.field === 'tab') {
        return isTab(change.value) ? { ...sketch, tab: change.value } : sketch;
    }

    const panel = withChange(sketch.panel, change);

    return change.field === 'reset' && change.group === 'camera'
        ? { ...sketch, panel, orbit: DEFAULT_ORBIT }
        : { ...sketch, panel };
};

const viewFrom = (value: unknown): StageView =>
    typeof value === 'string' && isStageView(value) ? value : defaultOutput.view;

const finite = (value: unknown, fallback: number, min: number, max: number): number =>
    typeof value === 'number' && Number.isFinite(value) ? clamp(value, min, max) : fallback;

const field = (value: object, key: string): unknown =>
    Object.entries(value).find(([name]) => name === key)?.[1];

const knobsFrom = (value: unknown): Knobs => {
    const stored = typeof value === 'object' && value !== null ? value : {};
    const knob = (name: Knob): number =>
        finite(field(stored, name), defaultPanel.knobs[name], 0, 1);

    return { k1: knob('k1'), k2: knob('k2'), k3: knob('k3'), k4: knob('k4') };
};

const latticeFrom = (panel: object): Lattice => {
    const lattice = field(panel, 'lattice');

    return typeof lattice === 'string' && isLattice(lattice) ? lattice : defaultPanel.lattice;
};

const spaceFrom = (panel: object): Space => {
    const space = field(panel, 'space');

    return typeof space === 'string' && isSpace(space) ? space : defaultPanel.space;
};

const lensFrom = (panel: object): Lens => {
    const lens = field(panel, 'lens');

    return typeof lens === 'string' && isLens(lens) ? lens : defaultPanel.lens;
};

const fitFrom = (panel: object): Fit => {
    const fit = field(panel, 'fit');

    return typeof fit === 'string' && isFit(fit) ? fit : defaultPanel.fit;
};

const motionFrom = (value: unknown): Motion => {
    const stored = typeof value === 'object' && value !== null ? value : {};
    const cycles = (name: Knob): Cycles => {
        const count = field(stored, name);

        return typeof count === 'number' && isCycles(count) ? count : 0;
    };

    return { k1: cycles('k1'), k2: cycles('k2'), k3: cycles('k3'), k4: cycles('k4') };
};

// Field by field with a default for each, so a setting added later never discards the rest.
const panelFrom = (value: unknown): Panel => {
    if (typeof value !== 'object' || value === null) {
        return defaultPanel;
    }

    const mode = field(value, 'mode');

    return {
        mode: typeof mode === 'string' && isDrawMode(mode) ? mode : DRAW_MODES[0],
        dimension: Math.round(finite(field(value, 'dimension'), defaultPanel.dimension, 1, 128)),
        baseSize: finite(field(value, 'baseSize'), defaultPanel.baseSize, 1, 20),
        depthScalar: finite(field(value, 'depthScalar'), defaultPanel.depthScalar, 0.01, 2),
        trails: finite(field(value, 'trails'), defaultPanel.trails, 0, 0.97),
        knobs: knobsFrom(field(value, 'knobs')),
        motion: motionFrom(field(value, 'motion')),
        axes: field(value, 'axes') === true,
        fit: fitFrom(value),
        lens: lensFrom(value),
        lattice: latticeFrom(value),
        focus: finite(field(value, 'focus'), defaultPanel.focus, 0.3, 3),
        space: spaceFrom(value),
    };
};

const orbitFrom = (value: unknown): Orbit => {
    if (typeof value !== 'object' || value === null) {
        return DEFAULT_ORBIT;
    }

    return {
        yaw: finite(field(value, 'yaw'), DEFAULT_ORBIT.yaw, -1e6, 1e6),
        pitch: finite(field(value, 'pitch'), DEFAULT_ORBIT.pitch, -Math.PI / 2, Math.PI / 2),
        distance: finite(field(value, 'distance'), DEFAULT_ORBIT.distance, 1, 30),
    };
};

const exportFrom = (value: unknown): ExportSettings => {
    const stored = typeof value === 'object' && value !== null ? value : {};
    const fps = field(stored, 'fps');
    const size = field(stored, 'size');
    const format = field(stored, 'format');
    const quality = field(stored, 'quality');

    return {
        fps: typeof fps === 'number' && isFrameRate(fps) ? fps : defaultExport.fps,
        size: typeof size === 'number' && isExportSize(size) ? size : defaultExport.size,
        format: typeof format === 'string' && isFormat(format) ? format : defaultExport.format,
        quality:
            typeof quality === 'string' && isQuality(quality) ? quality : defaultExport.quality,
    };
};

const tabFrom = (value: unknown): Tab =>
    typeof value === 'string' && isTab(value) ? value : defaultSketch.tab;

const stripLevelFrom = (value: unknown): number =>
    typeof value === 'number' && isLevel(value) ? value : defaultOutput.stripLevel;

const formulaFrom = (value: unknown): FormulaId | null =>
    typeof value === 'string' && isFormulaId(value) ? value : null;

const themeFrom = (value: unknown): ThemeName | null =>
    typeof value === 'string' && isThemeName(value) ? value : null;

export const parseSettings = (value: unknown): Settings | null => {
    if (typeof value !== 'object' || value === null) {
        return null;
    }

    switch (field(value, 'kind')) {
        case 'sketch':
            return {
                kind: 'sketch',
                formula: formulaFrom(field(value, 'formula')) ?? defaultSketch.formula,
                theme: themeFrom(field(value, 'theme')) ?? defaultSketch.theme,
                panel: panelFrom(field(value, 'panel')),
                orbit: orbitFrom(field(value, 'orbit')),
                tab: tabFrom(field(value, 'tab')),
                headless: field(value, 'headless') === true,
            };
        case 'picture':
            return { kind: 'picture', headless: field(value, 'headless') === true };
        case 'formula':
            return {
                kind: 'formula',
                formula: formulaFrom(field(value, 'formula')) ?? defaultFormulaEditor.formula,
            };
        case 'theme':
            return {
                kind: 'theme',
                theme: themeFrom(field(value, 'theme')) ?? defaultThemeEditor.theme,
            };
        case 'note': {
            const note = field(value, 'note');

            return { kind: 'note', note: typeof note === 'string' ? note : null };
        }
        case 'agenda': {
            const day = field(value, 'day');

            return { kind: 'agenda', day: typeof day === 'string' && isDay(day) ? day : null };
        }
        case 'paint': {
            const tool = field(value, 'tool');
            const symmetry = field(value, 'symmetry');
            const number = (key: string, min: number, max: number, fallback: number) => {
                const read = field(value, key);

                return typeof read === 'number' && Number.isFinite(read)
                    ? clamp(read, min, max)
                    : fallback;
            };

            return {
                kind: 'paint',
                tool: typeof tool === 'string' && isTool(tool) ? tool : defaultPaint.tool,
                size: number('size', 1, MAX_BRUSH, defaultPaint.size),
                hardness: number('hardness', 0, 1, defaultPaint.hardness),
                flow: number('flow', 0.05, 1, defaultPaint.flow),
                symmetry:
                    typeof symmetry === 'string' && isSymmetry(symmetry)
                        ? symmetry
                        : defaultPaint.symmetry,
                frame: Math.round(number('frame', 0, 64, 0)),
                onion: field(value, 'onion') !== false,
            };
        }
        case 'tickets': {
            const view = field(value, 'view');

            return {
                kind: 'tickets',
                view: typeof view === 'string' && isView(view) ? view : defaultTicketsView.view,
            };
        }
        case 'output':
            return {
                kind: 'output',
                export: exportFrom(field(value, 'export')),
                stripLevel: stripLevelFrom(field(value, 'stripLevel')),
                view: viewFrom(field(value, 'view')),
                pins: parsePins(field(value, 'pins')),
            };
        case 'plot': {
            const layout = field(value, 'layout');

            return {
                kind: 'plot',
                layout:
                    typeof layout === 'string' && isLayout(layout) ? layout : defaultPlot.layout,
            };
        }
        case 'state-map': {
            const positions = field(value, 'positions');
            const camera = field(value, 'camera');
            const spot = (stored: unknown): Spot | null => {
                if (typeof stored !== 'object' || stored === null) {
                    return null;
                }

                const x = field(stored, 'x');
                const y = field(stored, 'y');

                return typeof x === 'number' &&
                    Number.isFinite(x) &&
                    typeof y === 'number' &&
                    Number.isFinite(y)
                    ? { x, y }
                    : null;
            };
            const at = spot(camera);
            const zoom =
                typeof camera === 'object' && camera !== null ? field(camera, 'zoom') : null;

            return {
                kind: 'state-map',
                positions: Object.fromEntries(
                    typeof positions === 'object' && positions !== null
                        ? Object.entries(positions).flatMap(([node, stored]) => {
                              const found = spot(stored);

                              return found === null ? [] : [[node, found] as const];
                          })
                        : [],
                ),
                camera:
                    at === null ? defaultStateMap.camera : { ...at, zoom: finite(zoom, 1, 0.1, 4) },
            };
        }
        default:
            return null;
    }
};
