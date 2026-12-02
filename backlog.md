# Backlog

Work that is decided but not done, in the order it should be done. Each item
says what done looks like. When an item lands, delete it here and describe the
result in `AGENTS.md`, which says how the app _is_; this file says what is
next. An idea that is not decided yet belongs in a conversation, not here.

## Readings: picture → level reduced on the GPU

Decided: a reading's 64 moments are reduced on the GPU to five numbers each
(red, green, blue, brightness, motion) and read back once, 1.3 KB, instead of
averaging into a 256 KB atlas read back and reduced on the CPU.
`PictureFrames` hands over readings rather than pixels. Done looks like Light
band and Noise song reading the same as before within a level in 255, with
the atlas, `readAtlas` and `cellsOf` gone.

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
