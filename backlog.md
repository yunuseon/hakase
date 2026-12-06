# Backlog

Work that is decided but not done, in the order it should be done. Each item
says what done looks like. When an item lands, delete it here and describe the
result in `AGENTS.md`, which says how the app _is_; this file says what is
next. An idea that is not decided yet belongs in a conversation, not here.

## Feinschliff 2: the overview

- **Scroll hints.** A scroller that has more to show fades at that edge,
  and only then, everywhere at once, so a cut-off row says there is more.
- **Readable at a distance.** Below about 35% a window draws as a card of its
  icon, name and state colour, large enough to read, and does no per-frame
  work.
- **Calm state mode.** Jacks without labels until a window is hovered;
  hovering lights its labels and wires and dims the rest further, as tracing
  does. A state chip on a store nothing else uses is a dot until it is shared
  or named.

Done when a 25-window canvas reads at a glance from fit, and state mode on it
shows one window's story at a time.

## A command language, and a terminal for the whole session

Decided: one text language for everything a client can ask, parsed in the core
(pure, tested) into the same `AppInput`s and document and workspace actions the
windows send, so every command goes through the same reducers, refusals and
undo, and the terminal adds no behaviour of its own. Its faces, in order:

1. **A drop-down terminal** (`~`): typed commands with completion and history,
   and the session's replies as text. The palette becomes its fuzzy picker and
   `hakase.run` the browser console's face of it. Names are what people read
   (store names, `sketch 2`), with an answer when a name matches two things.
2. **A door from outside**, local and in development only like the
   recordings' middleware: a shell tool sends the same commands to the live
   session, so the session can be driven with no browser pane at all.
3. **A window's text side**: the terminal narrowed to one window, showing its
   settings, what its inputs follow and the commands it sends, generic over
   every program built on `hks-properties` (`set`, `link`, `undo`), then
   commands of their own for the custom views (drums, agenda, tickets, paint),
   which is where the gaps in what can be said will show.

Done looks like placing Groovebox, retuning its filter, linking its cutoff and
closing it again, all from a shell, with each step one undo in the browser.

## Feinschliff 3: full screen and feel

- **Present a picture full screen** (Sketch, Scene, pedals, Output): browser
  full screen, live, on its clock, Esc to leave.
- **Zoom to a window** with one key, and back.
- **Motion**: a sliding highlight under the selected tab or choice, a slight
  press on controls, sections that open with a height animation, readouts that
  glide, all on the motion tokens so reduced motion turns them off.
- **Feedback for unseen actions**: a quiet note when ⌘Z or a command acts out
  of view ("Undid: Placed Groovebox").
- **New windows open in free space**, and **Tidy** nudges overlaps apart.

## Recipes that attach to what is selected

Decided with the gallery: a Learn recipe is placed today as a template with a
window of its own at each end. Next, a recipe declares its one open end ("a
sketch's knob", "a voice's volume"), and with a window of that kind selected,
picking it places only the rest, wired into the selection, so a recipe acts on
your work like a verb. Done looks like LFO on a knob placed onto a selected
sketch of your own, its signal driving that sketch's k1, one undo step.

## Pictures: one exporter, any window headless

Decided after the path tracer: every picture is already drawn once by the
shared engine and shown through `hks-image-view`, but the **sketch** still
carries its own frame strip and export, the Output's job twice, and no
picture window can drop its picture to be a module with controls only.

- **Output is the only exporter.** The sketch's Animation tab becomes one
  action, _Open in Output_, which places an Output wired to the sketch beside
  it. Saved `SketchSettings.tab` and `stripLevel` migrate (an `animation` tab
  reads as Parameters). Done when nothing outside Output imports the strip or
  the export panel.
- **Any picture window can hide its picture.** A view-only setting on Scene,
  sketch and every pedal folds the stage away and leaves the controls, so a
  patch can run as headless modules into one or more big Outputs. Gestures on
  a picture (orbit, shift-paint, the pointer) stay on the source's own picture,
  since an Output cannot know which stage of a chain a drag means. Done when a
  Light show can be laid out with every stage headless and one Output.

## Tooling

**TypeScript 7, once typescript-eslint takes it.** TypeScript 7 is out, but
typescript-eslint 8.72 accepts `typescript <6.1.0`, and 7's programmatic API is
still `unstable/*`, which typed linting is built on. Done looks like:
`typescript@^7` with typescript-eslint's typed rules still running, typecheck,
lint and tests green. Its minimatch advisory (moderate, dev-only) should clear
with the same typescript-eslint release. `@types/node` stays on 24 while
`.nvmrc` does.
