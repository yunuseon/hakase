# Backlog

Work that is decided but not done, in the order it should be done. Each item
says what done looks like. When an item lands, delete it here and describe the
result in `AGENTS.md`, which says how the app _is_; this file says what is
next. An idea that is not decided yet belongs in a conversation, not here.

## Retro: pictures that sound, a tracker, a demo, a living screen

Decided after Phosphor's chiptune, in this order:

1. **Pictures that make sound.** A voice can play a picture: a ring around
   the picture's centre is read as one cycle of its wave, at every moment of
   the loop, so a spinning doughnut sings its own shape. The rings are read on
   the GPU in the picture → level pass and turned into harmonics by a pure,
   tested function. Done looks like Phosphor's lead playing the doughnut's
   ring, its timbre turning with it.
2. **A tracker.** A pattern of notes shown as text scrolling up the old
   screen, the way '90s trackers looked, played by the voices it lists. Done
   looks like a starter whose music and whose picture are the same pattern.
3. **A demoscene intro.** A starter with a script of cues that flies the
   camera between Phosphor, the tunnel and the tracker in time with the
   chiptune, presented full screen and exported by an Output. Done looks like
   a 30-second piece that plays the same every time it runs.
4. **The Game of Life, as the showpiece.** Conway's life as an evolving
   formula, seeded from a picture (the ASCII doughnut's glyphs), drum hits
   dropping live cells, drawn through the old screen with cells that glow as
   they are born and fade as they die, and its population heard as the music
   (births strike notes). It is the one to shine: polish its look and sound
   until it is the starter the gallery opens on. Done looks like a starter
   that is worth watching for a minute without touching it, loops seamlessly
   and replays exactly.

## Scripts, and what they make possible

Decided after the terminal sessions: the command language becomes something
you can keep, share and run, in this order. Scripts, tours and their spots,
copying as commands, share links, live coding, scripts in Lua, Fennel and
JavaScript, and scripts as levels are built (see "A script is commands kept as
text", "A tour is a script that talks and waits", "A tour can point", "Copy as
commands, and share links", "Live coding", "A script can be written in Lua,
Fennel or JavaScript" and "A script can make a level" in AGENTS.md); what they make possible follows. Every step dispatches through the
same path as a typed line, so the reducers, refusals, step labels and undo
apply unchanged; a script never touches the app itself.

1. **The assistant.** A window that turns words into a proposed script with
   read-only tools (`ls`, `show`), shown with Run, Edit and Discard; the API
   key stays behind a loopback endpoint on the dev server. Done looks like
   "make the canon calmer" proposing a script that does it.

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
lint and tests green. typescript-eslint 8.74 still takes `typescript <6.1.0`,
with TypeScript 7 only from the 7.1 betas, so this waits for 7.1. `@types/node`
stays on 24 while `.nvmrc` does.
