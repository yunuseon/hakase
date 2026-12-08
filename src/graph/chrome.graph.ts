import { combineLatest, concat, merge, of, timer } from 'rxjs';
import {
    distinctUntilChanged,
    map,
    mergeMap,
    pairwise,
    scan,
    shareReplay,
    startWith,
    switchMap,
    withLatestFrom,
} from 'rxjs/operators';
import { variables } from '../appearance.ts';
import { attachingOf, sameAimed, type Aimed } from '../attach.ts';
import { namedWindows } from '../language.ts';
import { HksCanvas } from '../components/canvas/canvas.component.ts';
import { HksNavigator } from '../components/navigator/navigator.component.ts';
import type { SoundState } from './sound.graph.ts';
import { minimapOf } from '../components/navigator/navigator.ts';
import { HksPalette } from '../components/palette/palette.component.ts';
import { HksPlacement } from '../components/placement/placement.component.ts';
import { HksWelcome } from '../components/welcome/welcome.component.ts';
import { HksGallery } from '../components/gallery/gallery.component.ts';
import { HksTerminal } from '../components/terminal/terminal.component.ts';
import { HksNotice } from '../components/notice/notice.component.ts';
import { HksCaption } from '../components/caption/caption.component.ts';
import { HksSaidTip } from '../components/said-tip/said-tip.component.ts';
import { HksPinDrag } from '../components/pin-drag/pin-drag.component.ts';
import { chipText, type PinChip } from '../components/pin-drag/pin-drag.ts';
import { pinDropOf } from '../model/stage.ts';
import { hiddenTip, type TipView } from '../components/said-tip/said-tip.ts';
import { partLines, windowWord } from '../spoken.ts';
import { noticed, quiet } from '../components/notice/notice.ts';
import { NOTICE_MS, noticeOf } from '../notices.ts';
import type { TerminalGraph } from './terminal.graph.ts';
import { ICONS } from '../shared/ui/icons.ts';
import { galleryView, reduceGallery, startGallery } from '../model/gallery.ts';
import { welcomeOf } from '../welcome.ts';
import { HksSeams } from '../components/seams/seams.component.ts';
import { HksSectionDrawing } from '../components/section-drawing/section-drawing.component.ts';
import { HksSections } from '../components/sections/sections.component.ts';
import type { SectionView } from '../layout/sections.ts';
import { HksSelection } from '../components/selection/selection.component.ts';
import { HksStateWiring } from '../components/state-wiring/state-wiring.component.ts';
import { HksStateTraces } from '../components/state-traces/state-traces.component.ts';
import { HksToolbar } from '../components/toolbar/toolbar.component.ts';
import { commandsOf } from '../commands.ts';
import { observeResize$, viewport$ } from '../lib/rx.ts';
import { ghostOf } from '../placing.ts';
import { categoriesOf } from '../program-categories.ts';
import { programList } from '../programs.ts';
import { selectionView } from '../selection.ts';
import { canBox } from '../boxes.ts';
import { framingOf, sameArea, zoomLabel } from '../shared/camera.ts';
import { blueprintIn, STARTERS } from '../starters.ts';
import { boxOf, seamsOf } from '../workspace.ts';
import type { Intents } from './intents.graph.ts';
import type { Projections } from './projections.graph.ts';
import type { Selection } from './selection.graph.ts';
import type { StateMode } from './state-mode.graph.ts';
import type { PreviewsGraph } from './previews.graph.ts';

export const mountChrome = () => {
    const canvas = new HksCanvas();
    document.body.append(canvas);

    const categories = categoriesOf(programList);
    const toolbar = new HksToolbar().categories(categories);
    toolbar.slot = 'launcher';

    const navigator = new HksNavigator();
    navigator.slot = 'chrome';
    const gallery = new HksGallery();
    gallery.slot = 'end';
    toolbar.append(gallery);
    navigator.style.setProperty('--launcher-keys', String(categories.length + 1));
    navigator.append(toolbar);
    canvas.append(navigator);

    const seams = new HksSeams();
    canvas.append(seams);
    const traces = new HksStateTraces();
    canvas.append(traces);
    const wiring = new HksStateWiring();
    canvas.append(wiring);

    const sections = new HksSections();
    canvas.append(sections);

    const palette = new HksPalette();
    palette.slot = 'chrome';
    canvas.append(palette);

    const selection = new HksSelection();
    selection.slot = 'chrome';
    canvas.append(selection);

    const sectionDrawing = new HksSectionDrawing();
    sectionDrawing.slot = 'chrome';
    canvas.append(sectionDrawing);

    const placement = new HksPlacement();
    placement.slot = 'chrome';
    canvas.append(placement);

    const welcome = new HksWelcome();
    welcome.slot = 'chrome';
    canvas.append(welcome);

    const terminal = new HksTerminal();
    terminal.slot = 'chrome';
    canvas.append(terminal);

    const notice = new HksNotice();
    notice.slot = 'chrome';
    canvas.append(notice);

    const caption = new HksCaption();
    caption.slot = 'chrome';
    canvas.append(caption);

    const tip = new HksSaidTip();
    tip.slot = 'chrome';
    canvas.append(tip);

    const pinDrag = new HksPinDrag();
    pinDrag.slot = 'chrome';
    canvas.append(pinDrag);

    const framing$ = combineLatest([
        viewport$,
        observeResize$(navigator).pipe(startWith(null)),
    ]).pipe(
        map(([viewport]) => framingOf(viewport, navigator.getBoundingClientRect().top)),
        distinctUntilChanged(sameArea),
        shareReplay({ bufferSize: 1, refCount: true }),
    );

    return {
        canvas,
        toolbar,
        navigator,
        seams,
        traces,
        wiring,
        sections,
        palette,
        selection,
        sectionDrawing,
        placement,
        welcome,
        gallery,
        terminal,
        notice,
        caption,
        tip,
        pinDrag,
        framing$,
    };
};

export type Chrome = ReturnType<typeof mountChrome>;

type Shown = Chrome &
    Pick<Intents, 'paletteOpen$' | 'drawing$'> &
    Pick<
        Projections,
        'workspace$' | 'camera$' | 'blueprints$' | 'history$' | 'look$' | 'appearance$'
    > &
    Pick<Selection, 'selectedIds$' | 'clipboard$' | 'placing$'> &
    Pick<StateMode, 'mode$' | 'wiringView$'> &
    Pick<PreviewsGraph, 'previews$' | 'previewAt$'> &
    Pick<SoundState, 'listening$'> &
    Pick<TerminalGraph, 'terminalView$' | 'captionView$' | 'surfaces$'>;

export const connectChrome$ = ({
    canvas,
    toolbar,
    navigator,
    seams,
    traces,
    wiring,
    sections,
    palette,
    selection,
    sectionDrawing,
    placement,
    welcome,
    gallery,
    terminal,
    terminalView$,
    captionView$,
    notice,
    caption,
    tip,
    pinDrag,
    surfaces$,
    paletteOpen$,
    drawing$,
    workspace$,
    camera$,
    blueprints$,
    history$,
    look$,
    appearance$,
    selectedIds$,
    clipboard$,
    placing$,
    mode$,
    wiringView$,
    previews$,
    previewAt$,
    listening$,
}: Shown) =>
    merge(
        canvas.connect$(
            camera$,
            look$.pipe(
                switchMap(appearance$),
                map(({ value }) => variables(value)),
            ),
            mode$.pipe(map(mode => mode.active)),
        ),
        toolbar.connect$(),
        welcome.connect$(workspace$.pipe(map(({ processes }) => welcomeOf(processes.length)))),
        terminal.connect$(terminalView$),
        caption.connect$(captionView$),
        tip.connect$(
            combineLatest([tip.pointed$, workspace$, surfaces$]).pipe(
                map(([pointed, workspace, surfaces]): TipView => {
                    const window =
                        pointed === null ? undefined : windowWord(workspace, pointed.process);

                    return pointed === null || window === undefined
                        ? hiddenTip
                        : {
                              lines: partLines(
                                  surfaces.get(pointed.process) ?? [],
                                  window,
                                  pointed.part,
                              ),
                              x: pointed.x,
                              y: pointed.y,
                          };
                }),
            ),
        ),
        pinDrag.connect$(
            pinDrag.drags$.pipe(
                withLatestFrom(workspace$),
                map(([drag, workspace]): PinChip | null => {
                    const drop = pinDropOf(workspace.processes, drag);
                    const from = workspace.processes.find(({ id }) => id === drag.from);
                    const target =
                        drop === null
                            ? null
                            : (namedWindows(workspace).find(({ id }) => id === drop.stage)?.name ??
                              null);

                    return drag.phase === 'move'
                        ? {
                              ...chipText(
                                  drag.label,
                                  target,
                                  from?.program === 'output',
                                  drag.over === drag.from,
                              ),
                              x: drag.x,
                              y: drag.y,
                          }
                        : null;
                }),
            ),
        ),
        notice.connect$(
            history$.pipe(
                pairwise(),
                mergeMap(([before, after]) => {
                    const text = noticeOf(before, after);

                    return text === null ? [] : [text];
                }),
                switchMap(text => concat(of(text), timer(NOTICE_MS).pipe(map(() => null)))),
                scan(noticed, quiet),
                startWith(quiet),
            ),
        ),
        gallery.connect$(
            { title: 'Blueprints', icon: ICONS.blueprint },
            combineLatest([
                gallery.changes$.pipe(scan(reduceGallery, startGallery), startWith(startGallery)),
                blueprints$,
                combineLatest([selectedIds$, workspace$]).pipe(
                    map(([ids, workspace]): Aimed | null => {
                        const [only] = ids;
                        const process = workspace.processes.find(({ id }) => id === only);
                        const name = namedWindows(workspace).find(({ id }) => id === only)?.name;

                        return ids.length !== 1 || process === undefined || name === undefined
                            ? null
                            : {
                                  id: process.id,
                                  name,
                                  program: process.program,
                                  store: process.store,
                                  clock: 'timeline',
                              };
                    }),
                    distinctUntilChanged(sameAimed),
                    map(aimed => attachingOf(STARTERS, aimed)),
                ),
            ]).pipe(
                map(([state, saved, attaching]) =>
                    galleryView(state, STARTERS, saved.items, attaching),
                ),
            ),
            welcome.everything$,
        ),
        sectionDrawing.connect$(drawing$),
        selection.connect$(
            combineLatest([selectedIds$, workspace$, clipboard$]).pipe(
                map(([selected, workspace, copied]) =>
                    selectionView(
                        workspace.processes.map(({ id }) => id),
                        selected,
                        copied !== null,
                        canBox(
                            workspace,
                            selected.filter(id =>
                                workspace.processes.some(process => process.id === id),
                            ),
                        ),
                    ),
                ),
            ),
        ),
        seams.connect$(workspace$.pipe(map(seamsOf))),
        traces.connect$(wiringView$, wiring.hovered$),
        wiring.connect$(wiringView$, previews$, previewAt$),
        placement.connect$(
            combineLatest([placing$, camera$, blueprints$]).pipe(
                map(([placing, camera, blueprints]) => {
                    const blueprint =
                        placing.mode === 'placing'
                            ? typeof placing.blueprint === 'string'
                                ? blueprintIn(blueprints, placing.blueprint)
                                : placing.blueprint
                            : undefined;

                    return placing.mode !== 'placing' || blueprint === undefined
                        ? null
                        : ghostOf(blueprint, placing.at, camera);
                }),
            ),
        ),
        palette.connect$(
            combineLatest([workspace$, blueprints$]).pipe(
                map(([workspace, saved]) =>
                    commandsOf(programList, workspace, [...STARTERS, ...saved.items]),
                ),
            ),
            paletteOpen$,
        ),
        sections.connect$(
            workspace$.pipe(
                map(({ sections: all }) =>
                    all.map(({ id, name, rects }): SectionView => ({ id, name, rects })),
                ),
            ),
        ),
        navigator.connect$(
            combineLatest([workspace$, viewport$]).pipe(
                map(([{ processes, sections: all, camera }, viewport]) =>
                    minimapOf(processes.map(boxOf), all, camera, viewport),
                ),
            ),
            camera$.pipe(map(zoomLabel)),
            workspace$.pipe(map(({ minimap }) => minimap)),
            history$.pipe(
                map(({ cursor, steps }) => ({ undo: cursor > 0, redo: cursor < steps.length })),
            ),
            mode$.pipe(map(mode => mode.active)),
            listening$,
        ),
    );
