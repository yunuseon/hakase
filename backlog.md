# Backlog

Work that is decided but not done, in the order it should be done. Each item
says what done looks like. When an item lands, delete it here and describe the
result in `AGENTS.md`, which says how the app _is_; this file says what is
next. An idea that is not decided yet belongs in a conversation, not here.

## Scripts, and what they make possible

Decided after the terminal sessions: the command language becomes something
you can keep, share and run, in this order. Every step dispatches through the
same path as a typed line, so the reducers, refusals, step labels and undo
apply unchanged; a script never touches the app itself.

1. **Scripts.** A `script` program whose state is its text, one command a
   line, run in a session of its own: Run, Step (the next line), Stop, a
   `wait <seconds>` line, and the replies under it. Done looks like a script
   that places Groovebox, waits for it, sets its filter and closes the mixer,
   run in one click and taken back line by line with ⌘Z.
2. **Tours.** A script with `say "…"` lines that put a sentence on screen
   while `go`, close-ups and drawers move between windows, stepped with →.
   Done looks like a tour that ships with LFO on a knob and explains why the
   vortex breathes.
3. **Copy as commands, and share links.** A selection copied as the script
   that rebuilds it; a script shared as `#script=…`, parsed and shown, never
   run until Run is pressed. Done looks like Groovebox rebuilt in an empty
   profile from a pasted link.
4. **Live coding.** Cue lines at loop times (`@0:08 …`), fired as the
   playhead crosses them and kept as ordinary steps; the window drawer as the
   instrument; a remote control over the local network, deliberately allowed
   per session. Done looks like a set played from a phone.
5. **Lua.** A script's second mode, run in WebAssembly with no reach beyond
   a read-only world and `say(line)`, which only returns lines. Done looks like
   eight signals at eight rates made by one loop.
6. **The assistant.** A window that turns words into a proposed script with
   read-only tools (`ls`, `show`), shown with Run, Edit and Discard; the API
   key stays behind a loopback endpoint on the dev server. Done looks like
   "make the canon calmer" proposing a script that does it.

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
