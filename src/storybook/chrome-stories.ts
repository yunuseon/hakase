import { ICONS } from '../shared/ui/icons.ts';
import { combineLatest, EMPTY, merge, of, timer } from 'rxjs';
import { coarsePointer$, fromDocumentEvent$, remScale$ } from '../lib/rx.ts';
import {
    filter,
    map,
    mergeMap,
    scan,
    share,
    shareReplay,
    startWith,
    switchMap,
    take,
    tap,
} from 'rxjs/operators';
import { HksCanvas } from '../components/canvas/canvas.component.ts';
import { HksWindow } from '../components/window/window.component.ts';
import { moved, resized, type Frame } from '../layout/frame.ts';
import { HksSections } from '../components/sections/sections.component.ts';
import { HksSeams } from '../components/seams/seams.component.ts';
import { HksNavigator } from '../components/navigator/navigator.component.ts';
import { HksToolbar } from '../components/toolbar/toolbar.component.ts';
import { HksPalette } from '../components/palette/palette.component.ts';
import { HksSelection } from '../components/selection/selection.component.ts';
import { HksSectionDrawing } from '../components/section-drawing/section-drawing.component.ts';
import {
    reduceDrawing,
    type DrawingAction,
} from '../components/section-drawing/section-drawing.ts';
import { HksPlacement } from '../components/placement/placement.component.ts';
import { HksWelcome } from '../components/welcome/welcome.component.ts';
import { HksGallery } from '../components/gallery/gallery.component.ts';
import { HksTerminal } from '../components/terminal/terminal.component.ts';
import { HksNotice } from '../components/notice/notice.component.ts';
import { HksSaidTip } from '../components/said-tip/said-tip.component.ts';
import type { TipView } from '../components/said-tip/said-tip.ts';
import { HksPinDrag } from '../components/pin-drag/pin-drag.component.ts';
import { chipText, type PinChip } from '../components/pin-drag/pin-drag.ts';
import { HksStage } from '../components/stage/stage.component.ts';
import { HksProperties } from '../shared/ui/properties.component.ts';
import { pinSections, type PinRow } from '../model/stage.ts';
import type { StageView } from '../model/stage.ts';
import { HksCaption } from '../components/caption/caption.component.ts';
import type { NoticeView } from '../components/notice/notice.ts';
import { NOTICE_MS } from '../notices.ts';
import { completed, said, type World } from '../language.ts';
import { closedTerminal, reduceTerminal, type TerminalEvent } from '../model/terminal.ts';
import { defaultWorkspace } from '../workspace.ts';
import { inputsFor } from '../declarations.ts';
import { galleryView, isGalleryTab, reduceGallery, startGallery } from '../model/gallery.ts';
import { attachingOf } from '../attach.ts';
import { STARTERS } from '../starters.ts';
import { welcomeOf } from '../welcome.ts';
import { HksStateWiring } from '../components/state-wiring/state-wiring.component.ts';
import { HksStateTraces } from '../components/state-traces/state-traces.component.ts';
import { wiresOf, type WiringView } from '../components/state-wiring/wiring.ts';
import { categoriesOf } from '../program-categories.ts';
import { programs } from '../programs.ts';
import { defaults, recorded, type Story } from './story.ts';
import { panned, zoomedAround, IDENTITY } from '../shared/camera.ts';

const normal = [{ id: 'default', title: 'Default' }];
export const chromeStories: readonly Story[] = [
    {
        id: 'navigator',
        title: 'Navigation card',
        group: 'Workspace',
        description:
            'One expanding minimap surface. The compact pill keeps Make, Plan, System, State, a live thumbnail and zoom; expand it for history, section targets and navigation controls. New section enters drag-to-draw mode in the app.',
        elements: ['hks-navigator', 'hks-toolbar'],
        variants: [
            { id: 'compact', title: 'Compact' },
            { id: 'expanded', title: 'Expanded' },
            { id: 'empty', title: 'Empty canvas' },
        ],
        controls: [],
        defaults,
        height: 360,
        action: null,
        code: "const navigator = new HksNavigator();\nconst categories = categoriesOf(programs);\nconst launcher = new HksToolbar().categories(categories);\nlauncher.slot = 'launcher';\nnavigator.style.setProperty('--launcher-keys', String(categories.length));\nnavigator.append(launcher);\nconst lifetime$ = merge(\n  launcher.connect$(),\n  navigator.connect$(map$, zoom$, open$, history$, mode$),\n);\n// The owner folds launcher.launches$ and navigator requests.",
        create: ({ variant }) => {
            const element = new HksNavigator();
            const categories = categoriesOf(Object.values(programs));
            const launcher = new HksToolbar().categories(categories);
            launcher.slot = 'launcher';
            element.style.setProperty('--launcher-keys', String(categories.length));
            element.append(launcher);
            const open$ = element.toggles$.pipe(
                scan(open => !open, variant !== 'compact'),
                startWith(variant !== 'compact'),
            );
            const mode$ = element.modes$.pipe(
                scan(active => !active, false),
                startWith(false),
            );
            const zoom$ = element.zooms$.pipe(
                scan(
                    (zoom, command) =>
                        command === 'in'
                            ? Math.min(500, Math.round(zoom * 1.25))
                            : command === 'out'
                              ? Math.max(10, Math.round(zoom / 1.25))
                              : command === 'fit'
                                ? 75
                                : 100,
                    100,
                ),
                startWith(100),
                map(zoom => `${zoom}%`),
            );
            const overview = {
                windows:
                    variant === 'empty'
                        ? []
                        : [
                              { x: 42, y: 34, width: 72, height: 58 },
                              { x: 135, y: 52, width: 92, height: 80 },
                              { x: 246, y: 98, width: 46, height: 45 },
                          ],
                sections:
                    variant === 'empty'
                        ? []
                        : [
                              {
                                  id: 'make',
                                  name: 'Make',
                                  rects: [{ x: 26, y: 18, width: 214, height: 128 }],
                              },
                              {
                                  id: 'plan',
                                  name: 'Plan',
                                  rects: [{ x: 242, y: 78, width: 68, height: 82 }],
                              },
                          ],
                view: { x: 18, y: 16, width: 170, height: 135 },
            };
            return {
                element,
                run$: merge(
                    launcher.connect$(),
                    element.connect$(
                        of(overview),
                        zoom$,
                        open$,
                        of({ undo: true, redo: false }),
                        mode$,
                    ),
                ),
                events$: merge(
                    launcher.launches$.pipe(map(id => recorded('launch', id))),
                    element.toggles$.pipe(map(() => recorded('toggle', 'navigation'))),
                    element.modes$.pipe(map(() => recorded('mode', 'toggle'))),
                    element.zooms$.pipe(map(value => recorded('zoom', value))),
                    element.edits$.pipe(map(value => recorded('edit', value))),
                    element.jumps$.pipe(map(value => recorded('section', value))),
                    element.adds$.pipe(map(() => recorded('section', 'create'))),
                ),
            };
        },
    },
    {
        id: 'workspace-chrome',
        title: 'Workspace chrome',
        group: 'Workspace',
        description:
            'The real canvas, window frame, merged workspace area, attachment seam, toolbar and navigator. Hold Shift over the background to see the selection crosshair before dragging. Shift-click the example window to toggle its outline. Areas are navigation landmarks and never move or own programs. Windows fade and rise on mount, then fade downward on close, respecting reduced motion. Close the sample window to preview its exit; reset to replay its entrance. All actions stay here.',
        elements: [
            'hks-canvas',
            'hks-window',
            'hks-sections',
            'hks-seams',
            'hks-toolbar',
            'hks-navigator',
        ],
        variants: [
            { id: 'default', title: 'Workspace' },
            { id: 'selected', title: 'Selected window' },
            { id: 'narrow', title: 'Narrow window' },
            { id: 'state', title: 'State mode' },
        ],
        controls: ['label'],
        defaults: { ...defaults, label: 'Example window' },
        height: 520,
        action: null,
        code: 'const canvas = new HksCanvas();\nconst window = new HksWindow().label(title, icon);\ncanvas.append(window);\nconst lifetime$ = merge(\n  canvas.connect$(camera$, variables$, mode$),\n  window.connect$(windowView$),\n);',
        create: ({ args$, variant }) => {
            const element = new HksCanvas();
            const window = new HksWindow().label('Example window', 'M5 4h14v16H5z');
            const sections = new HksSections();
            const seams = new HksSeams();
            const toolbar = new HksToolbar().categories(categoriesOf(Object.values(programs)));
            const navigator = new HksNavigator();
            toolbar.slot = 'launcher';
            navigator.append(toolbar);
            navigator.slot = 'chrome';
            element.append(sections, window, seams, navigator);
            const gestures$ = window.gestures$.pipe(share());
            const frame = {
                x: 30,
                y: 90,
                z: 1,
                width: variant === 'narrow' ? 180 : 250,
                height: 230,
            };
            const frame$ = gestures$.pipe(
                scan(
                    (frame: Frame, event) =>
                        event.kind === 'move'
                            ? moved(frame, event.dx, event.dy)
                            : event.kind === 'resize'
                              ? resized(frame, event.edge, event.dx, event.dy)
                              : frame,
                    frame,
                ),
                startWith(frame),
            );
            const camera$ = element.gestures$.pipe(
                scan(
                    (camera, event) =>
                        event.kind === 'pan'
                            ? panned(camera, event.dx, event.dy)
                            : zoomedAround(camera, event.factor, event.at),
                    IDENTITY,
                ),
                startWith(IDENTITY),
                shareReplay({ bufferSize: 1, refCount: true }),
            );
            const linked$ = seams.toggles$.pipe(
                scan(linked => !linked, false),
                startWith(false),
            );
            const open$ = navigator.toggles$.pipe(
                scan(open => !open, false),
                startWith(false),
            );
            return {
                element,
                run$: merge(
                    gestures$.pipe(
                        filter(event => event.kind === 'quit'),
                        take(1),
                        switchMap(() => window.disappear$()),
                        tap(() => window.remove()),
                    ),
                    element.connect$(camera$, of(new Map()), of(variant === 'state')),
                    window.connect$(
                        combineLatest([
                            frame$,
                            window.selectionToggles$.pipe(
                                scan(selected => !selected, variant === 'selected'),
                                startWith(variant === 'selected'),
                            ),
                        ]).pipe(
                            map(([frame, selected]) => ({
                                kind: 'floating',
                                frame,
                                focused: true,
                                selected,
                            })),
                        ),
                        of([
                            {
                                id: 'example',
                                name: 'Example',
                                colour: 'var(--accent)',
                                users: 1,
                                current: true,
                                kept: true,
                            },
                        ]),
                        of(null),
                        of(null),
                        of(variant === 'state'),
                    ),
                    args$.pipe(
                        tap(args => {
                            window.label(args.label, 'M5 4h14v16H5z');
                        }),
                    ),
                    sections.connect$(
                        of([
                            {
                                id: 'section-1',
                                name: 'An isolated workspace',
                                rects: [
                                    { x: 12, y: 64, width: 290, height: 130 },
                                    { x: 12, y: 194, width: 150, height: 158 },
                                ],
                            },
                        ]),
                    ),
                    seams.connect$(
                        linked$.pipe(
                            map(linked => [
                                {
                                    a: 'one',
                                    b: 'two',
                                    x: 280,
                                    y: 205,
                                    vertical: true,
                                    linked,
                                    z: 5,
                                },
                            ]),
                        ),
                    ),
                    toolbar.connect$(),
                    navigator.connect$(
                        of({
                            windows: [{ x: 40, y: 35, width: 90, height: 70 }],
                            sections: [],
                            view: { x: 0, y: 0, width: 240, height: 140 },
                        }),
                        of('100%'),
                        open$,
                        of({ undo: true, redo: false }),
                        of(variant === 'state'),
                    ),
                ),
                events$: merge(
                    element.selects$.pipe(
                        map(({ phase, event }) =>
                            recorded('select', { phase, x: event.clientX, y: event.clientY }),
                        ),
                    ),
                    gestures$.pipe(map(event => recorded('window', event))),
                    sections.gestures$.pipe(map(event => recorded('section', event))),
                    seams.toggles$.pipe(map(event => recorded('seam', event))),
                    toolbar.launches$.pipe(map(id => recorded('launch', id))),
                    navigator.zooms$.pipe(map(command => recorded('zoom', command))),
                    navigator.edits$.pipe(map(edit => recorded('edit', edit))),
                ),
            };
        },
    },
    {
        id: 'palette',
        title: 'Command palette',
        group: 'Workspace',
        description:
            'Searchable commands in groups, with icons, shortcuts, keyboard navigation and argument completion. Open the preview to try it.',
        elements: ['hks-palette'],
        variants: normal,
        controls: [],
        defaults,
        height: 450,
        action: 'Open palette',
        code: 'const palette = new HksPalette();\nconst lifetime$ = palette.connect$(commands$, open$);\nconst requests$ = palette.picks$;',
        create: ({ actions$ }) => {
            const element = new HksPalette();
            const picks$ = element.picks$.pipe(share());
            const open$ = merge(
                actions$.pipe(map(() => true)),
                element.closes$.pipe(map(() => false)),
                picks$.pipe(map(() => false)),
            ).pipe(startWith(false), shareReplay({ bufferSize: 1, refCount: true }));
            return {
                element,
                run$: element.connect$(
                    of([
                        {
                            id: 'find',
                            label: 'Find a ticket…',
                            hint: 'find …',
                            keyword: 'find',
                            group: 'Capture',
                            icon: ICONS.search,
                        },
                        {
                            id: 'undo',
                            label: 'Undo',
                            hint: '⌘Z',
                            keyword: null,
                            group: 'Edit',
                            icon: ICONS.undo,
                        },
                        {
                            id: 'new-ticket',
                            label: 'New ticket',
                            hint: '',
                            keyword: null,
                            group: 'Create',
                            icon: ICONS.add,
                        },
                        {
                            id: 'new-note',
                            label: 'New note',
                            hint: '',
                            keyword: null,
                            group: 'Create',
                            icon: null,
                        },
                    ]),
                    open$,
                ),
                events$: picks$.pipe(map(pick => recorded('pick', pick))),
            };
        },
    },
    {
        id: 'section-drawing',
        title: 'Draw a section',
        group: 'Workspace',
        description:
            'Drag from either corner with mouse or touch. Release to finish; Escape, right-click or pointer cancellation discards the preview. Tiny taps keep drawing armed. Nothing is saved by this fixture.',
        elements: ['hks-section-drawing'],
        variants: [
            { id: 'ready', title: 'Ready' },
            { id: 'drawing', title: 'Painting preview' },
            { id: 'erase', title: 'Erase area' },
            { id: 'select', title: 'Select programs' },
        ],
        controls: [],
        defaults,
        height: 380,
        action: 'Draw again',
        code: 'const drawing = new HksSectionDrawing();\nconst state$ = requests$.pipe(scan(reduceDrawing, idleDrawing));\nconst lifetime$ = drawing.connect$(state$);\n// Commit the done rectangle as one workspace action.',
        create: ({ actions$, variant }) => {
            const element = new HksSectionDrawing();
            const events$ = element.changes$.pipe(share());
            const tool =
                variant === 'erase'
                    ? ('erase' as const)
                    : variant === 'select'
                      ? ('select' as const)
                      : ('paint' as const);
            const initial =
                variant !== 'ready'
                    ? {
                          mode: 'drawing' as const,
                          tool,
                          start: { x: 30, y: 80 },
                          at: { x: 310, y: 260 },
                      }
                    : { mode: 'ready' as const, tool };
            const state$ = merge(
                actions$.pipe(map((): DrawingAction => ({ kind: 'start', tool }))),
                events$,
                fromDocumentEvent$('keydown').pipe(
                    filter(event => event.key === 'Escape'),
                    map((): DrawingAction => ({ kind: 'cancel' })),
                ),
            ).pipe(scan(reduceDrawing, initial), startWith(initial));
            return {
                element,
                run$: element.connect$(state$),
                events$: events$.pipe(map(event => recorded(event.kind, event))),
            };
        },
    },
    {
        id: 'selection',
        title: 'Program selection',
        group: 'Workspace',
        description:
            'Selection highlights and actions. In the app, dragging a selected title bar raises and moves the selection together with one snap offset and one undo step. This fixture previews the action bar; the Workspace chrome story previews the outline. Copy keeps a temporary snapshot; Paste places a copy without saving a blueprint. Save as blueprint is a separate action. Delete closes selected programs in one undoable step. All requests stay in this fixture.',
        elements: ['hks-selection'],
        variants: [
            { id: 'selected', title: 'Programs selected' },
            { id: 'copied', title: 'Copied programs' },
            { id: 'gates', title: 'Gates that can be a component' },
            { id: 'empty', title: 'No selection' },
        ],
        controls: [],
        defaults,
        height: 380,
        action: null,
        code: 'const selection = new HksSelection();\nconst lifetime$ = selection.connect$(view$);\n// Fold selection.changes$ into copy, paste, save, component, delete and clear requests.',
        create: ({ variant }) => {
            const element = new HksSelection();
            const events$ = element.changes$.pipe(share());
            const seed = {
                count: variant === 'empty' ? 0 : 2,
                copied: variant === 'copied',
                boxable: variant === 'gates',
            };
            const view$ = events$.pipe(
                scan(
                    (view, command) =>
                        command === 'clear' || command === 'delete'
                            ? { ...view, count: 0 }
                            : command === 'copy'
                              ? { ...view, copied: true }
                              : view,
                    seed,
                ),
                startWith(seed),
            );
            return {
                element,
                run$: element.connect$(view$),
                events$: events$.pipe(map(command => recorded(command, command))),
            };
        },
    },
    {
        id: 'welcome',
        title: 'Welcome',
        group: 'Workspace',
        description:
            'What an empty canvas offers: the guided tour, which places a script that opens and wires a few windows with you, and the blueprint gallery. It steps aside as soon as a window is open. Clicks are logged here.',
        elements: ['hks-welcome'],
        variants: [
            { id: 'empty', title: 'Empty canvas' },
            { id: 'windows', title: 'Windows open' },
        ],
        controls: [],
        defaults,
        height: 560,
        action: null,
        code: 'const welcome = new HksWelcome();\nconst lifetime$ = welcome.connect$(workspace$.pipe(map(({ processes }) => welcomeOf(processes.length))));\nconst tours$ = welcome.tours$; // says tour in the terminal',
        create: ({ variant }) => {
            const element = new HksWelcome();

            return {
                element,
                run$: element.connect$(of(welcomeOf(variant === 'windows' ? 1 : 0))),
                events$: merge(
                    element.tours$.pipe(map(() => recorded('tour', 'Take the tour'))),
                    element.everything$.pipe(map(() => recorded('gallery', 'Browse blueprints'))),
                ),
            };
        },
    },
    {
        id: 'gallery',
        title: 'Blueprint gallery',
        group: 'Workspace',
        description:
            'Every blueprint behind one launcher key: tabs by what it is for, Create filtered by medium, each card with its footprint and a size read off its window count. With one window selected, the recipes it can take come first, each card showing only what it would add onto that window. A pick starts placing, or places beside the selection; here it is logged.',
        elements: ['hks-gallery'],
        variants: [
            { id: 'create', title: 'Create' },
            { id: 'daily', title: 'Daily' },
            { id: 'learn', title: 'Learn' },
            { id: 'attaching', title: 'Learn, a sketch selected' },
            { id: 'mine', title: 'Mine, empty' },
        ],
        controls: [],
        defaults,
        height: 640,
        action: null,
        code: "const gallery = new HksGallery();\nconst state$ = gallery.changes$.pipe(scan(reduceGallery, startGallery), startWith(startGallery));\nconst lifetime$ = gallery.connect$({ title: 'Blueprints', icon: ICONS.blueprint }, combineLatest([state$, blueprints$]).pipe(map(([state, saved]) => galleryView(state, STARTERS, saved.items))), opens$);\nconst picks$ = gallery.changes$.pipe(filter(change => change.kind === 'pick'));",
        create: ({ variant }) => {
            const element = new HksGallery();
            const tab = isGalleryTab(variant)
                ? variant
                : variant === 'attaching'
                  ? 'learn'
                  : 'create';
            const attaching = attachingOf(
                STARTERS,
                variant === 'attaching'
                    ? {
                          id: 'sketch-1',
                          name: 'sketch 1',
                          program: 'sketch',
                          store: 'sketch-1',
                          clock: 'timeline',
                      }
                    : null,
            );
            const seed = { ...startGallery, tab };
            const events$ = element.changes$.pipe(share());

            return {
                element,
                run$: element.connect$(
                    { title: 'Blueprints', icon: ICONS.blueprint },
                    events$.pipe(
                        scan(reduceGallery, seed),
                        startWith(seed),
                        map(state => galleryView(state, STARTERS, [], attaching)),
                    ),
                    timer(50),
                ),
                events$: events$.pipe(
                    map(change =>
                        recorded(
                            change.kind,
                            change.kind === 'pick' ? change.id : JSON.stringify(change),
                        ),
                    ),
                ),
            };
        },
    },
    {
        id: 'caption',
        title: 'Caption',
        group: 'Workspace',
        description:
            "A tour's sentence, with Next (→) and End (Esc). A script puts it there with say, and spot dims everything but a window or one of its rows and hangs the sentence beside it; Spotted spots a stand-in window. Next and End are logged.",
        elements: ['hks-caption'],
        variants: [
            { id: 'default', title: 'Default' },
            { id: 'spotted', title: 'Spotted' },
        ],
        controls: [],
        defaults,
        height: 260,
        action: null,
        code: "const caption = new HksCaption();\nconst lifetime$ = caption.connect$(view$); // { text, shown, key, speaker, spot }\nconst asks$ = caption.changes$; // { kind: 'next' | 'end', key, speaker }",
        create: ({ variant }) => {
            const caption = new HksCaption();
            const target = document.createElement('div');
            target.setAttribute('data-spot-demo', '');
            target.textContent = 'A window';
            target.style.cssText =
                'position: absolute; inset: 24px auto auto 24px; padding: 32px 48px; background: var(--panel); border: 1px solid var(--edge); border-radius: 18px; color: var(--label);';
            const element = document.createElement('div');
            element.style.cssText = 'position: relative; block-size: 100%; min-block-size: 220px;';
            element.append(...(variant === 'spotted' ? [target] : []), caption);

            return {
                element,
                run$: caption.connect$(
                    of({
                        text: 'This vortex breathes: it swells and settles once a loop.',
                        shown: true,
                        key: 'tour',
                        speaker: null,
                        spot:
                            variant === 'spotted'
                                ? { selector: '[data-spot-demo]', part: null }
                                : null,
                    }),
                ),
                events$: caption.changes$.pipe(map(ask => recorded(ask.kind, ask))),
            };
        },
    },
    {
        id: 'said-tip',
        title: 'Said tip',
        group: 'Workspace',
        description:
            'Hold Option (Alt) over any control in a window and this says the command that sets it to what it holds now, the line a script or the terminal would use; a control another state plays says what plays it. Here it cycles through three.',
        elements: ['hks-said-tip'],
        variants: normal,
        controls: [],
        defaults,
        height: 160,
        action: null,
        code: "const tip = new HksSaidTip();\nconst lifetime$ = tip.connect$(view$); // from tip.pointed$, the window's surface and partLines",
        create: () => {
            const element = new HksSaidTip();
            const lines: readonly (readonly string[])[] = [
                ['set "voice 1".humanise 1'],
                ['set "sketch 1".theme ice'],
                ['# follows, so set cannot reach it: strength ← Rhythm ← Swell'],
            ];

            return {
                element,
                run$: element.connect$(
                    timer(0, 1600).pipe(
                        map((index): TipView => ({
                            lines: lines[index % lines.length] ?? [],
                            x: 24,
                            y: 24,
                        })),
                    ),
                ),
                events$: EMPTY,
            };
        },
    },
    {
        id: 'pin-drag',
        title: 'Pinning a control',
        group: 'Workspace',
        description:
            "Drag a control's name out of any window onto an Output and it is pinned there, to play the piece from its stage; drag a pinned name off the stage to let it go. The chip says where the drop would go. Here it cycles through its states.",
        elements: ['hks-pin-drag'],
        variants: normal,
        controls: [],
        defaults,
        height: 160,
        action: null,
        code: 'const pins = new HksPinDrag();\nconst lifetime$ = pins.connect$(chip$); // from pins.drags$ and the workspace\nconst drops$ = pins.drags$; // a drop on an Output is a pin action',
        create: () => {
            const element = new HksPinDrag();
            const chips: readonly PinChip[] = [
                { ...chipText('glow', null, false, false), x: 24, y: 24 },
                { ...chipText('glow', 'output 1', false, false), x: 24, y: 24 },
                { ...chipText('glow', null, true, false), x: 24, y: 24 },
            ];

            return {
                element,
                run$: element.connect$(
                    timer(0, 1600).pipe(map(index => chips[index % chips.length] ?? null)),
                ),
                events$: element.drags$.pipe(map(drag => recorded(drag.phase, drag))),
            };
        },
    },
    {
        id: 'stage',
        title: 'Stage',
        group: 'Workspace',
        description:
            "An Output's controls: play and Listen for its clock and every sound, the controls pinned from other windows, and the frame strip and export behind a second tab. A pin is drawn from its window's own surface, and a change to it is that window's change.",
        elements: ['hks-stage'],
        variants: [
            { id: 'pinned', title: 'Pinned' },
            { id: 'empty', title: 'Nothing pinned' },
        ],
        controls: [],
        defaults,
        height: 260,
        action: null,
        code: 'const stage = new HksStage();\nconst lifetime$ = stage.connect$(playing$, listening$, view$, pinned$);\nconst asks$ = merge(stage.toggles$, stage.listens$, stage.views$);',
        create: ({ variant }) => {
            const element = new HksStage();
            const pins = new HksProperties();
            pins.slot = 'pins';
            element.append(pins);
            const rows: readonly PinRow[] =
                variant === 'empty'
                    ? []
                    : [
                          {
                              pin: { store: 'cells', part: 'feed' },
                              window: 'life-1',
                              name: 'Cells',
                              property: {
                                  kind: 'range',
                                  id: 'feed',
                                  label: 'feed',
                                  value: 0.4,
                                  min: 0,
                                  max: 1,
                                  step: 0.01,
                                  text: '0.40',
                              },
                          },
                          {
                              pin: { store: 'glow', part: 'knob.k2' },
                              window: 'shader-2',
                              name: 'Glow',
                              property: {
                                  kind: 'range',
                                  id: 'knob.k2',
                                  label: 'strength',
                                  value: 0.55,
                                  min: 0,
                                  max: 1,
                                  step: 0.01,
                                  text: '0.55',
                              },
                          },
                      ];

            return {
                element,
                run$: merge(
                    element.connect$(
                        element.toggles$.pipe(
                            scan(playing => !playing, false),
                            startWith(false),
                        ),
                        element.listens$.pipe(
                            scan(on => !on, false),
                            startWith(false),
                        ),
                        element.views$.pipe(startWith<StageView>('stage')),
                        of(rows.length),
                    ),
                    pins.connect$(of(pinSections(rows))),
                ),
                events$: merge(
                    element.toggles$.pipe(map(() => recorded('toggle', 'play'))),
                    element.listens$.pipe(map(() => recorded('listen', 'toggled'))),
                    element.views$.pipe(map(view => recorded('view', view))),
                    pins.changes$.pipe(map(change => recorded('pin', change))),
                ),
            };
        },
    },
    {
        id: 'notice',
        title: 'Notice',
        group: 'Workspace',
        description:
            'A quiet note at the top of the screen when an undo or redo acts on something that may be out of view, naming the step it took. It shows for a moment and fades; here it repeats.',
        elements: ['hks-notice'],
        variants: normal,
        controls: [],
        defaults,
        height: 160,
        action: null,
        code: "const notice = new HksNotice();\nconst lifetime$ = notice.connect$(view$); // { text: 'Undid: Placed blueprint Groovebox', shown: true }",
        create: () => {
            const element = new HksNotice();

            return {
                element,
                run$: element.connect$(
                    timer(0, NOTICE_MS).pipe(
                        map((index): NoticeView => ({
                            text:
                                index % 4 < 2
                                    ? 'Undid: Placed blueprint Groovebox'
                                    : 'Redid: Set Tone cutoff and 1 more',
                            shown: index % 2 === 0,
                        })),
                    ),
                ),
                events$: EMPTY,
            };
        },
    },
    {
        id: 'terminal',
        title: 'Terminal',
        group: 'Workspace',
        description:
            'The whole session in words: type a command, Tab completes, ↑ and ↓ recall, ` toggles it. Here it speaks to a sample workspace, and what each command would ask of the session is logged instead of done.',
        elements: ['hks-terminal'],
        variants: normal,
        controls: [],
        defaults,
        height: 420,
        action: null,
        code: 'const terminal = new HksTerminal();\nconst lifetime$ = terminal.connect$(terminalView$);\n// terminalOf turns terminal.changes$ into the fold and the requests: runs, signals, documents and placements.',
        create: () => {
            const element = new HksTerminal();
            const world: World = {
                workspace: defaultWorkspace({ width: 1400, height: 900 }, inputsFor),
                clocks: new Map(),
                blueprints: STARTERS.map(({ id, name, end }) => ({
                    id,
                    name,
                    ...(end === undefined ? {} : { end }),
                })),
                surfaces: new Map(),
                documents: {
                    tickets: new Map(),
                    agendas: new Map(),
                    paintings: new Map(),
                    settings: new Map(),
                    terminals: new Map(),
                    notes: new Map(),
                },
                now: 0,
                steps: { labels: [], cursor: 0 },
            };
            const heard$ = element.changes$.pipe(
                map(ask =>
                    ask.kind === 'submit'
                        ? { ask, said: said(ask.text, world) }
                        : { ask, said: null },
                ),
                share(),
            );
            const opened: TerminalEvent = { kind: 'toggle' };

            return {
                element,
                run$: element.connect$(
                    heard$.pipe(
                        filter(({ ask }) => ask.kind !== 'toggle'),
                        map(({ ask, said: reply }): TerminalEvent =>
                            ask.kind === 'submit'
                                ? {
                                      kind: 'said',
                                      text: ask.text,
                                      reply: reply?.reply ?? { lines: [], error: false },
                                  }
                                : ask.kind === 'complete'
                                  ? {
                                        kind: 'completed',
                                        text: ask.text,
                                        ...completed(ask.text, world),
                                    }
                                  : ask.kind === 'recall'
                                    ? { ...ask, history: [] }
                                    : ask,
                        ),
                        scan(reduceTerminal, reduceTerminal(closedTerminal, opened)),
                        startWith(reduceTerminal(closedTerminal, opened)),
                        map(terminal => ({ ...terminal, prompt: '' })),
                    ),
                ),
                events$: heard$.pipe(
                    mergeMap(({ said: reply }) => reply?.requests ?? []),
                    map(request => recorded(request.kind, JSON.stringify(request))),
                ),
            };
        },
    },
    {
        id: 'placement',
        title: 'Placement ghost',
        group: 'Workspace',
        description:
            'A blueprint silhouette and placement hint. Click to place or right-click to cancel; requests are logged.',
        elements: ['hks-placement'],
        variants: normal,
        controls: [],
        defaults,
        height: 380,
        action: 'Show ghost',
        code: 'const placement = new HksPlacement();\nconst lifetime$ = placement.connect$(ghost$);\nconst requests$ = placement.changes$;',
        create: ({ actions$ }) => {
            const element = new HksPlacement();
            const events$ = element.changes$.pipe(share());
            const ghost = {
                name: 'A small workspace',
                section: { x: 35, y: 45, width: 300, height: 190 },
                windows: [
                    { x: 50, y: 70, width: 120, height: 140 },
                    { x: 180, y: 70, width: 140, height: 140 },
                ],
            };
            return {
                element,
                run$: element.connect$(
                    merge(
                        actions$.pipe(map(() => ghost)),
                        events$.pipe(map(event => (event.kind === 'move' ? ghost : null))),
                    ).pipe(startWith(ghost)),
                ),
                events$: events$.pipe(map(event => recorded(event.kind, event))),
            };
        },
    },
    {
        id: 'wiring',
        title: 'State sockets & wires',
        group: 'Workspace',
        description:
            'State-mode jacks and compact store selection, over the traces that run beneath the boards: right-angled, soft-cornered, lit while a jack they join is hovered. Touch keeps selectors visible and uses taller rows; geometry follows the root font size.',
        elements: ['hks-state-wiring', 'hks-state-traces'],
        variants: normal,
        controls: [],
        defaults,
        height: 270,
        action: null,
        code: '// Traces beneath the windows, jacks above them, from one view.\nconst traces = new HksStateTraces();\nconst wiring = new HksStateWiring();\nconst lifetime$ = merge(\n  traces.connect$(wiringView$, wiring.hovered$),\n  wiring.connect$(wiringView$),\n);\nconst requests$ = wiring.changes$;',
        create: () => {
            const element = document.createElement('div');
            const traces = new HksStateTraces();
            const wiring = new HksStateWiring();
            element.style.position = 'relative';
            element.style.blockSize = '100%';
            element.append(traces, wiring);
            const view$ = combineLatest([
                of({
                    all: true,
                    unit: 1,
                    rowHeight: 28,
                    groups: [],
                    sockets: [
                        {
                            key: 'output',
                            window: 'source',
                            z: 3,
                            side: 'right',
                            x: 20,
                            y: 50,
                            width: 150,
                            menu: { above: false, height: 90 },
                            title: 'Signal',
                            type: 'level',
                            colour: 'var(--accent)',
                            end: {
                                kind: 'store',
                                id: 'signal-example',
                                program: 'signal',
                                feeds: 'signal',
                            },
                            receiver: null,
                            current: 'signal-example',
                            optional: false,
                            options: [
                                {
                                    id: 'signal-example',
                                    name: 'Sine',
                                    colour: 'var(--accent)',
                                    source: 'signal',
                                    via: null,
                                    hint: '',
                                },
                            ],
                            span: [0, 1],
                            group: null,
                            hidden: false,
                        },
                        {
                            key: 'input',
                            window: 'sink',
                            z: 5,
                            side: 'left',
                            x: 250,
                            y: 140,
                            width: 150,
                            menu: { above: false, height: 90 },
                            title: 'Knob 1',
                            type: 'level',
                            colour: 'var(--accent)',
                            end: {
                                kind: 'port',
                                owner: 'window',
                                sink: 'sketch-example',
                                input: 'k1',
                                accepts: ['signal'],
                                cuttable: true,
                            },
                            receiver: null,
                            current: 'signal-example',
                            optional: true,
                            options: [
                                {
                                    id: 'signal-example',
                                    name: 'Sine',
                                    colour: 'var(--accent)',
                                    source: 'signal',
                                    via: null,
                                    hint: '',
                                },
                                {
                                    id: 'sketch-example',
                                    name: 'Sketch · Ripple',
                                    colour: 'var(--label)',
                                    source: 'sketch',
                                    via: 'picture-level',
                                    hint: 'brightness',
                                },
                            ],
                            span: [0, 1],
                            group: null,
                            hidden: false,
                        },
                    ],
                    wires: [],
                } satisfies WiringView),
                remScale$,
                coarsePointer$,
            ]).pipe(
                map(([view, unit, touch]) => {
                    const rowHeight = (touch ? 44 : 28) * unit;
                    const sockets = view.sockets.map(socket => ({
                        ...socket,
                        x: socket.x * unit,
                        y: socket.y * unit,
                        width: socket.width * unit,
                        menu: { ...socket.menu, height: socket.menu.height * unit },
                    }));
                    return {
                        all: true,
                        unit,
                        rowHeight,
                        groups: [],
                        sockets,
                        wires: wiresOf(sockets, unit, rowHeight),
                    };
                }),
            );
            return {
                element,
                run$: merge(traces.connect$(view$, wiring.hovered$), wiring.connect$(view$)),
                events$: wiring.changes$.pipe(map(event => recorded(event.kind, event))),
            };
        },
    },
];
