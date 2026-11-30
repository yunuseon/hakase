# Backlog

Work that is decided but not done, in the order it should be done. Each item
says what done looks like. When an item lands, delete it here and describe the
result in `AGENTS.md`, which says how the app _is_; this file says what is
next. An idea that is not decided yet belongs in a conversation, not here.

## WebGPU: what is left

The engine and every formula moved to WebGPU and WGSL (see "WebGPU and WGSL"
in AGENTS.md), and every starter and example was looked at drawing. What is not
done:

- **Compute beyond the tracer.** The tracer is faster than under WebGL now,
  through the light list, and a wavefront tracer was measured slower on this
  GPU (see "Path tracing"). What compute could still do: picture readings
  reduced on the GPU instead of read back (64 moments x 5 numbers instead of a
  256 KB atlas), which only pays once a reading wants more moments or a region
  of the picture. Particles have an item of their own below.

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

## Particles: a picture stage that follows a field

Decided: particles that move freely through a field, as a stage like Scene
(`particles`, Make, a private stage document, makes a `picture`), so they go
into pedals, Output, the strip and an export with no wiring of their own.
Smoke drifting through swirling noise, sand settling into a picture's dark
parts, sparks on a beat.

**Time is still replayed, never accumulated.** A particle has a hashed seed,
a birth time inside the loop and a lifetime, and births repeat every loop, so
the loop wraps seamlessly. Where it is at a moment is a pure function: a
compute pass integrates its path from its birth up to the moment, in fixed
steps through the field, every frame. Nothing is kept between frames, so a
scrub lands exactly and an export draws what the window showed. The cost grows
with count x steps per lifetime, which is what the GPU is for; measure it at
100k and 1M before settling the limits.

- **The field** is one of: analytic noise (curl noise, its scale and speed, a
  function of t), or a **picture input** read as a height (downhill, uphill or
  along its contours). A picture's field over the loop is the picture at 64
  moments, cooked once per recipe or loop-length change the way picture →
  level is (`pictureFrames$`), kept as a texture array and read between
  moments, so a path integrated from birth reads the field as it was then, not
  as it is now.
- **The emitter**: everywhere, the centre, a line, a ring, or the bright parts
  of the picture input. Rate, force, drag, gravity and lifetime are store
  inputs that take levels; emission can take a bit, so `sound → bit` on a drum
  machine bursts sparks on its hits.
- **Drawing**: dots tinted from the theme ramp by age or speed, and **streaks**
  drawn from the same pure path a few steps back, never from kept frames, so a
  trail needs no history and a thumbnail shows it too.
- **Not yet**: particles that react to each other (flocks). They need a
  replayed simulation like `evolve`, stepped from each birth, and wait until
  the field-following kind exists and is measured.

Done looks like a starter with smoke through curl noise and sand settling into
a sketch's dark parts, both scrubbing exactly, looping seamlessly and
exporting the same twice, and sparks struck by a drum machine through
`sound → bit`.

## Tooling

**TypeScript 7, once typescript-eslint takes it.** TypeScript 7 is out, but
typescript-eslint 8.72 accepts `typescript <6.1.0`, and 7's programmatic API is
still `unstable/*`, which typed linting is built on. Done looks like:
`typescript@^7` with typescript-eslint's typed rules still running, typecheck,
lint and tests green. Its minimatch advisory (moderate, dev-only) should clear
with the same typescript-eslint release. `@types/node` stays on 24 while
`.nvmrc` does.
