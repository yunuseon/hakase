# hakase — working agreement

## What this project is for

A side project for visual/artsy programming. It is **not** trying to ship
features. Two things are being explored, and they rank above delivery speed,
brevity, and feature count:

1. **The orchestration logic, expressed purely in reactive functional style.**
   This is the point of the project. The sketch on screen is the excuse.
2. Generative graphics as the subject matter, rendered on the GPU.

If a change would make the app better but the orchestration less reactive, that
is a bad trade here. Say so and propose the reactive version instead.

## The backlog

`backlog.md` holds work that is decided but not done, in order, each item with
what done looks like. Read it before starting anything sizeable: the next step
is usually already planned there, and work that contradicts it needs that plan
changed first, not quietly worked around. When an item lands, delete it from
the backlog and describe the result here, in the section it belongs to; this
file says how the app is, the backlog says what is next. A new decision about
future work goes into the backlog in the same change that makes it.

## Rendering

A sketch is drawn by the shared engine (see "Image cables") from its store's
recipe, whether its own window shows it, a pedal reads it, or its strip or an
export samples it: a sketch window holds no GPU context, and there is one
definition of what a sketch looks like at a moment. Everything below is that
drawing.

The sketch renders with **WebGPU**, and a formula is **WGSL** (see "WebGPU and
WGSL" for how the engine is built and what changed from WebGL). The formula runs
in a **compute pass**, `evaluate` in `sketch.wgsl`, once per lattice point, and
writes each point's place and tint into a storage buffer; the draws read that
buffer. There are no vertex buffers: each vertex finds its point from its index.
The GPU lattice was worth 40x over a CPU loop at `dimension: 128` (0.96 ms against
38.4 ms) and makes a million points viable, so do not reintroduce one.

**A draw mode changes the primitive, not the formula.** Each sketch picks `dots`,
`lines` or `surface` in its own panel. Dots are one instanced quad per lattice
point (WebGPU draws points a pixel wide, so a dot of any size is a quad); lines
are four vertices per point (edges to the right and upper neighbours, clamped so
an edge point's missing neighbour collapses to nothing); a surface is six per
cell, two triangles. `linePoint` and `surfacePoint` turn a vertex index into the
point it stands for. The formula was evaluated once per point before any of them
runs, so every formula works in every mode, none knows which one it is in, and a
surface no longer evaluates it six times per cell as the WebGL vertex shader
did. `DRAW_MODES`' order is the mode integer in the frame, matched by `MODE_*`
constants in `sketch.wgsl`.

**A setting exists only in the mode it affects.** Dot size and depth size the
dots' quads and nothing else, so they belong to `dots` alone. `DrawStyle` is a
union discriminated by `mode`, and only `DotStyle` carries `baseSize` and
`depthScalar`, so reading them in lines mode is a type error rather than a dead
slider. The panel follows the type: `panelParams` builds only the selected mode's
own `DrawStyle` from the flat `Panel`, and `sceneSections` leaves out every row
that belongs to another mode. The `Panel` keeps their values while they are not
shown, so switching back to dots restores the size you left. A new
mode-specific knob is a field on its member of the union plus a row only that
mode's sections list, never an optional field on all of them.

**The sketch is a real 3D space.** A formula returns a point, not a screen
position, and the camera is computed **in the shader**, because a formula may
script it: beside `formula` it can define `fn camera(t: f32) -> Camera` returning
`Camera(eye, centre, up)` (`target` is a reserved word in WGSL). `adapterFor`
detects it the way it detects a `vec4f` return and appends `fn view(t: f32) -> Camera`
that calls it, or a default that looks
straight down -z from `REFERENCE_DISTANCE` with y up — chosen so the z = 0
plane's -1..1 square exactly fills the shorter side, which is why a flat
formula still looks flat. Each sketch picks a **fit** for
that square, named after CSS `object-fit`: `contain` (the default, the square
fits the shorter side and a wide canvas shows more), `cover` (it fills the
longer side and the overflow is cropped, still undistorted) and `stretch` (x and
y scaled alike whatever the aspect, so it fills the canvas squashed, like the
flat sketch used to). `FITS` is a closed list, so a new mode is one entry and a
case in `scales`. It is purely a projection setting — formulas, the axes and the
pointer ray all follow it unchanged, because `aim()` reads the scale back out of
the frame's `projection`. TypeScript only supplies `frame.projection` (the
pure `projection(aspect)` in `model/sketch/space.ts`, 25° field of view,
computed in `prepare` because it changes only with size) and `frame.orbit`. A camera that a
formula scripts loops with the playhead like everything else, so a shot loops
seamlessly; the old turntable switch is just one such camera and is gone.

**The viewer's drag sits on top of whatever camera there is.** Each sketch keeps
its own `Orbit` (yaw, pitch, distance) in its settings, advanced by `reduceOrbit`:
drag to turn, wheel to dolly, double-click or the **reset view** button to reset.
The button is disabled while the orbit is already the default (`sameOrbit`). The
orbit is saved with the window like every other setting.
`orbited()` in `sketch.wgsl` applies it around the camera's centre using the
camera's **own** `up` as the pole, not world y, so a scripted camera with z up
(terrain's) orbits the right way, and the default camera with no drag is
reproduced exactly. `eyeOf` falls back to an arbitrary side vector when the
camera looks straight along `up`, rather than producing NaN.

The **axes** switch draws x red, y green, z blue, ticks every 0.5 and the -1..1
square at z = 0. It is a draw of the **same module**, its own `axisVertex`
entry, not a module of its own: the view comes from the formula's camera and
the axes bend through its `space()`, so a separate module would have to be
compiled per formula. `axisPoint` derives each line from the vertex index, so
`AXIS_VERTICES` in `drawing.ts` must match its tables.

**The axes are drawn in the formula's space, not the world's.** Every axis point
goes through `placed()`, the same mapping the lattice's points take, so in polar
space the x axis is a circle and the square becomes a ring, in spherical the x
axis is the equator — and a formula's own `space()` bends them too. A mapped
straight line is only straight at its ends, so each of the seven lines (three
axes, four sides of the square) is drawn as `AXIS_PIECES` short pieces. In a
wrapping space the x axis stops at ±1, because past that it would lap itself.

**Lattice and space reshape a formula from either side.** The `evaluate` pass runs
`index → sampled(uv) → formula → placed(v) → camera`, and both ends are per-sketch
pickers with an optional formula hook, detected and appended by `adapterFor` like
`camera()`:

- **Lattice** (`LATTICES`: grid, polar, hex, jitter) decides where the samples
  are, with **focus** as a power curve that bunches them toward the middle or the
  edges while keeping their order, so lines and surfaces stay intact. Jitter
  hashes the integer cell, so it holds still from frame to frame. A formula may
  define `fn lattice(uv: vec2f, index: f32, count: f32) -> vec2f` to place them itself;
  `builtinLattice` reads its cell and step from private globals `sampledAt` fills,
  because the hook's signature has no room for them.
- **Space** (`SPACES`: cartesian, polar, cylindrical, spherical) reads the
  returned point in another coordinate system, with x always the coordinate that
  goes around, so a flat formula wraps without being rewritten. A formula may
  define `fn space(p: vec3f) -> vec3f` instead.

**Wrapping closes the seam.** When x goes all the way around (a polar lattice or
any non-cartesian space, `wraps()`), lines and triangles connect the last
column back to the first (the frame's wrap flag), and a surface draws one extra column of
cells, so `vertexCount` takes the wrap too. A custom `lattice()` or `space()` is
not known to wrap unless the formula says so with `const WRAPS = true;`, which
`createSketch` reads into `Sketch.wraps`; without it there is no seam closing. `sunflower` and `ribbon` are the
worked examples of the two hooks.

A sketch's **lens** is `perspective` or `orthographic` (`LENSES`, its index is
the frame's lens). Orthographic has no distance to shrink with, so `lensScale()` turns the
viewer's dolly into a zoom of the picture; its rays are parallel and start under
the cursor, which `aim()` handles; and nearness is the dolly too, not
the reference distance over w, which would be a constant 4.5 and blow every dot up.

**Trails** fade the last frame into the backdrop instead of clearing it: before
the lattice, a `fadeVertex` draw covers the target with one triangle of the
ramp's first colour at `1 - trails` alpha, with the depth test off so last
frame's depth cannot keep it from covering. It needs the last frame kept: the
render pass loads the multisampled colour target rather than clearing it, and
stores it again. A prepare marks every entry `fresh`, whose next frame clears,
so changing a setting starts the trails afresh.

**Dot size has two parts that must stay apart.** Zoom scales a dot in
proportion — `uReference / reach` in perspective, the dolly in orthographic —
so the dot slider means its value at the camera's target. Depth then
exaggerates only nearness to that target plane, `(reach / w)` raised to
`3 × depth` and capped at 3×. Raising the camera's whole distance to that power,
as it first did, made a zoomed-out sketch's dots shrink to nothing: at distance
7 with depth 1.37 they were half a pixel. A pinch over a sketch is ctrl+wheel and
is left to the canvas zoom.

**The depth test is on in every mode**, which is load-bearing: points live in
space, so what is in front is decided by real depth. A dot's soft edge is the
trap — a translucent fragment still writes depth and punches a fringe through
whatever is drawn after it — so the fragment shader discards below half
coverage, except for dots under `SMALL_DOT` pixels, too small to show a fringe,
which would otherwise lose half of themselves and all but vanish. Larger dots
are a little crisper for it. The surface is lit from a flat
normal, `cross(dFdx(p), dFdy(p))` of the formula's output, and lighting uses
`abs`, because a lattice has no outside. Each corner is evaluated on its own, so
a surface costs six formula calls per cell; formulas that cover a full period
(torus, klein, trefoil) show a one-cell seam, because nothing tells the lattice
to wrap.

The formulas that used to project themselves (torus, klein, trefoil, bloom,
terrain) no longer do: they return the shape and leave the camera to the
camera. Trefoil and terrain are the worked examples of `camera()`: the knot holds
still while its camera circles it, and the terrain's camera hangs low with z as
up and looks across the hills.

**A formula has more to work with than its arguments.** Three things reach it
besides `x`, `y` and `t`, and all three cost a formula nothing unless it reads them:

- **Knobs** `k1`–`k4`, plain `f32` uniforms in [0, 1], set by four sliders in
  each sketch's own parameter bar. They are `PanelParams.knobs`, per process like
  every other setting, so two sketches of one formula can sit at different
  settings. Each is a uniform binding of its own (group 1, bindings 0 to 3),
  rather than one `vec4f`, so a formula reads them by their plain names and the
  compiler can say which it reads.

    **A sketch shows only the knobs its formula reads**, and it asks the compiler
    rather than the text: `knobsRead` builds each entry point (`evaluate`, and
    `advance` and `seed` for a formula that evolves) with an **automatic layout**,
    which keeps only the bindings that entry reads, and finds which of the sixteen
    sets of knob bindings makes a valid bind group for it, one error scope each.
    A regex over the source would be fooled by comments, by a `k1` that only feeds
    dead code, and by a local that shadows the uniform; the probe is not (checked
    in the browser on exactly those). The real pipelines use explicit layouts with
    every binding, so they never depend on what a formula reads. It follows
    `checked$`, the engine's cached check of the formula, which keeps the last
    knobs that compiled, so a broken edit leaves
    the rows as they were, and typing `k3` into a formula brings its slider up as
    soon as the edit compiles. A hidden row keeps
    its value.

    **A knob can move by itself.** Each one has a motion, `CYCLES` = still, 1, 2,
    4 or 8 swings per loop, and `knobAt` sweeps it from 0 up to its slider's value
    and back. Whole numbers only, so a moving knob ends each loop where it began
    and a loop still loops. The knob values are written in `drawFrame`, every frame, not
    in `prepare`, because a moving knob changes with the playhead rather than with
    its settings.

    **A knob can follow a signal** instead (see "Signals"). What it follows
    is the sketch's **store's** link (`Documents.sketchLinks`, read through
    `linkedDriver$`), not its window's, so a picture a pedal reads keeps moving
    with the sketch's window closed (see "Image cables"). `knobValue` picks
    for each knob: a bound signal's value at the playhead, or the slider and its
    motion. The bound signals travel in `PanelParams.signals`, beside the panel
    rather than in it, so the live sketch, the thumbnails and an export all draw
    the same frame; a bound knob's row shows **follows**, with its slider and
    motion disabled but kept for when it is let go.

- **The pointer, in world space.** TypeScript sends only the mouse's clip-space
  position (`frame.pointer`, from `pointerAt`) and whether it is pressed; the vertex
  shader turns that into what a formula reads, because only the shader knows the
  camera a formula may script. `aim()` inverts the projection for that one
  screen point to get a ray (`pointerOrigin`, `pointerDirection`) and intersects
  it with z = 0 to get `pointer`, a `vec2` on the ground, so a 2D formula's
  `pointer - vec2(x, y)` stays under the cursor at any camera angle. A ray that
  misses the ground aims at a point `HORIZON` away instead of infinity, with
  `pointerOnGround` at 0; there is no memory of the last hit, because shader
  globals do not outlive a draw. `pointerDistance(p)` is a prelude helper for
  3D shapes.

    **`pointer` is in the formula's own coordinates**, not the world's. In a
    non-cartesian space the ray is met with the sheet z = 0 maps to — the ground
    for polar, a cylinder of `CYLINDER_RADIUS` or a ball of `SPHERE_RADIUS` — and
    that point is mapped back, so `pointer - vec2(x, y)` stays under the cursor
    in every built-in space and `lens`, `vortex` and `magnet` needed no change.
    `pointerOnGround` is 1 when the ray meets that sheet; a miss takes its
    nearest approach. A formula's own `space()` has no inverse, so the adapter's
    `ownSpace()` keeps it on the ground point; `pointerNear(x, y)` measures
    through `placed()` in the world and works there too, at the cost of assuming
    z = 0.

    These are **private globals filled by `begin()`**, not uniforms, and
    `camera()` runs before `aim()`, so a camera that reads the pointer sees it
    unset — aiming needs the camera, and that order cannot be flipped.

    **Shift-drag is a press**, `pointerDown`; a plain drag still orbits. Both
    gestures come from the same `pointerdown`, split by an `accepts` predicate
    that `pointerDelta$` and `pointerDrag$` in `shared/drag.ts` now take, so the
    press never also turns the camera. Moving the mouse is a fourth input to the
    frame `combineLatest`, so it redraws a paused sketch without re-preparing it.

- **A tint.** A formula may be declared `fn formula(...) -> vec4f` and return a
  fourth value that picks the theme colour by itself; depth then only sizes dots
  and orders the surface. `sketch.wgsl` calls `point(...)`, and `adapterFor`
  appends the matching definition after the formula: a `vec3f` formula gets its
  depth copied into the tint, so every existing formula is unchanged. The
  adapter goes **after** the formula so error line numbers still match the
  editor's.

The examples split the three apart: `lens` uses only `pointer`; `peaks` and
`flow` use only a tint (a sum's sign, a heading); `vortex` and `magnet` use both,
plus knobs. `FORMULA_GUIDE` documents them.

**A tint near 0 is invisible.** The ramp's first entry is also the canvas
backdrop, so low tints fade into it, and on `paper` everything below about 0.5 is
pale. The examples keep their tints in roughly 0.3 to 1 with
`0.65 + 0.35 * sin(...)` rather than `fract(...)`, which also avoids a hard colour
seam where the fraction wraps.

**A formula can keep state.** With `fn evolve(x: f32, y: f32, t: f32) -> vec4f` every
lattice point keeps a `vec4f` from one step to the next: `evolve` returns the next value from
`state()` and `neighbour(dx, dy)` (wrapping), `initial(x, y)` seeds it, and
`formula` reads `state()` to place and tint the point. `tank` (the wave
equation) and `coral` (Gray-Scott) are the worked examples.

- **A step is an entry of the same module,** `advance` (and `seed` for the
  start), like the axes and the trail fade, not a module of its own: it needs
  the whole prelude a formula can call (lattice, space, pointer, camera, knobs),
  and a second module would mean compiling every formula twice. It is a compute
  dispatch, one invocation per lattice point, reading `stateIn` and writing
  `stateOut`, two storage buffers of `side x side` `vec4f`s (side = 2 x lattice)
  that swap each step by swapping bind groups. A replay goes out a few hundred
  steps per submit (`evolve` in `drawing.ts`), each step with its own frame and
  knob values in a ring of 256-byte uniform slots read by dynamic offset, since
  a value written between two dispatches of one submit would reach both.
- **Time is replayed, never accumulated.** The state at time t is `evolve`
  applied `stepAt(t, seconds, steps)` times from `initial`, at 60 steps a second
  or a formula's `const STEPS`. Playing steps forward; scrubbing back or
  looping replays from the start (`evolutionTo`), so a moment always looks the
  same, and the strip and an export can show it. Which texture holds the state
  after a run is parity, so the plan carries it (`Evolved.front`) and the
  buffers carry no mutable index. A jump to the end of Coral's 8 s loop replays
  about 3,800 steps in a third of a second; a loop restart is a few steps.
- **The state buffers are a resource keyed by formula and lattice size**
  in the engine: kept across every other change, so a knob or a camera drag
  never resets the simulation, and released when either changes. The engine
  keeps one per store and **lane**: the live window and any pedal share the
  default lane, and a strip draws in its own (`lane: 'strip'`), or its replay
  from the first tile would throw the live simulation back every frame. An
  export has an engine of its own.
- **Thumbnails replay once per render**, left to right, drawing each tile as the
  replay passes its moment. Because that can cost a third of a second, a sketch
  that evolves renders its strip once things settle (250 ms), not on every frame
  of a drag; every other sketch keeps per-frame thumbnails.
- **Rules about places use `cell()`, never `x, y`.** `neighbour()` works on the
  state grid, but `x, y` are where the lattice and focus _draw_ a point. Sandpile
  first found its middle with `x, y`, and at any focus but 1 no point was near
  enough to the middle, so no grain ever fell and the canvas stayed blank.
  `cell()` is the point's place on the grid, -1 to 1, before any bending.
- The pointer can paint into a live simulation (shift-drag), but a replay uses
  the pointer as it is now, so what was painted is gone after a scrub back.
  Exports and thumbnails use the centre, unpressed.

**Shaders live in their own files**, never in template literals: `.wgsl` for a
whole module (`components/sketch/gpu/shaders/sketch.wgsl`, `engine/shaders/`,
`shared/gpu/shaders/`) and for a formula body under `model/sketch/formulas/`. They
are pulled in with Vite's built-in `?raw` suffix, whose `string` type comes from
`vite/client`, no plugin and no cast. WGSL calls functions declared anywhere in
a module, so `sketch.wgsl` calls `point`, `view`, `sampled`, `placed` and the
rest without prototypes, and the formula and its adapter are concatenated after
it: a plain string append with no placeholder token.

## WebGPU and WGSL

**One device draws everything.** `createEngine` asks for a `GPUDevice` and
configures one offscreen canvas for it; `engine$` makes it for the first viewer
and releases it after the last. Every engine pass, the sketch module and the
tracer are WGSL, read with `?raw`, and every resource lives in the engine's
caches, as it did under WebGL.

**A uniform is written right before the submit that reads it.** Queue writes
and submits run in order, but a value written twice between the commands of
one submit reaches both, so a pass with its own settings is a submit of its own
(`runPass`, `traceBatch`, `inked`), and a run of many (a simulation replay) puts
each one's values in a ring of 256-byte slots read by dynamic offset. Bind groups
are made per draw; they are cheap and keep no stale texture.

**Compiling is asynchronous, and a program lands later.** A shader's errors
come from `getCompilationInfo` and a pipeline from `create*PipelineAsync`, so
`compiled` and `traceOf` start the build and go on drawing the last program
that compiled. When the new one is ready, still the latest text, it replaces
the old, **every** entry forgets what it cooked (`recompiled`), not only the
program's own (a feedback stage downstream built its past on frames whose input
had no picture yet, and paused, it stayed black), and
the engine dispatches `COMPILED` on its own `events`, which `view$` and the strip
read as one more reason to cook: a paused window draws the new program once.
**An engine that has compiled nothing yet draws blank**, which an export, with an
engine of its own, would write into its first frames, so the export and a
picture reading wait on `readyFor(engine, image, lane)`, a promise that every
program the recipe needs has been built. A source or a trace is kept three
seconds after it was last asked for, entries or not, so one made ready is still
there when its first frame is cooked. Checks are
promises too (`checkFormula`, `checkScene`), cached by text, and `checked$`
follows them with `switchMap`.

**The conventions that keep it right:**

- **A texture keeps its top row first**, as WebGPU renders. The passes reckon
  with y up as before and sample through `at(uv)` in `pass.wgsl`; the tracer
  aims a pixel's ray from its row counted up; a pen stroke's y runs down the
  picture, so `dab.wgsl` flips once and every target agrees.
- **Clip depth is 0 to 1.** The projection is still GL's, -1 to 1, so `clipOf`
  in `sketch.wgsl` converts every position, once.
- **A dot is a quad at least a pixel wide.** WebGPU draws points a pixel wide,
  and a quad smaller than a pixel misses every sample, where GL drew a point of
  at least one pixel; the coverage still uses the dot's true size.
- **No scissored clear.** A slot's backdrop is a `fill` pass inside a viewport;
  a whole target is cleared by its pass's load.
- **The flag objects are not declared.** TypeScript's DOM lib has the WebGPU
  types but not `GPUBufferUsage` and friends, so `lib/gpu.ts` spells the
  spec's values (`BUFFER`, `TEXTURE`, `STAGE`, `MAP`).
- **The canvas takes the device's preferred format** (`bgra8unorm` on this Mac),
  or every bitmap costs a copy; every texture stays `rgba8unorm`. So a pass is a
  pipeline per target format, made when first asked for, and what it draws into
  is an `Into`, a view with its format (`into(target)`, or `canvasView`).
- **Windows get bitmaps from a canvas sized to the picture.** `canvasView`
  resizes the canvas to each picture and `transferToImageBitmap` hands it over
  whole, which a window's `bitmaprenderer` takes with no copy; under WebGL every
  window copied the whole canvas however small its crop. An export takes the
  same bitmaps (`Writer.add` takes a bitmap and closes it).
- **The tracer's float targets are renderable** only so a restart can clear
  them; the tracer writes them as storage textures and the tone map reads them
  with `textureLoad`, since a float texture need not be filterable.

**Formulas and scene code are WGSL.** The language a formula is written in:

- `fn formula(x: f32, y: f32, t: f32) -> vec3f`, or `-> vec4f` with a tint;
  hooks `fn camera(t: f32) -> Camera` (`Camera(eye, centre, up)`),
  `fn lattice(uv: vec2f, index: f32, count: f32) -> vec2f`,
  `fn space(p: vec3f) -> vec3f`, `fn evolve(x: f32, y: f32, t: f32) -> vec4f`,
  `fn initial(x: f32, y: f32) -> vec4f`; a scene's
  `fn custom(p: vec3f, t: f32) -> Hit` and `fn bounds(t: f32) -> vec4f`.
- No preprocessor: `const STEPS = 480;` and `const WRAPS = true;` are WGSL
  constants the app also reads, and a knob is named by a comment line,
  `// k1: feed rate`.
- No overloading: `paint(p: vec2f)` and `pointerDistance(p: vec3f)` stay; the
  x, y forms are `paintAt(x, y)` and `pointerNear(x, y)`.
- WGSL reserves `mod`, `target`, `smooth`, `pass`, `filter` and more, which is
  why the camera's field is `centre` and the prelude gives `floorMod(x, y)`, the
  remainder that wraps negatives as GLSL's `mod` did; WGSL's `%` truncates.

**Anything saved in GLSL is kept.** A formula in the library, an edit of a
built-in, a scene's code or a share link from before the move stays as it was
written: `writtenInGlsl` recognises it, and the engine reports one plain message
(`GLSL_MESSAGE`) instead of compiling it, so the editor says what happened and
the text waits to be rewritten. A scene whose code is GLSL still draws its
objects, its code objects as the default sphere.

**A stage is redrawn when its input was.** A pedal's cached picture is its
inputs' too, and an input can redraw with no change to the pedal's recipe or
moment: a program that compiled late, a traced scene that refined. `cook` gives
such a stage the reason `input` and draws it again; before, a pedal kept the
picture its input had when it last drew, which under WebGL meant a chain
behind a refining scene showed its first coarse sample.

**Checking a picture without a window**: a module imports from any page of the
dev server, so a probe in the browser can make an engine, cook a recipe at a
small size, copy the texture to a buffer and print it as characters. That is
how the tracer and every draw mode were first checked here, and it needs no
visible pane.

## The four layers

Everything our code owns is one of exactly four things, and the whole point is
that the first two never learn about each other:

1. **Component** — a custom element with a shadow root that owns a piece of DOM.
   It knows nothing about windows, about where it sits, or about what else exists.
2. **Window** — a component whose content is another component. It owns the frame
   (title bar, drag, the eight resize handles) and knows nothing about what it
   holds.
3. **Program** — a _definition_: one component paired with the window that holds
   it, its toolbar icon, and how it connects to `AppState`. This is the only layer
   allowed to know about both, and it is where composition lives:
   `sketch.program.ts` puts the fps counter in the sketch's `status` slot, which
   is a decision neither component could make.
4. **Process** — a _running instance_ of a program. A program is inert data; a
   process is a live subscription. `liveProcess$` is the whole of it: subscribing
   opens a window, calls `program.launch()`, mounts the result when it arrives
   and starts it;
   unsubscribing closes the window and takes every listener, rAF loop and GPU
   resource it held with it.

**A program may have many processes at once**, so nothing about a program can be a
singleton:

- `Program.launch()` is a **factory**, not an element. Two processes need two
  elements, and one element cannot be in two windows. A module-level
  `export const sketch = new HksSketch()` is exactly the bug this shape prevents.
- **It is async, and that is the code split.** A program's definition (inputs,
  title, icon, sizes) is eager, because the workspace, the menus and the
  parser read it, but its components are not: `launch` awaits a dynamic
  `import()` of each `.component.ts` it builds, so a program's component is
  its own chunk, loaded when its first window opens. A program file imports a
  component **class** only through that `await`, and its types with
  `import type`; a static value import puts the component back in the main
  chunk, silently. The window frame comes up at once and its content is
  appended by a `tap` in `liveProcess$` when the module arrives; an
  unsubscribe before then appends nothing. The main chunk went from 851 kB to
  501 kB (241 to 155 kB gzipped) and is now the app's core: the reducers, the
  workspace, the window chrome and the engine. The core has grown back since,
  with the language, the starters and the documents, to 846 kB (260 gzipped)
  at the scripts' work; what the split guards is that no component class is in
  it, only the pure siblings the core and the engine read.
- State keyed by `ProgramId` would collide, so `Workspace` is keyed by `ProcessId`,
  named from the log's sequence (see "Undo"), so a relaunch never reuses a dead id.
  Its `processes` array is ordered back to front, so a process's **index is its
  z-order** and `raise` is a reorder — there is no z-index counter anywhere.
- Global state cannot be fed by naming instances, because which instances exist
  changes at runtime. Each process instead emits `AppInput`s — `scrub`,
  `transport`, `source`, `diagnostic` — and `main.ts` folds whatever the running
  set happens to produce. That is why two editors drive the same formula and two
  sketches follow the same playhead.
- What genuinely is per-process stays per-process: a sketch window's size,
  pointer and pixel ratio make its moment in `sketch.program.ts`, never in
  `AppState`; the recipe it draws is its store's, shared by every reader.

**A formula is a document; a sketch is a viewer of one.** Each sketch picks a
formula by name in its own panel, and `AppState` exposes the text as a _selector_,
`source$(formula)`, not a stream. `main.ts` folds edits into a `Map` keyed by
formula name, so editing Rose reaches every sketch showing Rose and no other, and
two sketches can render different formulas at once. Absent keys fall back to the
registry, which stays the single source of truth for defaults — the fold starts
empty rather than seeded, so a formula nobody edited has exactly one definition.
`error$(formula)` is keyed the same way, so an editor only shows the diagnostics
of the formula it is editing.

Those two folds are `shareReplay({ refCount: false })`, and that is not
decoration. An editor's only subscription to `error$` is inside a `switchMap` over
its selection: with `refCount: true`, switching formula drops the last subscriber
for an instant and the entire edit and diagnostic history resets. State that
outlives its readers must not be reference-counted.

**An editor applies everyone's edits except its own.** Two editors on one formula
stay in step, because the text is one document; but writing an editor's own
keystrokes back into its textarea resets the caret mid-word. So every source
carries `from`, the `ProcessId` that wrote it — stamped in `liveProcess$`, which is
the only place that knows a process's identity — and the editor folds:

```ts
scan((shown, source, index) => (index === 0 || source.from !== self.id ? source.text : shown), '');
```

The first value always applies, so selecting a formula shows its current text;
after that only other processes move it. Comparing the incoming text with the
textarea instead would look equivalent and is not: `changes$` is debounced, so a
fast typist has already moved on when their own edit arrives, and the stale text
would be written over what they are typing. Selecting a formula emits no `source`
input at all; only typing does.

**Configuration follows the process, not the program.** A sketch's lattice, dot
size and depth are shown by `hks-sketch-controls`, slotted into that sketch's own
window, so two sketches can run the same formula at different densities and
colours. They were global Tweakpane folders once; the moment a program could run
twice, a shared panel meant two windows fighting over one set of knobs.

**There is no global panel any more.** `duration` was the last knob in Tweakpane.
It belongs to a clock, and a clock is a store of the timeline (see "Following"):
each timeline's transport emits `duration` like `scrub`, the clocks fold applies
it to that window's clock, and every window on that clock reads it back, so two
timelines on one clock edit one duration. Before adding a knob,
ask whether two processes would want different answers — if so it belongs in the
window; if not, it is still an input from a window, folded in `main.ts`.

The duration field commits on `change`, not `input`, so its own value echoing back
is harmless and needs no `from` stamp: it normalises what was typed (`12.34` reads
back `12.3`) and never lands mid-keystroke. A field that applied per keystroke
would need the editor's `from` fold instead.

**A window's settings are app state, keyed by `ProcessId`, and the inputs only
display them.** They used to live in the `<input>`s themselves, which made the
DOM a variable nothing could save or restore. Now each program describes what it
remembers as one member of `Settings` in `src/settings.ts` — `SketchSettings`
(formula, theme, `Panel`, `Orbit`), the formula editor's and theme editor's
selection — and emits the whole new value as a `settings` input. `main.ts` folds
those into one `Map<ProcessId, Settings>`, and each process reads its own back
through `Self.settings$`. Nothing is stored until a window first changes
something; until then `asSketch` and friends supply the default, so a default is
defined once.

That flips the components' contract, and both halves matter:

- **`changes$` reports only what the user did**, never a reading of the inputs —
  `ControlChange` is a field and a value, emitted from `input`/`change` events.
  Reading the DOM at subscribe time, as the old `startWith(input.value)` did,
  would emit the HTML defaults and overwrite the restored settings.
- **`connect$` writes every value back**, deduplicated per field. A programmatic
  write raises no event, so there is no loop, and writing the value a thumb is
  already at is harmless.

The program turns a change into the next settings with `withLatestFrom` over its
own `settings$` and a pure `withControl`/`reduceOrbit`. The fold is synchronous,
so the next pointer event already sees the last one applied. `Panel` is flat on
purpose: `PanelParams.draw` drops dot size in lines mode, and a setting the user
made must survive switching modes and back. `samePanel` dedupes it before it
reaches the renderer, or every orbit drag would rebuild the theme ramp.

**Launching is one action.** The toolbar emits a program id; `main.ts` turns it
into a `launch` action carrying that program's default `size` and the current
visible viewport, including its offset, and the reducer places the window in screen
coordinates before converting its position and size through the current camera.
Every new window is centred in the visible viewport, with no cascade offset,
**unless that place is taken**: then `freeSpot` (`layout/free-space.ts`)
tries the places flush against each window, right, below, left and above, a
`GAP` apart, and takes the free one nearest the centre (or the centre after
all, on a canvas with nowhere free). The spot is found where the launch
happens and **settled into the action** (`at`, in `settledAction`, beside the
camera it carries): replayed with an earlier window taken back, a launch
computed afresh would land somewhere else, and every later move naming it
would move it from there. **Tidy** (`tidy`, in the palette's View and the
language) nudges overlapping windows apart in one step: `tidied` takes them
back to front and pushes the one in front out of the one behind along its
shallower overlap, a gap clear, moving an attached group as one, until
nothing overlaps; a tidy canvas is kept as it is, so a second Tidy is no
step.
The layout the tests start from (`defaultWorkspace`, no longer a first run's)
starts at the left edge, and its editor column is never narrower than 320,
which the timeline needs for one row of controls (its own minimum is 310):
narrower, its readout wrapped out of the window.
The default size stays the same on screen at every zoom and is capped to the
visible viewport with a 20px margin. Quitting is
the window's own close button — ordinary window chrome, not a
per-program affordance.

Programs live in `src/programs/<name>.program.ts` and nowhere else. A component
folder that grows a file naming a window is the mistake this layer exists to
prevent — that file is a program, and it belongs one level up.

**The dependency arrow only ever points down.** Nothing under `components/` may
import `program.ts`, `workspace.ts`, `process.ts`, `settings.ts`, `state-store.ts` or the `appearance*.ts` modules; the check is one grep and it is worth running. This is
why `HksWindow` emits an untagged `WindowGesture` rather than a `WorkspaceAction`:
the window does not know which program it holds, so `liveProcess$` — which is
program-layer, at `src/` root — is what stamps the `id` on.

It is also why the layout is cut in two. Frame maths (`moved`, `resized`,
`frameFrom`, in `layout/frame.ts`) and camera maths (`shared/camera.ts`) are program-agnostic;
the app's actual workspace — processes keyed by `ProcessId`, the default four
windows, the toolbar's state, `parseWorkspace`'s schema — is app configuration
and lives in `src/workspace.ts`. If you find yourself adding a
`ProgramId` to something under `components/`, that thing is in the wrong folder.

## Components

`connect$` means one thing: **connect app state to the UI**. A view takes streams
of state and applies them; anything that derives state belongs in a pure sibling
module, or — when it genuinely needs the GPU — in a named pipeline stage beside
the component, not as a method on it. Every component's whole surface is `changes$` out and
`connect$` in, with no exceptions.

Every view our code owns is a **component**: a custom element with a shadow root,
in a folder of its own under `components/<name>/`, holding `<name>.component.ts`
plus `<name>.css` — imported with Vite's `?inline` and adopted once per module via
`adoptedStyleSheets`. Standalone lit-html renders templates inside the shadow root. Application state
and orchestration stay in RxJS; there is no second reactive state model.

**lit-html owns DOM structure; RxJS owns the process.** Components remain plain
`.component.ts` custom elements with shadow roots, slots and adopted CSS. Use
`html`/`svg` tagged templates from standalone `lit-html`; there is no JSX compiler,
LitElement lifecycle, signal layer or framework store. `mountView` mounts static
markup; `renderView` takes plain view data and renders synchronously on `update`.
Both come from `lib/lit.ts`. Merge each rendering's `lifetime$` into `connect$`:
process teardown disconnects directives, clears rendered content and prevents late
updates. The AbortController in that adapter guards only the render lifetime;
it holds no application or interaction state. Components own no subscriptions.

Use `.value` and `.checked` property bindings, `?disabled`/`?hidden` boolean
bindings, `ifDefined` for optional attributes, and `styleMap` for style objects.
Use `repeat` with stable ids for editable lists and indices for positional slots.
`withValue` is a typed, stateless conditional for optional rows. `displayValue`
applies remote text through a `ref` callback while preserving a focused draft.
Avoid `unsafeHTML`; Prism's generated token markup is the sole HTML injection in
a component. SVG fragments use `svg` templates so their namespace stays correct.
Geometry measurements, focus, scroll, clipboard, popover/dialog methods and
canvas/GPU drawing remain explicit effects. Custom-element routing uses normal
`data-*` attributes, and editable controls use a normal `editable` attribute.
The mount adapter upgrades disconnected subtrees before constructors query child
controls. The renderer never derives business state; pure functions and RxJS
still decide what a component displays and when it changes.

**A component folder holds everything only that component needs**, whatever layer
it belongs to: `components/sketch/` owns its `gpu/`, its `shaders/` and its
compile stage, because nothing else imports them. What the core reads is never
only a component's: a document's model lives in `model/` and the canvas
workspace's pure maths in `layout/` (see "The model and the layout"), and
components import them from there. Only a few
modules are genuinely shared — `lib/`, `shared/drag.ts`, `shared/playhead.ts` and
`shared/camera.ts` (the canvas and the navigator both read the camera) —
and a module earns `shared/` by having a second importer, not by being general in
spirit. If you reach into another component's folder, either the thing you want
belongs in `shared/`, or the two components want to be one.

**A window is a component that holds one other component.** `hks-window` owns the
frame — title bar, drag, the eight resize handles — and knows
nothing about what it contains; the content component owns no window chrome and does not
know it is in a window. Keep that line: the moment a content component reaches
for its own title bar or placement, the two are welded together again and neither
can be reused. A window's inputs are a `WindowView`: a frame plus a `kind`, either
`floating` (positioned and sized by its frame) or `fitted` (positioned by its
frame but sized by its content). Every program window is `floating`, so
`Program` has no `kind` at all; content-sized chrome may use a `fitted` frame,
because its size is its row of tiles.

**Every window is the same window.** No window has chrome of its own, no mode, and
no window that another one has to be special-cased around. A feature that only
one window can use — the terminal's docking was one — buys a branch in
`WindowView`, a branch in `connect$`, a button in the shared title bar, a state
reducer, a keyboard map and an `AppState` field, all to serve a single window. If the
next such feature is worth that, it is worth making it work for every window.

**Nothing is declared in `index.html`** beyond the script tag and the favicon link
(`public/favicon.svg`, a rippled dot lattice with a dark variant), and no window is
mounted by hand. The programs are one record in `src/programs.ts`, and a window's
existence is
a subscription: `liveProcess$` creates the `hks-window` in a `defer` factory and
removes it in `finalize`, with its views merged in as `ignoreElements` side
pipelines so one subscription both drives the DOM and reports back. Launching and
quitting is therefore just
`switchMap(running => running ? liveProcess$(...) : EMPTY)` over the processes
the workspace fold holds. Adding a program is one entry in that
record, in toolbar order; nothing in `main.ts` names it.

**Chrome is the UI that belongs to no program**, and the word comes in two
kinds. Unqualified, it always means **workspace chrome**: what `mountChrome`
mounts once and keeps for the app's whole life, either in screen space in the
canvas's `chrome` slot (the navigator and its launcher, the palette, the
selection bar, the section-drawing preview, the placement ghost) or in the
world layer beside the windows (the seams, the state wiring, the section
areas). **Window chrome** is what `hks-window` draws around every program (the
title strip, state chip, close button and resize handles) and is always written
out in full. The two never mix: workspace chrome is not a window, and window
chrome knows nothing of the workspace.

**The launcher and navigator are one piece of chrome.** `mountChrome` puts one
`HksToolbar` in `HksNavigator`'s `launcher` slot; only the navigator occupies the
canvas's chrome slot. The launcher owns the category menus (Make, Logic,
Convert, Plan, System) and emits program ids. The navigator owns their position alongside State,
zoom and the live map. Neither component imports the other. `categoriesOf` in
`program-categories.ts` derives the menu contents from program definitions for
both the app and Storybook, so previews cannot silently omit programs.

The compact card shows category icons, State, Listen (the one switch for every
sound, see "Voice"), the map thumbnail and zoom. The expanded card keeps those
icons in its upper-left corner and adds history, map section targets and
navigation controls. Narrow cards wrap the compact view into two rows, and
Listen moves into the lower one beside the map, or it would push the
launcher's last key onto a row of its own. There is no separate edge toolbar, hide tab or position menu.

**The compact card is a grid; the expanded card is placed by hand.** The
compact row's areas (launcher, State, thumbnail, zoom) let a larger control push
its neighbours along, and the thumbnail and its toggle share one cell. The
expanded card still pins its groups to corners, so every offset there that clears
a control is written from `--control-lg` (`calc(var(--control-lg) *
var(--launcher-keys) + var(--space-5))` for State beside the launcher's keys),
never a literal: a literal was what put State on top of the launcher once touch
sizes grew it. The key count is `--launcher-keys`, which `mountChrome` sets on
the navigator from the same `categoriesOf` it hands the launcher, because the
navigator cannot count what is slotted into it; the card's compact width reads
it too. A literal 4 there wrapped the fifth key, Convert, onto a second row at
every width. **The compact width is the sum of its parts**, each from the token
that sizes it: the keys and their gaps, Listen's `--control-lg`, `--state-width` (the State button's
minimum, its icon alone on touch), `--thumb`, the readout's `--space-12`, the
gaps and the padding. A width written as one number with a margin to spare was
27 pixels short, and the zoom readout covered a third of the thumbnail.

Category menus use native details with a manual top-layer popover. They prefer
the space above the card, clamp to the viewport and scroll when necessary;
`popupPlacement` is shared with custom selects. Only one category opens at a
time. Arrow keys and Home/End navigate, Escape restores the category trigger,
and a launch or outside pointer closes the menu. Merge the launcher's
`connect$()` into the composition lifetime so open popovers and listeners are
disposed with it. Icons use the shared `Icon()` renderer and native controls
use `controlsSheet`.

Saved `Workspace.toolbar` docking/floating metadata remains readable for
compatibility with existing snapshots and undo records. It no longer positions
live chrome. Do not reconnect a floating toolbar host or offer the old toolbar
position commands; new launch and navigation actions belong to this single card.

**A program that throws takes down its own window, not the app.** The app
is one subscription, so an uncaught error anywhere ended all of it: a
re-entrant render in one Scene's panel once blanked every window.
`liveProcess$` wraps a program's launch and its `run$` in `contained$`, which
catches the error, logs it and puts `hks-failure` (`stopped`, in
`components/failure/`) in the window's body in place of the program. The
window's own chrome keeps running, so it can still be moved, closed or
switched to another program, which starts it again; every other window carries
on. The same panel stands in for a Storybook preview that fails to start.
Only the program is contained: an error in the window's chrome or in the core
still ends the app, which is right, since those are the app.

Do not "improve" this by mounting eagerly and hiding closed windows with CSS.
The point is that a closed window holds no subscriptions at all — no `rAF` loop,
no listeners, no GPU draws — which a `display: none` window would.

**The graph has a cycle and it is closed by ordering, not a `Subject`.** Windows
emit the workspace actions that produce their own frames: `signals$` carries
`WorkspaceAction`s out of every open window, `workspace$` folds them, and
`slot$(id)` hands the frames back in. Two things make this cycle safe, and both are load-bearing:

- A program's `connect$` is a **function of `AppState`**, called from inside
  `switchMap` — long after `state` is initialised. Storing finished streams in
  the table instead would evaluate the cycle at construction time.
- `startWith(seed)` sits **before** `shareReplay`, so the seed is in the replay
  buffer before the source is subscribed and the windows mount. A window that
  subscribes to `workspace$` while mounting reads the seed rather than hanging.

**The cycle closes in one place.** `main.ts` holds the only back edges, four
`defer`s: the windows' output (`signals$`, `inputs$`) and the two action
streams folded into `historyOf`. Every `*.graph.ts` module takes those as
ordinary parameters and never reaches forward itself, so a reader sees the whole
loop in `main.ts` and nowhere else. The one exception is internal to
`state-mode.graph.ts`, where the session and the wiring events feed each other.
A new module that needs a stream built later takes it as a parameter and lets
`main.ts` defer it; a `defer` inside a module that names another module's stream
is the old shape creeping back.

The tool is drawn as **paper-like windows**: one panel colour with no header band,
a hairline `--edge`, a `--radius-3xl` corner and a soft `--shadow`, a transparent title strip
holding the program's icon and its name, and a close button that only shows on
hover or focus. The frontmost window is **focused**, which the window marks with
`data-focused` but deliberately does not style — a ring around it was tried and
removed as noise. That window chrome lives once in `components/window/window.css`. Interiors
follow it — Geist for UI text, Geist Mono for code, readouts and clocks, both as
`--font-ui` / `--font-mono` from `styles.css` — and nest no frames of their own; a
well (`--well`, rounded) marks an editable area instead of a border. The design
these follow is the Claude Design canvas "hakase — modern redesign".

**A scroller says there is more.** Every scroller the layout rules name (a
window's body, `hks-properties`, the staged controls region, anything marked
`data-scrolls`) fades at an edge only while there is more beyond it: a mask
driven by a scroll timeline (`ui-fade`, the registered `--ui-fade-top` and
`--ui-fade-bottom` in `styles.css`, since `@property` is ignored in a shadow
root's sheet), so nothing runs in script and a scroller with nothing hidden
does not fade. Vertical only: the drum grid and the habits scroll sideways
under sticky labels a fade would wash out. Glass panels and a window's menus
keep their edges, since a mask would fade their borders. It is behind
`@supports (animation-timeline: scroll())`: without it the animation would sit
on its last keyframe and fade every top edge for good.

**Every program fills whatever window it is given.** The window body is a flex
column and each content component sets `block-size: 100%` on its host, so a
window resized taller or narrower reflows its content instead of leaving it
parked at the top. Two patterns carry the rest:

- A footer (the task manager's, the tickets' ) takes `margin-block-start: auto`, so
  it sits on the window's bottom edge however tall the list above it is.
- Something that must stay square (the playhead dial) makes its host a size
  container and sizes itself `min(100cqi, 100cqb)`, so it fits whichever side of
  the window is shorter rather than following the height out past the sides.

**Each program declares a `minimum`, and it is a glance** (see "Size classes"):
the smallest frame in which it still shows what it is for, and no smaller. It is
stamped by
`liveProcess$` onto every `resize` gesture it forwards. The reducer
clamps to the action's minimum, not a global one, because only the program
knows how small its content can go; the window component still knows nothing
about which program it holds.

**Focus is part of a window's slot, not a stream of its own.** `Self.slot$` carries
`{ frame, focused }` together, because a raise changes both; a `frame$` and a
`focused$` combined in `liveProcess$` would be the two-paths-into-one-`combineLatest`
bug, firing once with the stale half.

`hks-sketch` exposes two slots: `status` for the fps readout, laid over the canvas
top left and hidden while no frames are drawn (a paused sketch said `0 fps`, a
status with nothing to report), and `controls` for the parameter bar, **below** the canvas. The bar sat
over the drawing once and was in the way of the one thing a sketch exists to show;
only a readout that small may cover it. Draw mode
is a three-way radio group, still real `<input type="radio">`s, so the keyboard and
the `change` event behave as a native control.

The formula editor has a line-number gutter. It is a third layer under the
textarea, with the same font, line height and padding as the other two, and all
three use `white-space: pre`: with wrapping on, a long line would take two rows
and every number after it would sit one row too high. The gutter follows the
textarea's `scrollTop` on the same `scroll` event the highlight does.

**What is open is a program's business: the task manager.** `tasks` is an
ordinary program whose component, `hks-task-manager`, lists one row per process,
labelled per program in launch order (`sketch 2` is the second sketch open) by
`listed` in `workspace.ts`, with the frontmost marked. `AppState.tasks$` carries
the list with each program's title and icon already resolved, because a program
cannot import the table it is in. A row emits a `task` input, `reveal` or
`close`, and `main.ts` routes it into the workspace fold — `close` is the same
`quit` the window's own button sends, and `reveal` raises the window and centres
the camera on it in one reducer step, shrinking the zoom only if it would not
fit. Closing the task manager from its own list is fine: its row is just a
process like the others. The footer's **Close all** closes every _other_ window:
it emits `close-others` with no id, and the fold keeps the process `from` stamped
on, so the manager never has to name itself. Its count comes from the program,
which knows `self.id`, rather than from the row count, which would include it.

**Tickets unify the todo list and board as views of one document.** Each state
holds one `Tickets` value, folded by `reduceTickets` in the documents log;
windows choose List or Board through their own view-only settings. Ticket numbers
are monotone within a state; ids come from the log's sequence. Statuses have a
name and an `open`, `active` or `done` stage. Progress counts stages, never status
names, and quick capture (`ticket` or `todo`) adds to the first open status.

Tickets carry a title, description, priority, optional parent and blocker links.
Parent and blocker cycles are refused by the reducer and cut when parsing stored
data. Deleting a parent promotes children to its parent; deleting blockers removes
their links. A done blocker remains linked but no longer counts as blocking.
Deleting a status requires it to be empty, and the last status cannot be deleted.

**Tags categorise tickets independently of their workflow.** Each ticket owns a
sorted set of lowercase names, trimmed and deduplicated by `normaliseTags`;
old tickets parse with no tags. Add/remove commands edit that set, so undo,
sharing, snapshots and forks treat tags like every other ticket field. Detail
fields offer existing names from that state; row and card chips select a filter.
The filter belongs to the window's live program stream and is transient. Its
listing is derived from the full document, which details and blocker counts
still read. Filtered moves resolve against visible neighbours before reaching
the full reducer, and a new ticket inherits the selected tag. Clear done is
left out of the ⋯ while filtering so it cannot silently delete unseen completed tickets.

Rows and statuses drag by their grips, with arrow keys as the keyboard equivalent.
Both views use the same drop rule: the nearest status in both dimensions, then the
position among its other tickets. One shared gesture stream drives indicators and
commands; document-level pointer ends release it. Rows update in place by id,
without rewriting focused fields. The tag form reads its draft in one shared submit listener before clearing it. The detail panel's selected ticket is transient
view state, folded from open/close events, never saved in the document.

Ticket actions use unboxed, muted line icons with a soft circular hover state,
like the window chrome. Creation is a floating + in the toolbar, each column, and the sub-ticket heading;
cleanup and deletion use small icons, and the creator uses arrows and a final
check. Every icon keeps a tooltip, an accessible name and a visible keyboard
focus ring. Avoid adding filled action pills or duplicate text buttons here.

**New ticket opens a three-step creator**: Basics, Tags & links, then Review.
Its draft is one pure `reduceCreation` fold owned by the program, discarded on
cancel or a store switch, and never saved. The creator is a separate component;
the program slots searchable tag, parent and blocker pickers into it. Submission
emits one `add` carrying all fields, so a complete ticket is one undo step and
never appears half-filled. Every ticket + opens the creator with its status or parent preselected;
command-palette capture keeps its short path. The ticket model lives in `shared/tickets.ts` because both the list
and creator use it.

**Ticket-link and tag multiselection** uses `hks-search-picker`, taking plain
choices and selected values. It owns no ticket knowledge. The program supplies
keys, titles, status and tags as searchable labels and hints; parent and blocker
choices in existing details use the same cycle checks as before. Arrow keys
move between results, Enter selects, and Escape closes the picker before the
creation dialog. Ticket-list search intersects the tag filter and searches key,
title, description and tags. Filtered moves use the visible listing under either
kind of filter, while details still read the complete document.

### The design language

The app aims for subtle minimalism with one language every interaction
speaks, and its rules are tokens, so a component cannot drift from them
without the audit noticing.

- **Nothing hangs off a window at another scale.** What belongs to a window
  zooms with it; the glass (screen-space, top layer) is only for what belongs
  to no window: the navigator, the palette, a select's list. A window's state
  menu and program switcher briefly lived on the glass and read as two scales
  fighting; they now hang inside the window's frame. To read a window, you
  come close to it.
- **One motion vocabulary**: `--ease-out` to enter and settle, `--ease-in` to
  leave, and `--duration-quick` (hover, press), `--duration-base` (anything
  that opens) and `--duration-slow` (what moves the canvas), with `--rise`,
  the few pixels something settles by. `prefers-reduced-motion` sets every
  duration and the rise to zero in `styles.css`, so no component carries a
  reduced-motion block of its own; a window's closing waits on its
  `animationend`, which a zero-length animation still fires, with a 360 ms
  fallback.
- **Let go on a spring.** What the hand lets go of moves on `--ease-spring`
  over `--duration-spring`, a `linear()` curve that overshoots once and
  settles: a pressed control springs back past its size, a chosen highlight
  slides past and back, a window pops open a little past full size and a new
  seam pops in as two windows meet. Pressing stays quick and plain; only the
  return is springy, so nothing feels slow to respond. **A window swings from
  the pointer** while its title is dragged: `reduceWobble`
  (`window/wobble.ts`, pure) turns the drag's speed in screen pixels into a
  tilt of at most 3°, eased towards it and back to rest when the pointer stops,
  hung from where it was grabbed (`--grab-x`), and lifted a little with a
  raised shadow while held. The tilt and lift are **inside the transform**,
  after the frame's translate (`SWING`), as registered properties (`--tilt`,
  `--lift`, in `styles.css`) so they can transition: an individual `rotate` or
  `scale` on the host would pivot about the canvas origin, not the window. Speed
  is read from `clientX`, never from the window's own box, which moves with the
  pointer and reads every drag as standing still. **Windows play along.** Two
  windows that meet bump apart and settle, each away from the edge that met
  (`meetingsOf` in `layout/seams.ts`: a seam in this layout that was not in the
  last, read once for every window in the windows graph, so a window learns only
  which of its edges met); a seam knows the edge of its first window
  (`SeamView.side`). An edge pushed past the window's smallest gives like rubber
  (`reduceStretch`, `window/stretch.ts`: how far the pointer went past where the
  frame let the edge go, in world units, read after the fold has applied the
  pull) and springs back when let go, through `--stretch-x` and `--stretch-y`
  in the same transform. A brisk back-and-forth while dragging a title is a
  **shake** (four turns within 0.9 s, in `reduceWobble`), and a shake is
  **Tidy**, the workspace's own action, so it is one step like the palette's.
  Folding drops a window to its strip with a bounce, unfolding pours the body
  back, and closing puffs: it swells for a beat and shrinks away, blurring. The
  welcome's mark ripples on
  `--duration-idle`. **`--wobble`** is 1, and 0 under reduced motion, where
  every spring and idle duration is zero as well, so nothing tilts, lifts or
  bobs.
- **What moves, and how.** A chosen choice or tab is marked by **one
  highlight per group that slides**: `connectChoices$` measures the chosen
  button or segment with `offset*` (so the canvas zoom does not matter) into
  `--chosen-x`, `--chosen-y`, `--chosen-width` and `--chosen-height` on the
  `.ui-choices` group, on every mutation, every `change` and every resize of
  a group, and a `::before` under the choices transitions between them; the
  variables are set before `data-slides` first appears, so the first place
  does not animate, and a group in a hidden pane waits until it has a width.
  Pure CSS was not enough: anchor positioning places a highlight but does not
  transition when the anchor moves to another element. A control **presses**
  to `--press` (0.96, 1 under reduced motion) while held. A folded section's
  rows **grow from no height** as it opens and shrink before they leave
  (`interpolate-size`, `@starting-style`, `display` allow-discrete). A
  progress bar's fill **glides** to its new value on the slow duration.
- **Four elevations**: `--elevation-control`, `-surface`, `-raised` and
  `-overlay`. Their values are the shadows the app already used for a thumb,
  a window, the toolbar's menu and the palette, so the finish converged on
  what looked right instead of inventing depths.
- **One glyph, one meaning.** Shared action glyphs live in `ICONS`, so the
  navigator, the palette and a window draw the same mark for the same act, and
  no two acts share one: selecting programs is a dashed marquee, fitting the
  view is four corners, painting an area is a square with a plus, never the
  bare plus that also zooms in.
- **A heading never repeats what selected it.** A tab's pane does not open
  with the tab's own name (Parameters was headed PARAMETERS), and a status
  with nothing to report is hidden rather than reading zero.
- **Quiet until wanted.** Secondary affordances (close, plugs, grips, a ⋯)
  appear on hover or focus-within with one fade, and always on a coarse
  pointer; nothing decorative is drawn that does not carry state. The welcome
  is the same idea for a whole canvas: it shows only while there is nothing
  else to show.
- **Accent is spent once per view**, on what matters most there: the playhead,
  the selected choice, the live wire. Everything else is ink, label or muted.
- **One focus ring**, `--focus-ring` at `--focus-offset`; the only other
  offset is an inset ring inside a scrolling list, where an outside ring
  would be clipped. The selected window's accent outline and a gate's
  `data-now` mark are state, not focus, and keep their own.

**The depth and focus tokens live on `hks-canvas`, not `:root`.** They read
the appearance's colours, which are set on the canvas host, and a `var()` in
a custom property resolves where it is declared: on `:root` they would be
empty. Every window, piece of chrome and Storybook preview sits under the
canvas, so they inherit them. The motion tokens use no colour and sit on
`:root`.

**`check:ui` enforces it**: a drop shadow built from `--shadow` outside the
tokens (an inset hairline and a scrim are not drop shadows), a transition or
animation with a literal duration, and an outline drawn from `--highlight` or
`--rule` all fail the audit. Storybook's Design foundations story has a
**Depth & motion** page drawn with the live tokens.

### Sizes: a rem scale, and the smallest screen

**Every size in a stylesheet comes from a token in `src/styles.css`**, rem-based
the way Tailwind's are, so the root font size scales the whole interface at
once. `--spacing` is 0.25rem and `--space-N` is N of it, with half steps
(`--space-1-5`) up to 4 and the usual larger ones after; `--text-*` is the type
scale (`--text-sm` is the 12px most interiors read at), `--radius-*` the
corners and `--control-*` the heights of buttons, icons and choices. A value
off the scale is written as Tailwind writes it, `calc(var(--spacing) * 1.25)`,
so it stays exact and stands out as a candidate to snap to a step; a new rule
should reach for a named step first. Inside `min()`, `max()`, `clamp()` or
`calc()` the bare product is enough. Container queries cannot read custom
properties, so their breakpoints are rem literals, which keeps them in step
with the content they guard.

**Pixels stay where they are deliberate or where JavaScript owns the
geometry.** Borders, outlines, outline offsets, box shadows, strokes and
anything under 2px are hairlines and stay px, and so do the windows' resize
handles. On a coarse pointer their `--band` and `--corner` grow inversely with the canvas zoom, keeping a usable screen hit area without changing frame maths.
Frames, the camera, snapping and the minimap are world units, never rem, so a
larger root grows a window's contents, not its frame.

**Geometry that script lays out scales by `remScale$`**, the root font size
over 16, from `lib/rx.ts`. Nothing fires when the root size changes, so it
watches a hidden 1rem probe with a `ResizeObserver`, and it measures once on
subscribe because a hidden pane delivers no resizes. Its two readers take it
in the way each layout allows:

- **The state map scales its board, not its layout.** The transform is
  `scale(rem) translate(camera) scale(zoom)`, so the nodes, wires and their px
  constants (`NODE_WIDTH`, `HEADER`, `PORT_HEIGHT`) grow together while the
  camera and the hand-placed `positions` stay in map units, and saved maps
  need no migration. Everything that turns screen pixels into camera units
  (`viewport()`, the sizes for **Fit** and the first fit) divides by
  `remScale()`; node drags read the board's own scale from its box, which
  already includes it. The node CSS therefore stays px: it is in map units.
- **The state-mode sockets take it as a `unit`.** They sit in world space beside
  frames that do not scale, so the board trick is not available: `wiringOf`
  multiplies every offset (`rowHeight`, `TAB_WIDTH`, `INDENT`, the title
  clearance, the menu clamps) by the unit, `anchorOf` and the group rail do the
  same for the jack centres, the view carries `unit` so `sameWiring` sees it
  change, and `state-wiring.css` is on the tokens, so the jacks the CSS draws
  and the wire ends the script computes grow together. `coarsePointer$` selects 44-unit rows instead of 28; row spacing, menu placement, anchors and the group rail all read that same `rowHeight`. The larger jack hit areas fit between those rows. Touch keeps the store selectors visible.

**The smallest supported screen is 360 x 640 CSS pixels, portrait**
(`MINIMUM_VIEWPORT` in `lib/dom.ts`, also Storybook's Phone width): the narrow
end of current Android phones and comfortably inside every iPhone since the
SE's 375. Program windows live on the infinite canvas and need not fit it,
but every piece of fixed chrome must: the navigator card compact and expanded,
its category menus, the command palette, the selection bar and the
section-drawing and placement hints. Banners centred at the top are
`inline-size: max-content` capped to the viewport less `--space-6`, and wrap
rather than run off, which is why the placement hint is no longer `nowrap`.
Check a chrome change at that size in every appearance before calling it done.

**Touch gets bigger controls from one media query.** Under
`@media (any-pointer: coarse)` in `src/styles.css` the `--control-*` tokens grow
to 2.75rem, including on hybrid devices. Shared control faces keep that minimum
hit height. Windows and lists keep their actions visible without hover. Only what a token cannot express is overridden per
component: the navigator's State button drops its label on touch, and its
expanded card stacks its tools above the zoom row, as the narrow container query
does, because the 320px a phone leaves the card is not narrow enough to trigger
it. The browser pane's mobile preset matches `pointer: coarse`, so that is where
to check it.

**Each program reflows its own contents.** Components own wrapping toolbars,
shrinkable form columns and their scroll regions; the window body is only a
last scroll fallback. Compact card/detail layouts use container queries in rem,
so increasing the root size activates them even without resizing the frame.
Spatial editors keep local scrolling rather than squeezing cells into tiny
controls: habits retain their date grid; drums keep wide steps and sticky row
labels which can be swiped to scroll while dragging a cell still paints. The
sketch and note retain useful minimum drawing/editing areas when controls grow.
Program stories include a Compact (240px) variant, including the silent Voice
and Drums fixtures. Check those, minimum window heights, open detail/guide/error
states and roots of 16, 24 and 32px, in all appearances.

**Visible viewport and workspace camera stay separate.** `viewport$` remains the
layout viewport used by world geometry. `visibleViewport$` follows the browser's
visual viewport resize and scroll events with teardown; the canvas passes its
bounds to fixed chrome as CSS properties. The navigator, palette, selection and
placement hints, and ticket dialog account for those bounds and safe-area
insets. Dropdowns and launcher popovers clamp to the visible bounds and reposition
when the software keyboard changes them, without changing saved frames or the
workspace camera. Actual iPhone keyboard, scrolling and gesture behaviour still
requires device verification.

### Size classes

**A window's body is a size container named `window`, and a program adapts to
it in four classes**, queried as the stylesheets write them (container queries
cannot read custom properties) and measured on the body, the frame less its
title strip and padding:

- **glance**: `(width < 13rem) or (height < 9rem)`, only what the program is for;
- **compact**: `(width < 22rem)`;
- **regular**: the rest;
- **wide**: `(width >= 40rem)`.

`layout/size-class.ts` (`BREAKPOINTS`, `sizeClassOf`) is the same rule as data,
so the layout audit labels each size it renders; check:ui fails any
`@container window` query that uses another number. The query reaches a
program's stylesheets through every shadow root between them and the window
(verified in Chromium; Safari and Firefox follow the same flat-tree rule but
have not been checked). A fitted window takes its size from its content, so
only an unfitted body is a container.

**Glance is a contract, not a stylesheet per program.** A part that is not what
the program is for marks itself `data-detail`, and one rule in `controlsSheet`
hides every such part at a glance, so a component using it must adopt the
sheet (check:ui says so). A `<slot data-detail>` hides everything slotted into
it, which is how a sketch, an Output and every pedal drop their controls. A
glance that needs more than hiding (the drum grid's minimum height, the
timeline track's) overrides it under the same query. Every program's `minimum`
is a glance, held by `programs.test.ts`.

**The store chip gives way first.** The title strip is a container of its own
(`strip`); the chip shrinks a thousand times faster than the title, and below a
glance's width it is its dot alone, so a narrow window keeps its name.

### The layout audit

**Whether a program fits its window is measured, not eyeballed.** Storybook's
**Layout audit** (Foundations) renders every program but Storybook itself at
its minimum, compact (240 wide, its own height) and regular size, each inside
a frame that copies the window's: the title strip, then the padded body that
scrolls as the last resort. Each run mounts the program through `programDemo`
against its sandbox, waits on timers rather than frames (a hidden pane stalls
those), measures, and disposes of it before the next. Its findings:

- **clipped**: a control or text cut off by an ancestor that clips and does
  not scroll;
- **field too narrow**: a text or number field narrower than its value;
- **scrolls sideways**: any element, the body included, scrolling horizontally
  when it was not meant to;
- **window scrolls**: the body, or the program's own root, has to scroll to
  reach the content, which is the fallback, not a layout;
- **text cut** (a warning): an ellipsis that is actually truncating.

**A scroller that is meant to scroll says so with `data-scrolls`**: the drum
grid, the habits' dates, the frame strip, the formula editor's text and its
highlight and gutter. Content inside one counts as reachable. The rules are
pure (`findingsOf`, `jobsOf`, `auditView` in `components/layout-audit/audit.ts`,
tested); the walk that measures (`measuredIn`) and the run live in
`storybook/audit-stories.ts`. **It is clean**: no program fails at any of
its sizes, and that zero is the bar a new program meets. The one warning left
is Storybook's own title, cut at 240 × 130.

### Stage and properties

**A program window is a stage and its controls.** The stage is the program's
own view (a scope, a roll, a canvas, a picture) and the controls are what sets
it. `ui-staged` in the controls sheet lays them out by size class: stacked,
stage first, in compact and regular; side by side, the controls a column of
`min(18rem, 40%)`, when the window is wide; the stage alone at a glance,
because the controls region is `data-detail`. The stage is `[data-stage]`, a
flex column that grows from `--stage-minimum` and shrinks only to what its
content needs (a scroller inside it that should give way, like the drum grid,
takes `contain: size`, or its rows would hold the stage open); the controls
are a `slot name="controls"` or a `[data-controls]` element, and that one
element is the scroll region, so a short window scrolls its controls and never
itself. The slot is styled as a flex column on purpose: a slot is `display:
contents` by default, and two slotted parts (an Output's strip and its export
panel) would each have become a column of their own when wide. Converters,
voices, drums, the focus timer, pedals, Output, signals, paint and pen follow
it; paint's and pen's tools and symmetry stay in the stage, as its toolbar, and
their brush settings are properties.

**Controls are data: `hks-properties`.** A program describes its settings as
`Section`s of `Property`s (`shared/properties.ts`: choice, range, number, span,
toggle, text, action), built by a pure function beside its component
(`converterSections`, `voiceSections`, `pedalSections`, `drumsSections`,
`focusSections`, `exportSections`, `sceneSections`, `headSections`,
`themeSections`, `appearanceSections`, `signalSections`, `paintSections`,
`penSections`), and one component
renders them, so the layout rules live once and a client with no browser can
list the same controls from the same description. It emits `{ id, value }`, and
the program maps an id to a command (`converterInputsOf`, `voiceCommandOf`,
`pedalChangeOf`) and folds it as before. The rules it holds:

- **One grid for the whole panel**: label, control and value columns, every
  section and row a `subgrid` of it, so values line up across sections. Rows
  are grids of their own, not `display: contents`, because a driven range's
  chain line (`ui-driven`) needs a positioned row to draw across.
- **A row of choices that does not fit becomes a select**, measured, not
  guessed: the choices are laid out at `max-content`, compared with their cell
  on every render and resize, and when too wide they are hidden (and the cell
  clipped, or the hidden row still widens the scroll area) while an
  `hks-select` of the same options takes their place. A choice may carry a
  `glyph`, drawn as an icon with the label as its name.
- **Number fields fit their value** (`charsFor`, in `ch`), with the spinner
  hidden, the arrow keys still stepping; numbers, toggles, text and selects
  apply on `change`, ranges as they move.
- **A setting exists only where it matters**: the builder leaves out a row
  that does not apply (a voice's synth section for a preset instrument, decay
  for a drone, the item picker with nothing to pick) rather than hiding it.
- **An inline section** (`inline: true`) lays its rows side by side for a
  header's pickers, and each row shrinks with it, so a row of choices still
  measures as too wide and becomes a select. The panel is a size container
  and has no width of its own, so an owner in a flex row gives it one.
- **Two columns of sections where the panel has room** (`properties`, its own
  inline-size container, at 34rem): each section spans one column's three
  tracks and never splits, so the sketch's Scene reads as it did.
- **A section may carry one action** (a group's reset) in its head, and a
  range an `aside` (a knob's motion select) in its value cell, disabled while
  the range is driven. A number may carry a `unit`, and `colour` is its own
  kind, applying as it moves like a range.
- **A held control says what it is doing.** A range being held shows its
  value in a bubble over its thumb, in CSS alone: the row carries its text
  (`data-text`) and where the value sits (`--at`), and `:active` on the input
  shows a `::after` placed against the input by anchor positioning
  (`anchor-scope` per row, so every row has its own). A drag-number being
  pulled past the slop says **⇧ finer**, and **fine** while Shift is held
  (`data-pulling` from the pull fold, `data-fine` from Shift's own keys).
- **What an undo changed glows.** `recalled$` (`graph/spoken.graph.ts`) pairs
  the turns of history and surfaces as `heardIn` does, and on a turn whose
  cursor moved (`noticeOf`) lists the rows whose value moved (`changedParts`
  in `spoken.ts`, by property id, which is the row's `data-part`); the notice
  marks them `data-recalled` for a moment, found through the window's shadow
  roots, and the row's tint fades out of the accent. A row in a window that
  is not open, or a setting that is no row, simply does not glow.
- **It measures only when choices change.** The fit check reads layout, so it
  runs on resize and when an id or label of a row of choices changes, never on
  a render that only moved a value: a driven sketch re-renders every frame.
- **In compact, titled sections fold** into a row that opens in place; which
  are open is the component's own fold of its toggles, not saved, and in
  regular every section is open with its title as a plain heading.

### Menus

**A program's own actions are data in a ⋯ in its window's title strip.** A
program builds an `hks-menu` and returns it as `actions` beside its element
(`ProcessView.actions`); `liveProcess$` slots it into the window's `actions`
slot, between the title and the store chip, so every program's ⋯ is in the
same place and the window still knows nothing about what it holds. It fades
in with the close button, on hover or focus, and always shows on a coarse
pointer. The groups are `MenuGroup`s of `MenuItem`s (`shared/menu.ts`), each
with a glyph from `ICONS`, built by a pure function beside the component
(`formulaMenu`, `noteMenu`); the menu emits `{ id, text }` and the program
maps the id, as it does a property change. Four rules are the component's, so
no menu can break them:

- **Destructive last.** `ordered` moves every destructive item into a group of
  its own at the end, whatever group it was given in.
- **A destructive item asks once.** The first click arms it ("Click again:
  delete this note") for three seconds, the second acts. Arming and picking
  are one `scan` (`reduceMenu`, `pickedBy`), because a second fold for the
  label would arm on its own.
- **An item may take a word**: a `field` item is a small form whose submit
  picks it with the text, which is how "save a copy as…" keeps its name.
- **It hangs inside the window and is never clipped.** The panel is in the
  frame and zooms with it; it opens below the ⋯, or above it when below would
  run off the visible viewport (`opensAbove`, as the state menu does). The
  title strip is a positioned layer above the body for it, and the resize
  handles sit above the title, so an edge still resizes. The ⋯ is in the drag
  handle, so its press stops there and raises the window, like the chip's;
  without that the drag captures the pointer and the click lands on the title.

The formula editor, a script (its share link), the note, the state map (Fit, Tidy, Prune), paint (a
frame's clear, invert, soften and noise) and tickets (clear done, offered only
while nothing filters the list, or it would delete tickets the list is not
showing) use it. An action on one item (a bookmark group's ×, a ticket's
delete) stays on that item: the ⋯ is for what acts on the whole program. The
window's own state and program
menus hang in the frame by the same placement rules; menus that belong to no
window (a select's list, the launcher's categories, the palette) are the glass.
Storybook's **Menus** story shows each against the grammar.

### Shared UI primitives

The UI library lives under `src/shared/ui/`; Storybook consumes it, as do the
program components. Adopt `controlsSheet` **before** a component's own sheet.
Use `ui-button` / `ui-icon` for actions, `ui-field` for text fields and selects,
`ui-range` / `ui-check` / `ui-colour` for native inputs, `ui-choices` with
`ui-choice` or `ui-segment` for choices, and `ui-badge`, `ui-hint`, `ui-empty`
for supporting content. These are native elements with a shared stylesheet,
not custom-element wrappers: forms, labels, required fields, keyboard events
and the existing `data-*` routing keep their browser semantics.

The shared sheet owns the control face, focus ring, disabled state and colour
tokens. Component sheets keep layout and specialised widget geometry. Its base
selectors use `:where` so deliberate local variants remain possible; do not copy
a primitive's entire CSS to make a variant. **Every range looks like the
timeline's slider**: a rounded track in the well, tinted with the accent up to
the value, with a 3px accent bar at the value instead of a round thumb. It is
still a native `<input type="range">` (keyboard, focus, `input` events), drawn
in CSS alone: the thumb is the bar, and a wide box-shadow behind it, clipped by
the track, is the fill (`::-moz-range-progress` in Firefox), so nothing in
script keeps a custom property in step with the value. A precision range is the
same, shorter; `data-orient="vertical"` stands it upright (the mixer's faders),
its logical sizes turning with it and only the fill's physical shadow running
down instead of left. Colour fields have round and rectangular variants. The shared
`ui-listen` face and `ListenIcon()` serve Voice and Drums. `Icon()` renders action
paths from `ICONS`; `SymmetryIcon()` marks its SVG with `ui-symmetry-icon` so Paint,
Pen and the catalogue share its styling.

Button-based radio groups (`role="radiogroup"` / `role="radio"`) merge
`connectChoices$(shadow)` into their `connect$`. It keeps one tab stop, moves
through enabled choices with arrow keys and Home/End, respects RTL, and commits
through the existing native click source. It stores no application selection;
`aria-checked` still arrives from the owner's fold. Real radio inputs keep native
keyboard handling. The adapter's observer and listeners end with the component.

`npm run check:ui` checks every component module for shared-sheet adoption,
custom dropdown usage, radio keyboard support and a matching catalogue entry.
It runs as part of lint. The only intentional catalogue exclusion is Storybook's
own host, which would otherwise display itself recursively. Shared primitives
and less visible states (wizard, export progress/failure, FPS and preview errors)
also have direct stories rather than being discoverable only in a composition.

**The glass** is `ui-glass` in the shared sheet: the face and the motion of
every menu, picker and popover that belongs to no window (a select's list,
the launcher's categories). It is a `popover="manual"`
element in the top layer, so the canvas's zoom transform never reaches it and
it reads the same size at 41% as at 200%; it fades and settles in with
`@starting-style` at the base duration and leaves faster, at the quick one,
easing in. Its owner places it with `popupPlacement` from its anchor's screen
rectangle and the visible viewport, which now takes a width, an alignment and
a tallest height (`{ width, align: 'end', tallest: Infinity }` for a menu hung
from the end of a chip), so it is clamped on screen and scrolls inside itself:
the glass is the one scroll container, and no list inside it caps its own
height. A component's own rule may set `display` only on `:popover-open`, or it
overrides the popover's hidden state and the menu shows while closed.

**A window's menus hang inside its frame.** The state menu (from the chip,
at its end) and the program switcher (from the title, at its start) are
`.menu` panels positioned in the window, not popovers, so they pan and zoom
with it like its tabs' choices; `opened$` only toggles `data-open`, and
**takes focus into the panel itself** as it opens (`tabindex="-1"`, not its
first control, which is + or fork and would act on Enter), so focus leaving
the panel and its trigger is what closes it (`focusout`, `leaves`); a press on
the title opens the switcher without taking focus, and the next Tab used to
leave it open behind. One that
would run off the bottom of the visible viewport, with more room above the
window, opens above it instead (`opensAbove`, measured once as it opens).
Opening one raises the window, from the chip's own press (which stops the
press reaching the host, so it would not raise otherwise) or from state
mode's ⋯, or a window in front would cover it. A chip too small to read
still glides the window to reading distance as its menu opens. Opening an
input's list scrolls it into view inside the menu, on the next frame and
only when it opens, never on a later update, which would snatch the scroll
from someone reading. The window's `dataOf` reads data attributes with
`getAttribute`, not `dataset`: `dataset` wants camelCase, so `follow-store`
never matched and picking a source never closed the menu until this was
found.

**Dropdowns and free-text autocompletes** use `hks-select` from
`shared/select/select.component.ts`; do not add native selects or datalists.
The host takes inert option children, exposes `value` and `disabled`, and emits
one bubbling `change` when a choice is committed. An `editable` attribute turns
it into a free-text autocomplete; typing updates its draft value and Enter can
submit its containing form. Owners clear that value explicitly on form reset.
Merge `connectSelects$(shadow)` into the owning component's `connect$`; it connects
dynamic controls and tears them down on removal without lifecycle subscriptions.
The pure reducer owns popup/search/keyboard state, and the shared stylesheet
uses appearance tokens. Popovers render in the top layer with viewport clamping
and upward placement near the bottom. Arrow keys skip disabled choices,
Home/End navigate, Enter chooses, Escape closes before an enclosing dialog,
and Tab advances focus. Longer lists automatically expose search. Canvas
shortcuts treat the host as editable. Ticket multiselects remain program-fed
pickers because they also support hints, multiple choices and creating tags.

Old todo and board documents migrate independently: Todo Main becomes Tickets
Main, while Board Main keeps the `board` store id and the name Board. Old windows,
progress bindings, store copies and saved blueprints migrate with them. Board
windows retain Board view. Keep this mapping when retiring a program: otherwise
the next snapshot can discard documents whose old store is no longer registered.

**Notes are documents a window chooses between**, like formulas: one `Notes`
collection folded in `main.ts` and saved, and each note window's choice in its
own `NoteSettings`. A window that has never chosen (`settings$` still undefined
on its first emission) is a new launch, so it creates a blank note and turns to
it; a restored window has chosen and does not. `shownNote` falls back to the
first note when the chosen one was deleted elsewhere. Edits are folded per
keystroke, not debounced, so the text that comes back always equals what the
textarea holds and is written only when it differs: that is what keeps the caret
still, without the formula editor's `from` fold. Delete is in the window's ⋯
(see "Menus"), which asks once before it acts.

**A focus timer is a store, like a playback clock**: `createTimers$` folds
`toggle`, `reset`, `skip` and `length` commands per store with `reduceFocus`, and
every focus window on that store reads it back, so two windows show one timer
and closing them does not stop it (`refCount: false`). It reads itself
through a `defer` to gate its ticks, as the transport does, and for the same
reason: a phase that runs out pauses on the next one. The ticks are an
`interval` of wall-clock deltas, **not `animationFrames()`**, which stop in a
hidden tab and would freeze the timer exactly when it is not being watched.
`completed` counts phases that ran out by themselves, so `chime$` (in
`src/chime.ts`, beside `persistState$`, with the one `tap` that plays it) rings
for those and not for a skip. It is saved where it last stood still, like the
playhead, and never restored running.

**A focus timer can follow an agenda**, through a store input like a voice's
pitch: `focusProgram.inputs` declares `agenda` with `from: 'store'`, so the
state menu, state mode, the state map and the prune all handle it with no code
of their own. While a block of that agenda runs, the block **is** the timer:
`planOf` turns it into a `Plan` (title, elapsed, length) and `focusView` shows
the block's name, countdown and progress, with the controls disabled because
the plan drives them. Outside blocks the timer is the ordinary pomodoro again.
Three choices hold it together:

- **The link is a document; the timer is not.** Timers keep their own fold, so
  what a timer follows lives in `Documents.focusLinks` (`{ sources: { agenda } }`,
  a `Linked` like a signal's), set by the documents reducer's `link` case,
  saved, pruned, forked and undone with the other documents. Putting it on
  `Focus` would have meant teaching the link, the prune and the state map about
  a fold that is not a document.
- **The plan is derived, never stored.** `plansOf` maps every linked timer to
  the block running now, from the agendas and the wall clock, which runs only
  while some timer follows an agenda. Nothing ticks for a plan.
- **Its edges are the only effects.** A block that starts pauses that timer
  (`pause`, idempotent, from `startedPlans`), so a pomodoro does not run on
  under it and chime mid-block; a block that ends rings the chime
  (`endedPlans`), as a phase that ran out does.

**The agenda is a day planner over one shared `Agenda`** of time blocks, each
on a `Day` (`lib/day.ts`: local `YYYY-MM-DD`, stepped through a date at noon so a
daylight-saving change can never skip or repeat a day). Each window's day is its
own setting, and `null` means _today_: `day$` combines it with `wallClock$`, so a
window left open overnight turns the page by itself and the now line moves.
Drag on empty time to make a block (a plain click makes an hour), drag a block
to move it, its bottom edge to resize; everything snaps to `SNAP` minutes in the
reducer. Minutes are read from the column's `getBoundingClientRect`, height
included, so the canvas zoom needs no special case. A move or resize emits on
every pointer move and the block follows through the fold, so there is no local
drag state; `laidOut` puts overlapping blocks side by side, derived on every
render rather than stored.

**Habits are one shared list of ticked days**: each habit keeps the `Day`s it
was done, sorted and unique, and the window shows the last `WINDOW_DAYS` up to
today, scrolled so today is in view, with the names pinned. `habitsView` derives
the grid and each streak from the list and today (`wallClock$` again), so the
columns move at midnight on their own. A streak counts back from yesterday while
today is unticked, because the day is not over. The rows share **one CSS grid**
(`display: contents` on each row): rows that were grids of their own sized their
first column apart and the day headers drifted off their cells. Deleting a habit
takes two clicks on the same ×, like a note, because it takes its history with it.

**The world clock is one shared list of IANA zones**, everything else derived
per second from `wallClock$` by `clocksView`: the time, the day relative to
yours, the offset (from `formatToParts`, read back as if UTC, so daylight saving
and half-hour zones come out right) and whether it is day there. A typed zone is
matched against `Intl.supportedValuesOf('timeZone')` case-insensitively, **not**
normalised with `resolvedOptions()`, which answers `Asia/Kolkata` with the legacy
`Asia/Calcutta`; the two engines in play (the browser and Node for the tests) do
not even list the same names, which is why there is a fallback at all.

**Bookmarks are named, in groups, and only ever web addresses.** One shared
`Bookmarks` holds groups of bookmarks, each with a name and a URL, and works like
the board turned on its side: bookmarks drag within and across groups
(`dropTarget` picks the nearest group and counts the _other_ bookmarks above the
pointer), ↑/↓ on a grip emit `step`, an intent the fold turns into a move that
crosses into the next open group at either end, groups reorder by their own
grip, collapse (saved with the document), and delete only while empty. Groups
and bookmarks are updated in place by id, for the board's reasons.

`safeUrl` accepts `http:` and `https:` with a dotted host and nothing else,
adding `https://` to a bare address, and `parseBookmarks` runs every stored
bookmark through it again: the snapshot is untrusted, and a `javascript:` URL in
an `href` would run inside the app when clicked. Bookmarks open in a new tab
with `noopener`. Each shows its site's own `/favicon.ico` (`faviconOf`, https
only, no referrer) over a letter badge that stays until the image loads with
real pixels; no icon service is asked, so no third party sees the shelf. Image
`load` and `error` **do not bubble**, so the list listens in the capture phase.
A refused address stays in the field, marked. Editing a bookmark is per-window
view state (`editing$`: the ✎ clicks and a `focusout` that leaves the editor,
not one that moves between its two fields).

This was the links shelf, a flat list. `parseBookmarks` turns a stored `links`
list into one group, and `parseWorkspace` brings a saved `links` window back as
a bookmarks window. **`parseWorkspace` drops an unknown window on its own**: it
used to reject the whole workspace for one, and renaming this program while the
app was open reset a user's layout, sections and camera to the default, which
the next save then made permanent. Retiring a program id needs that mapping, or
its windows quietly disappear.

**Sections are painted workspace areas**, used only for navigation. They own no
programs and never move or save them. Each section stores its id, name and a
non-overlapping set of rectangles (`rects`), whose exact union is its area.
Bounds, outlines and membership are derived by the pure geometry in
`shared/area.ts`; `section-areas.ts` merges connected sections and splits erased
ones. Never replace an area's shape with its bounding rectangle: that fills
cutouts and the empty corners of L-shapes.

The navigator offers **Paint area**, **Erase area** and **Select programs**.
Each starts a mouse/touch rectangle gesture, previewed by `hks-section-drawing`.
Release commits one undo step; Escape, right-click, pointer cancellation and
blur cancel it. Overlapping or edge-touching paint merges sections transitively,
keeping the oldest name and id. Erasing can cut a hole, split a section into
separate named areas, or remove it entirely, without touching any program.
Split ids derive from the action's sequence for stable undo replay.

`hks-sections` draws only the filled union and its external and hole boundaries,
never the internal rectangle edges. Labels can be renamed by double-click and
areas deleted. Only labels accept pointer events; the ground remains pannable.
Its host must create no stacking context or its labels become trapped under
program windows. The navigator renders the same area geometry. Legacy sections
saved as `rect` migrate to `rects`; overlapping old rectangles merge on restore.

**Selection is independent of areas.** Hold Shift and drag the canvas background
to select in one gesture, or use the navigator's selection tool and then drag over intersecting
programs to highlight them. The background cursor becomes a crosshair while Shift
is held. Shift-click a window to add it to the selection or remove it if selected.
`selectedIn` and `selectionView` in `selection.ts`
derive ids and the selection count; the transient selection and copied
snapshot live in streams, outside documents and history. Closing a selected
program removes its highlight. Dragging a selected window's title bar raises and moves
the selection together, including each member's attached windows; all members
share one snap offset. The selected ids travel with the move action so undo
replay does not depend on the current selection. Dragging an unselected window
still moves only its attached group. The selection bar offers Copy, Copy as
commands (see "Copy as commands, and share links"), Paste, Save as blueprint,
Delete and Clear. Delete closes just the selected programs in one undo
step, keeping their stores like a normal window close. Cmd/Ctrl+C copies;
Cmd/Ctrl+V enters placement, both left to
native controls while editing. Copying nothing leaves the previous copy intact.
The clipboard is local to the running app and is not a saved blueprint.

Copy and Save as blueprint share `blueprintOf(documents, playback, selected)`.
Capture uses the selected programs' measured bounds and carries their states,
follow chains, settings, formulas and connections between selected programs.
Paste logs the captured snapshot itself, so replay never depends on a changed
clipboard, and makes one undoable placement with fresh ids. Neither paste nor
blueprint placement creates an area. `hks-window` draws its own selection outline at its normal depth. `hks-selection` displays the count
and emits action intents; it has no document or program knowledge.

**Framing leaves the navigator's band free.** Fit, reset, locating a window,
stepping through sections and the flight to a placed blueprint all frame
against `framing$` (from `mountChrome`), the
screen above the navigator card as it is now (`framingOf`, never less than
half the screen), not the whole screen: framed against all of it, content
landed under the card. `fitted`, `centredOn` and `flight` take that `Area`,
whose centre `centreOf` reads with its offset.

**Jumping to a section flies the camera there.** The navigator, with its map
open, lists the sections; clicking one emits a jump, and `main.ts` turns it into
a stream of `set-camera` actions. `flight()` in `shared/camera.ts` is van Wijk
and Nuij's smooth zoom-and-pan: one curve that pulls back, travels and closes in,
pulling back further the further it goes (`RHO`), with a duration that grows
with the **root** of the path's length, from 0.7 s up to a 2 s cap. Linear, as
it first was, a short hop was over in a blink and a jump across the canvas was a
wait; the root gives a hop time to read and keeps a long way brisk. `animationFrames()` drives it through `switchMap`, so a
second jump replaces the first, and `takeUntil` any pan, zoom or key ends it, so
the user can always take the camera back. A flight reads the camera from the
fold it feeds, so it reaches that fold through the workspace actions `main.ts`
defers into history, like window gestures.

**Locating a window flies there too.** A jump is a `Jump`, a section or a
window, and both run through the one `flights$`, so a locate is interrupted by
a pan like any flight and a second jump replaces the first. A window's target is
`centredOn(IDENTITY, …)`: centred at 100%, zoomed out only as far as it takes
to fit, because where the view stood says nothing about how to read the window.
The same `locate` input also raises the window, as a plain `raise` beside the
flight. The state map's locate buttons are the first to send it.

**Sections are also slides.** With nothing editable focused, ←/→ and
PageUp/PageDown step to the previous or next section in reading order (top to
bottom, then left to right). `steppedSection` in `src/commands.ts` decides from
the camera alone: if the view's centre is inside a section it steps from there,
otherwise it goes to the nearest one first. A step is just another jump, so it
flies, and a pan cancels it like any other flight.

**The navigator** (`hks-navigator`, bottom right, in the chrome slot) is one
expanding card. Its compact pill keeps the slotted launcher, State, a live minimap thumbnail
and the zoom readout; clicking the thumbnail expands the same surface upward, keeping
its bottom-right anchor. State and undo/redo sit in the upper corners; zoom,
fit, section creation and collapse sit along the lower edge. Section names are
keyboard-accessible jump buttons on the map, not a separate row of chips. Each
section is **one** button over its bounds, holding its area as an SVG path; the
button takes no pointer events and the path does, so hover lights the whole
shape and a click in an L's empty corner falls through. A button per rectangle
lit only the piece under the pointer.

`minimapOf` in `navigator.ts` maps every window frame and the visible world rect
into a fixed coordinate system with one uniform scale. The component draws those
rects in an SVG and scales the section hit targets by percentage. Keep their
aspect ratio in sync with `MINIMAP`; the compact and expanded views share one
scene and do not rebuild controls on expansion. The open state still lives in
the workspace fold (`toggle-minimap`), and the component only emits gestures.
Hidden expanded controls leave the tab order. The direct Navigation card story
covers compact, expanded and empty states alongside the workspace composition.

Slotted children stay in the light DOM: `mountChrome` appends them to the
canvas with a `slot` name, and their own shadow roots are untouched. Everything else is a
window in its own right — a control that belongs to the sketch conceptually is
not therefore part of its window chrome, and the timeline learned that the hard way.

## Windows

Windows live on an **infinite canvas**. `hks-canvas` holds a `.world` layer
transformed by a `Camera` (`screen = world * zoom + (x, y)`); windows are
appended as its light-DOM children, so the transform and the appearance's custom
properties reach them, and a frame is in world units. Drag the background or
wheel over it to pan, ctrl/cmd+wheel (a trackpad pinch sends the same) to zoom
around the pointer, ctrl/cmd `=` `-` `0` from the keyboard, and the navigator has
zoom, reset and fit. A plain wheel over a window is left alone, so textareas
still scroll.

**Touch pans and pinches from one fold.** `touchGesture$` in `shared/drag.ts`
folds every touch pointer with `reduceTouches` (`shared/pinch.ts`): one finger
pans, but only if it went down on the ground; two fingers pan by their midpoint
and zoom by their spread about it, wherever they went down, so a pinch over a
window still zooms the canvas; a third finger waits until one of the first two
lifts. A two-finger move is emitted as a pan **then** a zoom about the new
midpoint, which is what keeps the world point under each finger exactly under
it. The mouse pan takes `notTouch`, or the first finger would pan twice.
**A touch something already took is not the canvas's**: the adapter skips any
`pointerdown` that is `defaultPrevented`, which every drag gesture (a title bar,
a slider, a paint stroke) already does, and a view with a camera of its own
claims its touches (`claims`), as the state map does, so a pinch over the map
zooms the map, not the canvas. The canvas host is `touch-action: none`, so the
browser never pinch-zooms the page under it. That does not stop a finger
scrolling a window's text areas and lists: Blink allows panning again at every
scroll container, whatever its ancestors say, which real touch events through
the DevTools protocol confirmed (the formula editor's text area scrolled, the
canvas stayed put). Safari has not been checked on a device. The dot grid is a CSS gradient whose size and offset follow the
camera, coarsened in powers of two as you zoom out — there is no grid DOM.
The dots near a mouse pointer swell (a second layer of larger dots, masked to
a circle at the pointer), so the lattice seems to notice it pass.

**The canvas has weight.** A flicked background glides on and slows to a stop
(`flickOf` and `coasted` in `canvas/motion.ts`, pure: the speed over the last
90 ms, none if the hand paused before letting go, and friction that travels as
far whatever the frame rate, with a stalled frame capped so the view never
leaps). The glide is ordinary `pan` gestures, so it reaches the camera like a
drag, and any press, wheel or key takes it back. Zooming past `MIN_ZOOM` or
`MAX_ZOOM` gives a little about the pointer and settles back (`reduceOverzoom`,
`stretched`): what the canvas **shows** is the camera stretched, never the
camera itself, so nothing saved or undone ever holds a zoom past its limit.
Windows that arrive together, as a placed blueprint's or a restored session's
do, pop in one after another (`--appear-order`, set by `liveProcess$` from the
window's place in the batch, capped at twelve). A flick with one finger glides too (only the primary
pointer: a pinch lets go of a second finger as well). Under reduced motion
nothing glides or stretches.

**Arranging shows what it is doing.** While a window is dragged or resized,
every edge of it (and of the group moving with it) that lines up with another
window's is drawn as a dashed hairline across both (`guidesBetween` in
`layout/seams.ts`, near enough across to have snapped, as `snapOffset`
judges; `guidesOf` in `workspace.ts` reads the moving window from the
workspace's `drift`, which every move and resize replaces). The seams layer
draws them under every window, keyed on that drift, so a pan or a measure
shows none, and they leave 600 ms after the last move. While an edge is held,
the window says its size in its corner, in world units, and **smallest** once
it is pushed past what its program allows (the stretch fold's `size`, read
from the frame each pull made, past the rubber's dead zone, since a snap may
hold an edge back a few pixels). Windows attached to the one being dragged
are **carried**: `carriedOf` lists where they stand on screen, and each feeds
its own motion to the wobble (`reduceCarried`), so it lifts and swings from
its middle with the drag and lets go when it stops.

**Zoom glides, and a window comes from where it was asked for.** The zoom
keys and the navigator's zoom buttons ease to the new zoom over 220 ms about
the view's centre (`zoomedBetween` in `shared/camera.ts`: the zoom eased in its
logarithm and the point under the centre held still, as a pinch would), in the
navigation graph beside the flights, as `set-camera` actions; Fit is a flight.
A short glide rather than a flight, because a zoom key is pressed many times in
a row and each press starts from where the last one is. A double-click on the
ground glides one step in about that point, with Option one step out. A window
launched from the navigator's menu grows out of the key it was picked from: the
toolbar reports the press (`origins$`, on `pointerdown`, before the click that
launches), the windows graph holds it a second and gives it to the first window
of that program that appears (`arrivalOf`, the key's place in world units from
the window's middle), and `program-appear` starts there and small. Its travel
eases out without overshooting and only its size pops past and settles, because
a spring on a long path overshot by sixty pixels; the keyframe's
`animation-timing-function` is the curve written out, since a `var()` is not
read there.
The canvas clips overflow with `clip`, not `hidden`: a hidden overflow box is
still a scroll container, so browser focus can scroll it and displace the world
without changing the camera. Program contents own their own scroll containers.

**Window deltas are divided by zoom in the reducer**, not in the window: the
pointer moves in screen pixels and the frame is in world units, and doing it in
`reduceWorkspace` keeps the camera and the frames in one `scan` with no
`withLatestFrom`. Sliders inside windows read their input through
`getBoundingClientRect`, which already includes the transform, so they work at any
zoom; their layout reads `offsetWidth`, which does not, and that is also right.

A sketch window renders at `devicePixelRatio * zoom`, stepped to 0.25 by
`steppedRatio` so a wheel zoom does not reallocate a target on every tick, and
capped at 2048px a side (`pixelsOf` in `engine/moment.ts`). Stepping alone was
not enough: a ctrl+wheel zoom still crossed a step every few ticks, and at the
cap each reallocation took 50 ms. So `viewRatio$` waits until the zoom has
settled for `SETTLE_MS` (150 ms) before it emits, and in the meantime CSS
scales the last picture; the first value applies at once, or a sketch would
open late. The window's moment (`windowShowing$`) carries its **scale**, pixels
per sketch unit, so the engine sizes its dots as the window would; a pedal's
moment carries none, and the engine frames the sketch at the reference side.

Windows drag by their title bar, resize from any edge or corner, and raise on
click. `HksWindow` adds the eight handles itself, so the frame is described
in one place rather than in four templates; they straddle the border by half
their width, so grabbing an edge does not demand pixel accuracy. A west or north
drag moves the window as well as sizing it, and the clamp has to agree — `x`
shifts by the width the minimum actually allowed, or the far edge creeps while
you push against the limit. All of that is one pure reducer — `reduceWorkspace`
in `workspace.ts` — folded over a stream of `WorkspaceAction`s with `scan`. There is
no `dragging` flag, no `offsetX`, no z-index counter: depth is read from the
stacking order, and the per-gesture `pointerDelta$` in `shared/drag.ts` supplies
the deltas. Pairing has to happen _inside_ the gesture; pairing the flattened
stream would make the first move of each drag jump from wherever the last one
ended.

**Any window folds to a strip.** The chevron beside close, or a double-click
on the title, folds it (`fold`, a step of its own, saved as `folded` on the
process); the same unfolds it to the frame it had. Every strip is the same
208 × 40 (`FOLDED`), whatever the program, so folded windows line up
uniformly: icon, name, how many inputs are wired (`wiredCount`: follows and
store links, the clock aside, since almost every window has one), the state
chip down to its dot, chevron and close. Five choices hold it together:

- **Two boxes.** `boxOf` is what is on screen, the strip while folded, and
  snapping, fit, the minimap, selection and `onScreen` read it; `openBoxOf`
  is the unfolded box, which link pruning reads, so a fold never detaches a
  window from its group. Seams are not drawn on a strip, and a strip refuses
  a resize; its `measure` is ignored, so it keeps the size it unfolds to.
- **The body keeps its size, hidden.** A folded window's body is laid out
  absolutely at `--open-width` × `--open-height` with `visibility: hidden`, so
  the program inside never sees a resize (a sketch would reallocate its
  target for a 40-pixel window), and the strip is only the title.
- **A folded window does no per-frame work but keeps running.** `shown` is
  false for it, so its clock is withheld like an off-screen window's, and what
  it is for runs anyway: sound plays from the stores (see "Voice"), signals
  and gates are documents that their followers evaluate.
- **One bundled jack per side.** `wiringOf` lays every input of a folded
  window into one group row (`folded` on the `GroupRow`), centred on the
  strip's left edge, with every member a hidden socket on it so each wire
  still lands; outputs sit on the right edge at the same height. The bundle
  **never opens**: a toggle and a drag's spring both pass it by.
- **A wire dropped on a bundle** (`drop`, a release over a group rather than a
  socket) connects at once when exactly one input takes it, and otherwise
  opens the window's state menu (`manage`) to choose among them.

**Windows snap and attach.** Dragging a window within 10 screen pixels of
another's edge snaps it flush or aligned, and wherever two windows touch,
`hks-seams` puts a pill on the middle of the shared edge, oriented along it like
the iOS drag handle — faint while unattached, longer and in ink once attached —
inside a larger transparent button that is its hit area. Clicking it toggles the
link. **A pill stacks among the windows, just above the higher of its two**
(`z` on `SeamView`, the odd depth above `windowZ`, as a window's tabs sit on
the odd depth below), and the seams layer is no stacking context of its own:
at one depth above every window, as it was, a pill poked through any window in
front and through that window's menus. Linked windows form a group:
moving one moves all of them, and raising one raises all of them, the dragged one
on top. **Resizing an attached edge carries what is attached there**: a linked
window on the side being resized (`sideOf`, judged as seams are) moves by exactly
as far as that edge moved, with everything linked on from it but not back
through the resized window, so growing pushes it and shrinking pulls it and the
link survives the prune that follows. Those windows are left out of the resize's
snap targets, or the edge would snap back to the window it is pushing and never
move. Windows attached on the other sides stay put, and the edge still snaps to
them, so a window stacked under another locks to its width. **A resized edge
snaps to every window beside it, linked or not**, by the rule a move uses: near
in the other direction (within reach), judged from the box **as dragged**, so a
corner that grows up to a neighbour counts it. Snapping only to linked windows
made it depend on what happened to be attached, and judging from the box before
the drag missed whatever a corner was growing towards. Closing a window
closes only that one.

All of it is the one `scan`. `Workspace.links` holds `{ a, b }` pairs, and a group
is `groupOf`'s connected component, never stored, so it cannot fall out of step.
`reduceWorkspace` prunes every link whose windows no longer touch after **every**
action, which is how quitting, resizing apart and a stale stored link all drop
out with no case of their own. That pruning is also why a pill can
never be stranded: a link exists only where its seam is drawn.

Snapping has a trap. A move delta applied to an already snapped frame would keep
snapping back, and the window could only escape with one big jerk. So the reducer
keeps `drift`, what the last snap held back, and adds it to the next delta;
pulling away accumulates it until the snap lets go. A drag always begins with a
`raise`, which clears `drift`, so one drag never inherits another's.

Snapping and seams use `Process.measured`, not the frame: a window whose content
will not shrink below its own minimum can lay out larger than its frame. Every window reports its laid-out size as a `measure` gesture from
`observeResize$`, read with `offsetWidth`, which is in world units because it
ignores the zoom transform. `fit`, `reveal` and the minimap read `boxOf` too. A resize grows
`measured` along with the frame rather than waiting for the next `measure`,
because the next snap in the same drag reads it before the observer has fired.

**A gesture starts on the element and ends on the document.** `pointerdown` is
the element's, but the moves and the `pointerup`/`pointercancel` that close it are
the document's, filtered by `pointerId`. `setPointerCapture` is an optimisation,
not the mechanism — it is wrapped in a `try`, so if it ever fails and the ends are
watched on the element, the release lands somewhere else, `takeUntil` never fires
and the gesture stays open forever. The window then resizes on hover the next time
you cross that border, with no button held. Do not move those listeners back.

**The window decides the sketch's size; the canvas fills what is left.** The
sketch was once the one `fitted` window, its frame holding the canvas size and
the window wrapping around it, which made the window the content's servant and
gave every window a branch for it. Now the sketch is an ordinary window. Its
viewport is the flex item that takes the space the controls leave, and
`HksSketch.sizes$` reports that space from a `ResizeObserver`, read with
`clientWidth`/`clientHeight` — world units, since they ignore the canvas zoom.
That is the sketch's `size$`, so switching tabs, which changes how tall the
controls are, reshapes the canvas, and the export summary and thumbnails follow
the new aspect. The canvas is `position: absolute` inside the viewport: in the
flow it would hold its own viewport open, and the window could grow the drawing
but never shrink it. Its minimum is a glance: the picture alone, its controls
slot hidden.

**The whole app is one snapshot.** `state-store.ts` writes a single versioned
`hakase.state`: the workspace (processes, links, camera, toolbar), the store
registry beside it (`registry`; a save from before it moved keeps its stores in
the workspace, and `workspaceFrom` reads either), the look and
its edits, formula and theme edits, duration, loop, where the playhead last
rested, every window's settings, and every ticket state. `persistState$` takes one `combineLatest` of
the folds, each reaching it by exactly one path, debounced: a drag emits on every
pointer move and storage only needs where it stopped. That is hygiene, not
speed — a write measures about 2us for a 168-byte payload, so do not go looking
for it in a profile. `restoreState` reads it once at startup and every fold is
seeded from it with `startWith`, so restoring is the same mechanism as starting
fresh. If the key is absent it reads the two keys it replaced, `hakase.workspace`
and `hakase.appearance`, so an upgrade keeps windows and look.

What is **not** saved is anything derived or momentary: diagnostics (recompiled),
measured sizes (re-measured), snap drift, the pointer, and whether playback is
running — a reload never starts moving on its own. The playhead is saved where it
last **rested**: `restedClocks` keeps the position from the last moment playback
was stopped, so a running clock does not keep the debounce from ever settling.
Settings of closed windows are dropped when written; ids are never reused, so
nothing could read them.

Every part is untrusted input and parsed on its own, field by field with a
default for each (`parseWorkspace`, `parseSettings`, `parseTheme`,
`parseAppearance`), so one bad or outdated part falls back without discarding
the rest. There is no window clamp any more: on an infinite canvas a window
saved off screen is one pan or one **fit** away.

`viewportSize()` in `lib/dom.ts` is the only place that knows `innerWidth` reads
0 in an embedded frame before first layout, and it replaces only that zero, not a
small screen — flooring a real size makes fit and launch centre on a point
outside the window. `viewport$` in `lib/rx.ts` follows resizes; sample it rather
than the window.

`src/styles.css` is page-level only: body sizing and the base font. It holds no
palette — the appearance does, applied on the canvas host.

**A panel that can cover a control must be dismissible and closed by default,
and must not take pointer events while closed.** Overlapping the canvas is
harmless; a panel over a slider swallows its `pointerdown` and the control goes
dead with no error anywhere. A sketch's parameters panel is collapsed by default
for this reason.

## Undo: one log for every document

**Every document is one fold, and the state is its log, folded.** The
workspace, settings, tickets, notes, agendas, habits, world clocks,
bookmarks, signals, the formula library, formula text, themes, appearances and
the look are one `Documents` record (`src/documents.ts`), folded by one `scan`
over a union of `DocumentAction`s; `tickets$`, `waves$` and the rest are
projections of it, so their readers never changed. Clocks are not documents —
playback, focus timers and diagnostics keep their own folds — and neither is
anything only looked at. The reducers are what they were; `reduceDocuments`
dispatches to them. Because every document changes in one reducer:

- **A fork and its copy are one step**: the workspace's new store and the copy
  into every document of it happen in the same reduction, so one undo takes both
  back. (Timers and playback still copy from the workspace's `pairwise`.)
- **A prune is undoable, data and all**: the registry and the documents are
  pruned in one step, and undo brings both back.
- **A signal source that would loop is refused against the state it would
  change**, in the reducer, rather than by a fold reading itself through a
  `defer`.

The log (`src/timeline.ts`, generic, knowing nothing of documents) keeps
**steps**, each with the actions that made it and the state after it as a
checkpoint, so undo, redo and travel are instant. A `Kit` tells it how: the
reducer, how an action forms a step (`stepOf`), its label, what a jump in time
keeps where it is, and how an action is settled. Steps join and break as they
always did — one drag is one step, a `raise` ends it, and a gesture that arrives
as many commands (a note being typed, a card being edited, an agenda block
dragged, a signal dragged, a formula, theme or appearance edited, a window's
settings) joins per key. Actions that are not steps (camera, raise, measure, a
view-only setting) are still applied, and logged with the step they follow, so
a replay reproduces them; a jump keeps the view (`keepingView`) and hands every
restored edit back with `from: null` (`keptDocuments`), or its writer's editor,
which skips its own echoes, would never show it.

**Any step can be taken back, not only the last.** The History window's ↶ on a
step folds the log again without it, from the checkpoint just before it, and
records that as a step of its own ("Took back …"), so it is undone with ⌘Z like
anything else. Two rules make a replay without an earlier step land the same,
and both are about an action carrying what it depends on:

- **Ids travel with actions.** Every logged action has a sequence number, and a
  reducer names what it makes from it (`sketch-41`, `card-57`), not from a
  counter in its state, which a replay without an earlier step would number
  differently, and every later action naming that id would miss. Counters stay
  for names, and are the fallback when a reducer is called
  outside the log (the tests). The document reducers take the sequence as
  `{ seq }`, never a bare number: handed to `Array.prototype.reduce`, a number
  parameter takes the index. The sequence is saved; an older save starts above
  every counter it holds (`seqFloor`), so no new id meets an old one.
- **What an action reads is settled when it happens** (`settledAction`): a
  launch carries the camera it was opened under, a move or resize
  the camera its pixels were measured in, a new section its view. The reducer
  looks at those actions through the camera they carry.

Replaying only the step's own actions matters too: a raise or a pan that
followed a taken-back step is still replayed. Old steps are compacted into the
base past 100, never between a step and the step that took it back.

**Editors must measure a restore from what they had, not what they wrote.**
Each editor skips its own echoes; the old folds remembered the last value they
had _written_ and deduplicated against it, so an undo of the user's own typing
back to that very text compared equal and never reached the textarea.
`seenBy` in `program.ts` tracks what the editor _had_, own edits included, and
the formula editor's component no longer deduplicates its presets.

**Settings that only move the view are not steps** (`viewOnly`): a sketch's
orbit, tab and strip zoom, the state map's camera, which note, day, formula or
theme an editor shows. A window's first change is measured from its program's
defaults, or opening a tab would count as an edit.

Labels are read against the documents before the step, so a close can still
name what it removes. The **history** program lists the steps oldest first, the
present marked, the redo side greyed and taken-back steps struck through; a
click travels, ↶ takes back. The navigator's undo and redo are disabled while
their side is empty, read from the same fold. The history is not saved: a
reload starts at "Opened the app". ⌘Z and ⇧⌘Z (or ⌘Y) come from the canvas's
`edits$`, which ignores keys whose `composedPath()[0]` is editable — a textarea
inside a shadow root is retargeted to its host, so `event.target` alone would
steal the editor's own undo.

## Every step says its command

**The actions are the glue, so they are shown as the language.** Every step
the History window lists carries the command lines that would do it again,
`open signal as Tide`, `set "signal 5".depth 0.3`, `link Pool.k1 Tide`, in
mono under its label, so using the app by hand teaches the language a script
is written in. The History's ⋯ has **Copy as script**, every step up to now
(taken-back ones left out) as commands under their labels, and a script
window has **Record**: what you do while it is on is written into the script
when you stop it, one step for the whole recording. Four choices hold it
together:

- **A step's lines come from two places** (`src/spoken.ts`, pure, core).
  What the language has a verb for is printed from the action itself
  (`actionLines`: open, close, follow, link, rename, place, look, wires,
  tidy). A window's settings are not: they are read off its **surface**, the
  sections it publishes for `show` and `set`, compared before and after the
  step (`settingLines`), with the very `valuesOf` that Copy as commands
  uses, so anything `show` can say a step can say, and a document command
  never has to be inverted into a setting by hand.
- **A turn's settings belong to the step it made.** `heardIn` is folded once
  a turn (`debounceTime(0, asapScheduler)` over the history and the surfaces,
  in `graph/spoken.graph.ts`): a surface publishes in the same turn as the
  action that changed it, so a turn that logged a new owned action gives the
  settings that moved to that step, and a turn that made none (an undo, a
  clock's loop) gives them to no one. A window's first surface has nothing
  before it, so a launch says only `open`.
  Lines are keyed (`Spoken`), so a slider dragged through forty values in one
  step says it once, at its last value.
- **Names are the language's.** A window is its listed name (`"signal 5"`),
  a state its own name when no other state shares it, else its id
  (`storeWord`), so every line resolves when it is said again;
  `spoken.test.ts` says each kind of line back through `said` and checks it
  makes the action that made it. A launch prints `as` only when it had one:
  `open signal as "signal 5"` would make a new state where the launch bound
  Main. So a recording replayed on a canvas whose window numbers differ can
  reach the wrong window; record with `open … as` names when that matters.
- **The lines are not saved**, like the history they annotate, and the fold
  is `refCount: false`, so a History opened later still has them. A step
  with nothing to say shows its label alone, which is also the list of what
  the language cannot say yet: switching a window's program, a ticket with a
  parent, blockers or a description, a note edited after it was made, an
  agenda block dragged. Record keeps the step it started at per script (`recordingsIn`); stopping
  writes `recordedSince` into the script under `# recorded` as one `edit`,
  so undone steps are already gone from it and one ⌘Z takes the recording
  back.

**The gaps are closed by printing per step.** Some acts only make sense
whole, so `stepLines` reads every owned action of a step, keyed so the line
is replaced as the step grows, beside the per-action `actionLines`:

- **Where a window is, exactly.** A drag or a resize prints one `move W x y`
  (and the size, if it changed) for every window whose frame the step moved,
  read off the step's frames, so the snapping and the group that moved along
  are already in the numbers. `move` sets a frame through its own action,
  `frame`, which neither snaps nor moves a group: a replayed drag must not
  snap somewhere else. `fold`, `bind W <state | new | fork>` and
  `remove <state>` are verbs of their own for the rest of a window's chrome.
- **What happens inside a window is a `cd` block.** A stroke (every segment
  from the one that `start`s it), a fill, a frame's clear or invert, a ticket
  added with only a title, tags and a priority, and a note made with text
  print as `cd W`, the window's own verb, `cd ..`, into a window showing that
  state. Brush and symmetry are view settings, so a stroke replays with the
  brush the window has then.

Recorded by hand, a move, a fold, a stroke and a captured ticket, undone and
said back, gave the same frame, the same pixels and the same ticket.

**Option says the command.** Hold Option (Alt) over any control of a
window and `hks-said-tip` (workspace chrome, screen space, no pointer events)
shows the line that sets it to what it holds now, `set "voice 1".humanise 1`;
a control another state plays says what plays it instead, since `set` would
refuse it, and an action row says `cd` and `press`. No program learned of it:
every `hks-properties` row already carries `data-part` and every window
`data-process`, so the tip reads both off the pointer's composed path, and
`partLines` (`spoken.ts`) prints the row from the surface the window
published, with the same `valuesOf` a step's lines use. Option alone, with no
row under the pointer, shows nothing; letting go, or the page hiding, takes
it away. The tip turns to the other side of the pointer near an edge
(`placedAt`), measured as it is drawn.

## Stores: shared or separate state, per window

Every program's state lives in **named stores**, and every process is **bound**
to one store of its own program (`Process.store`). Two windows bound to one
store share their state; a window on a store no other window uses has its own.
"Shared document" and "per-window settings" stopped being two mechanisms: they
are the same one with a different default binding at launch.

- **`HOLDING` in `stores.ts` is the one table** that says, per program, what its
  store holds and what a new window binds to. A program with a **document**
  (the timeline's clock, signals, paint, pen, voice, drums, tickets, notes,
  focus, agenda, habits, clocks, bookmarks) binds the document and shares the
  main store, whose id is the program id; its window settings (which note, which
  day) stay per window, or two windows on one notes store could never show
  different notes. A **stage** (every pedal, gate, component and converter) holds
  a document too, but private, so each new window starts its own. A program with
  only **settings** (sketch, formula and theme editors) binds those, and each new
  window gets a store of its own. The dial, progress bar, plot, Output, tasks,
  appearance, blueprints, history, state map and Storybook hold nothing: no
  store, no chip.
- **The registry is a document of its own**, `Documents.registry` (`Registry`
  in `stores.ts`): it names each store, and ids `store-<n>` come from a
  monotone `made`. It sits beside the windows' document, `Documents.workspace`
  (a `Layout`: processes, links, camera, sections), never inside it, so a client
  with no windows has stores and no layout. `reduceRegistry` takes the commands
  a store needs with no window at all, `make`, `rename` and `remove` (refused
  while a window binds or follows it), as the `stores` document action; renaming
  a main store not yet registered registers it.
- **A window action changes both in one step.** Binding, splitting, launching,
  replacing and pruning are still workspace actions, emitted by the window as
  untagged gestures and stamped in `liveProcess$`, and `reduceWorkspace` folds
  them over the two together, `Workspace` (`Layout & Registry`), with its
  store-only cases delegating to `reduceRegistry`. The documents reducer joins
  the two (`workspaceOf`) before and splits them (`withWorkspace`) after,
  keeping the registry's reference when nothing changed it, so a launch that
  makes a private store is one undo step and a pan touches no registry. The
  browser reads them joined, through one `workspace$` built only when either
  part changes: a `stores$` combined beside it would reach a reader twice on
  every launch. Which windows share a store is derived, never stored, and so is
  its colour (`colourOf`). A store a launch made for one window is pruned once
  no window uses it, like a link; naming it or splitting one off keeps it.
- **Programs never learn stores exist.** `liveProcess$` stamps every input with
  the window's binding as it leaves (`withLatestFrom(self.store$)`, which
  subscribes to the binding first, so nothing emitted on launch is lost), the
  documents fold keeps each document as a map by store, and `scoped` hands each program an
  `AppState` already narrowed to its store with a `switchMap`. Rebinding swaps
  the stream, and the components already update in place by id. Global state
  stays global: playhead, transport, look, formulas, themes, library, tasks.
- **Splitting off copies once.** A new store carrying `copy` is filled in the
  same documents step that made it, and only if it has no content yet, so undo
  and redo cannot overwrite what was done since. Timers and playback, which are
  not documents, copy from the workspace's `pairwise`; a copied focus timer
  starts paused.
- **A main store is always saved**, window open or not: it has no registry entry
  until one of its windows opens. Saving only registered stores once dropped
  every document of every program that had no window open.
- Documents are saved `{ byStore: {...} }`; one saved as a single value becomes
  its program's main store, and a window saved without a binding gets its main
  store, or its own id when private, which is what its settings were keyed by.

**A state nobody else uses is a dot.** The chip of a store a launch made for
one window (`kept` false) that no other window binds is its dot alone
(`data-quiet`); it grows its name once the store is shared or named, which is
when the name says something.

The window shows its binding as a **chip** left of the close button: the store's
colour and name, outlined when another window shares it. Clicking opens a
menu inside the window (above) listing the program's stores with how many windows use each, × on
unused stores, and two icons in its header: **+** for a new empty store and
a **fork** (a branch) for continuing on a copy of this one. The icons carry a
`title` and an `aria-label`, because a glyph alone does not say which is which.
**A state reads like a file.** The list opens with what kind of states they
are (`picture states`, the program's port type, once, since every row shares
it), and under each name a quiet line says what it reads and what reads it
(`← Donut, Zoom · → Glitch`, `stateDetail`, from the links and the windows'
follows, two names a side and then a count), so two states of one name, as a
blueprint placed twice leaves, can be told apart by where they sit.
**The current store's name is an input in its own row**: switching to it would
do nothing, so a click there renames instead, Enter commits and Escape puts the
old name back before the blur, so the blur changes nothing. The list is not
rebuilt while a name has focus, or the rebuild would take the input away.
**+ and fork keep the popover open** and focus the new store's name, selected,
so it can be named at once. Which store is new is read against the binding as it
was in the **capture** phase: the window's own gesture listener may already have
applied the add by the time a bubbling listener runs, and waiting for "the next
binding" then waits forever. The window
receives them as plain `StoreOption`s and knows nothing else.

## Signals

`signal` is a document program: a low-frequency wave, `Signal = { shape, rate,
phase, offset, depth, steps, glide }`, with `signalAt(signal, t)` a **pure function of the
playhead** (`src/shared/signal.ts`, shared because the sketch reads it too).
That is what keeps a signal honest about time: it loops seamlessly, a scrub
lands exactly, and an export or a thumbnail evaluates it at its own frame with
no recording. Rates are whole cycles per loop (`RATES`), for the same reason as
knob motion; `noise` eases between hashed points whose index wraps at the
loop's point count, or its last point would jump back to the first.

**A signal is set like an LFO, and it is not bounded.** It swings `depth` either
side of `offset`, both any number (a negative depth flips it), so it can output
-5 to 30 as easily as 0 to 1; only the phase wraps, as a fraction of a cycle.
It was first `low` and `high` clamped to 0 to 1, which made it a knob value and
nothing else; `parseSignal` still reads a saved low and high as the same wave,
and a source that followed `high` as one that follows `depth`. Offset and depth
are also what chaining wants: a slow signal on another's depth is amplitude
modulation, on its offset a drifting centre.

The window is built like an instrument rather than a form. The scope fits
itself to whatever the wave reaches and labels its bounds, and the wave can be
**grabbed**: up and down moves the offset by the plot's span, left and right
slides the phase by the cycle (`drag-wave`, as fractions of the scope, so the
fold does the scaling). Shapes are glyph buttons and rates a row of chips. The
three values are **drag-numbers**, the `drag` property kind of
`hks-properties` (`signalSections`, `signalCommandOf`): drag up or right to
raise one (shift is ten times finer, the property's `step` and `fine`, from
`dragStep`), a click without a drag opens it for typing (degrees for the phase,
read by `typedValue`), the arrow keys nudge it. A drag is reported as a change
with `nudge: true`, how far, never as a value read from the field, because a
control must not reach for the value the fold owns; a typed entry arrives as
its text. A field being typed into is not written over, and leaving it renders
the fold's value again, which is how Escape and a refused entry restore it. The
gesture and the click that opens a field read one shared fold (`pulled`), or a
drag would also open the field.

**A step sequencer is a shape, not a program.** `steps` reads the wave from a
table of 4 to 16 values in 0 to 1 (`STEP_COUNTS`), each held for its share of
the cycle and, with **glide**, easing into the next over the last part of it,
the last step into the first so a loop still loops. Offset, depth, phase and
rate apply to it like any other shape, so it chains, drives knobs and is saved
and pruned with no code of its own. A separate `sequence` program was weighed
and dropped: every input, the follow kinds, a second fold, its parser, the
prune and every chain lookup would have had to know two kinds of modulator for
what is one more way of drawing a wave. The table and glide stay on a signal
whatever its shape, so switching away and back keeps them. They are edited
in a bar strip shown only for that shape (`data-only`, like the sketch's
mode rows): a stroke is reported as `draw`, from and to as fractions of the
strip, and `drawn` sets every step between the two, so a fast stroke leaves no
gaps. Changing the count resamples the table rather than clearing it. The step the
playhead is on is lit (`stepAt`, after the phase, modulated or not), in the same
pipe that builds the bars: two pipes, one rebuilding and one marking, could
leave a rebuilt strip without its mark. Glide is
a fourth drag-number, a `Field` but not a `Param`, because it cannot follow
another signal.

A signal window shows its wave and marks the moment of the clock it follows
(it takes `playbackInput` like a sketch). A sketch's four knobs are store
inputs (`knobInputs`, optional, accepting a signal, a gate or a converter), so one
signal can drive knobs in several sketches, and a fork drives another set apart. A signal never reads the
clock of the window that shows it: the follower evaluates it at its **own**
playhead, so a sketch on a second clock plays the same wave on its own time.
`AppState.followedLevel$(input)` hands a program the level its input is bound
to (its name, colour and driver, the chain already resolved), or null.

**A sketch's scene can follow signals too**, and every input takes the signal's
value **as it is, in its own unit**: a knob gets the raw value (a hand-set knob
stays 0 to 1, a signal can push it anywhere); `turn` and `pitch` are in turns,
added to the viewer's own drag; `distance` replaces the dolly; `focus`, `dot
size`, `depth` and `trails` are the setting itself; and `colour` is an offset
along the theme ramp (`frame.look.x`, added to the tint before the lookup).
Rescaling per input, as they first did, only made sense while signals were stuck
between 0 and 1. A value is clamped only where the picture would break: focus to
0.1 to 10 so the lattice cannot collapse, pitch and distance to the orbit's own
limits (`clampedOrbit`), trails below 0.97 so a frame still clears, dots to
sane sizes. Lattice density is deliberately not an input: it sizes the state
textures, so moving it every frame would rebuild them every frame.

**Every control a level can move is an input; only what sizes state or
defines time is not.** That is the rule for every stage, and a new control
follows it without being asked: the sketch's lattice density, a Particles
window's count and steps, a Flock's birds, steps a second, warm-up and fade
stay fixed, because they size buffers or decide which step is which moment of
the loop, and moving them would break an exact replay or a seamless wrap.
Everything else follows a level: Particles' scale, swirls, spread, spray,
shake, opacity and streak and a Flock's turn, wander, sight, size, opacity and
streak were left out at first for no better reason than that they were not
needed yet, and an input that one control has and its neighbour lacks reads
as a rule that is not there.

They are optional inputs like the knobs (`sceneInputs`) and travel in the same
`PanelParams.signals`, keyed by `DRIVES`. All of them are read every frame —
`frameData` writes the orbit, focus, colour and dot fields of the frame for
each moment, which `prepare` no longer touches, and `drawFrame` reads
`trailsAt` — because they change with the
playhead; both are shared by the live sketch, the thumbnails and an export, so
all three see the same frame. A driven slider (focus, dot size, depth, trails)
keeps its value for when it is let go, disabled, with the readout saying
**follows** and the value it is playing (`follows · 3.6`). `liveReadouts` reads
those from the same functions the renderer calls, at the window's playhead, and
the program follows the playhead for it only while something is driven, so an
undriven sketch does no work per frame for its readouts. **A still must let go of a driven trail too**: thumbnails and a
saved frame used to drop trails with `trails: 0`, which a driven trail would
override, so a still goes through `stillOf`, which lets go of both, and an
export's warm-up loop asks `hasHistory`.

**A signal's phase, offset and depth can follow any level** (`Signal.sources`):
another signal, so an LFO can swell another's range, a gate's bit or a
converter. The followed value stands in for the
parameter, evaluated at the same moment, so a chain still loops and still
replays exactly. Three choices hold it together:

- **The sources belong to the signal document, not its window.** A knob follows
  a signal _store_, so a window's inputs could never reach it, and closing the
  window would silently stop the modulation. `signalProgram.inputs` declares
  phase, offset and depth with `from: 'store'`: the state selector edits the
  selected signal's sources, and the state map derives its store jacks from the
  same definitions. These inputs never enter `Process.follows`. Both interfaces
  feed the signal fold, which rejects cycles before applying a source command.
- **Rate cannot follow.** It is a whole number of cycles so a loop loops, and a
  moving rate would not be one.
- **A loop cannot be expressed.** The documents reducer refuses a source that
  would reach back to its target (`closesLoop`), against the very state it
  would change. `waveOf` also stops at a store
  already seen up the chain, for a loop that arrives through storage.

**A wave's parameters are drivers, not waves.** A `Wave` is a signal with a
`Driver` per followed parameter, a wave or a curve, so anything that makes a
level stands in for one; `waveAt` evaluates it through `driverAt`, and
`sameWave`/`sameDriver` compare each signal by reference, so an edit elsewhere
does not re-prepare a sketch, and each curve by its samples: a curve is built
inside every reader's own subscription (a gate's `bitCurve`, a converter's
reading), so two readers of one stage held equal curves that were never the
same object, and the engine redrew that stage for each of them every frame.
There is one `sameDriver`; `image.ts` kept a copy of the old one. It is resolved by `waveIn` in
`levels.graph.ts`, one `drivenIn` per parameter, and pens, voices and drum
machines are resolved the same way (`drawingIn`, `soundingIn`, `kitIn`), so
their store inputs take a gate or a converter too, and a bit gates a sound.
Each link along a chain is followed through `boundIn`, with a `seen` set of the
stores above it, so a loop that slipped in through storage stops rather than
recursing; `waveOf` stays as the pure builder the tests and Storybook use.

**A gate must never wait on itself through a level.** The circuit table reads
a compare's level and every converter a gate reads while it is being made, and
those can now reach back to a gate (a signal whose phase follows one). So the
documents reducer refuses any link after which a gate's non-gate source reaches
a gate (`circuitWaits`), whichever end of the loop is linked last. **A prune keeps
what kept signals follow**: both the registry step and the folds' `keep` take
`reachedFrom` the bound stores, or a signal that only feeds another would be
deleted out from under it.

## Progress

`progress` shows what a timer or a plan is doing: a bar with a title, the time
left and the span, following a focus timer (its phase, or the block it follows),
an agenda (the block now, or the next one, named, with an empty bar) or tickets (a `count`: how many are done of how many). It is a separate program from
the dial on purpose. The dial once followed focus too, read-only, and it looked
like a disabled control; and a reading has more to say than a fraction — a
name, the time left, what comes next — which a scrub control has no room for.
So a control scrubs (`playhead`) and an indicator reads (`progress`), and they
share no type. A saved dial that followed focus falls back to its main clock.

A source is read into a `Reading` (`now`, `next`, `count` or `none`) by pure
functions in `src/readings.ts` (`agendaReading`, `focusReading`, `ticketsReading`), and `barView` turns that
into the text and fill the component applies. The agenda's reading moves with
the wall clock, which reaches `inputs.ts` as `InputSources.now$` rather than an
import: the input definitions are plain data the tests load, and `lib/rx.ts`
touches `window`. A new readable kind is a source with a `read`, a case in
`readingOf`, and one entry in `sourceInput.sources`.

## The plot

`plot` draws signals as curves over the loop, like an oscilloscope: four optional inputs, `a` to `d`
(`plotInputs`, grouped as Signals so state mode folds them), each drawn as a
line over one loop in the colour of the state it follows, the same colour its
wire and chip wear. A cursor marks the playhead of the clock it follows, with a
dot on each line and the value in the legend; a chained signal is drawn as it
plays, modulation included. **Overlay** puts every line on one fitted scale,
**lanes** gives each its own band and scale (`lanesOf`, `boundsOf`,
`readingsAt` in `components/plot/plot.ts`, the layout setting in `model/plot.ts`). The layout is the window's only
setting, and a view-only one, so it is not a step. Dragging across the plot
scrubs its clock like the frame strip does. It keeps no state of its own
(`HOLDING` is null): inputs in, a picture out.

It draws any level, a gate's bits and a converter's output as well as a
signal, and reads each input through `followedLevel$`, which hands over the
bound store's name, colour and driver **together**, in one switch per binding.
Reading `followedWave$` beside a separate name stream was the first version and
is the two-paths trap: a rebind changes both, and the legend would show one
signal's name over another's line for a frame.

## Paint

`paint` is a document program for pictures a sketch can read: a square of
16, 32 or 64 pixels of ink (0 to 255, row by row from the top, bytes so a
frame uploads as it is) and up to twelve **frames**, played across the loop,
held or faded one into the next (`Picture` in `shared/picture.ts`, shared
because the sketch reads it too). Strokes stamp soft discs (brush, erase,
soften) along the segment, so a fast stroke leaves no gaps, at every copy its
**symmetry** places (mirror, quad, three or six turns, kaleidoscope: six turns
mirrored); fill floods ink of like value; clear, invert, soften, noise and
shift act on a whole frame. All of it is `reducePicture`, pure, and noise is
seeded from the log's sequence, so taking an earlier step back draws the same
noise again.

**A stroke is one undo step**: its first segment carries `start`, which opens
a new step, and the rest join it, so two strokes in a row are two steps
(`stepOfDocument`). Brush, symmetry, the frame being worked on and the onion
skin are the window's own settings, view-only, so not steps; `painting.ts`
turns what the window saw into commands with them (`paintInputsOf`), and the
component never learns the settings exist beyond showing them.

**A sketch reads it through its `paint` input**, a new source kind. Its
resources keep the picture as a 2D-array texture of `r8unorm` layers
(`paintOf`, bound as `paintLayers`), uploaded in `prepare`, so thumbnails and
exports get it too; `frameData` writes which frame the playhead is at. A formula reads `paint(x, y)`, 0 to 1 and bilinear, with
-1..1 covering the picture and its top row at y = 1; unplugged it reads 0.
**Relief**, **Stencil** and **Drift** are the worked examples: height, a
mask, and motion along the contour lines.

The window draws with plain canvases: the ink in the appearance's `--ink`,
pixel-crisp, over the previous frame in `--accent` (the onion skin), symmetry
guides as dashed rays and a cursor the size of the brush. A soften stroke
averages each pixel's neighbours, and that average is a plain loop: it ran on
an array per pixel at first and took 17 ms a segment at 64 with a big
kaleidoscope brush.

## Pen

`pen` draws a picture with signals instead of a hand. Its inputs `x`, `y`,
`size` and `ink` are store inputs (`from: 'store'`), like a signal's phase,
offset and depth, so they belong to the pen document and keep drawing with no
window open. It puts the pen where the signals say (`penAt`, y up, so a rising
signal moves it up the page; unplugged it goes round a circle), at the
symmetry's copies, with size scaling the line and ink its flow, which lifts the
pen at 0. **Whole** shows the finished figure, **draw** the line up to the
playhead, starting again with the loop; a sketch's `paint` input accepts a pen
as well as a paint store.

**A pen's output is a stroke, never pixels.** It was a `Picture` once, 24
snapshots of a 64-pixel square traced on the CPU, so a sketch could read it
with no new code: the line was blocky, ran ahead of the tip and caught up in
jumps, and every signal edit re-rasterised it. Now `strokeOf` walks the loop
and lays **dabs** (`shared/stroke.ts`: x, y, radius, flow and the moment each
is laid, in loop order), spaced by distance at a third of the radius, so a slow
pen does not pile hundreds on one spot. Nothing is stored or rasterised ahead:
`dabsAt(stroke, t)` is the prefix the playhead has reached, by halving, and
whoever shows the stroke draws that many.

**The dabs are drawn on the GPU, in one instanced pass** (`shared/gpu/ink.ts`,
`dab.wgsl`), a soft disc per instance blended
`one-minus-dst-alpha, one`, which is the brush's own rule, ink + (1 − ink) ×
dab, in premultiplied colour and alpha alike. A dab thinner than half a pixel
draws fainter instead of being clamped, or a size signal could not thin the
line. Two readers share the pass, which is why it lives in
`shared/gpu/`:

- **A sketch** draws the stroke into layer 0 of its paint texture (RGBA8,
  `INK_SIDE` = 512) at the start of `drawFrame`'s own command encoder, so the
  live sketch, the thumbnails and an export all see the line at their own
  moment, and nothing else's pass is interrupted by it. The formula still reads
  `paint(x, y)`; it never learns which kind fed it.
- **The window** shows a sheet the engine draws (`sheetOf`, `sheet$`): the
  whole figure into a transparent layer once per stroke, the part drawn so far
  into another on every count, both laid onto the paper by `sheet.wgsl`, because
  the engine's canvas is opaque. The colours are the appearance's `ink` and
  `well`, read from app state as data rather than from CSS at draw time; the
  guides and the tip stay in the DOM above it.

## Voice

`voice` is the first sound: a synth whose `pitch`, `volume`, `filter` and
`pan` are store inputs, like a pen's, so the signals that draw and drive
sketches play it too, in time with the playhead. Each input takes the signal's
value in its own unit: pitch in **octaves above the root**, snapped to the
voice's scale (pentatonic, major, minor, chromatic, or free), so a steps signal
is a melody; volume a gain 0 to 1 over the voice's own; filter a brightness 0
to 1 (the cutoff sits six octaves above the note at 1); pan -1 to 1. A shape
(the `OscillatorNode`'s own names), the root note, glide and volume complete
it, and **pluck** strikes each new note and lets it decay where **drone**
holds one tone that follows the pitch.

**What it plays is a pure function of the playhead**, like everything else.
`notesOf` samples the loop into notes, each starting where the pitch moves to
another semitone **or the volume rises out of silence**: without the second,
a repeated note was one long note, and no tune with C C G G could be played.
A gate (a steps signal of 1s and 0s on volume) re-strikes a repeated note and,
left open, holds a long one; two slots of the gate per note at twice the
melody's rate do both. The note sounding at the loop's start is `carried`
when it began before the end, so `onsetAt` reaches back into the loop before
instead of striking it again at 0; and
`levelAt` turns a moment into a frequency, gain, cutoff and pan. Notes travel
with the sounding (`Heard`) into one `combineLatest`, never derived beside it,
or a change would reach the levels by two paths.

**Instruments strike notes of their own.** A voice's `instrument` is the
`synth` (the one oscillator above, which follows the pitch) or a preset from
`INSTRUMENTS` in `model/instruments.ts`, plain data built from a
closed set of parts: oscillator **partials** with ratios and their own fades
(additive: the organ's drawbars, the marimba's partial near 4×), an **fm** pair
(Chowning's: a modulator at ratio × the note bends the carrier by index × its
own frequency, the index falling away; piano and bell), a **string**, and a
band-passed **noise** burst (the marimba's knock, the flute's breath), under a
volume envelope, an optional sweeping lowpass (pad, bass), vibrato on every
oscillator's `detune`, a **tremolo** on the whole note (the vibraphone's
fans) and a **body**, peaking resonances in hertz it rings through (the
guitar's air and top plate near 100, 200 and 400 Hz). A new instrument is one
entry.

**Most of the realism is data, not code.** A partial already carries its own
ratio, level, detune and decay, so a modal instrument is its modes:
the marimba's tuned bar at 1, 3.99 and 9.9 with the higher dying first, the
**vibraphone**'s 1, 4 and 10 ringing for seconds under a 5.2 Hz tremolo, the
**glockenspiel**'s free bar at 1, 2.76, 5.40 and 8.93, inharmonic, which is
why it sounds like glass and metal rather than a note. The **piano** is ten
partials stretched sharp of whole multiples, `n·√(1 + B·n²)` with B = 0.0008,
each decaying faster the higher it is (`stretched`), as **two strings** 1.2
cents either side (`strings`) so the note beats as it fades, over a hammer's
noise; it was an FM pair before. A plucked **string** has a **position**: its
excitation, one period of a loop, less a copy of itself that fraction round
the loop, which cancels the harmonics with a node at the pluck, as on a real
string (plucked in the middle, its second harmonic falls to under a third of
an ordinary pluck's: a test). The comb must wrap round the burst: a delayed
copy that simply began late left half of it uncancelled and the second
harmonic came out stronger. **A softer mallet reaches the higher modes less**:
each partial above the fundamental is scaled by the touch's hardness (0.55 to
1 with velocity) raised to log₂ of its ratio, the mallet's noise by its square,
so a soft strike keeps most of a marimba's second mode and little of its tenth.
**Loudness is re-measured** for every preset it changed, through the real
`strike` at C4 with humanise off, to the RMS the untouched presets sit at
(0.30 to 0.31): the eleven now span 0.296 to 0.314, the pad's slow attack aside.

With an instrument
chosen, the window's own oscillator is shut (`drive`) and its bus carries only
volume, filter and pan; `voiceSections` leaves the synth's own controls out.

- **Notes are scheduled ahead on the audio clock, never struck per frame.**
  `scheduled` (in `shared/schedule.ts`, pure, shared with the drum machine)
  looks `AHEAD` (150 ms) past the playhead each frame and lists the onsets in
  that window with their exact audio times, remembering how far it has
  scheduled so none is struck twice; through a wrap it carries on, after a
  scrub or a pause it starts afresh, and a note carried across the loop is
  never struck again. **It anchors once per run**: the first frame pairs an
  audio time with the playhead, and every strike after is placed from that one
  pair. Pairing each frame's playhead with the audio clock as read in that
  frame looked equivalent and wobbled by up to a frame, measured live at 0 to
  14 ms off the grid; anchored, twelve live onsets landed within a microsecond.
  Both clocks keep real time (measured), and the anchor is set again only on a
  jump, a new loop length, or a drift past 30 ms. Each strike builds its own nodes
  (`audio/strike.ts`) that stop and disconnect themselves, so overlapping notes
  ring on.
- **The string is a pure buffer, not a worklet.** Karplus–Strong (`string.ts`):
  a hashed noise burst circulating in a delay one period long, averaged and
  damped each pass, computed into a `Float32Array` and played as a buffer. A
  feedback loop of `DelayNode`s cannot be shorter than one render quantum (128
  samples, so nothing above about 345 Hz), and the buffer is deterministic, so
  a test measures its pitch by autocorrelation: within 5 cents at 110, 440 and
  880 Hz. The delay is the period less half a sample, since the average delays
  by half a sample itself; damping is set per note from `sustain` (seconds to
  fall 60 dB) with the average's own loss made up, or high notes died in a
  fraction of a second; and each string is scaled to one loudness after its
  first overtones have gone, since a short burst holds little of its fundamental.
- **Loudness is measured, not guessed.** Each preset's `gain` comes from
  offline renders (`OfflineAudioContext`, through the very `strike` code), so
  every instrument sits at the same RMS a moment after its strike; they came
  out within 10% of each other, from a spread of 6× before.
- **The envelope is one curve in two places.** `envelopeAt` draws what the
  audio draws (a linear attack, then `setTargetAtTime` approaches whose time
  constant is a stage's length over `STAGE`), so `heardAt`, what a sketch
  follows, flares and fades with the instrument actually sounding.

**Every sound plays in one room** (`room$` in `shared/audio.ts`, under every
voice graph and drum bus, shared by reference count like the context). It is the
dry signal beside a convolution of a procedural hall, `roomImpulse` in
`shared/room.ts`: hashed noise per ear, a 12 ms pre-delay and nine early
reflections, falling 60 dB over an RT60 of 1.7 s and darkening as it falls (a
one-pole lowpass that closes with time, since a real room loses its highs
first), scaled to unit energy; then a gentle compressor (−16 dB, 2.5:1). No
impulse file is fetched: the room is code like everything else. **The room is a
document**, global like the wire style (`Documents.room`, `model/room.ts`:
size as its RT60 from 0.2 to 6 s, amount, and brightness, how long it keeps its
highs), saved, undoable, labelled ("Set the room's size") and set in the
Mixer's Room section. `hall$` is only the nodes, a dry input and a wet one into
the convolver; the document reaches it from `sound$` as two pipes, the amount
gliding at once and a new size or brightness rebuilding the impulse once a drag
has settled (150 ms). **Each voice and drum machine has a room send**, its own
gain from its bus into the wet input (a voice 0.55, a kit 0.3 by default), so
the drums can stay drier than a pad. Measured offline through the real `strike`: where a dry note is silent,
the room leaves a tail 25 to 29 dB down, 0.3 to 0.6 s after it ends.

**The room ends in a master stage**: glue, a gentle bus compressor whose
threshold falls and ratio rises with one knob, its makeup worked out from
both (`glueOf`); **drive**, a tanh saturator that is the identity at 0
(`masterCurve`: its push starts at 0.01, so no quiet part is lifted); and a
brick-wall limiter at -1.5 dB, so a stack of fat basses never clips the
output. Glue and drive are fields of the room document, set in the Mixer's
Master section, and applied together once a drag settles (60 ms), since a
new curve per frame clicks.

**A voice can play a roll instead of its levels.** Its `plays` is `levels`,
as every voice did and a saved one still does, or `roll`: notes drawn on a
piano roll (`Roll` in `model/roll.ts`: 8 to 64 steps across the loop, each
note a step, a length, a MIDI pitch and a velocity). The roll lives **in the
voice document**, as a step table lives in a signal: a separate roll program
would have needed a port type, a document kind and a link for what is one
more way of making notes. With a roll, `notesOf` is the roll's notes
(`rolled`, semitones above the root, so the scale does not snap them), which
may overlap, so an instrument plays chords; the pitch input is ignored and
the volume input still swells the bus. A synth follows the latest note and
is silent between notes; before a roll's first note in a loop, the last one
of the loop before is what is fading (`onsetAt`).

- **The editor is notes as elements, not a canvas** (`hks-roll`, slotted
  into the voice window's stage while it plays a roll), so a press knows
  whether it hit a note, its end or empty space from the element under it,
  as the agenda's blocks do. Drag on empty space draws a note as long as the
  drag (shift: hard), drag a note to move it, drag its end to stretch it,
  click it to delete it. `stroked` (pure, in `components/roll/roll.ts`)
  turns a gesture into commands, nothing on the press, for the raise rule.
- **A gesture is one undo step**: each roll command carries `start`, and
  `stepOfDocument` keys them `voices:<store>:roll`, joining all but the
  first. The reducer refuses a note that would overlap another on its row,
  or leave the loop or the keyboard (C1 to C7).
- **It can be said.** The voice's surface carries a Roll section whose
  `notes` reads `C2@2 G2@6+2!` (pitch@step, +length, ! hard;
  `rollText`, `notesOfText`), so `set Growl.notes "…"` writes a riff and
  Copy as commands carries one.

**Basses are presets, and a preset may drive and resonate.** An
`Instrument` may name a `drive` (a 4x-oversampled tanh shaper after its
tone, `driven`) and a `q` for its lowpass. Its gain is applied **after** the
drive, on the tremolo node: before it, calibrating a preset's loudness
changed how hard it distorted. The bass house presets are built from the
same parts: **reese** (four saws detuned ±5 and ±14 cents over a sine,
driven), **growl** (an FM pair under two detuned saws through a resonant
lowpass whose sweep falls fast, driven hard), **organ bass** (sine drawbars,
deep house) and **stab** (a minor chord of detuned saw pairs, plucked
through a closing filter). Their gains were measured to the other presets'
RMS through the real `strike`.

**Chip presets sound like an old console's sound chip** (`model/chip.ts`,
pure and tested). A `chip` part is an oscillator on a `PeriodicWave` of 256
harmonics, read off a step wave by integrating each step exactly
(`harmonicsOf`): pulses of 12.5, 25 and 50% duty and the 4-bit triangle of 32
steps, whose staircase is what makes it buzz where a sine would not. An
instrument may name an **arp**, semitones it cycles through at a rate,
scheduled as `detune` steps on its tuned oscillators (`arpAt`), so one note
plays a chord the way chips with three voices had to. **chip lead** is a 25%
pulse with late vibrato, **chip arp** a 12.5% pulse cycling root, fifth and
octave at 24 Hz, **chip bass** the triangle; their gains were measured like
the rest (0.30 RMS at C4).

**A voice can play a picture's shape.** Its `timbre` is a store input that
takes a picture, and the **scan** presets (`scan`, two copies detuned ±6
cents, and `scan pluck`) play one cycle of a ring round that picture's centre
as their wave, the way a wavetable synth plays a stored cycle. The rings are
read in the picture → level pass (below): four of them, 256 brightnesses each,
at every one of the 64 moments, so a ring is a closed loop and its wave has no
seam. `model/timbre.ts` (pure, tested) holds the moment a note starts and
blends the two rings either side of the voice's **ring** setting (`scan`, 0
inner to 1 outer, shown only for a scan preset), then takes its 64 harmonics,
the mean left out (`harmonicsOf`, `timbreAt`); `plannedNotes` puts them on the
strike, so a note keeps the shape the picture had when it was struck. A ring
of one colour has no wave, and a scan voice with no picture plays a sine.
Their gains were measured on three ring shapes to the same 0.30 RMS.

**A note is struck with a touch** (`touchOf` in `model/instruments.ts`): its
**velocity** is the volume at its onset (`Note.velocity`, kept from 0 to 1),
and it shapes the sound, not its loudness, which the volume already sets on
the bus. Harder is brighter: a tone lowpass at 8 to 64 times the note, the
partials above the fundamental and the mallet's noise by the mallet's hardness (below), the
FM depth from 0.35 to full, and a quicker attack. Filtering alone was tried
first and changed almost nothing on the marimba and piano, whose energy sits
below the softest cutoff; exciting the upper partials is what a harder mallet
does. Measured, hard against soft, in high-frequency energy: bell ×2.6,
guitar ×2, piano +19%, marimba +6% (it is nearly all fundamental). A voice's
**dynamics** scales how far a soft note falls short of hard (0 strikes every
note hard), and its **humanise**, from 0 (exact) to 2, scales every variation
below, delay included; a drum machine has humanise too. All three are fields
on the document, in the window's Touch section; they do not follow levels yet.
**Every strike also varies a little**, hashed from where the note is
(`seedOf(from, semitones)`), never random, so the same moment of a loop
always sounds the same while repeated notes do not: ±4 cents (a string by
its playback rate), 0 to 6 ms late (never early), ±6% level, ±8% decay, ±5%
vibrato rate, and a drum hit its level and delay alike. Vibrato now keeps
growing over a long note, to 1.2 times its depth by 1.6 s. Whether it sounds
real is judged by ear; these are only the measurements.

## Drums

`drums` is a drum machine: nine drums (kick, snare, clap, rim, closed and
open hat, shaker, tom, cowbell) by 8 to 32 steps, each cell off, a hit or an accent, the
pattern played 1, 2 or 4 times per loop, with swing holding back every second
step by up to half a step. It is a document like a voice's, its `volume` a
store input a signal can swell, and it plays on its window's clock through the
same anchored scheduler (`hitsOf` turns the pattern into spans), each hit
synthesised in `audio/hit.ts`, the classic kit the TR-808 way: a sine falling from 160 Hz with a
click for the kick, high-passed noise over two triangle tones for the snare,
three quick bursts of band-passed noise for the clap, six detuned squares
through a high and a band pass for the hats, a falling sine for the tom, two
squares at 540 and 800 Hz for the cowbell. The bus has a compressor, so hits
struck together do not clip, and the gains come from offline renders, to a
drum machine's balance rather than one loudness: the kick leads, snare, clap
and tom sit a step under, hats and cowbell light. An Envelope reads a kit's
loudness (`kitCurve`): each drum's hit decaying by its own time, weighted so the
kick leads and the hats only shimmer.

**A drum machine picks its kit**: `classic`, the 808 sounds above, or
`house`, the default (`KITS`; a saved drum machine with no kit is classic, so
an old patch sounds as it did). Two more drums joined the nine rows, a rim
and a shaker. The house kick is a sine swept from six times its root down to
it in 80 ms, held, then let go over its **length**, saturated and topped
with a short highpassed click; its root is **tune** semitones from 55 Hz
(`kickHertz`), and `decayOf` reads the length so its loudness curve
matches. Its snare is two tuned sines under bright noise, its clap four
bursts and a tail through a 1.3 kHz band, its hats noise and metal squares
above 7 kHz. Measured, the house kick's RMS is 0.63 against the classic's
0.34, and the clap sits about 12 dB under it. `bass house` and `deep house`
are patterns among the presets.

The **chip** kit is built from the same chip parts: a triangle swept down for
the kick and the toms, an LFSR noise for snare, clap and hats (`lfsr`, a
15-bit register: its long mode a hiss that repeats every 32,767 steps, its
short mode every 93, the metallic tone a chip's hats had), played as a buffer
at the rate the register was clocked, and pulses for the rim and cowbell.
Its kick measures 0.38, near the classic's, the rest within 20% of the house
kit's; `chiptune` is its pattern.

**A stroke paints, and is one step.** A press cycles its cell (off, hit,
accent); dragging gives every cell it crosses that first cell's new value, as
an intent (`paint` with `like`), never a value the component read back from its
own cells. Cells a quick drag skipped are filled along the line (`between`),
and moves are hit-tested with the shadow root's `elementFromPoint` because a
touch keeps its first target captured. **The tap is sent at the first move or
the release, not the press**: the window raises on the press, after the grid
inside it has heard it, and a raise ends the step it follows, so a tap sent on
the press left the stroke as two undo steps. Making a raise spare a step its
own press had opened was tried in the log and broke window drags, which look
the same there.

**A sketch can follow a voice, through an Envelope.** A voice is sound, and a
knob takes a level, so an **Envelope** converter stands between them (see
"Typed ports and converters") and reads the voice's **loudness**: how loud it
is at each moment, so a struck note flares and fades exactly as it sounds. The envelope is
in seconds, so the level is sampled over the loop at the follower's own loop
length into a `Curve` (`voiceCurve`, `shared/curve.ts`), and the sketch's
drives became `Driver`s, a wave or a curve, read by `driverAt`: still a pure
function of the playhead, so thumbnails and exports flare on the same frames.
The Envelope's **pitch** reads the note instead (`pitchCurve`, octaves above
the root); the signal the voice follows still works on a knob directly. A driven
row reads **follows** now, since it may not be a signal. **Chladni**, in the
library, is the worked example: the melody picks the plate's mode, so each note
has its own figure, and the level shakes the plate and lights it on each strike.

**Sound is the store's, not the window's.** Every voice and drum machine in
the registry plays, with or without a window, like a picture a pedal reads
with its sketch's window closed. It was a side effect of each open window once:
Light band took one Listen per voice and drum machine, two windows on one voice
played it twice, and closing a window silenced a voice the sketch beside it
still followed. Three pieces now:

- **The core lists the strips** (`mixOf` in `graph/mix.graph.ts`, `stripsOf`
  in `mix.ts`): one per sound store, each with its clock, the clock of the
  first window bound to it, or the main clock, so a patch that put its band on
  a clock of its own keeps its tempo. `playedIn` resolves what a strip plays
  (notes or hits, and its loudness curve) through the store's links, exactly as
  a window's `sounding$` did, and `meterIn` reads the loudness at the playhead.
- **One effect plays them** (`sound$` in `src/sound.ts`, beside `chime$`). Per
  strip it builds the voice graph or the drum bus and schedules ahead on the
  audio clock, as the windows did; strips are followed one by one
  (`pairwise` over the list, `takeUntil` the strip leaves), so a new voice
  never restarts the others.
- **Listen and solo are temporary folds** (`soundOf` in
  `graph/sound.graph.ts`), never saved, since a browser starts audio only
  inside a click: the `AudioContext` is created inside the click's own
  subscription, which every Listen (the navigator's, the mixer's, a voice's or
  drum machine's own) toggles alike. Listen off is silence everywhere. A strip
  sounds unless muted; while any is soloed, only the soloed do (`audible`).

**The mixer** (`mixer`, Make) is a window with no store: one strip per sound
store, with its colour, a meter, an upright fader, mute and solo. The fader is
the store's own volume, so it is the port the open question asked for at no
cost: a signal on the volume input moves it, and the strip shows **follows**
with the chain instead. Mute is saved on the voice or drum document
(`muted`), so a blueprint carries its balance; solo is not. A strip names its
store in its input (`strip`, with the program), since the mixer has no store
of its own to be stamped with.

It is one context for every voice (`context$`, `shareReplay` with refCount; a
page may hold only a few), closed a moment after the last strip stops so the
release fades are not cut off. A voice graph is oscillator → lowpass → gain →
panner (`voiceGraph$`), torn down with a short release, and `applyLevel` sets
each parameter with `setTargetAtTime` once per frame, so a voice sounds only
while its clock plays and goes quiet when it pauses.

**Store inputs are one mechanism for every document that has them.** A
document with sources is `Linked` (`{ sources }`), and a `link` action is
checked once for every kind before it is routed to whichever program owns the
store (`ownerOf`): the store's program must declare a store input with that
param (`storeInputOf`), the source's program must be one it takes, and the link
must not close a loop over **every** linked map (`closesLoop` on `linkedOf`), so
a kaleidoscope cannot feed the colour map that feeds it. `reachedFrom`, the
prune and the state map read every linked map alike. A program whose own state
is not a linked document keeps its links beside it: a focus timer's in
`focusLinks`, a sketch's in `sketchLinks`. **A store something links to is
kept**, as a named one is: the per-action prune drops unkept stores no window
binds, and without this, closing a sketch's window would take its store out from
under the pedal reading it. Saved windows and blueprints whose follows now
belong to a store input are moved onto the store's link when read
(`formerStoreFollows`).

## Sound pedals

**Effects are pedals for sound**: filter, echo, chorus, drive, crush,
tremolo and pump are rows of the same `PEDALS` table with `medium: 'sound'`
(`SOUND_PEDAL_KINDS`, `isSoundPedal`; the image pedals are
`PICTURE_PEDAL_KINDS`), so their documents are `Pedal`s, saved, forked,
pruned, undone, copied by blueprints and checked for loops like every link.
Their `in` takes `sound` (a voice, a drum machine or another effect,
`soundStoreInput`) and every knob is a level store input, so a signal sweeps a
filter's cutoff. The window is `effectProgram(kind)`: the pedal's summary and
what it takes, over its `hks-properties`, which a glance hides.

**The split that keeps it honest.** A picture cable carries a recipe drawn
afresh at every moment; a sound effect cannot be, because an echo or a room
rings past the moment that made it. So the **topology and the settings are
pure data** and **the ringing lives only in Web Audio at the edge**, built by
`sound$` from that data as the room is. A scrub does not replay an echo's
repeats from before it: sound is heard, not drawn, and that is the price.

- **Routing is derived** (`routesOf` in `model/effects.ts`): a sound or an
  effect goes to every effect whose `in` it is, each getting a copy, and to the
  room when none takes it. The Mixer's strips stay the sources, so a strip's
  fader, mute and solo act before its chain.
- **Every node announces its ends** (`Ends`: where its sound leaves, its room
  send, and an effect's input), folded into one map; `routed` disconnects every
  output and send and connects them again by the routes, so a pedal added or
  removed redraws the connections and never rebuilds a voice. That is why the
  voice graph and the drum bus no longer connect themselves to the hall.
- **Each effect follows a clock** (its first window's, or the main one,
  `effectsOf`), and its knobs are read at that clock's playhead every frame
  (`settingsOf`), so a driven filter sweeps in time; an echo's time is in that
  clock's ticks (`echoSecondsOf`, capped at four seconds). Every value glides
  with `setTargetAtTime`; drive's and crush's wave-shaper curves are rebuilt
  only when their shape changes, since a new curve each frame clicks.
- **Ping-pong** feeds each side's repeat to the other, panned apart, so the
  echoes alternate (checked offline: the first right-heavy, the second left).
- **A sound input is not an envelope.** The migration that put an Envelope
  between a sound and a level input relinks a pedal's knobs only
  (`knobsOf`), or it wrapped an effect's own `in`.

**Noise song** is the worked example: its marimba runs through a lowpass a slow
sine sweeps and a ping-pong echo three ticks late.

**The pump is a sidechain that is scheduled, not detected.** A compressor
keyed to a kick would have to hear the kick first and duck late; the pump
already knows when every kick lands. Its `key` is a second sound input (a
drum machine's kicks, `keyBeats` over `hitsOf`, or a voice's notes), or none,
when it ducks on every tick of its clock, which is a beat (see "The timeline transport"); only
`in` routes audio (`routesOf` reads nothing else). The beats (`beatsIn` in
the mix graph) go through the same anchored `scheduled` the drums use, and
each one is a `duck` on the pump's gain, exactly on the audio clock: down to
`1 - depth × velocity` in a few milliseconds, held 30 ms through the kick's
body, and back over the release (`duckOf`, pure). Measured offline at depth
0.75: 0.25 within 20 ms, back to 0.97 by 200 ms.

## Image cables

The render side works like a guitar rig: a sketch makes a picture, the picture
runs through a chain of **pedals**, and an **Output** shows or exports it. It is
the app's own idea, visible dataflow, applied to pictures, and four choices
hold it together.

**A cable carries a recipe, never pixels.** An `Image` (`src/image.ts`) is
pure data: `points` (a sketch's source text, panel, theme, orbit, drivers and
sheet), `pedal` (a pedal document, its theme, a driver per knob, and its input
images), or `none`. It is evaluated at the follower's own moment like a wave,
so scrubbing, looping and export stay exact. Pixels could not cross windows
anyway: every context is its own, and contexts share no textures.
`sameImage` compares by what is drawn, naming every field; `stagesOf` lists the
stages inputs first, each once however many cables lead to it.

**A stage is a document, not a window.** A chain must keep running with its
source window closed, so everything a stage follows is a store input:
`sketchLinks` for a sketch, `Pedal.sources` for a pedal. `imageIn(store)` in
`levels.graph.ts` assembles a recipe from the store alone, out of the same
deduplicated streams the windows read (`driverIn`, `sheetIn`, `pedalIn`),
recursively through pedal inputs with a `seen` set against a loop from storage.
It is streams, not one pure `imageOf(documents)`: that would rebuild every
voice curve (960 samples each) on every window drag. `PEDAL_DEFAULTS` is one
object per kind for the same reason; a fresh default per read looks like an
edit and recooks the chain. A window reads a cable as `followedImage$(input)`
and its own store's picture as `image$`.

**One engine cooks for every window** (`src/engine/`). One `GPUDevice` and an
offscreen canvas configured for it, `engine$`, made by the first viewer and released after the last like
the audio context. `cook(engine, image, moment, now)` draws each stage into a
target kept per store and size, and skips a stage whose recipe, `t`, `pass` and
pointer are unchanged, so two windows showing one chain draw it once per frame.
A points stage runs the sketch's own `prepare`, `evolve` and `drawFrame` with
its own `SketchResources` into a multisampled target with depth, resolved to a
texture; `prepare` runs only when the stage's settings change, and each draw
records into its own command encoder against the target it is handed, so no
pass leaves state behind for the next. Targets unused for three seconds are released. `view$` hands windows bitmaps at
most once a frame, in order (`concatMap`), and turns a failure into a message
rather than an error. The cache is a GPU resource inside the one effect, not
app state.

**A pedal is a row of a table.** `PEDALS` in `src/pedals.ts` gives each kind
its title, its image inputs, its knobs (range, step, initial) and its choices;
`pedalProgram(kind)` makes the program, `pedalInputs(kind)` its store inputs,
and `pedal-effects/<kind>.wgsl` holds its effect as one function written
against the Shader pedal's prelude (below). A new pedal is one entry and one
effect. **A generator is a pedal with no inputs**: Noise (`noise`, below) has
an empty `inputs` list, and twice that met `combineLatest` of nothing, which
completes without ever emitting: the levels graph never made its recipe and the
window never drew its panel. Both now hand an empty list straight over
(`of([])`). Pedals hold a **private document** (`HOLDING`: document, private), the
first: two kaleidoscopes are two stages, so each window starts its own store,
and `withMain` offers no Main for it. A driven knob plays the driver's value as
it is, kept inside the knob's range (`knobAt`). Feedback keeps its last frame
and swaps two targets; a new feedback stage takes its first frame from its
input, or it fades in from black and, paused, never catches up.

**Output** follows a cable (`in`, a window follow, since it is a viewer) and
exports it through the engine (`engine/export.ts`): an engine of its own per
export, each frame cooked and drawn at the export size, handed to the sketch's
WebM and PNG writers. A chain with feedback or trails plays the loop once
unkept first (`hasHistory`), and the moment's `pass` keeps that warm-up apart
from the kept frames in the cache, which would otherwise hand back the
warm-up's pictures. Its frame strip is the sketch's own `HksFrameStrip` and
strip maths, with tiles cooked by the shared engine (`engine/thumbnails.ts`): a
tile is one more size, drawn at an offset into the film and averaged
down into the canvas, handed over as one bitmap, and a tile whose recipe and moment are
unchanged comes from the cache.

**A chain's picture has the app's aspect, not a window's.** The aspect is a
document like the look (`Documents.aspect`, one of `ASPECTS`, 1:1 by default),
saved and undoable, and picked in any Output's export panel. Every window showing a chain
(a pedal, an Output) asks for it at that aspect and one preview size
(`chainShowing$`), so the moment and therefore every stage's target is the same
for all of them, and a chain is drawn once a frame
however many windows show parts of it. A **Showing** pairs that moment with the
window's own pixels, the `slot`, and `presented` fits the picture inside with
the backdrop around it, like a monitor; an Output's strip and export take the
aspect too, so every window agrees with what is exported. Each window used to
ask at its own size: Light show then drew its chain about three times a frame
and played at 38 fps with 52 windows in view and the script idle; drawn once it
holds 60. Deriving one shape inside the engine from whichever windows asked
was tried first and dropped: a picture then depended on what else was open,
which no recipe said. A sketch's own window still frames by its own size
(`windowShowing$`): no chain shares that picture.

**The preview size is one for the app, derived from the workspace**
(`previewSideOf`, `AppState.previewSide$`): the widest pedal, Scene or Output
window in view, in pixels at the current zoom, rounded up to 256, 512, 1024 or 2048.
It sets only how finely a chain is drawn, never what. A fixed 1024 drew up to
twenty times the pixels a zoomed-out window shows and fell to 45 fps; a size
per window, even stepped, drew a chain once per step present and held 55; one
for the app holds 60.

The **Pedalboard**
starter is the worked example: Ripple folded by a kaleidoscope a saw signal
turns, recoloured Ember, into an Output.
**Light show** is the showcase, every pedal kind in one graph: a trefoil
turned by a saw, folded and fed back, and a vortex blurred by a kick drum's
level (an Envelope on the drum machine), screened together by a mix a sine swells, graded by a colour map whose
offset a saw cycles and whose amount a pattern gate strobes. Its plot draws the
four signals that move it.

## Noise

**Noise is a picture whose brightness is a height**, made by a pedal with no
inputs (`PEDALS.noise`, `shaders/noise.wgsl`), so it goes everywhere a picture
goes: into particles as their field, through pedals, out to an Output, and
into picture → level as a level. It is grey on purpose; a Colour map gives it
a theme.

- **Four functions**, the choice: Perlin (gradient noise, quintic), simplex
  (Gustavson and McEwan's, in four dimensions), value, and Worley (the
  nearest of the feature points in the 81 cells around).
- **Octaves stack into fBm**, each at twice the frequency and `roughness` the
  amplitude, and the average is widened by 1.5 before the clip, since
  averaging four octaves narrows the range to about 0.6 and every picture was
  a mid grey. **Fold** is one knob, not a second choice: 0 is plain clouds, a
  half turbulence (folded at zero), 1 ridges (the fold turned over), and in
  between a blend, so a signal can morph one into another. **Warp** feeds two
  more fBm fields into the coordinates, which marbles it.
- **Time goes round a circle** in the third and fourth dimensions, `speed`
  whole turns a loop, so the last frame flows into the first (checked: one
  level in 255 between 0 and the end of the loop) rather than jumping back.
  The pass header's spare float carries the time (`Settings.time`), set only
  for this pass.
- At 256 px a frame costs 1 to 3 ms, Worley's fBm about 11; the first takes
  over 100 ms while its pipeline compiles. A window zoomed in draws it at
  2,048 px, and there it is the dearest picture in the app: three octaves cost
  6 ms (simplex), 14 (value), 21 (Perlin) and 79 (Worley), and a warp triples
  each, since it is two more fields.
- **Warp is an `if`, never a `select`**: `select` computes both of its arms,
  so a warp of 0 cost the two extra fields as well, and every noise without
  warp was three times as dear as it looked (Perlin at 2,048 px 66 ms, now
  21).
- **Worley skips a cell that cannot hold the nearest point**: it visits the
  middle cell first, then any of the other 80 only if the distance to its
  nearest corner is under the nearest point found so far. The minimum is the
  same, so every pixel is too (checked: 16 combinations of kind, warp and
  octaves drew the same bytes before and after); at 2,048 px it fell from
  350 ms to 79 without warp and from 339 to 229 with it.

## The Shader pedal

**A Shader is a picture pedal whose fragment shader you write** (`shader`,
a row of `PEDALS` like the rest), so it takes two pictures, `a` and `b`, four
knobs that follow levels and a theme, and goes everywhere a picture goes.
Its document is the one pedal member that carries text: `Pedal` is a union,
and only its `shader` member has `code`, set by the `code` command (`codeOf`
reads it, empty for every other kind), so saving, forking, wiring, undo and
blueprints are the pedals' own.

- **The contract** is `fn picture(uv: vec2f) -> vec3f`, uv 0 to 1 with y up,
  over the pass header and `shader-prelude.wgsl`: `a(uv)` and `b(uv)` read
  the inputs, `past(uv)` the last frame, `ramp(x)` the theme, `light(c)` a
  brightness, and `k1`–`k4`, `t`, `resolution` and `aspect()` are private
  globals the entry point (`shader-main.wgsl`, after the code, so error lines
  match the editor) fills first. The prelude samples with
  `textureSampleLevel`, because `textureSample` may only run in uniform
  control flow and a pedal's code branches. A knob is named by a comment line,
  `// k1: swirl`, read with the formula's `knobLabelsOf`.
- **It compiles like a scene**: `writtenOf` keeps the last pipeline that
  compiled per store and lane and swaps in a new one when it lands
  (`recompiled`), so a broken edit keeps the picture, while `checkShader`,
  cached by text, gives the window its error (`shaderChecked$`). A pipeline
  is made against the passes' own layout (`createShaderPass`), and
  `runPass` takes it in place of a kind.
- **It always swaps two targets**, as feedback does, so `past()` is there
  whenever the code wants it; a shader whose code calls `past(` has history
  (`hasHistory`), so an export warms its loop first.
- Its window is the pedal window with a code area and the error under it, and
  a **code** picker above it, the one place its code comes from (below); the
  fourteen built-in examples (Swirl, Trails, Colour split, Wipe, Edges, Plasma,
  Tunnel, Prism trails, Bloom, CRT, ASCII, Glitch, Dither and Scroller) are
  each a `.wgsl` under `src/shader-examples/`. **Scroller** is the demoscene's
  sine scroller: a message in a 3 × 5 pixel font, written into the shader as
  character codes, sliding across in a whole number of passes a loop (so it
  loops) with every letter bobbing on a sine and shadowed, coloured along
  the theme.

**The code picker is the one place a Shader's code comes from**: its own
code, a WGSL script, or a built-in example. It replaced a ⋯ menu of "Start
from …" that pasted an example in, which made two places that put code into a
Shader, one copying and one linking, with the examples in neither list. A
followed example is a field of the document (`example`, set by the `example`
command, which lets go of any script, as linking a script lets go of the
example), and `codeOf` reads the example's text in its place, so the starters
that follow one get its improvements. Its own `code` is kept underneath
whatever it follows, and typing is refused while it follows anything.
**Edit a copy** (`own`, one step) makes the followed text its own code and lets
go, which is how an example is tweaked: two clicks where Start from was one,
the price of one picker. A choice is read back by `codePickOf`; examples are
listed after the scripts by their names alone, and the line under the picker
says which kind it follows ("Follows the built-in CRT.").

**A Shader can follow a script.** A script's fifth mode is `wgsl`, which is
never run: it is code kept by name for Shaders to draw. A Shader's `code` is a
store input (`codeInput`, `SHADER_CODE`) that takes a `script`, and the picker
above its text (`codeChoicesOf`: its own code, then every WGSL script, and the
one it follows even if that has since changed language) sets the link, so
picking is one step and shows as a wire in state mode, as a formula picked by a
sketch would if it were a link. `codeIn` (levels graph) resolves the text a
Shader draws, a followed script's, else its example's, else its own, and every
reader takes it from there, so an edit in the script's window repaints every
Shader following it; a script in another language reads as a comment, which
draws black. **A chain's recipe carries that text as `code`, beside the pedal
as it is stored, never a pedal copied with it**: the copy (`writtenIn`, which
the window's `pedal$` still reads) was made in every reader's subscription,
two copies of one store never compared equal, and the engine took each reader's
as a new recipe. With Life's doughnut switched from ASCII to Bloom, its
32-layer field was cooked again on every frame and the patch fell to 12 fps;
compared by text, it holds 60. While it follows, the Shader's text is read-only, with an **Edit**
button beside Edit a copy.

**Edit brings up the state's own window.** The button sends an `edit` input
naming the state, and `editTarget` (`workspace.ts`, pure) decides: a window
that shows it is located (raised and flown to, as any `locate`), and with none,
its program is launched bound to that very state (`launch` with `store`, which
refuses a state of another program and makes no new entry), so one ⌘Z closes
it again. The navigation graph splits the two (`located$`, `opened$`), and the
launch takes its size from the program table, which only the browser has. It
names a state, not a script, so anything that follows a state can offer it.

**Every built-in picture effect is written as a Shader would write it.** Its
`.wgsl` under `src/pedal-effects/` is one function over the prelude
(`kaleido(uv, segments, rotate, x, y, mode)`, reading `a()`, `past()`,
`ramp()`, `aspect()` and `t`), and `builtinCode` (`pedal-code.ts`) adds the
`picture` that calls it with `knob(i)` in table order and `settings.choice`,
so a built-in compiles through the same prelude and entry point as a Shader,
once per kind, synchronously as before. They were moved without changing a
pixel: Light show's five effects and a Noise, sampled before and after, read
the same bytes. Blur still runs as two passes, its function taking the
direction (`settings.direction`).

**Edit as shader** in a picture effect's ⋯ turns its window into a Shader that
holds that code, as one step (`as-shader`, labelled "Rewrote … as a shader"):
the window is replaced in place on a new state (keeping its frame and its
clock), and every link and follow that read the effect reads the Shader, so
the chain keeps playing what it played. `shaderOf` writes the code: a knob
whose range is 0 to 1 becomes a Shader knob as it is, and keeps its link;
another range is spread over the Shader's 0 to 1 in the call
(`round(mix(2.0, 12.0, k1))` for segments), so its link is let go, since a
signal that set segments would now mean something else; knobs past the fourth
and the choice become constants, since a Shader has four knobs and its choice
is its theme (a colour map's theme carries over). A blur becomes one pass
blurring both ways (`blurred`), 625 samples a pixel where the two passes take
50, since a Shader has one pass.

## Path tracing

**A Scene is a picture stage that is path traced.** `scene` (Make) is a
private stage document like a pedal's (`Scene` in `model/scene.ts`, folded by
`reduceScene`), and it makes a `picture`, so it goes into pedals, an Output,
its frame strip, an export and picture → level with no wiring of its own. Its
recipe is `TracedImage` (`image.ts`), assembled by `tracedIn` in the levels
graph, and the engine draws it in `drawTraced` (`engine/trace.ts`,
`shaders/trace.wgsl`, a compute shader). It never became a fourth draw mode of the sketch: a
lattice and a distance field share nothing but the camera, and a stage of its
own is what the toolbox is for.

**Objects and code are one distance field.** A scene holds up to
`MAX_OBJECTS` objects (sphere, box, torus, cylinder, plane or `code`), each
with a place, size, turn, material (matte, gloss, metal, glass, light), a tint
picked from the scene's theme as a formula's is, and roughness or glow only
where the material has them. Its code may define `Hit custom(vec3 p, float t)`,
which every `code` object calls, placed and sized by that object,
`Camera camera(float t)`, and `vec4 bounds(float t)` (below); `sceneAdapter` detects both the way `adapterFor`
detects a formula's hooks and appends defaults, after the code, so error lines
match the editor. The prelude gives the code `hit`, `glowing`, `smin` and the
`sd*` shapes, `k1`–`k4` and `t`.

- **The objects' numbers are uniforms, their shapes are code.**
  `objectUniforms` packs three `vec4`s per object (place and size; shape,
  material, tint, rough; turn and glow), and `objectsCode` writes `objectsAt`
  out per scene: one block per object, calling its own shape's function on
  constant indices into that array, so dragging a slider never recompiles and
  only adding, removing or reshaping an object does (`traceOf` keys its
  program by the shapes and the code). The shader once looped over the array
  and branched on each object's shape at every march step; written out, one
  sample at 384 fell from 57 ms to 14 for Interior, 43 to 9.5 for Room, 17 to
  3.5 for Still life and 10 to 3 for Field, the largest win the tracer has
  had: the loop and the branches cost the GPU more than the shapes did. Only an
  edit of the code does, and the engine keeps the last program that linked
  (`traceOf`), so a broken edit keeps the last picture while `checkScene`
  shows the error in the Code tab.
- **The knobs follow levels** through store inputs (`knobInputs`, the
  sketch's own), so a signal, gate or converter moves whatever the code reads
  from them. The **orbit** is part of the document, not a window setting: a
  chain reads the scene's camera, so turning it is an undoable edit.

**A moment says how many samples it wants.** `Moment.samples` is the samples
per pixel a traced stage must have reached; `cook` adds to a stage's running
mean (`Accumulation`, an `rgba32float` pair ping-ponged, written as storage
textures and read with `textureLoad`, since a float texture need not be
filterable) when
its recipe, `t` and size are unchanged, and starts again otherwise. Each batch
is seeded by pixel, sample index and `t`, so sample n of a moment is always
the same: a picture at a count is the same however its batches fell. A tone
map (`tonemap.wgsl`, ACES) writes the stage's RGBA8 output; the ramp is
linearised in the tracer and put back there.

**Refining is a stream, not a loop, and it is paced by the frame.** `view$`
passes every picture through `refined$`: after a first coarse frame, a traced
picture is cooked again on each animation frame with a little more work, until
the scene's **still** cap, and then the stream completes, so a converged
picture costs nothing. `switchMap` restarts it on any change, which is why a
playing clock gets one noisy sample a frame and a paused one refines. The
readout in the corner (`128 spp`) is the image view's, so a pedal or Output
showing a traced chain counts too. An export cooks each frame at the scene's
**export** samples, a thumbnail at `TILE_SAMPLES`, a picture → level at two,
and a strip of a scene settles before it redraws, as an evolving sketch's does.

- **A sample is cut into 16 bands** (`SLOTS`, `engine/pacing.ts`): rows in
  bands of 8, interleaved, so a pass may trace a run of bands while every other
  pixel keeps what it had. Each pixel keeps its own sample count in the
  accumulation's alpha, and is seeded by its own count, so a picture at a
  count is exactly the full-pass picture however its work was cut. Progress
  is counted in parts (`partsOf`), and `passesTo` sends whole samples as full
  passes and the rest a run of bands at a time, one draw each. A restart
  clears the accumulation, alpha included.
- **Bands, not scattered pixels.** One pixel of every 2x2 block was tried
  first and cost as much as a whole sample: neighbouring pixels run in
  lockstep on the GPU, so the group waits for its one tracing pixel.
- **The work per frame follows the frame** (`paced`, folded over the frames'
  timestamps): one band more after every frame that kept time, half as many
  after one that ran past 20 ms. It grows by one, not by a factor, because
  frame times lag the GPU by a frame or two and a fast rise overshot into
  50 ms frames. Only how fast a picture arrives depends on the machine; what
  it is at a count does not.
- **A playing picture picks its own size** (`movedAt`, `movingSide`): every
  change is a first, coarse frame, traced whole at one sample, and the size of
  that frame climbs a ladder (`MOVING_SIDES`, 128 to 384, starting at 256)
  instead of sitting at 256. Two late frames in a row step it down; thirty on
  time step it up, so it does not flap. A gap over 100 ms is a pause or a hidden
  tab, not the work, and teaches it nothing. The fold runs over the view's own
  changes with each one's time stamped by a `map` before the `scan`, outside
  `refined$`, since every change restarts that. Playing Interior went from 33
  fps to 50, Room from 43 to 56; Still life, light enough to climb past 256,
  plays sharper at 57 from 59. A small playing Interior is mostly noise: one
  sample per pixel of a closed room is, at any size.
- Measured refining (with the app's other windows open): Interior went from
  20 fps to 40, Still life from 45 to 54, Lens to 56; Interior converges about
  a fifth slower for it (86 samples in 10 s, from 105), and still drops a
  frame now and then, since its controller probes just past what a frame
  holds.

**A preview is traced small and upscaled.** `Moment.traceSide` caps the
longer side a trace is drawn at (384 for windows, `null` for exports, strips
and levels): a 1024 preview at one sample a frame dropped the app to 6 fps,
capped it refines at 30 and idles at 60. The tone map goes into a target at
the traced size and is drawn up with a linear filter by the present pass.

**What it costs, measured on the GPU under WebGL** (one Still life sample, timed to a
`readPixels`): 18 ms at 384, 9.6 at 256; each bounce about 5 ms, and a
glowing code object about half the total, since it is evaluated at every
march step and adds a shadow ray per bounce. Two rules came out of it:

- **The first frame after any change is traced small** (`movingSide`, the
  ladder under "A playing picture picks its own size"): a playing clock throws
  every frame away for the next, so playback costs half, and a picture that
  holds still goes back to 384 from its next frame.
- **A strip tile is traced at its own size** (`traceSide` in `filmstrip$`),
  never at the 8x the strip supersamples for a sketch's small dots: a tile
  took 177 ms that way, and the Output's strip redraws whenever it pages with
  the playhead, so playback stalled for a second at every page. It takes 3
  ms now, at one sample (`TILE_SAMPLES`): four cost 11 ms a tile, and a page
  of eight still stalled playback 100 ms every second.

Measured in the app (Still life at 69%, Scene, Output and its strip in view):
idle once converged holds 60 fps; playing holds 60, one frame over 25 ms in
eight seconds; refining after a pause runs at about 45 for the few seconds it
takes, since one sample at 384 is the least a refining frame can add.

A light's shadow ray stops at the light (`march`'s `far`), not at `FAR`.

**Glass spends no bounce.** A ray through a glass ball meets a surface at
every refraction and every internal reflection, and with each one counted
against Bounces (4 in Lens) the longer routes ran out and came back black: a
lens showed concentric dark rings, from the angles at which that happens, which
read like reflections of a dark sky and were not. `traced` counts only matte,
gloss and metal events (`scattered`) against the scene's Bounces, and the loop
itself stops at 8 events, so glass gets the rest. The loop limit matters to
the compiler: at 16 the same scenes ran 15% slower even where no path got that
long. Interior costs 57 ms a sample at 384 for it (from 50), Room 43 (from 39);
scenes without glass are unchanged.

**Closed rooms cost the most**, because no ray escapes: one sample at 384 took
65 ms for Interior and 48 for Room, against 19 for Still life. A ray skimming a
wall into a corner takes many tiny steps, so `march` counts a hit within
`0.003 × distance` (it was 0.001) and every new ray starts 0.006 off its
surface (it was 0.002): the start must sit **outside** the hit threshold, or a
ray hits its own surface at once and the saving is false. Interior fell to 50 ms,
Room to 39, Still life to 17, with no visible leak at corners or contact
shadows. Two things were measured and dropped: a 64-step cap (cheaper, but
rays that run out of steps lose their hit) and skipping an object whose
bounding sphere is further than the nearest hit (85 ms: the branch splits
neighbouring pixels on the GPU, which costs more than the shapes it skips). Starting
Russian roulette after the first bounce instead of the third was measured as
noise times time, two renders of a still scene with independent seeds: faster
per sample, but noisier by more than it saved in three scenes of four.

**Image windows give the picture half the window.** `hks-image-view` sets
`--stage-minimum: 50%` and its stage does not shrink, so a long list of
objects scrolls in the controls instead of squeezing the picture to a strip.
Its stage also orbits (`orbits$`: drag, wheel, double-click), which only the
Scene reads.

**The lights are listed before the GPU runs.** Which objects a shadow ray can
aim at (a glowing sphere, box, torus or cylinder, or a code object whose code
defines `bounds()`) is known from the scene, so `lightsOf` lists them and the
tracer's settings carry the list: a matte bounce picks one with a single
lookup. It used to loop over every object twice at every matte bounce, once to
count the lights and once to find the one it picked, and that was a third of
Interior's time. Measured under WebGPU, one sample at 384 px, before and after:
Interior 16.9 to 12.6 ms, Room 12.9 to 9.7, Still life 4.1 to 2.9, Field 3.7 to
2.2, which is faster than WebGL was (14, 9.5, 3.5 and 3).

**A wavefront tracer was built and measured, and dropped.** Paths in buffers
between kernels (generate, march, shade, and shadow rays marched by a kernel of
their own), each bounce dispatched over a queue of only the live paths, drew
the same picture to the last bit but ran slower on every scene: Interior 17.3
ms against 12.6, Lens 3.3 against 1.6. Writing a path's state out and back at
every bounce, and some forty dispatches a sample, cost more than the divergence
it removed; this GPU (Apple's) runs divergent lanes well enough that compaction
does not pay. Measure again before building it on other hardware.

**Glowing objects are sampled, like the sun.** At every matte bounce the
tracer picks one light at random and sends a shadow ray into the cone that
holds it (`sampleLight`, `lightSphere`): a sphere, box, torus or cylinder of
material light is held by a bounding sphere of its own size, and a `code`
object by the sphere its code's `bounds()` returns (centre and radius in the
object's own space), so it must hold **every** glowing part. A light so
sampled must not glow again for the bounce that meets it next, or it would
count twice, so `traced` remembers which one it sampled and skips that one's
glow on the next hit; a path through glass first still adds it, since the
shadow ray stops at glass. A light plane and code without `bounds()` are lit
only by paths that happen to meet them. At 16 spp the Still life's orb lit
the floor smoothly with its `bounds()`, and as scattered fireflies without.
`world()` reports which object was nearest through a global, `nearest`,
because `Hit` is the code's own struct and has no room for it.

**A scene can start from an example.** `SCENE_EXAMPLES` in
`model/scene-examples.ts` is plain data, a label, a summary and a whole scene
each, offered in the Scene window's ⋯ as _Start from …_ (`sceneMenu`,
`exampleOf`): **Still life** (objects only, the default), **Blobs** (three
spheres melted with `smin` in code, k1 their softness), **Room** (a box room in
code lit only by a ceiling panel, its camera scripted), **Interior** (standing
inside a closed room: a wide ceiling panel and an orb, a terracotta wall
bleeding onto a glossy floor, six bounces, refined to 512), **Lens** (a checker
floor in code seen through a glass ball) and **Field** (one sphere repeated with
`mod`, bobbing out of step, k1 the metal's roughness). Picking one is one
`load` command that **carries the whole scene**, not its name, so a replay
reads what was loaded rather than whatever the table says now, and the
reducer needs no table; it replaces everything but `sources`, so what the
knobs follow stays wired. A new example is one entry, and
`scene-examples.test.ts` checks it survives a save with every value in range.
The Room's camera had to sit at z = 9: the lens is 25°, and closer it saw
mostly back wall. Inside a room the camera cannot step back, so a scene has a
**field of view** (`fov`, 15° to 100°, 25° by default so the sketch's framing
and every other scene are unchanged), in the Render tab's Camera section;
Interior uses 62°. Its camera's target sits 1.2 ahead of the eye, on the line
of sight it had: the drag orbits about the target, and with the target across
the room a turn of a radian swung the eye out through the walls, where a
closed room with no sun or sky is black while the counter still climbs. Near
the eye, a drag turns the view as a head would, and every turn stays inside.
A wheel dolly far enough can still take it out. On `paper` its walls take the theme's low end (off-white)
and one wall its top (terracotta), which is where the colour bleeding comes
from: tints near 1 on paper are not white.

The **Still life** starter is the worked example: the default scene (a glass
ball, a metal ring, a matte floor) with a `code` object whose `custom()` is a
glowing orb carried round by `k1`, bounded by `bounds()`, a saw signal on
`k1`, and an Output.

## Particles

**Particles are a picture stage that follows a field.** `particles` (Make) is
a private stage document like a Scene's (`Particles` in `model/particles.ts`,
folded by `reduceParticles`), and it makes a `picture`, so it goes into
pedals, an Output, the strip, an export and picture → level with no wiring of
its own. Its recipe is `ParticlesImage` (`image.ts`), assembled by `flowIn` in
the levels graph with its picture input and a driver for force, life, size,
fall and burst; the engine draws it in `drawParticles` (`engine/particles.ts`,
`particle-paths.wgsl` and `particle-draw.wgsl` after the shared
`particles.wgsl`).

**Time is replayed, never accumulated, for particles too.** A particle has a
hashed seed and a birth time inside the loop, and is alive while its age
(`fract(t - birth)`) is under its life, so births repeat every loop and the
loop wraps seamlessly: the picture at 0.999 of the loop is the one at 0. A
compute pass integrates its whole path from its birth up to the moment, in
fixed steps through the field, on every frame, and nothing is kept between
frames, so a scrub lands exactly and two engines draw the same bytes at the
same moment (checked). A driven value (all but count and steps) applies to
the whole path at once, since the path is worked out afresh each frame.

- **The field** is curl noise, periodic in time (the noise's third axis goes
  round a circle `turns` times a loop), or a **picture input** read as a height:
  downhill, uphill or along its contour lines. Its gradient is normalised to at
  most 1, so steep and gentle pictures move alike.
- **A picture field is the picture over the whole loop**: the engine cooks the
  input at 32 moments in a lane of its own (`'field'`), 96 pixels on the longer
  side, into a texture array the paths read between moments, so a path reads
  the field as it was when it passed, not as it is now. It is rebuilt only when
  the input's recipe, the loop length or the size changes, or a program
  compiles. `readyFor` waits for that lane too: it compiles the input's
  programs again, and a field cooked before them was blank, so every grain of
  sand sat still at its birth. The field's own cooks forget whatever looks
  unused, so `cook` marks an entry used **before** it draws, not after: the
  particles entry was being released by its own field's cooks.
- **A Chladni plate** is the third field: `cos(nπx)cos(mπy) − cos(mπx)cos(nπy)`,
  the plate the `canon` formula draws as a surface, read the way sand reads
  it. Grains slide downhill on the vibration's square, towards the lines that
  stay still, and every step gives each a hashed kick in proportion to how
  hard its spot moves (`shake`), so what lands on a moving part is thrown off
  and what lands on a still line stays. **The modes are curves over the loop,
  not values now**: m and n, like the burst bit, are sampled into 256 slots
  (`curvesOf`, one buffer for the three) and a path reads the mode at each of
  its steps, so a new note moves the sand from one figure to the next rather
  than every grain jumping at once, and a scrub still lands exactly. m and n
  are store inputs that take levels, rounded and kept in 1 to 9; m equal to n
  is a plate with no figure at all.
- **Emitters**: everywhere, the centre, a ring, the top or bottom edge, or the
  bright parts of the picture (a particle is kept where the brightness at its
  birth beats a hash). A **burst** bit input keeps only the particles born
  while it is on, read from the bit's curve sampled into 256 slots, so
  `sound → bit` on a drum machine's hits throws sparks on the beat.
- **Spray** throws each particle along a hashed heading of its own at a
  hashed speed, a push that fades with the square of its age, so a burst
  scatters and then the field and the fall take over. Without it a burst was a
  clump: every spark was born at one moment in one spot, and the noise moves
  neighbours together, so nothing pulled them apart. It is part of the path
  worked out from birth like the rest, so a scrub still lands exactly.
- **Drawing**: each particle keeps eight points of its path, a stride apart
  set by `streak`, and every gap between two is a soft capsule, one instance
  per segment, tinted from the theme by age or speed and blended
  premultiplied. The tint is lifted into 0.3 to 1, because the ramp's first
  colour is the backdrop: Sand coloured by speed came out invisible, every
  settled grain painted the backdrop's own colour. Size is in pixels of a 512
  picture, so an export scales its dots with it.

**What it costs, measured** (512 px, one cook to the GPU's completion, the
pane hidden): curl from finite differences took 14 ms for 60k particles at 64
steps; gradient noise with its own derivatives, two evaluations a step instead
of eight, took it to 8.4. With streaks: 60k 8.8 ms, 100k 16.5, 1M 129. At 1M
the cost is vertices, seven segments of six for every particle, dead or alive:
loading only the fields a vertex needs changed nothing. Compacting the live
ones with an atomic counter would fix it, but would make the draw order, and
so the blended picture, differ from run to run, so the count stops at 200,000
instead (`PARTICLE_FIELDS.count`).

**A window starts from an example** in its ⋯ (Smoke, Sand, Sparks, Plate, Contours,
`PARTICLE_EXAMPLES`), one `load` that carries the whole document and keeps
what it follows, like a Scene's. The **Particles** starter is the worked
example: a ripple sketch, smoke through noise, sand settling into the sketch,
and sparks gated by a drum machine's hits through `sound → bit`. **Canon in D**
has a plate too, its m following violin I and its n violin II, each through a
Shape converter that fits the line into its own range (1 to 4 and 5 to 8, so
they never meet): the canon's two voices pick the figure together, each note
settling before the next at force 3. Canon still plays at 60 fps with it.

## Flocks

**A flock is a picture stage whose birds steer by each other** (`flock`,
Make), a private stage document (`Flock` in `model/flock.ts`, folded by
`reduceFlock`) like a Particles window's, and it makes a `picture`, so it goes
into pedals, an Output, a strip, an export and picture → level. Its recipe is
`FlockImage`, assembled by `flightIn` in the levels graph; the engine draws it
in `flown` (`engine/flock.ts`, `shaders/flock.wgsl`, `flock-draw.wgsl`). It is
not a mode of Particles: a particle's path is worked out afresh from its birth
every frame, a bird's next step depends on every other bird's last one.

**Time is still replayed, never accumulated.** One simulation runs from a seed
`warm` loops before the loop starts, stepped forward while playing and replayed
after a jump back, like an evolving sketch, kept per store and lane
(`engine.flights`) whatever size it is drawn at, so its picture field is a
square of its own. Its loop **dissolves into its own start**: over the last
`fade` of the loop a **ghost**, the same simulation one loop earlier, fades in
while the flock fades out (`flockMoment`), so at the wrap the ghost stands
exactly where the loop begins. Checked on the GPU: the last moment differs from
the first by as much as any one step does, and at the same step not at all. At
the wrap the flock takes the ghost's buffers rather than replaying from the
seed (`handedOver`), and `warm` is kept at least `fade`, or the ghost would ask
for steps before the seed.

- **Checkpoints make a jump cheap.** Every `checkpointEvery` steps (a second,
  or a 24th of the replay if that is longer) the state is copied aside, between
  two submits (`chunksOf`), and a replay starts from the nearest state below
  its target (`flightStart`): its own, a checkpoint, or the seed. A checkpoint
  holds the very bits the replay reached, so it stays exact (checked: a scrub
  back and forward again draws the same bytes). With 4,096 birds and a 12 s
  loop, the first replay to near the end takes about half a second and a jump
  after it 17 to 26 ms. **The bird buffers need `COPY_DST`**: without it a
  restore from a checkpoint failed validation and dropped its whole submit, so
  nothing ran, the old picture stayed, and an "exact" check compared a picture
  with itself. The first measurement of checkpoints (2 to 4 ms a jump) was that.
- **Neighbours come from a grid, summed in integers.** Each step clears a grid
  of cells at least as wide as a bird sees (`gridSide`), counts the birds into
  it with atomics, scans the counts in one workgroup and scatters the birds
  into cell order; a bird then looks only in the nine cells around it. Atomics
  list a cell's birds in a different order each run, and a float sum taken in
  another order differs in its last bit, which a flock magnifies into another
  flock, so every contribution is rounded to a fixed point (1/16384) and summed
  as integers, the same in any order (checked: two independent replays draw the
  same bytes). It replaced brute force over workgroup tiles; per step 0.07 ms
  at 512 birds, 0.16 at 2,048, 0.51 at 4,096, 1.08 at 8,192, the cap, against
  0.10, 0.35, 1.1 and 2.9. Dense clumps keep it from being cheaper: hundreds of
  birds can be in sight of each other.
- **An edit catches up over frames, drawing a draft meanwhile.** Any change to
  what the simulation is made of (`sameFlight`) means its whole history again,
  about 0.4 s of GPU at 4,096 birds, which made every slider tick stall the
  app. A window's moment carries a `budget` (`STEP_BUDGET`, 2^17 bird-steps, 32
  steps at 4,096), and a replay spends at most that a cook; exports, strips,
  readings and fields pass `null` and replay at once, exactly. While the
  replay is behind, the flock as it stood (`draft`, swapped out of the main
  track only if that had caught up, or a second edit would hand it a half-made
  flock) carries on under the new settings and is what is drawn; `cook` redraws
  a flock that is behind (`catching`) and `view$` keeps cooking each frame
  until it is not (`caughtUp$`, `behindIn`), paused or not, and then nothing
  runs. **A budget is spent once a frame per flock**, not once per window
  (`spentIn`): the Flock window and an Output on it each spending one held a
  drag at 37 fps. Dragging a slider every frame now holds 60 (p95 18 ms); an
  edit settles in about 33 frames, to the bytes an unbudgeted replay draws.
- **Separation acts only close by**, within the lesser of 0.3 of the sight
  and `1.2 / √count`: across the whole sight it spaced the flock evenly, and a
  large flock covered the whole sky and could only tile it. With it, the
  default flock gathers into wheeling streams and a high cohesion into balls.
- **The sky is a torus**, distances taken the short way round, drawn square
  over the picture (`cover`), so no bird piles against an edge.
- **What the simulation reads is a curve over the loop** (`FLOCK_STEERING`:
  separation, alignment, cohesion, speed, pull, turn, wander and sight),
  sampled into one buffer as Particles' modes are, so a step reads each at its
  own moment and a driven flock still replays exactly (checked with all of
  them moving). The grid's cells are as wide as the widest sight over the loop,
  or a bird seeing further than a cell would miss neighbours. Size, opacity and
  streak (`FLOCK_LOOKS`) only change the drawing, are read per frame, and keep
  the simulation (`sameFlight`) when they or their drivers change. Pull
  steers along the slope of the input picture's brightness, read from the
  picture's field over the loop, as Particles reads it.

**A field-following stage's input is not drawn at the chain's size**
(`drawnStagesOf`, what `cook` draws, against `stagesOf`, what a chain is made
of): a flock or particles read their input only through a small field cooked
in its own lane. Drawing it anyway cost Murmuration its frame rate: with its
Noise drawn at 2,048 px every frame for nothing it played at 8 to 13 fps, and
without, at 57. The Noise pedal is the dear part there, 41 to 62 ms a frame at
2,048 px, which is why the **Murmuration** starter keeps its Sky as a store
with no window: 4,096 birds drawn towards a drifting noise, gathering and
scattering as a sine swells their cohesion, into an Output. The examples in
the window's ⋯ are Starlings, School and Gather.

## The tracker

**A tracker is a picture stage that shows notes as a '90s tracker did**
(`tracker`, Make): the notes of up to four voices or drum machines, its store
inputs `a` to `d` (taking `sound`, but only a voice or a drum machine: an
effect has no notes of its own), as rows of text scrolling past a fixed
cursor row, one row a step of the loop (16, 32 or 64). A private stage
document (`Tracker` in `model/tracker.ts`: rows, repeat, theme, sources), and its
recipe `TrackerImage` carries the pattern already worked out, so the engine
draws text and knows nothing of music:

- **The pattern is cells, pure and tested** (`cellsOf`): per row and channel
  one `u32`, empty, a note struck in that row (its MIDI pitch and velocity),
  a note still held, or a drum row, whose three slots name the low (kick,
  tom), middle (snare, clap, rim) and high drum (hats, shaker, bell) struck.
  `cellText` is the same cell as the five characters the screen shows
  (`C#4 F`, `|  `, `K H F`, `... .`), so the tests read the screen as text.
  A voice's lane is `notesOf` of its sounding, so a roll, levels and a scale
  all reach it; a drum machine's is `hitsOf`.
- **The screen is one fragment shader** (`tracker.wgsl`, drawn by `tracked`
  in `engine/tracker.ts`): a 3 × 5 pixel font packed one glyph to an integer,
  28 columns (the row in hex, then four channels between thin rules), the
  cursor row in the middle and the rows stepping past it with the playhead,
  every beat's row a shade lighter, and the edges fading. Its colours are the
  theme's ramp; `phosphor` (green on black) was added for it. The cells are
  a storage buffer made per draw, since a pattern is a kilobyte.
- `patternIn` (levels graph) builds the recipe from the lanes, and
  `sameImage` compares cells by value, so an unchanged pattern is not drawn
  again.

## The intro

**Intro is a demoscene intro in one loop of a picture chain**, not a camera
tour: a flight across the canvas could not be exported, and a chain can. It
was planned as a script flying between windows and was built this way
instead. Four parts, a quarter each: the ASCII doughnut, the tracker wrapped
round the Tunnel shader, the tracker flat, the doughnut again, so the end
cuts back to the start. Two Mix pedals cut between them, their amounts
following two steps signals with a little glide, the Scroller and the CRT
over all of it, into an Output.

- **Two clocks, one four times the other.** The music (Tracker's chiptune,
  shared as `SQUARE`, `PULSE`, `TRIANGLE` and `NOISE` in `patches.ts`) loops
  on `Tempo`, 4 bars at 140 bpm; the show on `Show`, four of those. A signal's
  rate is a whole number of cycles a loop, so a cut slower than the music's
  loop needs the slower clock.
- **A picture is drawn at its reader's moment**, so a tracker read by a chain
  on the show clock would scroll a quarter as fast as the music it shows. A
  tracker therefore has a **repeat** (×1, ×2, ×4), its pattern played that
  many times a loop, as a drum machine's is; the intro's is ×4, and its own
  window is on the show clock too.
- **Its script starts both clocks together** (`stop`, then `play`, both in
  one run), which is what keeps them in step: a clock started on its own
  would drift by however far apart the two plays landed.

## Slime mould

**A slime mould is a picture stage of agents that follow a trail they lay**
(`mould`, Make, titled slime mould; Jones's Physarum model), a private stage
document (`Mould` in `model/mould.ts`, folded by `reduceMould`) like a
Flock's, and it makes a `picture`. Its recipe is `MouldImage`, assembled by
`colonyIn` in the levels graph; the engine draws it in `drawMould`
(`engine/mould.ts`, `shaders/mould.wgsl`, `mould-draw.wgsl`). Each agent senses
the trail at three points ahead (the sensor's angle and reach), turns towards
the strongest, steps, and deposits; the trail then spreads over its eight
neighbours and decays. Veins grow and join out of nothing but that.

- **One state buffer, ping-ponged**: the agents first, a `vec4f` each, then
  the trail, an `f32` per cell of a `grain` square, so a step is one swap and
  a checkpoint one copy. Four entries a step: `seed`, `clear`, `crawl` and
  `diffuse`. **`move` is a reserved word in WGSL**: an entry so named made the
  whole module invalid and the window stayed blank, with no error anywhere a
  window shows.
- **Deposits are summed in integers**, an atomic `u32` per cell in fixed
  point (1/1024), for the flock's reason: atomics add in a different order
  each run, and a float sum in another order would grow into another mould.
  Checked: cooking a moment directly and after a scrub from later gives the
  same bytes.
- **The replay is the flock's, shared.** `model/replay.ts` (the moment, the
  start, checkpoints and chunks, pure and tested) and `engine/replay.ts`
  (tracks, checkpoints, the ring of uniform slots, `replayed`, `handedOver`)
  were moved out of the flock for it, so a mould warms up, checkpoints, catches
  up an edit over frames behind a draft, and dissolves its loop into a ghost
  of its own start exactly as a flock does. Its budget is the flock's times
  `MOULD_BUDGET` (64), counted in agents plus cells, since a step is far
  cheaper per agent than a bird's.
- **What it reads is a curve over the loop** (`MOULD_STEERING`: angle, reach,
  turn, speed, deposit, decay, spread, wander, pull), so a driven mould still
  replays exactly; exposure only changes the drawing. Count, grain and rate
  size buffers or decide which step is which moment, and stay fixed. **Pull**
  adds the brightness of the input picture to what a sensor smells, read from
  the picture's field over the loop as particles and flocks read it, so veins
  gather along the bright parts.
- **It starts** scattered, in a disc or on a ring (`MOULD_STARTS`). The draw
  maps the trail through `1 − exp(−trail × exposure)` into the theme.
- A step costs 116 µs at 65,536 agents on a 256 grain, 211 at 131,072 on 512,
  329 at 262,144; the default is 131,072 on 512, since a coarser grain drew
  thick blunt veins. The examples in the ⋯ are Network, Rings, Lace and
  Follow.

The **Slime mould** starter is the worked example: a mould scattered over a
drifting noise it is pulled towards (the noise a store with no window, for
Murmuration's reason), a slow sine on its decay so the veins linger and thin,
through a Shader pedal running the Trails example, into an Output.

## Life

**Life is a picture stage of cells born, kept and lost by a rule** (`life`,
Make), a private stage document (`Life` in `model/life.ts`, folded by
`reduceLife`) like a slime mould's, and it makes a `picture`. Its recipe is
`LifeImage`, assembled by `generationIn` in the levels graph; the engine draws
it in `lived` (`engine/life.ts`, `shaders/life.wgsl`, `life-draw.wgsl`). It was
planned as an evolving formula and built as a stage instead: an evolving
formula replays from its start at every loop and jumps back to it at the wrap,
where a stage shares the flock's replay and dissolves into a ghost of its own
start, so the loop closes on itself.

- **A rule is two masks of neighbour counts** (`LIFE_RULES`, `ruleMasks`):
  life, highlife, seeds, day & night, morley, maze, coral and amoeba, a
  choice, since a rule decides which step is which. `lifeStep` is the same rule
  on the CPU, pure, which is how the tests check a blinker turns and a glider
  laps the torus.
- **One `f32` a cell, ping-ponged**: a live cell holds its age (1 and up), a
  dead one minus the steps since it died, a never-lived one `NEVER`, so the
  drawing knows what is newborn and what has just died with no second buffer.
  Two entries a step, `seed` and `grow`, on the shared replay (warm-up,
  checkpoints, a budget and a draft while it catches up, the ghost), with
  `LIFE_BUDGET` (64) times a flock's, counted in cells.
- **The picture shapes it**, read from its field over the loop as particles,
  flocks and moulds read it: a `picture` seed starts cells only where it is
  brighter than `threshold`; **feed** gives a dark cell over a bright place a
  chance of birth each step (a tenth of the feed), and **starve** gives a live
  cell over a dark place a chance of dying (a quarter of it), so with both the
  board takes the picture's shape and keeps changing inside it. Without
  starve, the Life starter's doughnut was gone within a loop.
- **A drop is a bit input**: a step in which the bit rose anywhere since the
  last step (`dropSlot`, over the curve's slots, so a hit shorter than a step
  still lands) sets about half the cells within **splash** of a hashed spot
  alive. `sound → bit` on a drum machine's hits drops them on the beat.
- **What it reads is a curve over the loop** (`LIFE_STEERING`: density, feed,
  threshold, splash, starve, and the drop bit after them), so a driven board
  still replays exactly. Glow and trail only change the drawing; cells, rate,
  warm-up and fade stay fixed.
- **The drawing is a pixel grid of rounded cells** with a **gap** between
  them: a newborn flashes at the top of the ramp and settles over `glow`, a
  dead cell fades and shrinks over `trail`, each through the theme, `phosphor`
  by default.
- At 96 cells a side it holds 60 fps playing with the Life starter's fifteen
  other windows. Checked: a scrub away and back draws the same bytes.

The **Life** starter is the gallery's lead: the ASCII doughnut seeds, feeds
and starves a 96-cell board while a chip kit's hits drop splashes of cells, all
through a bloom and the old screen into an Output, on a clock of eight bars at
140 bpm (32 ticks). The board plays its own song: its motion, gridded to 32
slots, is the pitch of a `scan pluck` lead whose wave is a ring of the board
itself and its brightness how loud; a chip bass and arpeggio follow a steps
signal through Dm, Bb, C and A, the bass struck by a second one. The examples in the window's ⋯ are Conway,
Highlife, Day & night, Coral and Fed.

## Logic

Gates are the smallest programs there are: each is a window over a one-bit
document, wired by store inputs like a pedal, and a selection of them can be
boxed into a **component** whose gates are hidden but still there.

**A gate is a row of a table.** `GATES` in `src/gates.ts` gives each kind its
title, its bit inputs (`bits`), its level inputs (`drives`, only compare's
`in`), its icon and summary: nand, delay, switch, pattern, compare, lamp,
pin in and pin out. `gateProgram(kind)` makes the program and
`gateInputs(kind)` its store inputs. Holding is `stage`, a private document,
so two NANDs are two gates. Everything else is built from NANDs, by hand.
There was a constant gate as well; it behaved exactly as a switch, so it was
folded into one, and a saved constant comes back as a switch with its bit
(`RENAMED`, `parseGate`, `progressBinding`).

**A gate window is as small as its content**: one line (its bit and the loop's
row, or a pattern's steps), two for a pin's name or a compare's threshold, at
the `size` its `GATES` entry gives. Its chrome is every window's: there is no
small kind of window. Such a window is too small for its jacks inside it, so
state mode puts them on its edges (below).

**A clock is optional for gates and components.** They take
`loosePlaybackInput`, which starts unbound: a gate with no clock is the circuit
as it stands, evaluated at one tick, so switches and NANDs work and
a pattern holds its first step, and the window shows its bit without a row. A
window with no clock stands at 0 with a pace of one tick (`STILL` in
`app-state.graph.ts`), so its program needs no case for it. A component boxed
from gates with no clock has none either.

**Time is ticks, replayed.** Each clock has `ticks` per loop (1 to 64, 16 by
default), set in the timeline beside the duration and routed like it. The
bits are not stepped as the clock runs: `circuitTable(gates, ticks, drivers)`
replays ticks 0 to n − 1 from nothing and returns every gate's bit at every
tick, so a scrub, a loop or an export reads a moment exactly, like a signal.
Within a tick the gates run in topological order; a **delay** reads its input
one tick before, and is 0 at tick 0.

**A loop must pass through a delay.** A NAND that feeds itself within a tick
has no answer, so the documents reducer refuses it, but a latch or a counter
needs a loop. Two things let exactly those through: `loopsOf` is the link
graph with every delay's input edge cut, and the reducer and the state menus
(`inputGroups`) check against it; and `readsTickBefore` skips the check
outright for a link **into** a delay. The state map still checks the plain
chain, so it does not light a drop that would close a loop through a delay.
A compare's level input takes a signal or a converter (`levelInput`), never a
gate: the table reads it while it is being made, so a gate there would wait on
itself.

**One table, shared and memoised.** `circuit$` gathers every registered gate
store (its document, or the kind's default), and `tableOf(ticks, seconds)`
keeps one table stream per pace, so a hundred gate windows on one clock share
one evaluation. Readers get the pace as `pace$` (seconds and ticks together,
one stream, so a ticks change cannot reach a combine twice). A gate's row is
also a `Driver`: `bitCurve` turns it into a step curve, so every knob, scene
input and pedal knob that takes a signal takes a gate.

**A component is a presentation, not an evaluation.** **Make component** in
the selection bar boxes a selection of gates and components with at least one
pin out (`canBox`). `boxed` in `src/boxes.ts` closes those windows, keeps
their stores (`kept: true`, renamed `<component>.<pin>`), and opens one `box`
window whose document lists them as `inner` drafts, the pins in reading order,
and `sources` that link every inner store, so the prune and `reachedFrom`
keep what nothing else reaches. Nothing is rewired: a cable into a pin in was a
link on that gate and still is, a lamp that read a pin out still reads it, and
`circuitTable` never learns that components exist. Nesting is therefore free:
a component in a selection is one more window, and **Open** (`unboxed`) puts
back one level, with ids from the log's sequence, never the saved ones, so a
component placed twice opens into two sets of windows. Both are one step.

The window (`hks-box`) shows the name and each pin's bit now and across the
loop. In state mode a component's pins **are** its jacks: `wiringOf` draws an
input jack per pin in, which edits that gate's own `in` link, and an output
jack per pin out, which is that gate's store, under the clock's row and named
from the gates (`links$.names`). `links$` carries the links, the loop graph,
the components and those names as one record, because two of them combined
side by side fired every reader twice per link.

A blueprint carries a component with its hidden gates (the held `boxes`,
relinked through `storeOf` like a pedal's sources), and a placed copy keeps the
stores' own `kept`, since a hidden gate has no window to keep it. The **Logic
primer** starter is the worked example: two patterns into a half adder of five
NANDs boxed as a component, two lamps, and a counter that is one NAND and one
delay.

## Typed ports and converters

**Every port has a type the user can see.** `PORT_TYPES` in `src/port-types.ts`
is the closed list (clock, level, bit, picture, sheet, sound, schedule, timer,
tasks, reading, script, and the documents only their own program reads: zones, notes,
habits, bookmarks, formula, theme, component). Each source kind says what it `makes` and each input definition
what it `takes`, on the definition itself, so a new input cannot leave its type
out. In state mode a jack keeps its state's colour and its **shape** is its type
(a circle for level, a square for bit, a ring with a dot for clock, a rounded
square for picture and sheet, a double ring for sound, a diamond for the plan
types), and every label names the type; the state menu names it beside each
input. The state map draws the same shapes and names the type on every store,
window head and port (`type` on `GraphStore`, `GraphWindow` and `GraphPort`).
The shapes are one shared primitive, `ui-jack` with `data-type`, in the
controls sheet: not under `:where`, because a shape must beat its owner's round
base, and an owner sets `background-color`, never `background`, or the
shorthand wipes the clock's dot (`--jack-dot`). `Socket.type` and `FollowGroup.type` carry it as plain strings, so the
components still know nothing of the list.

**Every program that keeps state names its output's type**, read by `madeBy`:
a source's `makes`, or for the programs nothing else reads (notes, bookmarks, the formula and theme editors, a component's own box)
an entry in `OWN_TYPES`. Their output jack only binds another window of the same
program to that state, and no input takes these types yet, but an unmarked jack
read as "anything" when it meant "only its own kind"; they share one shape, a
tab, and `port-types.test.ts` fails if a program with a `HOLDING` has no type.
Each is also where a future converter plugs in, such as a time zone read as a
level.

**Only a conversion with nothing to choose may stay implicit.** `CONVERSIONS`
lists every one an input still accepts: bit to level (0 or 1), the three plan
documents to a reading (their own summary, for the progress bar), and script to
level (a script's `level`, a script's own output, which a Shader reads as code). Sound to level
was the last to retire: a voice's loudness and a kit's mix were choices, so they
moved into the Envelope converter. `port-types.test.ts` checks that every input of
every program takes only its own type or one listed there, so a new hidden
coercion fails a test rather than slipping into `driverIn`. A conversion that
chooses is a **converter**: a program on the canvas whose choice is its setting,
so two followers that want two readings of one source use two converters, and
links stay bare store ids.

**A converter is a type pair.** `CONVERTERS` in `src/converters.ts` is keyed by
pair (`schedule-level`, `sound-level`, `timer-level`, `tasks-level`,
`level-level`), and each row gives its summary, icon, the type it takes and
makes, its **readings** (the ways to do that conversion, `choices`) and its
size; the title is the pair itself (`converterTitle`, `schedule → level`).
`converterProgram(kind)` makes the program, under the launcher's **Convert**
category; `converterInputs(kind)` gives it `in` (every source of exactly the type
it takes, no implicit conversion: so no converter's chain can reach a gate, and
the circuit table that reads converter bits can never wait on itself) and **read on** (`time`), so a
converter read on a day clock is one value like a signal. It is not one program
whose output type is a setting: a jack's type is known from its kind, which
state mode's compatible drops and `port-types.test.ts` rely on. Every
converter's document lives in one `Documents.converters` map (`Converter`:
kind, reading, shape, `sources`), a private `stage` store like a pedal's, so
saving, forking, pruning, undo, blueprints and `linkedOf` handle them all once.
`CONVERTER_DEFAULTS` is one object per kind, for the pedal defaults' reason.

**Readings and shape are two stages.** `readingOf` in `levels.graph.ts` has
one case per pair, what it reads from a binding and how its reading makes a
`Driver`; `readingIn` hands it the converter's own `in`, and `offeredIn` a
binding a converter does not have yet, which is how a tab previews one; `conversionIn` then applies the document's **shape** with one pure
`shaped(driver, shape)`, so every converter that makes a level has the same
modifiers: range (low to high), **fit** (the reading stretched to its own
lowest and highest over the loop before the range applies, so a brightness
that moves from 0.17 to 0.23 still sweeps the whole range; a one-sample reading
is left alone), invert, curve (`2 ** (curve * 2)` as a power,
ease out below 0 and in above), steps (quantised, off below 2), smooth (a
one-pole slew run round the loop twice, so its start has settled from its end)
and **grid** (sample and hold: sampled N times a loop, 2 to 64, each value held
until the next, after the slew). A grid resamples to full resolution first,
because `curveAt` reads between samples and a 64-sample picture curve would
otherwise ramp across each slot instead of jumping at its start. It is what
makes a level play in time: a voice strikes a new note whenever its pitch
crosses a semitone, so a free-running pitch struck notes all over the beat,
and gridded to the rhythm's slots its changes land on the gate's own onsets.
An unshaped document passes the driver through untouched, so nothing recooks.
**`conversion$` carries the document and its driver together**: the window
combined `converter$` with a `converted$` derived from the same document at
first, which fired every edit twice, once with a stale driver.

`hks-converter` is the stage: the summary, the value now and the curve fitted
to its own bounds (0 and 1 always in view, labelled top and bottom, a base
line at 0) with the moment on it, from a plain `ConverterView`. Its controls
are an `hks-properties` the program slots in, from `converterSections`: the
item, the reading, and the Shape or Bit section, so the range's number fields
and the invert box apply on `change` ("1" is not applied on the way to "12")
and keep their draft while focused.

**The pairs.**

- **schedule → level** reads an agenda over today: _in a block_ (1 while one
  runs), _through a block_ (0 to 1 across each) or _before a block_ (0 to 1 over
  the hour before the next starts, 0 inside one), all from `timingCurve`. An
  agenda is not a drive source by itself.
- **sound → level** reads a voice's _loudness_ (`voiceCurve`) or _pitch_
  (`pitchCurve`, octaves above the root), or a drum machine's _loudness_ (the
  weighted mix, `kitCurve`) or _one drum_ (`drumCurve`, unweighted, so a hat
  reaches as high as a kick; a voice reads nothing there, a drum machine's pitch
  reads 0). Loudness samples at the **reader's** loop length, so `conversionIn`
  takes the follower's pace. `kitLevelAt` and `drumCurve` share `drumLevelAt`,
  so the mix and one drum cannot decay differently.
- **timer → level** reads a focus timer, which runs on wall time, as it stands
  now: one value over the follower's loop, a one-sample curve. _through_ the
  phase (or the agenda block it follows), _left_, or _focusing_ (1 in focus, 0
  on a break), all from `phaseLevel` over the timer's own `focusView`;
  deduplicated by value, so a paused timer redraws nothing.
- **tasks → level** reads a ticket list as it stands now: the share _done_,
  _active_ (in progress) or _left_, counted by stage, never by a status's name
  (`doneLevel`); an empty list reads 0.
- **level → level** (Shape) has the single reading _shape_: any level through
  the modifiers alone.
- **picture → level** reads a sketch's or a pedal's picture over the loop: its
  _brightness_, how much _red_, _green_ or _blue_, or _motion_ (how much its
  brightness changed since the moment before, the first against the last).
  It is a curve, never a live reading, so a follower stays a pure function of
  the playhead: `pictureFrames$` (`engine/levels.ts`) cooks the recipe at 64
  moments in order, at 128 px in a lane of its own (`'level'`, so a live
  simulation is never thrown back), playing the loop once unkept first when
  the recipe has history (`hasHistory`, now in `image.ts`), eight moments per
  animation frame. Each moment is averaged by the strip's box filter into a
  32 px cell (`averagedCell`, a scratch target, never a stage's output) and
  **reduced on the GPU** to five numbers, red, green, blue, brightness and
  motion (`reading.wgsl`, `engine/readings.ts`): one workgroup sums the cell
  in a fixed tree, so a picture always reads the same, and keeps the moment's
  brightness for the next one's motion; the first moment's motion waits for
  the last (`close`). The 64 × 5 floats are read **once** at the end, 1.3 KB
  by `mapAsync`, as `PictureReading`s. The same dispatch also samples each
  moment's whole picture (not the averaged cell) round four rings, one lane
  per angle, bilinear, for a voice's timbre: 256 KB more in the same read. It replaced an 8 x 8 atlas read back
  whole and cut and summed on the CPU: the same numbers (checked on three
  pictures, all five readings, to under a ten-thousandth of a level), but the
  read and the cutting cost 14 to 24 ms of script in one frame, and now the
  reductions cost under a millisecond of script spread over the frames that
  draw the moments, and the read none that holds the page. More moments or a
  region of the picture would now cost only GPU time. Under WebGL, all 64
  draws and reads in one go had held the page for 85 to 110 ms, and a read per
  moment was worse, because every synchronous `readPixels` waited for
  everything queued.
  `pictureCurve` (pure, in `converters.ts`) picks one number of each reading,
  so changing the reading redraws nothing. It runs only when the recipe or
  the loop length changes, debounced by 250 ms like an evolving strip, never
  per frame. `main.ts` hands the engine stream to `levelsOf`, which therefore
  now also assembles pictures (`imageIn`, `pedalIn`, `sheetIn`), with one
  `seen` set threaded through pictures and levels alike. A sketch whose knob
  follows its own picture is refused by the reducer, as any loop is.

**Converters that make a bit** are pairs like the rest, their output a curve of
0 and 1, so a knob reads one as a level (bit to level is implicit) and a gate's
bit input reads one directly. They share **bit modifiers** instead of the shape,
`bitShaped`: invert, and hold (stay on for at least a share of the loop after
each on). `level → bit` reads _above_ or _below_ a threshold with a hysteresis
band (`thresholded`, run round the loop twice so its start is decided by its
end), both in the document's `bits` beside invert and hold and shown only for it;
`schedule → bit` reads _in a block_ or _before a block_ (the hour before one);
`timer → bit` _focusing_ or _running_ and `tasks → bit` _all done_ or _any in
progress_, as they stand now; `sound → bit` _sounding_ (loudness at or above
0.05) or _hit_ (a pulse a 64th of the loop long at each rise of loudness).

**Clocks, cities and habits convert too.** `clock → level` reads a clock as it
stands now (its _position_, or the _tick_ it is on as a step) and `clock → bit`
whether it is _playing_ or in the first half of a tick (_beat_), so one window
can follow another clock's moment. World clocks and habits are sources now
(making `zones` and `habits`), so `zones → level` reads a city's _time of day_
or _daylight_ and `zones → bit` _day there_ or _office hours_, both as curves
over **your own day** shifted by how far ahead the city is (`zoneCurve`), like
`schedule → level`: unplugged from any clock the loop plays your day, read on a
day clock it is now there. `habits → level` reads the share _done today_ or the
_streak_ (the shortest, over all), `habits → bit` whether they are done today.

**An item picks which one.** A world clock list holds several cities and a habit
list several habits, so a converter keeps an `item` (a zone, a habit id, or
none: the first city, or all habits) and its window shows a picker of what its
input holds. `pickedIn` reads those pairs, returning the driver and the item
list together as one value, so the window never hears its input by two paths;
the picker is an `hks-select` in a fixed row above the per-frame view, filled by
`renderOptions` and hidden while there is nothing to pick.

**A gate reads a converter's bit through the circuit table.** `circuitTable`
takes `outside`, a driver per non-gate store, and `readAt` reads it at
`tick / ticks`; a delay reading one takes the tick before, as it does a gate's.
**The table reads each converter through `boundIn`**, as every other reader
does, so a converter read on a clock of its own (a day clock) is read on it
here too; it read `conversionIn` directly once, and World desk's lamp, fed by
office hours read on the day, sat dark while the converter said 1.
`tableOf` gathers those drivers from the converters the gates read, and learns
which stores are converters from `circuitWiring$`, gates and converter stores in
one stream, since reading the registry again beside `circuit$` would have
reached the table by two paths.

**Sound was retired from every level input**, and saved links migrate on load:
`enveloped` (`src/envelopes.ts`) finds every sketch link, pedal source and
compare input that read a voice or drums, adds one `sound-level` store per sound
(`envelope-of-<id>`, named after it, reading its loudness, kept, with no
window), and relinks through it; restore and saved blueprints both run it, and
`formerStoreFollows` lets an old window follow of a sound through so the
migration can catch it.

**The first five converters were named per source** (Timing, Envelope, Kit,
Phase, Done). `RENAMED` brings their windows and stores back as the pairs and
`parseConverter` their documents (`formerConverter`); every reading id carried
over, so a saved choice survives.

## Blueprints

A **blueprint** is a creation kept to be placed again: selected programs, saved from the selection bar's **Save as blueprint**, listed in the
**blueprints** window and placed from there. It was called a piece; `RENAMED`
maps the old `pieces` window, and the snapshot is read from `pieces` when it
has no `blueprints`. It is a document like the formula library
(`Documents.blueprints`, saved in the snapshot), so saving, renaming, deleting and
placing are ordinary steps; one undo takes a whole placement back.

`blueprintOf` (in `src/blueprints.ts`, pure) captures the selected windows with frames
relative to their collective bounds, their settings, every store they keep or follow **and what
those follow** (`reachedFrom`, so a signal that only modulates another comes
along), the documents of those stores, the formulas they show (a saved formula,
or a built-in's edited text, as label and source), and the links among them.
Themes and the look are global and go by name.

**A clock goes only with a timeline window to play it.** A copied clock with
no transport could never be started, so a window following a clock that has
no timeline in the section is placed on the main clock instead. A clock that
does go carries its loop on its registry entry (`StoreEntry.clock`), because
the clock it was saved from may be gone by the time it is placed; `seeds$`
hands it to the clocks fold as the store first appears, the way `copy` does
for a fork.

**Placing makes a fresh copy, never a link.** `placed` names every store,
window from the log's sequence (`store-<seq>-<n>`), so a blueprint
placed twice is two copies, and rewrites every reference to the copies:
bindings, a signal's, pen's or voice's sources, the settings keys, the links.
A formula is matched against the library by its source and added only if it
is new. A copy of a program's Main store takes the blueprint's name, since it is
not that program's main store.

**Place picks the spot first.** **Place** starts **placing**, a mode, not a
step: a ghost of the section and its windows follows the pointer (centred
under it, `footprintAt`, in world units so the drop lands where the ghost was
drawn), a click drops it there and Escape or a right-click cancels. It is one
fold, `reducePlacing`, whose **dropped** state is what turns into the `place`
action: a drop read by one listener while another ended the mode would race,
the todo submit's lesson. The ghost is `hks-placement`, a screen-space overlay
in the chrome slot, under the navigator and toolbar so zoom and fit still work,
taking every other pointer event so nothing beneath is clicked by accident. It
carries `data-ground`, which the canvas reads as ground, so the wheel still
pans and zooms while placing. Nothing of it is saved or undone; only the drop
is a step. **The camera then flies to what was placed** (a paste too): the
drop's own footprint is a jump (`area` in `navigation.graph.ts`), framed at
100% unless it would not fit, the way locating a window is, so a blueprint
larger than the view is seen whole once it lands.

**A placement nobody aimed looks for room.** A ghost dropped by hand lands
exactly where it was clicked, overlap or not, because someone chose it there.
A blueprint placed from the terminal, a script or the palette was aimed at
nothing, so its footprint takes the nearest free spot the way a
launch does (`freeView`, `freeSpot` over every window's box), found when the
request is made and carried in the dropped state as `view`. The document
action and the flight both read it through `droppedView`, so the windows land
where the camera flies, and a replay without an earlier step lands them in
the same place.

A blueprint from storage is untrusted like the rest of the snapshot:
`parseBlueprints` reads windows with the workspace's own `processFrom`, stores with
`storeFrom`, settings and every document with their own parsers, and placing
keeps only windows that `ownsInputs` accepts.

**An empty canvas invites, to the tour.** A first run starts with no
windows (`emptyWorkspace`; `begunFrom` needs no viewport, so the core has no
viewport port), and while the canvas holds none, `hks-welcome` (chrome,
screen space) is one card: the name, a sentence on what hakase is, **Take the
tour** and **Browse blueprints** (which opens the gallery). One window open
and it steps aside (`welcomeOf`). It offered every featured starter as a card
once; a grid of patches said nothing about what any of it was, so the
starters live in the gallery alone and `featured` is gone.
`defaultWorkspace` is not the first run; it stays the layout the tests start
from.

**The tour is a command, and the command is a script.** `tour` in the
language (the welcome's button says it into the drop-down's session, and
anyone can type it, or `> tour` in the palette) asks for a `tour` request.
The terminal graph turns it into a `shared-script` document action holding
`TOUR` (`src/tour.ts`, plain commands), launched with `as` so the session
names the new script `Getting started`, and runs it once that name points at
a new store with a window (`tourRuns$`, a `script-run` from that window, the
store before the ask remembered so a second tour never runs the first one).
So the tour is an ordinary script window the visitor can read, edit and run
again, and every line is a command they could type. It opens a sketch, a
signal, a timeline and a voice under names of its own (`Pond`, `Wave`,
`Clock`, `Hum`, bound in the script's session, so a second tour reaches its
own), spots each, wires them with `follow` and `link`, and waits on the
visitor with `when`: a theme picked, the wave dragged, the clock played.
Each `when` has a `within`, so a visitor who only reads still gets through.
`tour.test.ts` checks that every line starts with a command the language
knows and that every `when` parses.

**The gallery is where blueprints live** (`hks-gallery`, a key at the end of
the launcher, after the program categories): a glass panel of cards, each with
its footprint, name, summary and a size, and a pick starts placing, as the
Blueprints window's Place does. It is chrome, slotted into the toolbar's `end`
slot, so the toolbar knows nothing of blueprints and the navigator counts one
more key (`--launcher-keys`).

- **Tabs say what a blueprint is for, the medium filters Create**: Daily,
  Create (with Sound, Picture and Motion chips, shown only for the media the
  tab holds), Learn, and Mine for what you saved. A starter declares its `kind`
  and `medium`; the tab and the chip are the gallery's own fold
  (`reduceGallery`, `galleryView` in `model/gallery.ts`, pure and tested), not
  saved, and a new tab forgets the chip.
- **Size is read off the window count, never written**: small up to 4 windows,
  medium up to 9, large beyond (`sizeClassOf`), and each tab lists smallest
  first, after its **lead**: a starter marked `lead` is put first whatever its
  size, and Life is the one the gallery opens on. It was first meant to be recipe, patch and piece, but a recipe with its
  timeline is as many windows as Murmuration, so which is a recipe is what the
  Learn tab says, and size is only size.
- **The palette places them too**: `Place …` for every starter and saved
  blueprint (group Blueprints), so ⌘K canon places Canon in D.
- The model lives in `model/`, not beside `starters.ts`, because the core reads
  starters and a component may not be reached from the core; it takes blueprints
  by their shape (`Placeable`), so it imports neither.

**Some blueprints come with the app**, 33 of them, chosen so each shows
something the others do not. `STARTERS` in `src/starters.ts` gathers them in
the gallery's order from three files: the original showcases there, the newer
patches in `src/patches.ts` and the recipes in `src/recipes.ts`, all built from
the helpers in `src/starter-kit.ts` (`opened`, `own`, `held`, `tune`, `pedal`,
`gate`, `reading`, `playing` and the rest), which is what lets them live
apart without an import cycle. Each is a `Blueprint` with a summary, a kind
and a medium.

- **Daily**: Today (agenda, a progress bar on it, todo), Focus session (a fresh
  board, the focus timer, a progress bar on it), Daily review (a fresh note on
  a review template, habits, todo), **Project board** (one ticket list as a
  board and a list, with tags, sub-tickets and blockers, and progress counted
  by stage) and **World desk** (world clocks, and a lamp lit while the Tokyo
  office is open: a `zones → bit` converter read on a day clock).
- **Create**: **Bass house** (four bars at 126 bpm: the house kit, a
  growl bass playing a syncopated riff from its roll through a lowpass a
  sine wobbles twice a bar, pumped by the kick, a stab on the offbeat from
  its own roll, and the mixer), **Groovebox** (drums, a bass line struck by a pattern gate
  through a filter a sine sweeps, the mixer), Canon in D, Noise song, Light
  band and **Tracker** (a D minor chiptune on four channels named square,
  pulse, triangle and noise, scrolling up a green screen as a tracker, through
  a bloom and an old screen) for sound; **Life** (below, first of all), **Reaction** (Coral through a colour map into an Output,
  its feed on a sine), **Pen plotter** (two sines draw a Lissajous figure a
  relief reads as paint), Still life, Pedalboard, Light show and **Neon tunnel**
  (four Shader pedals in a row: a dotted spiral wrapped round a tunnel flying
  past, lit in a hue that circles the wheel so rings of colour stream out of
  it, a bloom a sine swells, and a curved, scanned old screen)
  and **Phosphor** (the spinning ASCII doughnut: the `donut` formula, a
  plain torus tumbling about two axes and tinted by the light it catches, as
  the original computed it, read by the ASCII Shader into ten glyphs drawn
  from 5 × 6 bitmaps packed one to an integer, torn in bursts by a step
  pattern on Glitch, glowing with a sine and bent by the CRT, to a
  chiptune: Am, F, C and G on the chip kit, a triangle bass bouncing in
  octaves, a pulse arpeggio on every beat, and a lead that plays the
  doughnut itself, a ring round it scanned as its wave, bitcrushed to 5
  bits) and **Intro** (below); Particles,
  Murmuration and Slime mould for motion.
- **Learn**, one idea each: **LFO on a knob**, **Strobe** (a pattern gate on a
  colour map's amount), **Picture to melody** (brightness gridded to sixteen
  steps as a marimba's pitch), **Echo send**, **Day light** (a signal read on a
  day clock shifts a sketch's colours), **Paint a field** (relief reads a
  painting), **Sidechain** (a kick, through an inverted Envelope, ducks a
  drone), **Code a rhythm** (a Lua rhythm and a JavaScript tune play a
  marimba) and **Flip-flop** (memory from two NANDs, its feedback through a
  delay, so a reset lands a tick after its pulse: a test holds the row), and
  the Logic primer.

**A recipe attaches to what is selected.** A Learn recipe declares its
**open end** (`end` on its `Blueprint`, `OpenEnd` in `blueprints.ts`): which
of its stores stands for your window, the programs that may stand there, and
which of that store's inputs the recipe plays. LFO's is a sketch or scene's
k1, Strobe's a colour map's amount, Picture to melody's a voice's pitch, Day
light's and Paint a field's a sketch's colour and paint, Sidechain's a voice
or drum machine's volume, and Echo send's a voice or drum machine with no
input at all, because its echo _reads_ the end. With one window selected that
a recipe can play, the gallery puts that recipe first and shows the card as
what it would add (`onto sketch 1 · 1`), and a pick places at once, beside
the window, with no ghost. `place <blueprint> onto <window>` says the same.
Four choices hold it together:

- **What comes along is derived, never listed** (`attached` in
  `src/attach.ts`, pure): everything the played inputs follow and everything
  that reads the end, followed through the recipe's links with the end's own
  document taken out, so what fed the recipe's own sketch (Echo's melody,
  Strobe's rings) stays behind. A recipe's own clock goes too: every window
  it played on a loop of its own plays on the target's clock instead, the
  `bound` map that `placed` reads before it names new stores. A clock the
  recipe _reads on_ (Day light's day) is followed like any source, and keeps
  its timeline.
- **It is one step.** `place` carries `onto`; the reducer trims the
  blueprint, places it with the end and the clocks bound to the target's
  stores, and links each played input through the ordinary `link` case, so
  the kind and loop checks are the ones a hand-made wire meets, and one ⌘Z
  takes all of it back. A recipe that cannot play the window is refused, in
  the reducer and, with a reason, by the language, which reads each
  blueprint's end from the `World`.
- **Your documents are never overwritten.** The end's own document in the
  recipe (the vortex formula, the marimba) is dropped, not copied over yours;
  only the inputs the recipe plays are linked. So a k1 follows the sine even
  when your formula reads no k1, which the sketch's empty Parameters says.
- **It lands where its wires face.** `besideOf` places the trimmed recipe on
  the window's left, its outputs towards the inputs it plays, or the nearest
  free spot to that, and the camera flies there as after any placement.

They are listed above the saved ones, and
cannot be renamed or deleted, like built-in formulas; `blueprintIn` is the one
lookup, so placing, the ghost and the history label all find them. Like the
formula registry they are never seeded into the document, so a starter changed
in code reaches every user.

**Canon in D is the starter that makes music**, and the worked example of an
arrangement built from the pieces above. Pachelbel's ground is a steps signal
(`GROUND`, semitones from D3) at rate 2; the harp's arpeggio is a four-step
shape at rate 16 whose **offset follows the ground**, so one table of root,
fifth, octave, fifth plays every chord; and the two violins are one line
(`LINE`) in two signals, the second at phase 0.5, which is the canon itself: the
same tune a turn of the ground later, in tenths below the first. `tune` turns a
table of semitones into a signal whose value is octaves above the voice's root.
Every voice is in D major, so the pitch snaps to the key. Its sketch is the
`canon` formula, a Chladni plate whose figure the melody picks, shaken by the
harp and bass levels and the drum kit, each through an Envelope window under
the sketch. `starters.test.ts` checks the notes each
voice actually plays, through `notesOf`.

**Light band is the starter where a picture plays a band**, and the worked
example of the recent conversions together. Rhythm and harmony are fixed, and
the picture decides what is played on them: a steps signal turns Am, F, C, G
a bar each at 120 bpm; the bass follows it, re-struck 3-3-2 by a pattern
gate; a marimba is plucked by a syncopated gate, its note picked by the
brightness of a breathing Ripple surface (picture → level, gridded to the
rhythm's 32 slots, on a C pentatonic that sits over all four chords); the pad
holds the chord root and swells with the picture's motion; a signal whose
depth follows the motion pans the marimba; and a level → bit converter on the
motion lets the drums in only while the picture really moves, so the picture
arranges the song. It replaced Light organ, whose pitch followed the
brightness freely: notes struck wherever it crossed a semitone, so nothing
sat on the beat, which is why grid exists. Two traps it found: a rhythm
pattern needs a rest before every hit (`11` is one held note, struck again
only if its pitch changes), and the ranges came from measured readings (dots
on _dusk_ moved the brightness 0.17 to 0.23; a surface on _ember_ moves it
0.16 to 0.36). `starters.test.ts` checks that the marimba strikes exactly its
rhythm's hits and that the bass plays the four roots three times a bar.

**Noise song is the starter where a noise function writes the song.** A Perlin
noise (warped a little, one turn of its circle a loop) is read twice through
picture → level: its **brightness**, fitted into an octave and a half and
gridded to the 32 eighth notes of four bars at 120 bpm, is the marimba's pitch
on a pentatonic scale, struck by an **accent pattern**, a steps signal on its
volume whose steps are strengths (1, 0.35, 0.7, a 0.15 ghost note…) with a
rest after each, so every eighth is re-struck at its own velocity and the room
and the touch can be heard at once; how fast it is **changing**
(motion), fitted into three quarters of an octave, smoothed and gridded to the
eight beats, is the bass line, struck on the downbeats. The drums keep a
backbeat, a Colour map shows the noise in Ember and a plot draws both
readings. Because the noise loops seamlessly the song does too, and a new
seed, scale or warp is a new song. Its notes come from the GPU, so no test in
Node can check them; they were checked in the browser, by the voices' rolls and the plot.

**A starter may work on the main stores instead of copies.** A window on a
store the blueprint does not list keeps that id when placed, so Today shows
your todo list rather than an empty one; only what should start fresh (the
session's board, tonight's note) is listed and copied. A saved blueprint lists
everything it binds, so it still copies everything. `placed` registers a main
store a window lands on, as a launch would, or a main store never opened before
(habits) has no entry and its window no chip.

## State mode, on the canvas

**A window's state chip opens its state menu**, and nothing else: switching,
making, forking and naming a state, and choosing what each input follows, is
the everyday part of the app and must stay one click away. The chip once
entered state mode instead, and the menu became unreachable. **State mode is
entered from that menu's Connections button**, the navigator's State button,
or by holding W. Only a menu opened from state mode (an output's ⋯) holds the
mode on while it is open; a menu opened from the chip reports itself apart
(`menus$`), or opening it would switch the mode on.

In state mode every window exposes
its output and declared inputs as minimal jacks inside its frame. Hover or
focus expands a compact state selector inward over that window's content;
compatible targets expand during a connection drag. The selectors use in-app
lists, because a native dropdown can swallow W's keyup and leave a held mode on.
Their lists open upward or downward within their owning window. Drag between compatible jacks to connect, or choose a state in
the selector; both resolve through the pure connection rules in
`shared/connections.ts`, shared with the State program. Optional inputs offer
None, and a signal input never offers a source that would close a cycle.
Output-to-output connections bind a window to the source's state only when
both programs match. A dotted wire joins windows that share a state. Every wire
(`wirePath`, shared with the state map) leaves an output level to the right and
enters an input level from the left, even when the target lies behind its
source, so which end is which reads at a glance; a backward wire's pull grows with
how far apart the jacks are, capped, so both ends stay readable.

**A window too small for its rows wears its jacks on its edges.** When the
rows would not fit inside its frame (`inside` in `wiringOf`), its inputs line
up on its left edge and its outputs on its right, centred, each jack straddling
the edge, so a gate's wires meet it where a schematic's would. It is decided
from the frame alone, so a larger root size or touch rows can tip any small
window over, and its menus open downward at full height rather than clamped to
a frame they cannot fit in.

**Inputs come in groups, so a window's jacks always fit inside it.** A
followed input may name a `group` in its definition (the sketch's Knobs, Camera
and Look); a group of one is not a group. A closed group is one line with a
bundled jack (a second ring behind it), its name, how many of its inputs are
bound, and a chevron; it opens to its members, indented on a rail from that
jack. **One group is open per window**, which is what keeps a 320 x 420 sketch
inside its frame whichever group is open, and is tested at that size. Three rules make it feel right:

- **A closed group's wires still land.** Its members stay in the view as
  `hidden` sockets placed on the group's jack, so every wire has an end and
  the wire logic needs no case for groups.
- **A drag springs a group open.** Hovering a group's line while dragging opens
  it, but only if one of its members could take the wire (`hover`, resolved
  by `commandFor` against the view, never by the component); a drop inside it
  keeps it open, and anything else lets it close again (`settle`). The sprung
  group stands in for the window's own open one only for the drag.
- **Open groups outlive the mode.** They live in the session fold (`open`,
  `sprung`) beside the mode's locks, not in the component, because the layout
  that places every wire reads them. Closing the mode keeps them, closing a
  window drops its own, and nothing is saved.

The rows are rebuilt on every change, so they are appended in reading order
(window by window, top to bottom) for Tab to follow, and focus is restored to
the matching row afterwards, or a click on a group line would drop the
keyboard's place.

**Wiring lives on tabs at a window's edges.** Every window's inputs are tabs
on its left edge and its outputs on its right, each a jack beside the frame
with its label running outward, away from the window (`side` on a socket and a
group; `anchorOf` reads the jack from it). The jack's centre sits `REACH` (18
units) clear of the frame, so all of it is outside the window: half tucked
under the frame, as it first was, it poked out too little to find or grab. A
tab slides out by a few pixels as it appears (`@starting-style`),
and its label shows only on hover, while a wire could land on it, or in state
mode (`all` on the view). Its choices open in place below it, zooming with the
window. A tab layer was chosen over turning windows over onto a back face,
which was built and dropped: it hid what each window was while wiring it.

**State mode labels one window at a time.** With the mode on, every jack and
wire shows but no label: only the window under the pointer is `lit`, its tabs'
labels show, and every other window's jacks step back. Every label at once
was a wall of text over every window; a jack a dragged wire could land on
still shows its label, as before.

**Tabs come out on Shift.** Hovering a window shows nothing; holding Shift
over one brings its tabs out. `reduceEngaged` folds the hovered window (each
window reports `hovers$`, pointer enter and leave) and whether Shift is held
(the canvas's `shifts$`, Shift's own keydown and keyup, never one typed inside
an editable field, so a capital letter does not pop tabs out, and blur lets
go), and `peekedOf` is the hovered window while Shift is down. While it is,
leaving the window keeps it peeked, because its tabs sit outside its frame and
the pointer has to get to them; entering another window moves the peek there.
Tabs once came out on plain hover and for the window last pressed, which put
them in the way of ordinary work. `wiringOf` then lays out:

- **in state mode**, every window, every wire, and content recedes (`receded`
  on each window's view: dimmed and greyed over the base duration);
- **otherwise**, the peeked window's tabs, and on its **neighbours** only the
  tabs its wires land on (`readsFrom`: a window's follows and its store's
  links, so neighbours are found without laying every window out), and only
  its wires. Nothing peeked lays out nothing, which keeps a drag elsewhere
  cheap. Grabbing a jack starts a drag, which starts the mode, so releasing
  Shift mid-wire keeps every target out.

**Only a drag may start the mode.** The mode stays on while a lock holds (an
open selector, a drag), which is how releasing W mid-drag keeps the wire; with
tabs available outside the mode, a selector opened on one tab would have
switched everything on and receded every window. So a lock only keeps an
active mode on, except a drag, which starts it, so every window's tabs come
out as targets.

**Wires run underneath.** `hks-state-traces` draws them alone, at z 0, below
every window; `hks-state-wiring` keeps the jacks and the live drag wire.
Windows stack at even z (`windowZ`) and each window's tabs at the odd z just
below it, above the window behind, and the tab layer is no stacking context of
its own, so a window in front covers the tabs of the windows behind it, as it
covers their content; a tab whose list is open and the drag wire float above
every window. A trace
carries the keys of its two jacks, and hovering a jack lights its traces
(`hovered$`). Each wire is drawn in the **wire style**, a document like the
chain aspect (`Documents.wires`, saved, undoable, labelled): `curves`, the
default, as before, or `traces`, right angles with soft corners
(`tracePath`), out of an output to the right and into an input from the left,
dropping below both ends when it has to turn back, since the boards hide what
runs under them. It is picked in the Appearance window or from the palette
(`Draw wires as …`). The drag wire stays a curve either way: in hand it is a
cable.

**A wire in hand behaves like one.** The drag wire hangs by its length and its
middle has weight: `swung` (`state-wiring/cable.ts`, pure) springs the bend
towards its sag as the ends move, so a flung wire lags, swings past its rest
and settles, stepped on animation frames only while a wire is held, and only
hanging, never swinging, under reduced motion. A wire that lands makes both
jacks wink; one dropped on nothing makes its own jack shake its head. Only
jacks that can take the wire are hit while dragging, so a refusal is a drop on
nothing, never on a jack. **A wire shows what it carries.** Every drawn wire whose input reads a level
is followed by `flow$` (`graph/previews.graph.ts`): its driver at the target
window's clock (`boundIn`, as a tab's preview), sampled over the loop for its
shape and read at the playhead for its value, as a `WireLevel` (the value,
where it stands between its own lowest and highest, the sparkline, and whether
its clock plays). A second, dotted path per trace carries beads from output to
input while that clock plays, faster the higher the value stands (`flowed`,
pure, one fold over the levels and the frames, so a pause leaves the beads
where they stood); a lit wire's beads are brighter. Hovering a jack shows a
pill beside it with the wire's shape and its value now (`readoutOf`, the wire
into that input or out of that output), and every output jack swells a little
with the level it sends. Only frames while something plays: a paused canvas
does no work for it, and under reduced motion the beads hold still and the
jacks do not swell.

**Coming close to touch.** A window's chip clicked while the window is drawn
below three quarters of its size (`tooSmall`, from its rendered against its
laid-out width) also sends `locate` for itself, so the camera glides it to
reading distance as its menu opens, and the two end at one scale.

`state-mode.ts` derives the world-space sockets and wires. `hks-state-wiring`
owns their DOM, and compact output selectors offer a manage button for the
existing name, new-state and fork controls. States without an open window
remain available in the selectors and in the State program.

Hold unmodified **W** outside an editable field to reveal state mode temporarily.
Releasing W hides it once any drag or open selector has finished. The State
button pins it; Shift retains its sketch painting gesture. A pure session fold
tracks held, pinned and named interaction locks. Window blur clears temporary
mode, and closing a window releases its menu lock.

The mode is transient and independent of workspace history. Escape and the
State toggle close it; there is no Done button beside a window, which only
duplicated them and sat on top of the chip. Closing a selector or editing a component
never exits pinned mode. `sameWiring` compares the applied view field by field so
editing a signal's numeric values does not rebuild an open selector.

## Sources with a preview

A tab's list of choices is the place a connection is made, so it shows what
each choice would play. Three rules hold it together:

- **The current choice leads, None sits under it**, then the sources of the
  input's own type, then every source of another type that a converter can
  turn into it. `inputGroups(…, offering)` adds those as groups with a `via`,
  the converter pair (`picture-level`, `sound-level`, `schedule-level`, and
  the bit pairs for a bit input), and the row is named by the reading it would
  make (`brightness`, `loudness`, `in a block`). Only the tabs ask for offers;
  the window's own state menu, which follows by kind, does not. A `via` group is
  not in the jack's `accepts`, so a plain drop still means a plain link.
- **Picking an offer is one step that leaves the conversion visible.** A pick,
  or a wire dropped on such a row, becomes a `convert` command and one documents
  action (`converted` in `documents.ts`): it opens the converter's window beside
  the target window, on its left where its output faces the input, reads the
  source, sets **fit** and the range to the input's **span**, and links the
  input to it. If either link would be refused (a loop, a kind the input does
  not take), nothing happens at all. A span is the input's unit, declared on
  the definition (`span`, read by `spanOf`, 0 to 1 unless said): pan -1 to 1,
  a sketch's camera pitch ±0.1 turns, distance 3 to 8, focus 0.5 to 2, trails
  up to 0.9, a voice's pitch one octave. So the Marimba in Light band reads a
  sketch from its pitch tab in three clicks, and the result is a converter
  window that can be reshaped like any other, not a hidden coercion.
- **Only the open list is sampled.** `previewsOf` (`graph/previews.graph.ts`)
  follows the wiring's `open$`, and for each row of that one socket resolves
  the driver it would follow, at the target window's clock: `boundIn` for a
  plain source, `offeredIn` for an offer. It samples 48 points into a path
  (`sparkOf`, its own bounds, so the shape reads at any scale) and hands the
  component a map of paths; the playhead mark is one custom property,
  `--preview-at`, set per frame. Every row starts empty (`startWith(null)`)
  and fills as its driver arrives, because a picture reading cooks through
  animation frames and would otherwise hold the whole list back. The paths are
  applied after every draw, since a redraw builds the rows afresh. Zones and
  habits pick an item, so their offers have no preview yet.

Two traps the rows found: the tab's label rule was `.socket span`, which reached
every span inside the list and set the choices in uppercase mono; it is
`.socket > span` now. And the sheet's bare `svg` rule makes every SVG absolute,
so a sparkline lives in a positioned `.preview` box with its playhead mark, not
beside the name with a negative margin, which handed the name the room.

## Why is this moving

**A driven control answers for itself.** Every control another state plays
(a sketch's knobs, focus, dot size, depth and trails, a pedal's knobs, a
signal's phase, offset and depth) is replaced by one shared pill, `ui-driven`
in the controls sheet, reading **follows** and the value it is playing. Hovering
or focusing it shows its chain as one quiet line, `depth ← Stir ← Lights ←
Breath`: the control, then each level of what it follows, upward, several
stores at one level joined by `·`, each store once (`levelsFrom`, `chainsOf` in
`src/why.ts`). Clicking it lights that path on the canvas and fades every other
window, as the state map's focus does, until Escape, a click on the ground, or a
second click on the same pill.

- **The line is drawn across the row, not hung off the pill.** Its `::after` is
  absolute to the owner's nearest positioned ancestor (the knob, the row, the
  signal's params), across its full width above it. Hung below the pill it was
  cut off by the window's own scroll area, and every window is one; so each owner
  makes its row `position: relative`, and a new driven control must too. It is a
  whole row tall, the row and the gap above it, so it covers that row rather than
  cutting it in half (a sketch's first knob halved its reset button); an owner
  whose gap is wider sets `--driven-reach`, as the signal's params do.
- **The chain is app state, read through one selector.** `AppState.chains$` maps
  each driven input of the window's store to its chain text, from the linked
  documents and the store names, so a component only prefixes its own label.
  The signal program composes whole lines (`chainLine`), since a component may
  not import `why.ts`.
- **What is lit is a fold, and the path is derived.** A click emits a `why`
  input; `state-mode.graph.ts` folds those, Escape and the ground into one
  `Why` (`reduceWhy`, a toggle), and `tracedOf` derives the windows and stores
  on the path from the workspace and the links, so a link let go or a window
  closed ends it with no case of its own. Each window's `receded` is its own
  stream now, state mode **or** off the path, and the fade is the window's
  existing one on the base duration.
- **Only the path's wires are drawn.** While tracing, `wiringOf` lays out the
  path's windows like a focused window's neighbours, keeping only the jacks the
  path runs through, and ignores what is hovered or focused, so nothing else's
  wires join the picture.

## The state map

`state` draws the app's dataflow as one graph, inspects any of it and prunes
what nothing uses. It replaced both the patch bay and the inspector, whose
windows come back as state windows (`RENAMED` in `workspace.ts`). Stores sit
on the left, windows on the right, with two kinds of wire between them. A window's **own state** runs
into its header (a thick wire: what the window reads and writes), and each
**follow** runs into the jack of the input it binds (what the window only
reads). Where they meet the chain shows whole: signal 1 edits Signal Main,
which drives sketch 1's k1. It holds no state and adds no behaviour: `graphOf`
in `src/state-graph.ts` derives the graph from the workspace and `inputsFor`,
`layoutOf` in the component folder places it, and every edit is an action the
window chrome already sends (`follow`, `unfollow`, `bind-store`), so the
reducer's checks, undo and labels all apply.

**A store can have jacks of its own**: a signal's phase, offset and depth. A store
sits one column right of the deepest store it follows, and windows right of
every store column, so a chain reads left to right (`depthsOf`). A wire into a
store's jack is a `source` wire; focusing a store lights both what follows it
and what it follows. A store a used one follows counts as used, the same rule
the prune keeps by.

**The map is a small canvas of its own.** Drag a node's body to move it, empty
space to pan, the wheel to pan and a pinch (ctrl/cmd+wheel) to zoom around the
pointer; **Fit** frames every node and **Tidy** forgets the moves, both in
the window's ⋯. A wire still
starts only at a jack. The camera maths is the canvas's own (`panned`,
`zoomedAround`, `centredOn`), and `wheelGesture` moved to `shared/wheel.ts` once
the map became its second reader. The map claims its wheels with
`preventDefault`, so the canvas behind skips them, the frame strip's contract.

What a window has arranged is that window's `StateMapSettings`: the camera, and
`positions` for **only the nodes moved by hand**, keyed `store:<id>` and
`window:<id>`, so a node never touched keeps its automatic place as the graph
grows. `layoutOf(graph, spots)` lets a spot override the automatic one and
derives every anchor and wire from the result, so a wire follows its node. A
move is a delta in the map's own units (read through the board's scale, which
includes both zooms) added to where the node is drawn now (`placedAt`), folded
with `withLatestFrom` over the window's settings. Spots come from storage, so
they are looked up by entry, never `spots[key]`. The board is sized to reach
every node even though the camera moves it: the pointer maths reads its scale
from its box, and a box of no size has none. Focus listens on the viewport, not
the board, or a press on empty space beside the board would never clear it.

A state window that has never been arranged (its settings still undefined) fits
its graph once, on its first layout with a real size; after that its camera is
what the user left, and a reload keeps it. A drop that the reducer would refuse
because it closes a loop is not lit while dragging: the map's own `closesLoop`
reads the chain from its `source` wires, the same reachability as the fold's.

**Every store is a node, private ones too.** Folding a store only one window
used into a tag in its header was tried and dropped: it made private state a
second kind of thing, hid exactly the state you would want to wire up, and
squeezed the window's name. Now every store of a program that keeps state is on
the left, used or not, so an orphaned store is one drag from a window. A
program that keeps none (the dial) still has a registry entry, so stores are
filtered by `HOLDING`, not by being registered.

**Wires start only at the jacks** (the docks on a node's edge); a press
anywhere else on a node **focuses** it instead. A focused window keeps lit its
own store, what it follows and those wires; a focused store keeps lit every
window bound to it or following it; everything else fades. `relatedTo` decides
what is related, purely from the layout. Focus is the bay's own view state, a
stream of presses, not app state: it is not saved and two bays focus apart. It
is combined with the drawn layout in one `combineLatest`, so a redraw keeps the
focus; a focus on something that is gone simply fades nothing. Clicking the
empty board clears it. It reads presses, not clicks, because a drag captures
the pointer on the board, and the click that ends it would land on the board
and clear the focus.

Drag from a jack between a store and a window's header to bind the window to it (same
program only, and not the store it already has), or between a store and a port
to follow it; only ends that would make a valid action stay lit, judged by the
same `commandOf` that turns the drop into a command. Drag a bound optional
port's jack into empty space, or click its ×, to unplug it; a clock input and a
window's own state cannot be unplugged, only moved. Each window's header has a
**locate** button that flies the camera to it (below). One shared `drags$` feeds both the rubber-band wire and the
command, for the todo grip's reason, and `graph$` dedupes with `sameGraph`,
which names every field, because the workspace emits on every pointer move.

**Below the graph's stores are the app's globals** (workspace, appearance,
formulas, themes, library), dashed and without a jack, since nothing binds to
them; and a main store that holds data with no window open is listed too
(`held$`, the folds' keys as one sorted string, so a ticking timer does not
churn it), so it can be inspected, bound or pruned.

**Focusing inspects.** Under the graph, every state the focus keeps lit is
shown as a JSON tree (`focusedStores`, in the left column's order), so a window
shows its own state and everything it follows, and a store shows itself. The
program reads them through `AppState.inspect$(target)`, which exists for this
program alone and is read-only, so nothing can be edited around the reducers;
target ids are `store:<program>:<store>` and `global:<name>` (`inventory.ts`).
It stays cheap for the inspector's three reasons:

- **Only the focused states are followed**, never all of them, and an unchanged
  value is skipped by reference, which is exact because a fold makes a new
  object only when something changed.
- **A busy state is read at most four times a second** (`throttleTime`, leading
  and trailing): playback changes the transport every frame, and the rows were
  measured touching the DOM 8 times in 2 s of it.
- **Only expanded branches are walked** (`rowsOf`), and rows and sections are
  kept in place by path and target, so values update without a rebuild and an
  open branch stays open.

`displayable` turns the folds' `Map`s into objects first: `JSON.stringify`
writes a `Map` as `{}`. Which branches are open is view state, keyed by target
and path together so two states never share one; it is not saved, like the
focus. The component's `focus$` is replayed, because the map fades by it and the
program inspects by it, and both must see the same one.

**Prune** (last in the window's ⋯) deletes every store no wire touches, data
and all, and says how many first; it asks once, as every destructive menu item
does. It is one `prune` input routed twice: the workspace drops the unbound
registry entries (`prune-stores`, undoable), and every fold receives a `keep`
store event with the bound stores and window ids, read from the same workspace,
so it cannot matter which listener runs first. It is one documents step, so undo
brings the data back too.

## Switching a window's program

A window's title is a button: clicking it opens a picker of every program by
category, then the chosen program's stores (its Main always offered for a
document program, registered yet or not) and **+** for a new one. Picking
replaces the window's process in place (`replace`): same slot in the list, so the
same depth, same frame grown to the new program's minimum, links carried over,
and a new process id, because a running process is a subscription and the new
program needs a fresh one; the old one closes like a quit. It is one undoable
step. A program that keeps no state is replaced at once, with no second step.

The window still knows nothing about programs. It gets `SwitchGroup`s as plain
data and emits `replace` with what the clicked row carried: the program id, the
store and the minimum size are read off the row's data attributes, and
`liveProcess$` and the reducer narrow them. Two traps in the title: the click
that opens the picker arrives on the **title**, not the name, because the drag
captures the pointer there; and a drag that ends over the name would also click
it, so the picker opens only when press and click are within `CLICK_SLOP`
pixels.

## Following: programs declare their inputs

A window binds its own state and may read one **input** beside it, from another
program's store. **Each program declares its inputs** (`Program.inputs`, built
from the definitions in `src/inputs.ts`): the sketch takes `playbackInput`, the
timeline `ownPlaybackInput` (its clock is its own store, so it follows nothing),
the dial `progressInput`, which accepts a `playback` clock only, and the
progress bar `sourceInput`, which accepts a `focus` timer or an `agenda`. An input
definition is inert data: its title, the kinds it accepts, where a new window
starts (`initial`), and per readable kind how a store of it is read (`read`). `from: 'followed'` bindings belong
to a process; `from: 'store'` bindings belong to the document it is showing.
There is no separate table to keep
in step: adding an input is one field on the program.

**A window can only hold the inputs its own program declares, and the type
says so.** The program table is a record keyed by id (`src/programs.ts`,
`satisfies { [K in ProgramId]: Program<K> }`), and `Process` is derived from it
with `import type`: one member per program, whose `follows` is a record keyed by
input name (`BindingsOf`). A sketch's is `{ playback: PlaybackBinding }`, its
knobs being its store's, an output's `{ playback, in?: SketchBinding | PedalBinding }`,
the dial's `{ progress: PlaybackBinding }`,
a ticket list's and a timeline's have no keys at all, so a focus binding on a sketch
does not type-check. An input whose `initial` is `null` is **optional**: a new
window starts without it, its key is optional in the type, `fits` does not
require it, and the popover offers **None** above its stores, which emits
`unfollow`. A required input (the clock) cannot be let go: the reducer refuses
it. `BindingsOf` reads the kinds
with `infer` from the input's `sources`: indexing `D['sources']` inside the
conditional falls back to the constraint and lets every kind through.

- **Where the program is only known at runtime it is narrowed, never cast.**
  Launch, replace, follow, the default layout and the parser build a `Draft`
  (follows as a plain `Bindings` record) and keep it only if `ownsInputs`
  passes: `fits` checks that every binding names an input that accepts its kind
  and every followed input is bound. A draft that does not fit leaves the
  workspace unchanged, or is dropped on load.
- Input names from storage are looked up with `definitionOf`/`followedBy`,
  never `inputs[name]`: every object has a `constructor`.

- **A refused action is no step.** `step` hands back the very workspace it was
  given when it refuses, `reduceWorkspace` passes that through untouched, and
  `reduceHistory` records nothing for it, so clicking None on a knob already at
  None leaves no empty undo. A `raise` is the exception: it must still end the
  last drag's step even when it changes nothing.
- **The workspace asks, it does not import.** `reduceWorkspace`,
  `reduceHistory`, `parseWorkspace`, `defaultWorkspace` and `restoreState` take
  an `inputsFor(program)`; `declarations.ts` builds it from the declarations
  (see "The core, with no client"), which load in Node, so tests read the real
  inputs. They once read a hand-kept fixture, because the program modules pull
  in the DOM, and it fell out of step for paint unnoticed. The declarations are
  plain data, so building the table never evaluates the reactive cycle early.
- **A follow is a tagged binding**, `{ kind, store }`, one per followed input,
  and the `follow` gesture names the input it binds. Every follower starts with
  an explicit binding to the main clock, so counting
  windows on a store never has to guess at an implicit one. The reducer and the
  parser accept a binding only if the program's input accepts its kind and the
  store belongs to that kind's program (`accepts`, `sourceProgram`). A saved
  follow from before kinds, `{ program: 'timeline', store }`, is read as a
  playback binding to the same store, and a saved array of follows goes to the
  first input that accepts each kind; a forged one falls back to the input's
  `initial`.
- `scoped` gives each window `reading$`: what its `source` input's store is
  doing, as a `Reading` (`readingOf`), switched on a rebind. The dial needs none
  of it: it reads `playhead$` like a sketch and always scrubs.
- `liveProcess$` stamps each input with the window's playback target, or null
  when it has none (`playbackBinding`: a timeline's own store, a scrubbable
  binding otherwise). `routePlayback$` feeds those to the clocks fold; its pure
  routing fold tracks holds by process and releases an old clock on rebind or
  close, leaving it held while another process still scrubs it. The release must
  name the **old** target: stamping it with the new binding would strand the old
  hold.
- The popover has one section per kind each followed input accepts. The source is named
  only where there is a choice ("Source · Focus" and "Source · Agenda"; the
  sketch's section is just "Playback"). A followed store is in use for pruning, deletion
  and counts. Forking copies the canonical document once, clocks and focus
  timers starting paused; a connection is never saved or forked.

## The command palette

⌘K (Ctrl+K) opens `hks-palette` from anywhere, in the chrome slot. It is a
component like any other: `opens$`, `closes$` and `picks$` out, `connect$(commands$,
open$)` in, and it knows commands only as `{ id, label, hint, group, icon }`. What exists is
derived in `src/commands.ts`: `commandsOf(programs, sections)` lists launches,
section jumps, slide steps, undo/redo, fit, reset, the minimap, looks and the
workspace actions, and `pickedOf` parses a picked id back into a `Picked`
union, which `main.ts` routes into the same streams the toolbar, navigator and
appearance editors already feed. The palette therefore adds no behaviour of its
own — every command is something another control could already do — and a new
command is one entry in `commandsOf` plus one case where it is routed. Filtering
is every typed word appearing in the label or hint, as a `combineLatest` of the
commands and the query, not a remembered list.

**The palette reads like Raycast's or Linear's.** Commands come in groups
(Capture, Go to, Edit, View, Appearance, Create), kept contiguous by
`commandsOf`, so `entriesOf` heads each run once and a filtered list keeps its
headings; the group is searched too, so `view` finds the zoom commands. Each row
carries the glyph its control wears elsewhere (a program's own icon, the
navigator's from `ICONS`), and the hint on the right is **only a key or a
keyword** (`⌘Z`, `⇧ drag`, `todo …`), never a category word: `open` repeated on
sixty rows was read as nothing. A footer names the keys, and is hidden on a
coarse pointer, which has none. Create comes last because it is sixty rows long
and the rest would drown under it.

**Quick capture: a command can take the rest of the query.** A `Command` may
name a `keyword`, and `matched` hands everything after it to that command, so
`todo call Ada` is the one row "Add to-do: call Ada" and the pick carries its
text. Picking a keyword command with nothing after it fills in the keyword
instead of running, and both read the row from one shared `chosen$`, for the
todo submit's reason. The palette still knows nothing of what a capture does:
`CAPTURES` in `commands.ts` lists them (`ticket`, `todo`, `note`), `pickedOf`
parses the text, and `capturedActions` in `src/capture.ts` turns one into
document actions: a ticket or a note. They are
read against the documents fold, like placing a blueprint.

**A capture is offered once per state, not into Main alone.** `commandsOf`
makes one command per state of the program (`withMain`, so Main is there before
any window opened it), all claiming the same keyword, and `matched` hands the
text to every one of them: `todo oat milk` lists "Add to-do to Groceries",
"Add to-do to Main" and so on, and ↑/↓ chooses. `captureStores` orders them:
the frontmost window's state of that program first, since that is the list in
front of you, then Main, then by name. Rows were chosen over a syntax such as
`todo @groceries`, which needs names remembered and a misspelling handled. The
state travels in the command id, which a clicked row carries, so
`capturedActions` refuses a state of another program or one since deleted. A capture is one undo step, which
is why a note's `create` carries its text rather than being followed by an
`edit`: different keys, so two steps.

## Notices

**An undo or redo says what it took**, because what it changed may be out of
view. `noticeOf` (`src/notices.ts`, pure) compares two histories: the cursor
moving back over the same steps is "Undid: <step>", forward "Redid: <step>",
with how many more; a new step, which makes new steps, is not a notice.
`connectChrome$` takes the history pairwise, holds each notice for
`NOTICE_MS` with a `switchMap` (a second undo replaces the first note) and
folds it with `noticed`, which keeps the last text while it fades, so the
words leave with the note rather than vanishing first. `hks-notice` sits at
the top of the screen like the placement hint, on the motion tokens, with
`role="status"`. ⌘Z, the navigator, the terminal and the History window all
move the one cursor, so all of them are named the same way.

## Presenting and close-ups

**A picture can be presented full screen.** The Sketch, every picture pedal,
Scene, Particles, Flock and Output carry **Present full screen** in their ⋯
(`presentMenu`, `shared/present.ts`); the pick reaches the component as its
`connect$`'s second input, `present$`, and the component asks the browser to
make its own viewport full screen, inside the click's activation. Esc leaves,
as the browser decides. Nothing in the app holds a "presenting" flag: the
component reports `presenting$` from `fullscreenchange` (`fullScreenOf$`,
which compares against the host, since a full screen element inside a shadow
root is reported as its host), and the program draws for the screen while it
is true: no canvas zoom in the ratio (`presentedZoom$`) and, for a chain, the
largest preview side (`presentedSide$`), so a picture shown at 41% on the
canvas is not upscaled on a screen. The viewport is live and on its window's
clock as before; its size stream simply follows the screen. The embedded
browser pane never grants full screen (the request stays pending), so it is
checked in a real browser.

**Z is a close-up.** Unmodified Z, outside an editable field, flies the camera
to fit the window in front into the framing area (`fitted` with a cap of
`MAX_ZOOM`, so a small gate fills the view and a tall sketch is seen whole), and
a second Z flies back to where the view stood. `closeUp` in `shared/camera.ts`
is the whole rule, folded in the navigation graph: it remembers the camera it
left and the one it went to, and goes back only while the camera still stands
where the close-up put it (within half a pixel), so a pan or a zoom since
starts a new close-up instead. It is a jump like a section's, so any gesture
interrupts it.

## The command language and the terminal

**Everything a client can ask has one text form**, parsed in the core:
`said(text, world)` in `src/language.ts` (pure, tested, a core entry point)
turns a line into `Request`s and a reply, and does nothing itself. A request
is always something another control already sends: a palette id (`run`, routed
through `pickedOf` like a pick), an `AppSignal` stamped `from: 'terminal'` (a
window's `locate`, the task manager's `close`, a timeline's `transport`), a
document action (`link`, `stores`), or a blueprint to place. So every command
goes through the same reducers, refusals, labels and undo, and a command is
one undo step exactly when the same act by hand is. The `World` it reads is
the workspace, the clocks and the blueprints; a new command is a `spec` in
`COMMANDS` and a case in `said`, and completion (`completed`) reads the same
specs, so `help`, Tab and the parser cannot disagree.

- **Names are what people read.** A window is named as the task manager names
  it (`namedWindows`, from `listed`: `sketch 2`); a state by its id, then by
  the name of a window on it, then by its own name. Blueprints copy state
  names, so `tone` may name four states: the reply lists each with its id and
  the windows on it, and a window's name settles it (`link "filter 2.cutoff"
none`). Quotes keep a name with spaces as one word. A state's name also
  stands for its window when one window shows it, so `set Bass.volume 0.5`
  needs no window number.
- **A session remembers the names it gave.** `open voice as Bass` opens a
  window on a new state named Bass, even for a program whose windows share
  Main, and the launch carries `as` (the name and the session that asked) so
  the documents reducer records the name in that session (`Session.names`) in
  the same step the window opens. The new window's id comes from the log's
  sequence, which the language cannot know when it parses, which is why the
  name is bound where the launch lands. A name the session gave comes first
  when it resolves a state or a window, so a script run twice, or beside a
  placed blueprint with the same names, still reaches the states it made.
- **A link names its state and input** as `<state>.<input>`, checked against
  the state's program's store inputs (`storeInputOf`), and a wrong input name
  lists the right ones. `none` lets go.
- **Play and pause are idempotent**: the transport only toggles, so `play`
  sends a toggle only to a clock that is paused, and says so otherwise.

**The terminal** (`hks-terminal`, workspace chrome) drops from the top on the
key left of 1 (`` ` ``, `^` on a German keyboard, matched by `event.code`,
with the character as the fallback for input that reports no code), never
inside an editable field but its own, and Escape closes it. Its fold is
`reduceTerminal` (`model/terminal.ts`): the log, the history without repeats,
↑/↓ recall, and a `draft` the component writes into the line only when its
version moves, so a recalled or completed command replaces what was typed and
typing is never written over. Tab completes one candidate (a state's ends in
`.` so its input follows), or the shared start of several and lists them.
`terminalOf` (`graph/terminal.graph.ts`) maps each ask to its event and its
requests in one shared step, so the log and what is done read the same reply;
`main.ts` merges the requests into the intents' runs, `inputs$`, the documents
and the placing fold, which places a blueprint at the centre of `framing$`.

**A window's settings can be said.** A program built on `hks-properties`
publishes its sections as its **surface**: `run$` may emit
`{ kind: 'surface', sections }` (`Surfaced`) beside its inputs, which
`liveProcess$` routes as a `surface` signal rather than an input, and
`surfacing$(properties, sections$)` (`src/surfacing.ts`) connects a panel and
publishes the same sections in one go. The terminal keeps the latest surface
per window in its `World`. `show <window>` lists every setting with its value
and what it takes (`shownOf`), and `set <window>.<setting> <value…>` finds the
setting by id or label and turns the text into what the control itself would
report (`toldOf`, `model/surface.ts`, pure and tested): a choice by value or
label, a range clamped, a toggle on or off, a drag as typed text; actions are
not settings, and a setting another state plays is refused with its chain. The
change reaches the window as `Self.told$`, which every program merges into its
own property changes, so a said setting takes the exact path of a click:
commands, the store stamp, the reducer and the undo label. A setting that
exists only in one mode is absent in the others, as on screen (`dot size` in
lines mode is refused). The **sketch** builds its surface in its program from
the head, Parameters and Scene sections, without the live readouts, which
change every frame a setting is driven. A view that is not a panel adds what it
holds as sections only its surface carries: the drum machine's **Pattern**, a
text row per drum (`X` accent, `x` hit, `.` rest), set by the `row` command in
one step. A signal says its shape, rate and step table (**Form**), a gate
what its kind holds (a switch's bit, a pattern's steps as `1011…`, a compare's
threshold, a pin's name) and a timeline its loop, ticks, looping and day, each
set by a command that takes the whole value (`table`, `pattern`, `value`), so
a said table is one step, not a stroke per bar. `set` takes a dragged value as
`show` prints it, unit and all (`90°`), and a drag property may carry `typed`,
the text that types its exact value back, since what it shows is rounded.
**Each set first raises its window**, as pressing its control would:
a raise ends the step before, so two sets on one window are two undos, where
two edits of its settings would otherwise join. A pedal with no window is still
set by its state (`set tone.cutoff 0.3`), and a quoted name may sit inside a
word (`"voice 1".instrument`).

**A terminal is a program with a state of its own: a session.** `terminal`
(System) is the same `hks-terminal`, made with `new HksTerminal(true)`:
windowed, it fills its window (and shrinks below its log and line, `min-*-size:
0`, or a grid parent such as Storybook's grows to its input's width and its
log's height), leaves the backquote and Escape to the drop-down and never
takes focus by itself. Its state is a document like a note's
(`Documents.terminals`, `Session = { at, history }`, `model/terminal.ts`): where
it is and the commands typed, saved and parsed like every document. Two
terminal windows on one state share one session; another state is another
session, so one terminal can be in `sketch 1` while another is in `sketch 2`,
each with its chip like any window. **The drop-down is the terminal's Main
state**, so a terminal window on Main shows the same log and stands in the same
place. The log, the draft and whether the drop-down is open are transient,
folded in the terminal graph by state (`reduceTerminals`, `refCount: false`,
since a log outlives a moment with no reader) and empty after a reload, like
the history; a window reads its own through `AppState.terminal$(id)`. Session
commands are **saved but no step** (`stepOfDocument` passes `terminals` by),
the view-only rule: ⌘Z takes back what you did through a terminal, never where
it stood. A jump keeps each session's place and typed history and takes only
its names from the step (`keptSessions`), since a name is bound by a launch:
restored whole, an undo put the session back inside the window it stood in
then, and the next `undo` was refused there. **`cd <window>`** moves a session into a window, `cd ..` (or a bare
`cd`) back to the whole session; `said` takes a `Context` (`at`, where the
session is, and `speaker`, the window typing, or none for the drop-down and the
door) and returns `cd` as a request the graph turns into that session's
document action, since only the graph knows which state is speaking. A
session in a window that closed is simply in the session again. It replaced a
_Speaks to_ input that followed a state and spoke to the window in front on it:
a follow means "reads from", the wire pointed the wrong way for a terminal,
and it made a window of what is a place to stand.

**A terminal in a window speaks only to it.** Its commands are
`CONNECTED`, not `COMMANDS`, parsed by `saidHere` with the window and its
state (`hereOf`) implied: `show`, `set dot size 4` (the last word is
the value, quoted if it has spaces), `link k1 sweep` for its state's inputs,
`follow <input> <state>` for its window's, `rename`, and `play`, `pause` and
`stop` only when it follows a clock, `press <action>` for a window's buttons
(a group's reset; a section's action or an action row, sent as the click's own
`{ id, value: true }`, refused while it is disabled), and **verbs of their own**
for the views that are not panels, offered only where they apply (`only` on a
`CONNECTED` entry): `block 9:30-11 Deep work` adds today's block with its
title in one command (`add` carries the title, so it is one step, not an add
and a rename); `ticket Fix seams #ui !high` adds a ticket with its tags and
priority; `stroke x,y x,y…` draws through points 0 to 1 (top left 0,0) with
the paint window's own brush, as one stroke (the first segment `start`s it,
the rest join), and `fill`, `clear`, `invert`, `soften` and `noise` act on the
frame being worked on. For an agenda or a ticket list `show` lists what it
holds. These read the `World`'s documents (only the four they need) and its
`now`, so the language stays pure. `help` and Tab list only those. A
session's command (`fit`, `open`, `place`, `undo`…) is refused with a pointer
to `cd ..`, and the session speaks the whole language; `undo` is among them, because it takes back the session's last
step, not the program's. The prompt names the window. A window's asks reach
the core as a `terminal` input, which the core ignores and the terminal graph
reads with its state. **A terminal window raises itself, not its target,** to
end the step before a set: raising the target put it over the terminal being
typed in. **A sketch publishes its surface without waiting for what drives
it**: the driven list comes from the picture recipe, which waits on the
window's clock, and a window out of view is held back from its clock, so its
surface never came and `show` found nothing to say.

**Every window has a terminal of its own**, a drawer under its program. The
window chrome's terminal button (quiet until hovered, like fold and close)
emits `consoles$`; the window knows nothing more, and marks itself
`data-console` from its `console` slot's `slotchange` (`:host(:has(…))` does
not match, so the slot is what says it is open). `liveProcess$` folds the
button's clicks and, while open, mounts a windowed `hks-terminal` that takes
focus into that slot and removes it when shut; whether it is open is not
saved. Its asks travel as a `console` input, which the terminal graph keys by
window (`console:<id>`) with the context pinned to that window (`fixed`), so it
speaks only to it and `cd` is refused there; its prompt names the window. A
folded or far window hides its drawer with its body.

**A script is commands kept as text.** `script` (System) is a private
document (`Documents.scripts`, `Script = { text }`, `model/script.ts`), one
command a line, `#` for a comment, edited like a note (per keystroke, joined
into one step, written back only when it differs). Its window is the editor
over a terminal on its own state, so the script's session is that terminal's:
its replies show there, and you can type into the same place. **Run, Step and
Stop** are a `script-run` input, never a document change; the terminal graph
folds them per script with `ran` (a cursor for Step, which wraps; Run from the
top) and says each line into the script's session, one after another, a frame
apart (`LINE_MS`) so each line sees what the one before did (a window opened,
its surface published), or after its `wait <seconds>` (`waitOf`, at most a
minute; typed anywhere else, `wait` only replies). A run starts with `cd ..`,
written into the log like any line, so it does the same thing however the
session was left. Runs are kept per script (`groupBy`), a new Run or Stop
replacing the one going (`switchMap`). Every line is dispatched exactly as if
typed, so a run is as many undo steps as it made changes, each named: placing
Groovebox, letting its cutoff go, setting it and closing the mixer was four
steps, taken back one ⌘Z at a time. A refused line is logged in red and the run
goes on.

**A saved script is a named state, picked from the window.** A script window
opens with a picker of every script there is, the program's states by name,
and choosing one binds the window to it, as the state chip does; its ⋯ has
**Save as** (naming the state, which keeps it once no window shows it),
**Rename** once it has a name, **New script** and **Duplicate** (a fork). A
separate library like the formulas' was weighed and dropped: a script is
already a document per state, so a library would have been a second way of
keeping the same text. A program asks for these through one input, `state`,
carrying the very gesture the chip sends (`bind-store`, `add-store`,
`rename-store`), which the workspace actions stamp with the window, so the
labels, the undo and the prune are the chip's; `Self.states$` hands a window
its program's states, the chip's own list. A state a launch made and nobody
named reads `· unsaved` in the picker: switching away from it lets the prune
take it, as it always did, and one ⌘Z brings it back.

**A tour is a script that talks and waits.** `say <sentence…>` puts a
caption on screen (`hks-caption`, chrome, above the navigator: the sentence,
Next and End) and writes the sentence into the log; `say` alone takes it away.
A `next` line marks a stop: Run plays up to the first one, and Next, or →,
plays on to the following (`ran` with `next`, which also says when nothing is
left, so a last Next ends it). End, Esc, Stop, or a Next past the end take the
caption away. A script with no `next` runs whole, as before. The caption
carries the script it belongs to and who started it as data on its own
element, the way a window's rows carry ids, so its Next and End become that
script's `next` and `stop` runs without the graph reading itself back. **It
claims → and Esc only while it shows**, listening on the window in the
capture phase and calling `preventDefault`: the canvas steps sections on
bare arrows and skips a key already claimed, and on the document it would
hear the key first. `cd` takes a state's name too when exactly one window shows
it, so a tour shipped in a blueprint can name its windows by their states
(`go Swirl`, `cd Swing`) whatever numbers they get when placed. Blueprints carry
scripts like any document (`Held.scripts`), and **LFO on a knob ships a tour**:
it plays the clock, flies to the sketch, the signal and back, explains that the
sketch's k1 follows the sine, sets the signal's depth to 0.15 (an ordinary
undo step) and ends, spotting each thing it talks about.

**A tour can point.** `spot <window>`, `spot <window>.<setting>` or
`spot <window>.<section>` dims everything else and rings the target, and the
caption hangs beside it; `spot` alone, `say` alone, End and Stop let go. A
spot is a view, not a step: it is part of the caption's fold (`CaptionView.spot`,
a selector and a part), raises its window as a set does, and reaches Lua,
Fennel and JavaScript as `spot()` like every command. Four choices hold it:

- **A part is a `data-part`.** `hks-properties` marks every row and section
  with its id, and the language resolves a part by the window's surface
  (`settingCalled`, or a section's id or title), so a spot names what `show`
  and `set` name, and a wrong name is refused with a pointer to `show`.
- **The caption measures, the fold does not.** While something is spotted,
  `hks-caption` finds it each animation frame (the window by its selector, the
  part through its shadow roots), so the ring follows a pan, a flight or a drag
  with no events of its own; a part that is hidden (another tab, a far card)
  falls back to its window until it shows again. It measures in its own box's
  pixels, not the screen's: a Storybook preview puts it inside a zoomed window.
- **Where the caption goes is pure** (`placedBeside`, `caption.ts`): below the
  target, else above, right or left, centred and kept on screen, never over the
  hole; nothing fits, and it stays at the bottom centre.
- **The scrim is one SVG path with an even-odd hole** (`scrimPath`), tinted
  from `--shadow`: a spread box-shadow would be a hand-written shadow, which
  `check:ui` refuses, and a path follows the target exactly every frame.

A spot does not fly: a tour writes `go` before it when the target may be out of
view, since only the camera knows what reading distance is.

**Copy as commands, and share links.** The selection bar's **Copy as
commands** puts on the clipboard the script that builds the selected windows
again (`scriptOf`, `src/copy-script.ts`, pure): an `open … as` per window under
its state's name (a main store under its program's title, two states of one
name told apart), a `wait 1` so the windows have mounted and published their
surfaces, a `set` for every setting each surface says, at full precision, then
a `link` for every store input and a `follow` for every window input that
leaves the main clock. It reads only surfaces and links, so whatever a window
cannot say (a painting's pixels) is not copied; a setting equal to what a new
window has is said anyway and makes no step. A script's ⋯ has **Copy share
link**, `#script=` and the text as base64url (`scriptHash`, the helpers in
`lib/base64url.ts`, which chunk their bytes: spreading a long script into one
call overflowed). Opening one is **one step, never a run**: `sharedScripts$`
(the generic hash reader in `share.ts`, which formula links use too) becomes a
`shared-script` document action that launches a script window and fills it,
settled like a launch so a replay lands it in the same place, and the script
waits for Run like any other. Groovebox, copied, linked, and run in an empty
profile, came back with every document equal to the original to a billionth
and no line refused, in 56 steps, each one undo.

**The door from outside.** In development the language reaches the live
session from a shell: `npm run say -- place groovebox`, or lines on stdin
(`scripts/hakase.mjs`, which re-quotes any word the shell unquoted). The
script POSTs to `/__hakase/say` on the dev server, loopback only like the
recordings' middleware; the `hakase-door` plugin in `vite.config.ts` sends the
line over Vite's HMR socket (`hakase:say`, typed in `src/door.ts` by
augmenting Vite's `CustomEventMap`) to **one** page, the one that last said
`hakase:here`, which a page says on load, on focus and when it becomes
visible: sent to every page, two tabs would each place the blueprint. The page
says the line like a typed one (`doorSays$`, merged into the terminal's asks
with an id), and `door$` sends the terminal's reply back as `hakase:said`; the
script prints it and exits 1 on a refusal (422), with no page open (503) or
when the page does not answer in five seconds (504). Placing Groovebox,
setting its filter's cutoff and choice, linking the cutoff and closing its
eight windows from a shell was thirteen steps in the browser's history, each
one undo. `hakase.say(text)` is the same from the console, and returns the
reply read back from the terminal's log in the same turn.

**Live coding: a line can wait for the loop.** A line that starts with `@` and
a time is a **cue**: `@0:08 pause`, `@8s …`, `@12t …` (ticks of the clock).
`cueOf`, `cueFraction` and `crossed` (`model/script.ts`, pure, tested) turn
it into a fraction of the loop and say whether a frame from one playhead to
the next passed it, half open and across the wrap, so a cue on a frame's
boundary fires once and a cue at 0 fires as play starts there. Two places
read cues, and both say the inner line exactly as if typed, so a fired cue is
an ordinary step with its own label and undo:

- **In a script, cues are armed by Run** and stay armed, firing each time the
  playhead crosses them, loop after loop, until Stop (`cued$` in the terminal
  graph, one `switchMap` per script over the clock of the script's own window,
  `clockFor$`: a script takes a `playback` input now, like a sketch). The
  plain lines run first, as before; `linesOf` leaves `@` lines out of them. A
  held or paused clock fires nothing, and a scrub is not a crossing.
- **Typed into a terminal, a cue fires once**, the next time the playhead of
  the speaker's clock (the drawer's window, the window a session stands in,
  or the main clock) reaches it: the reply is `waits for @3s: pause`, and the
  line is said when it comes (`waited$`). A window's drawer is therefore the
  instrument: `@0:00 set cutoff 0.8` in a filter's drawer lands on the
  downbeat.

**A script can react: `when` waits on the app, not the clock.** Three
examples: `when Tide > 0.8`, `when "filter 1".cutoff changes` and
`when Kick on within 30`. A target is a level's state (a signal, a gate or a
converter) or a window's setting, and a condition is `> n`, `< n`, `on`, `off`
or `changes` (`conditionOf`, `whenOf`, `fires` in `model/script.ts`, pure,
tested; the condition is read from the end of the line, since a setting's name
may have spaces). It fires on a **crossing**, never on a state: the first
reading is the baseline, and `> 0.8` fires when a reading goes from at most
0.8 to above it, so a loop of `when`s fires once a peak, not every frame of
it. `within` gives up after that many seconds (an hour at most) and goes on. A
command script's `when` line holds the next line back as a `wait` does; Lua,
Fennel and JavaScript ask it like `sync` and resume with the reading that
fired, or nil (`when!` in Fennel, where `when` is a macro). Typed into a
terminal it only replies. The graph reads the target (`whenTargetOf`, with
the session's own names first, then `when$` in the terminal graph): a level
through `boundIn`, sampled every frame of **the clock of the window that shows
it** (the script's own when none does), so `when Wave changes` fires the
moment its timeline is played, as the visitor sees it; a setting through the
windows' surfaces, so it sees what `show` shows. Nothing is kept between two
`when`s; it is a stream that completes.

`run <script>` and `stop <script>` say a script's own Run and Stop, as a
`script-run` signal from its window, so a set can be started from anywhere
the language reaches; `stop` with a clock's name still stops the clock. The
terminal reads its own signals back through the same merged `inputs$` the
core gets, a back edge `main.ts` already closes.

**A script can be written in Lua, Fennel or JavaScript.** A script has a
mode, `commands`, `lua`, `fennel`, `javascript` or `wgsl` (`SCRIPT_MODES`, an
`hks-select` at the end of its bar, saved, forked and shared with it: `#lua=`,
`#fennel=`, `#js=` and `#wgsl=` beside `#script=`; a WGSL script is not run,
see "The Shader pedal"). Five choices do not fit a 208-wide
window as a segment, so it is a select, and Step, the select and the session
are `data-detail`, so a glance is Run, Stop and the text; the text's own
`min-block-size` is lifted there, after its rule, or the later rule wins. The terminal stays the command language: a
line typed live, on a phone or in a drawer, is shorter as a command than as a
call. Lua is for what a list of lines cannot say: loops, variables and
reading what is there.

- **Lua only asks; the stream answers.** Run starts the script as a
  coroutine in a wasmoon VM (`scripting/lua.ts`, the prelude in
  `scripting/prelude.lua`), and every call into hakase **yields** one request
  (`ScriptAsk`) and resumes with its answer: `cmd(line)` is said through
  `heardOf`, the very function that handles a typed line, so it is the same
  step, label, refusal and undo, and it resumes a frame later with the reply
  (the text, or `nil` and the refusal); `print` writes to the log; `wait` and
  `sync("0:08")` resume when a timer or the script's clock says so; and
  `windows(program)` and `states(program)` resume with what is there **now**,
  after the script's own acts, so `open` returns the window it made. Nothing
  in the VM is app state: it is a resource made on Run and closed on Stop or
  a new Run (`switchMap`), like the GPU engine, and the time between two acts
  belongs to the stream, so a `while true do sync("0:00") … end` loop is a
  live-coding loop that holds nothing between bars.
- **Every command is a function**, generated from `COMMANDS` (`SCRIPT_COMMANDS`):
  `play()`, `say("…")`, `close("sketch 2")`, each argument quoted as a word
  when it needs it and `true`/`false` said as `on`/`off`. Four are written by
  hand because their words join: `set(target, setting, value)` and
  `link(state, input, source)` make `target.setting`, `open(program, { as =
name })` returns the window's name, and `next` stays Lua's own, as do the
  prelude's `print`, `wait`, `cmd`, `windows` and `states`.
- **The sandbox** is an environment of its own: the base functions, `math`,
  `string`, `table` and `utf8`, and nothing that reaches out (`io`, `os`,
  `require`, `load`, `debug`, `string.dump`) or escapes the budget
  (`coroutine`: a coroutine of the script's would run unhooked, and a `cmd`
  inside one would yield to it). A count hook stops a script that runs fifty
  million instructions without asking for anything, and memory is capped at
  64 MB. An error, a syntax error included, is one red line with its line,
  `script:6: attempt to index a nil value`, and ends the run.
- **A language is a runner, and a runner is one interface** (`ScriptRun` in
  `scripting/run.ts`: `step(answer)` promises the next ask, done or an
  error, and `close()`; a promise because QuickJS resumes asynchronously), so everything above it, the asks, the graph's answers, the
  budget and Stop, knows no language. A new language is a mode, a share key,
  a label and placeholder in the component, and a case in `scriptRun$`.
- **Every language is loaded only when a script first runs in it**, and that
  is checked in the build, not assumed: `scriptRun$` (`scripting-client.ts`,
  handed to the terminal graph by `main.ts`, so no graph module touches
  WebAssembly) dynamically imports `scripting/lua-browser.ts` (wasmoon, its
  `glue.wasm` by URL), `scripting/fennel-browser.ts` (the compiler, which
  imports the Lua chunk rather than bundling it again) or
  `scripting/javascript-browser.ts` (QuickJS, its wasm by URL through
  `newVariant`). Built, the main chunk holds no trace of any of them; Lua is
  113 kB and a 272 kB wasm, Fennel 303 kB more, JavaScript 40 kB and a 1 MB
  wasm (368 kB gzipped); in the dev server each is fetched at its first Run. A heavy language
  must stay behind such an import: a static import of a `*-browser.ts`
  module, or of wasmoon or a compiler, from anything the app loads at start
  puts it back in the main chunk silently. The runners take the factory and
  the compiler as parameters, so `lua.test.ts` and `fennel.test.ts` run the
  real VM and compiler in Node.
- **Fennel compiles to Lua and runs on the same VM and prelude.**
  `startFennel` compiles in a throwaway engine with `correlate`, so an error
  names the script's own line, and hands the Lua to `startLua`. `set` is a
  special form in Fennel, so there it is `set!` (`(set! :S1 :rate 3)`),
  which Fennel mangles to `__fnl_global__set_21`; the runner binds that name
  on the compiled code's **first line**, since a line of its own would shift
  every error's line by one. Fennel is not on npm (the package called
  `fennel` there is something else), so `scripting/fennel.lua` is the
  official 1.6.1 release, vendored as it was downloaded (MIT, SHA-256
  `c3d45602…bc38ec2`).

Checked in the browser: a loop of eight `open`s and `set`s made S1 to S8 as
sixteen labelled steps (a signal's rate takes 1, 2, 3, 4, 6, 8 or 16, so 5 and
7 were refused in red and the loop went on), `windows("signal")` listed them
after, a runtime error showed its line, and a `sync` loop printed once a bar
until Stop. A Fennel loop over `windows :signal` set each S signal's shape
with `set!`, and its error named its own line 5.

**JavaScript runs in QuickJS, not in the page.** `startJavaScript`
(`scripting/javascript.ts`, the prelude in `scripting/prelude.js`) gives a
QuickJS context the same functions as the Lua prelude, through one
**asyncified** host function, `__ask`: the script reads as plain synchronous
JavaScript (`set('S1', 'rate', 3)`, `windows('sketch').forEach(…)`) while the
VM is suspended underneath until the stream answers. It differs from Lua in
two places: `cmd` and the commands return `{ ok, text }`, and `console.log`
is `print`. It is the language an assistant writes most reliably, and it
reads functionally with `map`, `filter` and arrow functions.

- **A run is a WebAssembly instance of its own, dropped, never disposed.**
  quickjs-emscripten 0.32 throws when a runtime holding an asyncified
  function is disposed (and aborts on one suspended mid-call, which is what
  Stop leaves), so each run makes a fresh module (about 3 ms, the wasm
  cached by the browser) and `close()` lets the whole instance go to the
  garbage collector.
- **The sandbox** is QuickJS itself: no `std` or `os` module, no `fetch`, no
  DOM; memory 64 MB, stack 1 MB, and an interrupt handler that stops a
  script after about a second of running without asking for anything
  (3,000 interrupts; it fires about every 5,000 loop turns). Errors name the
  script's own line: the run starts with `cmd('cd ..');` prefixed on the
  **first line**, never a line of its own.

Checked in the browser: `states('signal').filter(…).forEach(…)` reshaped the
S signals, `console.log` wrote to the log, and an error named its line 5.

**A script can make a level.** A Lua, Fennel or JavaScript script that
defines `level(t, inputs)` is a level source like a signal: its output jack
makes `script` (`scriptSource`), which every level input takes as the script's
level (a listed conversion, since a Shader takes the same jack as code), so a knob, a voice, a pedal or a gate's
compare can follow it, and it has four store inputs of its own, `a` to `d`
(`scriptInputs`, `Script.sources`), which take any level. A script is a linked
document now, saved, forked, pruned, relinked by blueprints and checked for
loops like every other. A commands script makes no level. Five choices hold it
together:

- **A level is sampled, never run live.** `scriptLevelIn` (levels graph) calls
  `level` at `CURVE_SAMPLES` points of the loop, the moment as `t` from 0 to 1
  and each input's value at that moment in `inputs` (0 while unlinked), and
  keeps the numbers as a `Curve`, so a follower is still a pure function of
  the playhead and a thumbnail, an export and a scrub read it exactly.
  Sampling at 256 points was tried first: `curveAt` reads between samples,
  and every step the code wrote became a ramp, which struck extra notes on a
  marimba and flipped the pitch at a scale's half-way point. At 960 the
  samples are the ones `notesOf` reads.
- **It is resampled only when the text, the mode or an input changes**,
  settled for 250 ms, so typing does not start a VM per keystroke. Each reader
  samples at its own pace, as a voice's loudness is read, so the script's
  window and the sketch it drives may each run it once.
- **Nothing is done while a level is sampled.** The runner starts as for Run
  but hands the script a sampling (`Sampling`, the core's `ScriptLevels`
  port), and `sampledBy` answers every ask neutrally: a command is refused
  ("nothing is done while a level is sampled"), `windows` and `states` are
  empty. A script may run its commands on Run and still be a level; the two
  never meet.
- **It is the same every time.** `math.random` (Lua, `math.randomseed(1)`) and
  `Math.random` (JavaScript, `__seed`) are seeded before the chunk runs, so a
  level drawn with noise is drawn the same on every reload. A boolean reads as
  1 or 0; anything else not a number ends the sampling with `level(0.25) gave
no number`. Top-level `const level` is not on JavaScript's global object, so
  the sampler hands `level` over by name, `typeof level === 'function'`; a
  Fennel script writes `(fn _G.level [t inputs] …)`.
- **The core only names the port.** `scriptLevels$` in
  `scripting-client.ts` is the browser's, loading each language lazily as Run
  does; `coreOf` takes it as a parameter and, without one, every script level
  reads as an error, so the core still loads no WebAssembly.

The window shows the level under the text (`levelView`, pure, in
`components/script/level.ts`): the curve over the loop on a scale that always
holds 0 and 1, the playhead, the value now, or the script's error in its
place; a script that defines no `level` shows nothing. **Code a rhythm**
(Learn) is the worked example: a Lua rhythm, three hits in eight sixteenths
whose strength follows a slow sine on `a`, is a marimba's volume and a
vortex's strength, and a JavaScript tune that moves only on a hit is its
pitch. `recipes.test.ts` runs both scripts in the real VMs and checks the
notes the marimba strikes.

**The remote is the door, opened to a phone on purpose.** `remote on` in a
terminal allows it for this page's session and replies with the address to
open, `http://<lan address>:5173/__hakase/remote?key=…`; `remote off`, or a
reload, withdraws it. The page reports what it allows (`hakase:remote`:
allowed, and the pads, play, pause, stop and `run` for each script) from
`remote$` through `remoteDoor$`, and the dev server keeps one key per page,
a fresh `randomUUID` each time that page withdraws it, sent back as
`hakase:lan` with the addresses (`lan$`, which reaches the language as
`World.lan`, so `remote on` can name the address in its reply and refuses on
a build with no dev server). `/__hakase/say` takes a line from loopback as
before, and from anywhere else only with an allowed key
(`x-hakase-key`, compared in constant time), and a remote's line goes to the
page that allowed it, not the one last focused. `scripts/remote.html` is the
phone page: the pads from `/__hakase/pads`, a command line and the replies.
Checked from the LAN address: no key and a wrong key are refused, a run
from the pads played a tour, cue lines fired in order loop after loop and
stopped with the script, and after `remote off` every line was refused.

`undo` and `redo` say what they took back, read from the history's labels and
cursor in the `World` (`undid: Placed blueprint Groovebox`), and say so when
there is nothing to take. **The palette speaks the language** through one
keyword command, `>`: `> fit` is the row "Say in the terminal: fit", and
picking it opens the drop-down and says the line there, so the reply is seen.

## Animation and export

A sketch's controls have two tabs, **Parameters** and **Scene**, and the tab is
a setting like any other (`SketchSettings.tab`), saved with the window. Each tab
holds only what is its own:

- **Parameters** is the formula's own numbers and nothing else: one row per knob
  the compiled formula reads, under the name its comment line `// k1: feed rate`
  gives it (`knobLabelsOf`, read like `STEPS` and `WRAPS`), with its motion beside it (a range
  property's `aside`), and an empty state when the formula reads none. Its
  reset is the section's action, alone in its head.
- **Scene** is configuration, in four groups by what they change: **Sampling**
  (lattice, density, focus: where the formula is evaluated), **Space** (how its
  output is read), **Drawing** (mode, dot size, depth, trails, axes) and
  **Camera** (lens, fit, the view). Both panes are `hks-properties` inside the
  controls' shadow (`parameterSections`, `sceneSections`, `controlChangeOf` in
  `sketch-sections.ts`), so the component's own API did not change; a group's
  reset is its section's action, and a driven range's pill reads
  `follows · 3.6`.

**Output is the one exporter.** A sketch had a third tab, Animation, with its
own frame strip and export: the Output's job twice. Its ⋯ now has **Open in
Output** (`open-output`, one documents action and one undo step, like
`as-shader`): an Output launched beside the window, reading its picture on its
clock (`openOutput` in `documents.ts`, which any picture window could send).
A saved `animation` tab reads as Parameters (`isTab`) and a saved `stripLevel`
and `export` are dropped; the strip's zoom and the export settings are the
Output's own (`OutputSettings`). Nothing but Output imports the strip or the
export panel. The Output frames a sketch as any chain, at the app's aspect and
`REFERENCE_SIDE`, not by the sketch window's shape.

**Any picture window can go headless.** The sketch, Scene, every picture pedal,
Particles, Flock, Slime mould, Life and the tracker carry **Hide picture** in
their ⋯ (`pictureMenus`, `shared/present.ts`): a view-only setting
(`headless` on `SketchSettings`, and `PictureSettings`, `{ kind: 'picture',
headless }`, for the windows that had none; `headlessOf`, `withHeadless`)
that hides the stage and leaves the controls, so a patch can run as modules
into one or more big Outputs. The window stops cooking its own view while
hidden (`unlessHeadless` in `programs/headless.ts`), and every chain that reads
it still draws it, since a picture is a recipe of its store. Gestures stay on
a picture's own stage: an Output cannot know which stage of a chain a drag
means, so a headless sketch is orbited by showing it again.

**A stage was built and dropped.** An Output became the place a piece is played
from: play and Listen beside the picture, controls of other windows **pinned**
under it (dragged there by their name, a remote `set`), every picture starter
re-laid around one, and **macros**, a Shape with nothing plugged in read as a
hand-set knob, linked out through windowless Shapes. It worked, and it read
badly: a pin was a second kind of connection beside the wire, drawn nowhere, so
the stage needed explaining, and the macro's real wires ran through states with
no window, so state mode showed Chaos connected to nothing. hakase's one rule
is that things connect by wires you can see; a way to play a piece from one
place has to keep it, so any second try starts from visible windows and
ordinary wires, not a reference that only looks like a control.

**Every control belongs to exactly one group, and a group resets as a whole.**
`GROUPS` is the closed list, `resetGroup(panel, group)` the pure reset, and a
reset arrives as an ordinary `ControlChange` (`{ field: 'reset', group }`), so
the fold applies it like any other edit. Resetting the camera also resets the
orbit, in `withControl`, since the view is part of the camera. Each reset is
disabled while it would change nothing: `groupChanged` compares the reset
panel with `samePanel`, and `controlsView` hands the five answers to the view.
A new control is a field in one group's reset, or it never resets.

The **Formula and theme sit above both**, in the header row
beside the tab switch, as an inline section of a third `hks-properties`
(`headSections`: rows side by side, each wrapping on its own, the formula a
select once its choices outgrow the row), because they decide what the sketch shows and so what the
animation exports; inside Parameters they read as drawing settings. An Output
holds the animation: `hks-frame-strip`, a Photoshop-style frame strip, and
`hks-export-panel`, the export settings with **Export** and **Save frame**,
slotted into its image view by `output.program.ts`.

**One cell is one exported frame.** The strip's frame count is
`frameCount(duration, export fps)`, so changing the export's frame rate changes
the strip. Zoom is a continuous **level**, `OutputSettings.stripLevel`: log2 of
frames per tile at the base tile width, so 0 is one frame per tile. A tile stands
for `2^ceil(level)` frames, and between whole levels it **widens** rather than
splitting, so a pinch is smooth and every tile still holds a whole picture,
rendered at the tile's own shape rather than stretched. − and + step a whole
level, **fit** picks the level that shows the whole loop. All of it is pure maths
in `animation.ts` (`stripGeometry`, `zoomedStrip`, `tilesIn`, `frameAtX`,
`followed`). Clicking or dragging the strip emits an ordinary `scrub`, so the
shared playhead and every other sketch follow, and while playing the strip pages
along with the playhead (only while playing: a paused strip belongs to whoever
scrolls it).

**A pinch zooms the strip, not the workspace.** A trackpad pinch arrives as
ctrl+wheel, which the canvas also reads as its own zoom. The strip claims it with
`preventDefault`, and the canvas skips any wheel that is already
`defaultPrevented` — the same contract as a todo grip's arrow keys. A pinch is
anchored: `zoomedStrip` returns the new level **and** the scroll that keeps the
frame under the fingers in place. That scroll is applied `observeOn(asapScheduler)`,
after the synchronous settings fold has laid out the new level; applied at once,
the track still has its old width and the browser clamps the scroll.

The strip takes one `layout$` — geometry and the visible tile range together —
not a geometry stream beside a range derived from it, which would be two paths
into one `combineLatest` and fire twice on every pinch tick. The playhead's x is
computed from that same layout inside the strip (`markerX`). Tiles are rebuilt
only when what a tile stands for changes (frames, frames per tile); a pinch
between whole levels only moves and widens the ones in view, so their pictures
stay up until the new ones arrive.

The strip is virtualised: only the tiles in view, plus one either side, exist in
the DOM or get rendered. **They are rendered as one picture**, a `Filmstrip`:
every visible tile side by side in a single offscreen render (a viewport and a
scissor per tile, so each draw's clear stays in its own slot), handed over as one
`ImageBitmap` and shown on one `.film` canvas behind the tiles, which carry only
the numbers and the current-frame ring. A canvas per tile looked equivalent and
was not: fifteen bitmap handoffs a frame cost almost no CPU (1,066 of them took
5 ms) but each is a separate canvas for the compositor, and an orbit drag with
the strip open dropped to 30 fps even at lattice 32. One handoff a frame drops
none, even at lattice 128 in surface mode. Thinning the thumbnail lattice was
tried as well and changed nothing, so it is not there. Thumbnails re-render at
most once per animation frame (`auditTime(0, animationFrameScheduler)`), so they
move with the canvas rather than stepping behind it.

**A strip never draws on the engine's canvas.** Every bitmap a window takes
from that canvas copies the whole of it, however small the crop, so a strip
that grew it to 5632 x 512 made all eight windows of Light show copy 2.9
megapixels each per frame to show 0.4 between them, and playback fell to 47 fps
with the script idle at 1.2 ms. The tiles go into a **film** of their own
(`filmFor`, one target per engine), and `filmed` averages it down into the
canvas at the strip's final size with a box filter (`downsample.wgsl`), so the
canvas stays as small as the largest window.

The film is **never resized down**. The number of visible tiles and their width
change on every pinch tick and every time playback pages the strip, and
reallocating something that size (up to the GPU's limit at 8x supersampling)
took up to 100 ms — a pinch ran at 32 fps. `filmFor` only grows it, by half at
least and capped at the viewport and texture limits, and a strip reserves its
**whole width before its first tile**: growing clears it, and growing tile by
tile left only the last one, a black strip that went unnoticed for the Output's.
The canvas grows exactly (`grown`), because an export writes the whole canvas
out. A slot is a whole number of the tile's pixels times the supersampling, so
the average covers each block exactly.
Its host has `contain: inline-size`, which is load-bearing: without it the
thousands-of-pixels track sets the controls' intrinsic width, and the strip
pushes past the window instead of scrolling inside it.

**A strip and an export draw a recipe.** Both draw the picture through the
engine (`filmstrip$`, `imageExport$`), the strip in the shared engine and an
export in an engine of its own while it runs. That is what decouples export from the screen: resolution is
the export's own (480 to 2160 px on the long side, at the app's aspect,
rounded even because VP8 and VP9 reject odd sizes), the canvas zoom no longer
matters, the sketch keeps playing while you export, and no capture clock
overrides the playhead.

**A sketch is framed by its window, a chain by the reference side.** A moment's
`frame` is the sketch-unit size the picture stands for: the window's for the
sketch's own live view; `null` for a pedal, an Output, a strip and an export,
which frame every sketch at `REFERENCE_SIDE`, so an export at 2160 px scales
the dots up with the picture.

**A thumbnail is the frame scaled down, never reframed.** It renders with the
sketch's own parameters, size included, fitted into its tile and centred
(`fitted`), with the backdrop around it, so a tile widened between zoom levels or
a sketch too wide for the clamped tile width shows the same crop the sketch
does. Two earlier shortcuts made thumbnails disagree with the sketch, and both
are traps:

- **Do not floor the dot size.** Scaled exactly, a 54-pixel tile turns 5-pixel
  dots into specks, and a floor of half their on-screen size looked like the fix,
  but it made every dense lattice a solid blob the sketch never shows.
- **Do not raster at tile size.** A dot under a couple of pixels loses most of
  its coverage and the miniature reads pale. Tiles render supersampled —
  `supersampleFor`, up to 8x, lowered to fit the device's texture limit
  (`textureLimit`) because a wide
  strip at 8x would not fit one target — and `filmed` averages them down, a true
  area average; CSS scaling of a canvas is bilinear and skips most of the
  pixels. 4x still read pale on dense spikes; 8x matched a
  high-quality downscale of the sketch itself.

The fragment shader's two size rules — the anti-aliasing band and `SMALL_DOT`,
below which a dot keeps its soft edge — are in the **live sketch's** pixels:
`frame.view.z`, the moment's `dotScale`, is target pixels per on-screen pixel, 1
for the sketch and `(picture px / sketch CSS px) / devicePixelRatio` for a
thumbnail. Measured in the
thumbnail's own pixels, the same dot would be "small" there and crisp in the
sketch, and dense areas came out half as dark. Exports keep 1: they are their
own picture, not a view of the screen. Thumbnails draw with trails off
(`stillOf` on the recipe), since each tile stands alone; an export with trails plays the loop once unrecorded
first, so the first kept frame carries the trail of the last.

**The encoder paces the export; there is no timer.** `imageExport$` `concatMap`s over
the frame list: it draws a frame, then hands the canvas to the writer and waits
for it before the next. For WebM the writer is WebCodecs' `VideoEncoder`, given
each frame's exact timestamp and a key frame every two seconds, and `drained`
waits on its `dequeue` event while more than two frames are queued, so a long
export never holds every frame in memory. For PNG frames it is
`convertToBlob`. A throttled tab therefore only exports slower, never wrong.
`exhaustMap` ignores a second Export while one runs, and Export is disabled in
place rather than swapped for Cancel, or a double-click would start and stop
one. The engine and writer stay open until unsubscribed, which is why `imageExport$`
ends at the file with `takeWhile(…, true)`.

**The zip never stalls at the end.** Its CRC-32 is a plain table loop (a
callback per byte through `reduce` took most of a second over a 240-frame
export), computed by `zipEntry` as each PNG arrives rather than all at once in
`finish`, and `zip` returns the parts for a `Blob` instead of joining 80 MB into
one array first. The PNG export used to end in a 0.6–1.2 s freeze; it now has no
frame over 50 ms. What remains is `convertToBlob`'s read-back of each frame from
the GPU, which costs a frame now and then while exporting and is the first thing
a worker would take, if it ever matters.

**No libraries: the containers are ours.** The user asked for export without
external dependencies, so `export/webm.ts` writes the WebM (EBML header, Info,
Tracks, Cues, one Cluster per key frame of SimpleBlocks) and `export/zip.ts`
writes a stored zip with its own CRC-32. Both are pure functions, bytes in and
bytes out. Two traps: Cues sit **before** the clusters with fixed 8-byte
positions, so their own size cannot shift the offsets they hold; and a block's
timecode is a signed 16-bit offset from its cluster, which is why a cluster
starts at every key frame. MP4 is not offered: its muxer is too large to
hand-write sensibly. Mediabunny did this briefly and was removed for that reason.

## The core, with no client

**Hakase is a core any client could drive; the browser is one client.** The
core is `coreOf` in `src/core.ts`: the documents fold and its projections, the
clocks, focus timers and plans, every level and picture recipe, and saving.
It is built from four streams and the platform's ports, and nothing in it
reaches for a browser:

- **`inputs$`**, what each process said, in the `AppInput` language any client
  speaks. The core turns them into document actions itself (`documentActionsOf`
  in `input-actions.ts`, pure, one case per input), so a terminal that says
  `{ kind: 'ticket', command: { kind: 'add', … } }` changes the tickets exactly
  as a window does.
- **`documentActions$` and `workspaceActions$`**, what the client asks beyond its
  processes' inputs: a palette capture, a placed blueprint, a window dragged.
- **`pictureFrames$`**, the engine's picture reader, passed in so the core never
  touches the GPU; without one it is `() => of(null)`.
- **`ports`** (`src/ports.ts`): `frames$`, a timestamp per frame, subscribed only
  while a clock plays; `wall$`, epoch milliseconds at least once a second;
  `storage`, read and write by key; and `now`, a clock for the diagnostics.
  `browserPorts()` in `browser-ports.ts` is the browser's: `animationFrames`,
  `wallClock$`, `localStorage` and `performance.now`.

**What a program is splits the same way.** `declarations.ts` holds what every
client knows of one: id, title, category, icon and inputs, in toolbar order,
with `pedalDeclaration`, `gateDeclaration` and `converterDeclaration` for the
tables. A program file spreads its declaration and adds the browser's part, its
size, minimum and `launch`. `inputsFor`, the task list and the
`Process` type read the declarations, never `programs.ts`, which is the
browser's table and imports every component's program.

**`core.test.ts` is the proof, and the rule**: it drives `coreOf` in Node with
scripted inputs and fake ports, adds a ticket, sets a signal, plays a clock on
scripted frames, saves to a `Map`, and restores it in a second core. A core
module that imports the DOM, or runs browser code as it loads, fails it. That
is also why `viewport$` in `lib/rx.ts` is deferred: built at load it reached for
`window`, and every module that imported `lib/rx.ts` failed in Node.

**Lint keeps it so** (`npm run check:layers`, part of `npm run lint`). The core is
`tsconfig.core.json`'s entry points (`core.ts`, `declarations.ts`,
`input-actions.ts`, `protocol.ts`, `ports.ts`) plus every file in `model/` and
`layout/`, tests included, and everything they import. Two checks hold it:

- **`scripts/check-layers.mjs` walks its imports**, type imports too, with
  TypeScript's own parser, and fails on anything of the browser's
  (`components/`, `programs/`, `engine/`, `storybook/`, `program.ts`,
  `programs.ts`, `process.ts`, `main.ts`, `browser-ports.ts`, and `lib/`'s
  `dom`, `rx` and `storage`), on lit, a stylesheet, a Node-only module, or
  rxjs's `animationFrames`, which is the `frames$` port's job. Each finding
  prints the chain of imports that reached it.
- **`tsconfig.core.json` compiles the same files with no DOM lib**, only ES and
  the types every runtime shares (Node's and `vite/client`'s `?raw`), so a
  `window`, `HTMLElement` or `devicePixelRatio` anywhere in the core fails. The
  walk runs first: a pure sibling of a component has no DOM to trip the
  compiler, and an import of a component reads better as its chain than as the
  component's own errors.

Both were proven by planting each kind of violation. Making them pass found
one real leak: `protocol.ts` took the scrub `Phase` from `shared/drag.ts`, the
pointer adapter, which pulled `lib/dom.ts` and `lib/rx.ts` into the core;
`Phase` lives in `shared/phase.ts` now. `URL`, `TextEncoder` and `btoa` are
allowed, being in every runtime.

**`core.test.ts` also makes and names a store with no window**, through the
`stores` document action, and a second core restores it.

## The model and the layout

**The core imports no view.** Every module the core reaches, type imports
included, lives outside `components/`, and the core reaches neither
`program.ts` nor `process.ts`. Three homes hold what it needs:

- **`src/model/`** holds the documents: each one's type, commands, reducer,
  parser and the pure readings the levels take from it (`agenda`, `bookmarks`,
  `clocks`, `drums`, `focus`, `habits`, `note`, `paint`, `pen`, `voice` and
  `instruments`), the sketch's (`model/sketch/`: params, space, theme, the theme
  registry, links, the controls' fold, the export settings and the formula
  registry with its WGSL), `plot.ts` for the plot's one setting and `reading.ts`
  for what a progress bar reads. A function a view calls stays here when any
  client would want it (an orbit, a frame count, a played note).
- **`src/layout/`** holds the canvas workspace's pure maths: frames and window
  gestures, seams, sections, the toolbar's placement and the zoom commands. It is
  a client's, but the windows' document is folded by the core, so their undo,
  saving and blueprints work for any client; the stores they bind are a document
  apart (see "Stores").
- **`src/protocol.ts`** is the language any client speaks: program and process
  ids, categories, `AppInput`, `AppSignal` and `Written`. `program.ts` keeps the
  browser's contract with its windows (`AppState`, `Program`, `ProcessView`,
  `Self`, `Slot`, `Task` and the editors' echo folds), and `process.ts` adds the
  signals only a window sends.

**Both point down.** `model/` and `layout/` import only `lib/`, `shared/` and
each other, so components import them freely; a model never imports a
component, and neither does its test. What only a screen needs went back beside
its component when it came along with a file: the theme preview's CSS
(`theme-editor/gradient.ts`), bookmark drop targets (`bookmarks/drop.ts`),
agenda lanes (`agenda/lanes.ts`) and a drum stroke's skipped cells
(`drums/stroke.ts`), each with its test. A mixed file gave up only what the
core reads: `animation.ts` its export settings to `model/sketch/export.ts`,
keeping the frame strip's maths; the progress bar its `Reading`; the navigator
its zoom commands; `PictureFrames` moved to `ports.ts`, so the core names no
engine type.

## Layering

One rule, and the folders no longer carry it: **a view never derives, a model
never touches the DOM.** The tree is grouped by component, so the layer a file
belongs to is read from its name instead of its path:

- **`*.component.ts`** — the only files that touch the DOM. Each owns a piece of
  it and exposes `connect$(...inputs) => Observable<void>`: streams in, applied
  views out. It may also expose raw sources (`Slider.changes$`), but the
  derivation behind them belongs to a pure sibling. Every component has the same
  shape — sliders, sketch, fps counter, window.
- **every other file in a component folder** — pure functions and stream
  derivations. No DOM, no rendering, no GPU: `frame.ts`, `slider.ts`,
  `slider.ts`, and the WGSL source of each formula (shader text is data).
  Testable by calling them. `gpu/` is the one exception and says so in its name.
- **`*.program.ts`** — a `Program`. It lives in `src/programs/` rather than in the
  component folder, so the component never learns that it is in a window, and
  `main.ts` never names a component's inputs. This is also where a program
  derives what it displays: `AppState` carries app state only — the playhead,
  transport and the two formula selectors — and never a stream shaped for one
  window. Before adding a field, check whether one program could derive it
  instead; `panel$` and a global `source$` both used to live there and both were
  really one window's business.
- **`AppState` vs a state type.** `Workspace`, `SketchParams` and the like are
  values; `AppState` is the record of _streams_ that carry them, which is why
  every member keeps its `$` and why it is not called `State`. It lives in
  `program.ts` beside `Program`, since `Program`'s `run$` takes an `AppState`;
  `ProgramId` is the protocol's, which neither of them imports back.
- **`src/main.ts`** — the browser client and nothing else: it mounts the
  chrome, builds the core with `browserPorts()`, calls the web `*.graph.ts`
  modules in dependency order, closes the cycle, and subscribes once. It reads
  as the app's dataflow diagram, and it should stay about a screen long.
- **`src/graph/*.graph.ts`** — the sub-graphs `main.ts` composes, each a
  function from the streams it reads to a record of the streams it makes:
  `chrome` (mounting the fixed chrome, and `connectChrome$`, its one edge),
  `intents` (what the chrome's controls ask for), `history` and `projections`
  (the documents fold and its per-document streams), `timekeeping` (playback
  clocks, focus timers and plans), `selection` (selection, clipboard,
  placement), `navigation` (jumps and camera flights), `state-mode`, `levels`
  (every level and picture a store makes, resolved through its links: waves,
  pens, voices, kits, the circuit table, the converters and the picture
  recipes, kept in one module because they read each other recursively; the
  engine's `pictureFrames$` comes in as a parameter, so no graph module
  touches the GPU), `previews` (the sparklines of the tab list that is open, which
  reads the levels and so comes after them), `app-state` (`scopedOf`, the `AppState` each
  window gets, which takes the levels as a parameter), `windows` (one `liveProcess$`
  per process), the two action streams, and `persistence`. A module's parameter
  type is a `Pick` of the records it reads (`Pick<Projections, 'workspace$'>`),
  so its imports say what it depends on and `main.ts` can pass whole records by
  spreading them. Its return type is inferred, and `X = ReturnType<typeof xOf>`
  names it. No `tap` and no GPU in any of them; the DOM appears only in
  `mountChrome`. When this file says something is "folded in `main.ts`", it
  means one of these modules.

`src/lib/` sits underneath everything: `dom`, `math`, `rx`, `color`, `storage`.

The program layer sits at the `src/` root, above the components it composes:
`program.ts` (identity and contracts), `workspace.ts` (processes, camera and
toolbar, and their reducer), `settings.ts` (what each window remembers),
`state-store.ts` (the one snapshot), `process.ts` (`liveProcess$`),
`appearance.ts`, `appearances.ts`, `image.ts` and `pedals.ts` (the cable
recipe and the pedal table), `engine/` (the one GPU effect that cooks recipes),
`main.ts` and the `graph/` it composes.

## The prime directive

**All orchestration is declarative dataflow.** State lives in streams, not in
variables. Concretely, everywhere in `src/`:

- **No mutable `let` for application state.** If something has to be remembered
  between events, that is a stream with `scan`, `distinctUntilChanged`,
  `combineLatest`, or `withLatestFrom` — not a captured variable.
- **No `Subject` / `BehaviorSubject` as an event bus.** Adapt external event
  sources with `fromEvent` / `fromEventPattern` / `new Observable`, with real
  teardown. A Subject is Rx's imperative escape hatch; reaching for one is a
  signal the dataflow has not been modelled yet.
- **One `.subscribe()`, at the edge.** Everything above it is a description of
  what should happen, not a sequence of things happening. Multiple subscribers
  to one source is fine; multiple entry points into the app is not.
- **Side effects go in `tap`, at the end of a pipe**, and only ever _apply_ a
  value that a pure function already computed. Deriving a value inside a `tap`
  is the smell.
- **Pure functions carry the logic.** `linearValue(offsetX, width)`,
  `ringOffset(ring, value)`, `parseHexColor(hex)` — data in,
  data out, independently testable. The stream decides _when_; the function
  decides _what_.

### Where this does not apply

The lattice loop now lives in a compute shader (`evaluate`), not in TypeScript, so the old
carve-out for it is gone. If a tight numeric loop ever comes back, local `let`
counters inside a pure function are fine — the rule is about orchestration, not
about banning loops.

### The feedback cycle, and how it is closed

Sliders emit → the playhead consumes → the sliders display the playhead. This
was long the open problem here, and it is closed by the rule every control now
follows: **a component emits what the user did, a fold owns the value, and
`connect$` writes it back.** Nothing keeps a copy of the value outside the fold,
so there is no second owner to fall out of step, and the loop runs through the
app's one cycle (signals out, state in) rather than a local one. A slider must
never reach for the current value itself.

**Ownership during a gesture belongs in the fold too.** A slider used to emit
only positions, on pointer moves, so a thumb held still during playback lost the
playhead to the clock and it ran on from under the pointer. A control now
reports the gesture, not just a value: `pointerGesture$` in `shared/drag.ts`
yields `grab`, `move` and `release`, the latter from the end event the gesture
already watched for, and a `Scrub` carries its phase all the way to
`reduceTransport`. Whoever holds the playhead is state, so it is a field of the
fold (`held`), not a flag in a component. The general lesson: if a value can be
held, the hold is part of the value's state.

## Type safety

**No type assertions in `src/`.** No `as`, no `!`, no `any`, and no explicit type
argument that the compiler cannot check — `fromEvent<PointerEvent>(el, 'x')` is a
cast wearing a costume. The count is currently zero; keep it there.

**`as const` is the exception, and it is encouraged.** It is not a cast: it asks
the compiler for the narrowest type of a literal rather than overriding what it
inferred, so nothing unchecked gets through. Use it for every closed list, and
derive the union from the list rather than writing both:

```ts
export const EDGES = ['top', 'bottom', 'left', 'right'] as const;
export type Edge = (typeof EDGES)[number];
```

`PROGRAM_IDS`, `TOKENS`, `DRAW_MODES`, `EDGES`, `ZOOM_COMMANDS` and
`RESIZE_EDGES` all have this shape, so a value is added in one place and the
type, the guard (`isEdge` and friends) and every exhaustive `switch` follow.

When a value needs narrowing, narrow it at runtime (`instanceof`) rather than
asserting it. When an external source needs adapting, reach for
`new Observable<T>(subscriber => ...)`: the callback body type-checks against `T`,
so the emitted type is verified rather than declared. The adapters in `lib/rx.ts`
— `fromElementEvent$`, `fromDocumentEvent$`, `observeResize$` — all work this way.

**Shape over declaration.** Let a type be read off the value rather than
declared beside it: as few return types and annotations as possible, and
`satisfies T` where a value should be checked against a type. An annotation
replaces what was inferred with something wider, and whatever depended on the
narrow type loses it silently. Every program is `… satisfies Program`, never
`const x: Program = …`: `Process` is derived from the program record, and an
annotated program's inputs widen to `ProgramInputs`, so its `follows` types as
`{}` and nothing errors where the annotation was added. Declare a type where
there is no value to infer from — parameters, unions, what untrusted input is
narrowed into — or where widening is the point, as `inputsFor` is: the
workspace looks programs up at runtime.

**No phantom type parameters.** A `<T>` that appears only in a function's return
type — or in the parameters of a function it returns — has nothing to be inferred
from at the call site. TypeScript falls back to `unknown` on a good day and `any`
on a bad one, and `no-unsafe-call` starts firing. The fps counter took `<T>` this
way and its `connect$` now simply takes `Observable<unknown>`, because counting
emissions does not care about their type.

**Equality is exact.** No generic structural comparison — it is untyped, it walks
string keys, and it silently keeps comparing after someone adds a field. Prefer
deduplicating on the value you actually apply: both sliders `map` to the finished
CSS string and then use a bare `distinctUntilChanged()`, so `===` on a string
matches precisely when the DOM write would be identical. Where a record genuinely
must be compared, write a named comparator next to it that names every field, as
`samePanel`, `sameOrbit`, `sameWiring` and `sameGraph` do.

## Conventions

- **`$` marks everything in the stream domain.** Streams, parameters and
  interface members holding one, functions returning one, and operator functions
  meant for `.pipe()`: `playhead$`, `geometry$`, `scrubs$`, `changes$`,
  `createClocks$`, `observeResize$`, `pointerDrag$`, `Slider.connect$`.
- **Nothing outside that domain gets it.** `createSketch` and `panelParams` return
  plain values; `clamp`, `wrap01`, `linearValue` and `parseHexColor` are pure
  helpers.
- **No thin wrappers over RxJS.** If a helper only renames an operator or fixes
  its arguments — `toVoid$ = map(() => undefined)`, `shareLatest$ = () =>
shareReplay({...})` — write the operator at the call site instead. It costs a
  line, and it keeps `lib/rx.ts` to things that genuinely add something: adapters
  over non-Rx sources (`fromElementEvent$`, `observeResize$`), streams with real
  behaviour (`devicePixelRatio$`, `wallClock$`).
- **No barrel files.** No `index.ts` re-exporting a folder; name a module for
  what it contains (`formulas/registry.ts`). Two ESLint rules enforce it — one
  errors on any `index.*` module, the other on any import ending in `index`. This
  is not expressible in `tsconfig.json`; TypeScript has no such option.
- **Do not shadow an RxJS export.** `shareLatest$` is deliberately not named
  `multicast` — RxJS exports an operator by that name, and a reader who knows it
  would misread ours.
- **One owner per value.** The sketch's size belongs to the window grip and the
  panel has no binding for it, so nothing can republish a stale copy. When two
  controls edited it, every unrelated knob snapped the sketch back to the panel's
  number, and the fix was a whole extra field remembering what the panel last
  said. Removing the second owner deleted that field and the bug together.
- **Never let a stream reach a `combineLatest` by two paths.** If A feeds B and
  the pipe combines A and B, every A emission fires twice — once with the stale
  B — and the work downstream doubles silently. Fold the sources into one chain,
  or one `scan` over a union of actions, instead. Four of these have been found
  and removed: `params$` -> `geometry$`, `controls.sketch$` -> `size$`, and
  `formula` sitting in `SketchParams` while also selecting the shader — which put
  `controls.sketch$` on both inputs of the sketch's `combineLatest`. The last one
  is why `SketchParams` carries no `formula`: the program is already compiled by
  the time those values are applied, so naming it there was both dead and a
  double-draw. `controls.formula$` is a separate output for the same reason.
  The fourth was the voice and drums reading `playhead$` and `playing$` side by
  side: Stop moves both in one fold step, the combine saw "at 0, still playing"
  first, and the scheduler struck the loop's first notes on Stop. A window now
  gets its whole clock as `clock$`, and a program that needs more than one of
  its fields reads that.
- **Side effects on an event go in a `tap`, after the operator that decides.**
  A control that claims an event (`preventDefault`, a blur) decides in a
  `map`/`mergeMap` that returns the event beside its value, claims it in a
  `tap`, and maps the value out; deciding and claiming in one callback hid an
  effect in what reads as a pure step. A scheduler's fold likewise gets the
  audio time stamped onto its input by a `map` before the `scan`, never read
  inside the reducer.
- Prefer a bug that _cannot be expressed_ over a bug that is patched. When a
  stale-value bug shows up, the fix is usually to make the stale thing an input
  to a `combineLatest`, not to cache it and invalidate by hand.
- **Comments must guard a trap, or not exist.** The bar is narrow and it is the
  only bar: _without this line, would someone make a change that looks correct
  and silently breaks something?_ If not, delete it. Not "it explains the
  design", not "it is helpful context", not "it took a while to work out" —
  those belong in this file, where they are read once, rather than beside code
  where they are read forever.

    Assume the reader can read. Names, types and structure already say what the
    code does; a comment that restates them is noise, and a pipeline that needs
    prose to be followed should be restructured instead. Whole-file and
    every-export doc blocks are the usual way this creeps back in — do not write
    them.

    A comment that earns its place is **one line**, sits on the exact statement it
    guards, and names the wrong change it is preventing: `// Not api.dispose() —
that tears the row out of the panel.` If it needs a paragraph, the paragraph
    goes here and the code gets a sentence.

    Four hundred and seventy-four of them survive in `src/` today, every one a single line. Treat that
    as the ceiling, not the target: adding one means arguing it past the bar, and
    finding two that describe rather than warn means deleting them.

## The timeline transport

The timeline window is a progress bar with play/pause and stop, and it is the
worked example of the Program layer: `timeline.program.ts` composes
`hks-linear-slider` with `hks-transport` through the slider's `controls` slot,
the way `sketch.program.ts` slots the fps counter. Neither component knows about
the other.

The button emits **`toggle`**, not `play` or `pause`. A component that had to
choose between the two would need to know whether it is playing, which is state,
which components do not hold — so the fold owns the flip and `connect$(playing$)`
only swaps the glyph.

**Looping is on by default, and turning it off closes a cycle on purpose.** The
loop button emits **`loop`**, a third `TransportCommand` that the fold flips just
like `toggle`. With looping off, reaching the end must pause, and pausing is a
fact about position. So play state and position can no longer be two folds where
one never reads the other. They are one `Transport = { at, playing, looping }`,
folded by `reduceTransport` over three kinds of action:

- `command` — `toggle`, `stop`, `loop`. Playing again from the end restarts at 0.
- `scrub` — a gesture from a timeline, the playhead dial or a frame strip. A
  `grab` or `move` seeks and sets `held`; a `release` only clears it, since where
  the pointer was let go is not a new position.
- `advance` — `ms` since the previous frame. It wraps while looping and clamps
  to 1 and pauses otherwise.

The frames are gated by that same fold, so `createClocks$` reads itself through a
`defer`, the same ordering trick as the workspace cycle: one `animationFrames()`
loop runs while **any** clock is `playing && !held`, and each frame advances every
such clock by its own duration. Pausing
at the end therefore also stops the `rAF` loop, and so does a hold: held is not
paused, so `playing` stays true and playback resumes from wherever the pointer
let go, wherever that pointer was (any of the controls above, since they all
feed the one fold). `playhead$`, `playing$`, `looping$` and `duration$` in a
window's `AppState` are projections of the clock that window runs on. The fold
is `refCount: false`, so closing the last timeline does not rewind any clock.

Deltas rather than `elapsed` are load-bearing: `animationFrames()` restarts its
clock on every subscription, so resuming with `elapsed` would jump the playhead
back to the offset it started from. That is what `pairwise()` is doing there.

`duration: 0` no longer means paused — the button does that now — so
`defaultDuration` seeds at 8 seconds and `parseDuration` rejects anything not above 0. The reducer still guards against 0,
which now means only "a loop of no length cannot advance".

**Tempo: a tick is a beat.** A clock has no tempo of its own; its bpm is
`ticks × 60 / loop` (`bpmOf`), shown beside the loop length and settable
there or as `set "timeline 1".bpm 126`, which sets the loop
(`secondsAtBpm`). The defaults, 16 ticks over 8 s, read 120 bpm and four
bars, and a pattern gate or a pump on such a clock steps on its beats. A
bar count or a tempo field stored beside the loop was weighed and dropped:
either could disagree with the loop it describes.

## The day as a clock

**A clock can run on the time of day.** The timeline's sun turns its clock
into a **day clock** (`Clock.day`): its loop is today, `at` is how far through
the local day the wall clock stands (`dayFractionOf`), and `secondsOf` reads
its loop as 86,400 seconds. It cannot be played, stopped or scrubbed (the fold
refuses those commands, so the dial and a frame strip simply cannot move it),
and its ticks stay its own, so 24 ticks are hours and a
24-step pattern gate is a schedule. It keeps its loop length for when the sun
is turned off again.

- **The wall reaches the fold as an action**, `wall` with the day's fraction,
  from a stream `createClocks$` takes as a parameter: `lib/rx.ts` touches
  `window`, and the fold is shared code the tests load in Node. It runs only
  while some clock is a day clock, once a second, and moves only those clocks,
  so every other clock keeps its reference.
- **It is saved where it stood still** (`restedClocks`), like a playing clock,
  or storage would be rewritten every second; on load the next wall action puts
  it back on today.
- The timeline reads `14:32 / 24 h` (`timeOfDayLabel`) and greys its keys; the
  window's own playhead, pace and everything built on them follow unchanged,
  so a dial, a plot, a gate or a signal shows the day with no code of its own.

**A source can be read on a clock of its own.** A follower reads a source at
its **own** playhead, which is what keeps a wave identical on two clocks and an
export exact. That makes a day clock useless to a sketch looping every eight
seconds: following a schedule on its own playhead reads the schedule's 8 s
compression, and put on the day clock itself the sketch would move one
86,400th of its loop a second. So signals and gates have a store input
`time` (**read on**, `timeInput`), accepting a playback store:

- **It lives in the source's own `sources`**, beside phase, offset and depth or
  a gate's bits, so saving, forking, pruning (`reachedFrom` keeps the clock),
  undo and blueprints carry it with no code of their own. The circuit reads
  only `GATES[kind].bits`, and `waveOf` only `PARAMS`, so neither mistakes it
  for an input.
- **`driverIn` decides it in one place.** A followed store with a `time` link is
  resolved by `nowOn`: the driver is built at **that** clock's pace (a gate's
  table at its ticks, a voice curve at its length) and sampled at its moment
  into a one-sample `Curve`, one value over the follower's whole loop. It is a
  pure function of that clock's moment; a thumbnail or an export takes it as it
  stands when it is made, as it takes the pointer.
- **The driver and the moment are chained, not combined**: the clock moves
  both, and a `combineLatest` would fire twice on a change of pace.
- Every store along a chain honours its own `time`: a signal whose depth
  follows a signal read on the day reads that depth on the day.

**A source is shown on the clock it is read on.** `scoped` takes the window's
playback binding and its store's `time` link together and prefers the link, so
a signal read on the day marks the time of day and a gate steps on it, whatever
its own playback input says; letting go of the link hands the window back to
that input. Every reader of the window's clock (playhead, pace, ticks) follows
from that one choice.

**The state menu says when a playback is set aside.** `inputGroups` names the
read-on clock in `FollowGroup.setAside` on a window's playback rows only, and
the window strikes the binding through and adds "read on Store 1", so the menu
never claims a clock the window is not showing.

## Themes

A **theme** is a document exactly like a formula: named, kept in a registry,
edited by its own program, and read by sketches through
`AppState.theme$(name)`. A sketch picks one by name in its own panel, so two
sketches can wear different themes while a third shares one — and editing a theme
repaints every sketch showing it. Colours used to be three fields on
`SketchParams`; they were per-window settings pretending to be render parameters.

A theme is `1..n` stops (`at` in [0, 1], plus a colour) and a `blend`:

- **`smooth`** interpolates between neighbouring stops.
- **`steps`** does not: each stop's colour holds until the next one. A stop
  sitting exactly at `1` therefore owns nothing, which is why the built-in
  `bands` places its three stops at 0, 0.34 and 0.67.

**Both blends are the same texture, filled differently.** `buildRamp` turns a
theme into a 256-entry RGBA lookup and the fragment shader samples it by depth,
so the shader never learns what a stop is and `n` stops cost exactly what three
did. The texture is `NEAREST`-filtered, or the sampler would smear a stepped
theme across texels and quietly re-introduce the interpolation the mode exists to
avoid. It belongs to the `Surface`, one per canvas — not to the compiled `Sketch`,
which is thrown away on every recompile.

`gradientCss` builds the editor's preview bar from the same stops, including the
doubled positions that make `steps` hard in CSS. Preview and render are two
readings of one theme; if you change one rule, change both or they will drift.

The editor never edits its own DOM. It emits **edits** (`ThemeEdit`: the stops
as its rows hold them, a blend, add, remove), and the program applies each to
the theme as it stands with the pure `editedTheme`; the rows come back through
`connect$`. It once rebuilt the whole theme from its own inputs, blend
included, which could not survive the blend moving into `hks-properties`, where
the theme picker now sits beside it. `rows$` still rebuilds on a **shape**
change (stop count or blend) but not on a value the user is currently dragging.

## Appearance

The app has a theme of its own, and it is a document exactly like a sketch theme:
named presets in `appearances.ts` (`paper`, the default, `studio`, `night`),
edited by the `appearance` program, folded in `main.ts` into a `Map` keyed by
name. The difference is that the app wears **one at a time**: `look$` is the
active name, global, picked by `look` inputs from any appearance editor, so two
editors follow each other.

An `Appearance` is a record of `Token` → `#rrggbb`. Opaque hex only, so every token
fits an `<input type="color">`; where translucency is wanted (`--shadow`) the CSS
mixes it with `color-mix`. `appearanceFrom` names every token, so adding one to
`Token` is a compile error until it is built, and `parseAppearance` falls back per
token rather than rejecting the whole record — a token added later must not wipe a
user's stored edits.

**No component knows what an appearance is.** The model lives at the program
layer; the editor receives its token names through `tokens()` for its swatch
strip, the program builds its look, wires and colour rows as `Section`s
(`appearanceSections`), and the canvas receives a plain `ReadonlyMap` of custom
properties and sets them on its host, where every window, the toolbar and every
shadow root below inherit them. That is why the registry is the only definition
of a colour: there is no palette in `styles.css` to drift from it. The formula
editor's syntax colours are tokens too (`--code-*`).

The look and its edits persist with everything else in `hakase.state`. Both
folds are `refCount: false` for the same reason the formula edits are.

## The formula editor

The editor is a small IDE, not a console: a one-paragraph summary of the chosen
formula, a collapsed "How formulas work" reference, the highlighted textarea, the
compiler's message, and a footer with the compile status on the left and the
preset picker on the right.

**The documentation is data the program hands in**, like the presets: each
`Formula` carries a `summary`, and `FORMULA_GUIDE` in `formula.ts` explains the
contract (`x`, `y`, `t`, the returned `.xy` and `.z`). The editor renders them
with `guide()` and the `about$` input and still knows nothing about WGSL. The
guide describes what `sketch.wgsl` passes in and reads back, so a change to that
contract is a change to the guide. Its sources are
`changes$` (debounced text) and `selections$` (the chosen preset); `connect$`
takes the preset text to display and the error text to show.

**The picker's options are handed in, never imported.** `presets()` takes a plain
`{ value, label }[]` and `formula.program.ts` builds it from the registry, because
a component reaching into `components/sketch/` would break the layering. That also
keeps the editor a text editor: it knows nothing about WGSL formulas, only about a
list of named things it can be asked to show. `selections$` is a `defer`, so the
initial value is read after `presets()` has filled the list rather than at
construction, and `isFormulaName` narrows the picked string at the point `main.ts`
looks it up — a `<select>` can hold anything, so it is checked rather than cast. It deliberately never
echoes the user's own typing back into the textarea — only preset selections —
because writing the value back would reset the caret on every keystroke.

Compilation happens in the engine, which keeps one program per store and
replaces it only when a new text links: a failure leaves the last program that
linked, so the picture never blanks. Preserve that property. What a window
needs to know about its formula, the compiler's message and which knobs it
reads, comes from `checked$`, a cached check in the same engine
(`checkFormula`), and failure is a value there, not an exception.

The textarea is highlighted by painting a Prism-tokenised `<pre>` behind it and
making the textarea's own text transparent. That keeps a real `<textarea>`, so
the caret, native undo, IME and accessibility all still work, and `changes$`
stays a plain `input` event. The price is that **both layers must lay text out
identically** — font, line-height, padding, border, wrap — or the caret drifts
away from the glyphs. Change a text metric on one and you must change the other.
Highlighting is driven by the raw `input` stream so it repaints per keystroke,
while compilation is debounced; do not merge those two.

## The formula library

A formula is either a built-in (`FormulaName`, the registry's keys) or one the
user saved (`CustomId`, `custom-<n>`); everything that names a formula takes a
`FormulaId`, the union, so a custom id is checked like a built-in one rather
than widened to `string`. `Library` (in `src/library.ts`, folded in `main.ts`,
saved in the snapshot) holds each saved formula's label and source;
`source$(id)` falls back to it the way it falls back to the registry, and edits
apply to either. Ids come from a monotone counter, like `launched`.

The formula editor's ⋯ (see "Menus") saves the current text as a new formula
under a name typed into the menu, copies a share link, or deletes a saved one
(built-ins offer no delete). Saving emits two
inputs in order — the `add`, then this editor's selection of it — and the id is
chosen by the program from the library's counter, so the editor can select a
formula that did not exist a moment ago. Both pickers, the editor's and every
sketch's, take their options as a stream now, rebuilt together with the
selected value: rebuilt after it, the selection would be lost.

A share link is the app's URL with `#formula=` and the label and source as
base64url JSON. `sharedFormulas$` in `src/share.ts` reads it on load and on
every `hashchange`, clears it so a reload does not import it again, and the
library imports it, skipping an exact copy of one it already holds. The hash is
untrusted input and only ever parsed, never run — a shared formula is compiled
like any other, and a broken one simply shows its error.

**Guide strings are single-quoted** in `formula.ts`, so an apostrophe ends them:
write "the value of its slider", not "its slider's value". This has broken the
build twice.

## Adding a formula

The `Formula` contract lives in `model/sketch/formulas/formula.ts`, one level
above the implementations, so a formula can annotate itself without importing the
registry that imports it. `model/sketch/formulas/registry.ts` is the single
source of truth for selectable sketch
functions: one entry carries the key, the label, a `summary` the editor shows
beside it, and the function. `FormulaName`
is `keyof typeof formulas`, so an entry automatically becomes an option in the
editor's picker and a shader the view can build. Do not add a
parallel list of names or labels anywhere — that is the thing this shape exists
to prevent.

## Storybook

**Storybook is part of the UI contract, not optional documentation.** Every UI
change must keep the catalogue accurate in the same change. Before implementing
a control, check the shared UI library and its stories; reuse the existing
primitive or extend it with a reusable variant. Application components and
stories must consume the same implementation. Do not create a separate copy of
a control for a program or a prettier imitation for its story.

For new or changed UI:

- **New component or shared primitive:** add a catalogue entry with a working
  preview, searchable element/helper names and a useful usage example. Give
  reusable controls a direct story; appearing incidentally inside a larger
  program is not enough to document their public surface.
- **Changed appearance, behavior or API:** update the affected stories,
  arguments, variants, examples and fixtures alongside the implementation.
  Cover relevant states such as empty/populated, disabled, selected, validation,
  loading/progress and failure. Only expose controls the preview actually uses.
- **New repeated pattern:** consolidate it in the shared UI layer and adopt it
  in its real consumers, then document it in Storybook. Component styles should
  express layout or intentional variants rather than duplicate a primitive's
  control face, focus, disabled or interaction rules.
- **Rename or removal:** update catalogue metadata, imports and examples, and
  remove obsolete fixtures. Keep the catalogue registry as the source of truth;
  do not add a parallel inventory of component names or hard-code story counts.

Before reporting UI work done, run `npm run check:ui` (also included in lint)
and inspect the affected stories in the running app. Check the relevant
appearance presets, narrow widths, keyboard/focus behavior and supported states.
For lifecycle or interaction changes, also verify switching stories, resetting
fixtures and closing the program, with appropriate regression tests. The static
audit catches wiring and coverage omissions; it does not prove a preview is
correct or replace browser verification. Fix missing coverage rather than
weakening the audit or adding an exclusion for convenience.

Keep fixtures isolated and disposable: previews must not modify real documents,
workspace history or global appearance. Every subscription, observer, timer,
popover/dialog and GPU resource must end with its preview lifetime. Preserve the
existing lazy loading and instantiate only the selected story.

The **storybook** program lives under System. It is an in-app catalogue of the
actual custom elements, including the composed ticket wizard, sketch controls,
workspace chrome and standalone shared controls. It uses lit-html like the rest
of the app; there is no separate rendering framework or external Storybook build.

`src/storybook/stories.ts` assembles the catalogue. Each story declares its
searchable metadata, variants, arguments and a factory returning an element,
its connection lifetime and its event stream. Composition belongs to this
program layer. The shell in `components/storybook/` accepts plain views and
never imports the program registry or the components it demonstrates.

Only the selected story is instantiated. Switching stories, changing variants
or resetting unsubscribes the previous connection before mounting a fresh
fixture. Argument changes update the existing element. Search, preview width,
appearance overrides and event history are local to each Storybook window.
`HOLDING.storybook` is null: example documents and controls never enter the
workspace snapshot.

`program-demo.ts` runs existing program compositions against an isolated
`AppState`, backed by the pure reducer in `sandbox.ts`. Its element is a host
the program's own element is appended to once its launch resolves, so a render
test waits for the program's DOM (`vi.waitFor`) and must wait for a real
element: `expect(undefined).not.toBe(null)` passes before anything mounted. It has no reference to
the real workspace's documents or command sink. Document/settings commands
update the fixture; workspace actions are logged only. The feedback stream is
bounded by an AbortController lifetime, so its internal subscriptions cannot
keep a closed preview or animation alive. Voice and drums use silent component
fixtures rather than starting audio engines. A failed preview becomes an error
view without preventing another story from opening.

To add a component example, add its story to the relevant catalogue module.
Prefer its real program composition when available; shared controls have small
standalone fixtures. Declare only controls the example supports, supply useful
variants and usage, and keep every connection in the returned lifetime. Appearance
previews read the existing appearance documents and apply their variables only
to the preview stage; they never change the app's selected look.

## Tooling

- Node **24 LTS**. Do not assume the host has it — `nvm use` reads `.nvmrc`, and
  Docker is the fallback that needs no local Node at all.
- `docker compose up dev --build` for the dev server; `npm run docker:build`
  exports `dist/` via a BuildKit `--output` stage.
- **Prefer conventional, idiomatic setups over clever ones.** An unusual
  arrangement will be questioned and should be justified or dropped. If the
  ecosystem has a standard way to do something, use it.
- Before reporting done: `npm run typecheck`, `npm run lint` (which runs the
  UI audit and the layer check too), `npm run format`, `npm test`.
- **Tests are Vitest, beside the module they cover** (`shared/tickets.ts` → `shared/tickets.test.ts`),
  and only for pure code: folds, geometry, the muxers. That is the payoff of the
  layering — anything worth testing is a function of its arguments, so a test
  is a call and an assertion, with no DOM, no GPU and no mocks. A business-logic test that wants
  the DOM is a sign the logic it checks sits in a component instead of a pure
  sibling. Byte formats are tested by parsing what they write (the WebM test
  walks the EBML tree; the zip test reads the directory back), not by comparing
  against a stored file. The first run found a real bug: section stepping
  followed creation order, not the reading order documented above.

Rendering integration tests use `.render.test.ts` in Vitest's `ui` project with
Happy DOM. Other `.test.ts` tests run in the `logic` project under Node. DOM tests
cover the RxJS/lit-html boundary, keyed identity, focused edits, custom-element
attributes and cleanup; reducers remain tested as pure functions. Browser
verification still covers actual layout, popovers, dialogs and GPU rendering.

## Performance

Measured, not guessed. The method that worked:

- **The pane must be visible.** A hidden pane reports `document.hidden`, rAF runs
  at about 1 fps and every number is wrong; check before measuring.
- **Frame gaps** from a rAF loop (p95, worst, frames over 25 ms) and the
  **Long Animation Frames** API, which attributes any frame over 50 ms to its
  scripts and forced layout without any setup.
- **The JS Self-Profiling API** for where time goes under 50 ms. It needs the
  `Document-Policy: js-profiling` response header; add it to `server.headers` in
  `vite.config.ts` for the session and take it out again.
- Gestures as scripted pointer and ctrl+wheel events along closed paths, so a
  run ends where it began; startup on a production build (`vite preview`),
  never the dev server's unbundled modules.

Baselines at the time of writing (four windows, 2x display): idle and paused
costs nothing (no frame loop runs); playback 2 ms/s of script; window drag,
canvas pan, orbit, scrub and typing all hold 60 fps; startup paints at about
100 ms with 5 MB of heap; fifteen sketch launch-and-close cycles leave heap, DOM
and GL contexts where they started. The three hot spots found — strip canvas
reallocation, sketch buffer reallocation during zoom, the zip's CRC — are fixed
above. Web workers were considered and are not needed: nothing measured is
main-thread bound except the PNG read-back.

**A window far away is a card, and does no per-frame work either.** Below
`FAR_ZOOM` (35%) a window's content is too small to read, so `isFar` makes it
not `shown`, like a window out of view, and its slot carries `far`: the body is
hidden and the title fills the window as a card of the program's icon and
name with its state's dot and name under them, sized against the zoom
(`--workspace-zoom`) so it reads from a distance and against the window
(`--open-width`) so a long name still fits. The whole card stays the handle
that drags the window. One `far$` for every window, deduplicated, so a pan
reaches no window unless the zoom crosses the line. Inside the card the
title is no size container, or its own rules would shrink the state chip to
its dot.

**A window out of view does no per-frame work.** Each window's `shown` is
derived from the camera, the viewport and its box (`onScreen`, with a margin of
120 screen pixels, so it starts drawing just before it slides in), and
`scoped` withholds its clock while it is false: the playhead, the clock, the
pace and everything built on them stop arriving, so a sketch, a pedal view, a
signal, a plot or a gate pauses with no code of its own and picks up at the
current moment when it comes back. Sound needs no exception: it is played
from the stores, not from windows (see "Voice"). An export snapshots its request when it starts, so leaving
the view does not stall it. With four clocks playing, script per frame went
from 2.2 ms with 38 of 56 windows in view to 0.1 ms with none.

The other limit was the browser's: a page kept at most **16 WebGL contexts**
and silently lost the oldest past that (measured), which is why every window
draws through the one engine. WebGPU has no such cap, but one device still
shares every cache, and an export makes a second one only while it runs.
**The engine recovers from a lost device**: `engine$` completes when
`device.lost` resolves and `repeat` makes a fresh one, and
because every picture is a recipe and time is replayed, every window simply
draws again, simulations included. Forcing the loss with sixteen throwaway
contexts left every window drawing.

**Many windows stay cheap because nothing per window scans every window.**
Logic gates are tiny windows, so the canvas must hold hundreds. A drag move at
161 windows took 8.8 ms and now takes under 1 ms, from four rules:

- **A window finds itself through `index$`**, one `Map` of id → process,
  position and last index built once per workspace change. Each window derives
  its slot, store, follows and clock from one entry stream deduplicated by
  reference, so a drag elsewhere leaves it untouched.
- **Menus and wiring read `structure$`**, which emits only when stores or some
  process's `store` or `follows` reference changes (`sameStructure`). A drag or a
  raise keeps every one of those references. Lookups of a store's owner read
  `stores$`, never the whole workspace.
- **`inputGroups` precomputes per call**: one `dependentsOf(linked, store)` set
  stands in for a `closesLoop` per option, and one user count map for a scan per
  option.
- **Whole-canvas derivations are linear or swept.** `listed` numbers windows
  with one running count per program, behind one shared `Intl.Collator` (a
  `localeCompare` with options builds a collator per comparison and cost 8 ms
  at 200 windows). `seamsOf` only tries pairs whose columns meet, swept by left
  edge, and returns exactly what checking every pair returns, which a test pins.

Measure with a scripted drag of one window (60 synthetic `pointermove`s,
synchronous time per move) at 11, 71, 161 and 200 windows, and profile with the
JS Self-Profiling API when a number surprises you: the first guess here (the
per-window selectors) was right in kind and wrong in size.

## Debugging, for agents

**The core names the streams worth watching, and a client watches them.**
`coreOf` returns `watched`, a record of named core streams; the browser adds
the windows' own output (`windows`, every signal a window sends, with its
`from`) and hands both to `diagnosticsOf` (`graph/diagnostics.graph.ts`),
which subscribes like any other reader, so naming one changes nothing about
how it runs. The Streams window reads that report, so `scopedOf` takes
`report$` deferred, a back edge `main.ts` closes like the others. Only streams that are **shared** may be named
(`history$` and what is mapped from it, the clocks, timers and plans, the
windows' `inputs$`): a second subscription to a cold stream runs it twice,
which is why the document and workspace actions are not named but read back
out of the log (`newestAction`, the action with the highest sequence and the
step it made, with how many steps an undo stepped back over). An action that
makes no step (a raise, the camera, a view-only setting) is logged with the
step before it, so its `step` is null: reporting that step's label made an
orbit drag read as an edit of the signal touched before it.

- **A turn is everything one event caused before the next microtask**:
  emissions are buffered until `debounceTime(0, asapScheduler)` fires. The
  buffer runs inside `connect`, not over a `share`d source: the replayed
  values arrive while subscribing, before a shared notifier would be
  listening, and the first turn never closed.
- **Every value becomes a digest** (`digestOf`): its `kind`, three levels of
  fields, the first entries of a Map or an array, capped at 160 characters.
  Enough to tell emissions apart; never the whole document.
- **A stream that fired twice in one turn is flagged** (`doublesOf`, with
  what fired beside it). That is the "reached a `combineLatest` by two paths"
  bug the conventions warn about, caught as it happens rather than by reading
  the code.
- The log (`recordTurn`) keeps three seconds of turns, every total, each
  stream's last value and the last fifty doubles; `reportOf` turns it into
  rates and ages, and `forAgents` is what a reader outside the app gets: the
  report without the lanes, with a sentence on how to read it. `report$`
  ticks every 250 ms while read, so ages move while nothing fires.

**Windows are watched from outside, by what they write.** Naming a window's
own streams would subscribe them a second time, which runs cold pipelines
twice or wakes streams a program never reads, so `rewrites$`
(`src/rewrites.ts`) watches the symptom instead: one `MutationObserver`
(`mutations$` in `lib/rx.ts`) over the document and every shadow root, each
observed as it is added, since an observer stops at a shadow boundary. lit
only writes a binding whose value changed, so one text node or attribute
written twice in one batch means its view rendered twice in that turn, the
first time stale: `rewritesOf` pairs those writes, ignoring `style` and
`class`, which are written a property or a token at a time, and a place
written again with the value it already had, which shows nothing stale (the
window chrome sets its store field's `value` that way on every update). Each rewrite
names its window by `data-process`, which `liveProcess$` puts on every
`hks-window`, the place (`hks-properties > span.value > output`) and every
value it held. `windows`, `inputs`, `actions` and `rewrites` are events, so
two in one turn is not a double; only state streams can fire twice.

**The engine's draws are counted too.** A picture drawn twice never touches
the DOM, so `cook` says why it draws each stage (`whyCooked`: `new`, a new
`recipe`, `moment`, `pass`, `pointer`, `frame`, `dots` or `samples`) and
announces what it drew as one `hakase:cooked` event on the window, with the
stage's cache entry, its lane and the animation frame's own time
(`document.timeline.currentTime`). It announces rather than returns because
the inspector must not hold the engine open: subscribing `engine$` would keep
a GPU device alive with no picture window. `draws$` and `redraws$`
(`engine/draws.ts`) adapt the event; `reduceDraws` groups by **frame, not
turn**, since the windows of one frame can draw in separate callbacks, and
names an entry drawn again in the same frame with why each time. Only the
live lane counts: a strip, a picture reading and an export draw every moment
into one entry on purpose, which is why an export now has a lane of its own
(`'export'`), and a draw that only adds samples to a trace throws nothing
away. Its first find: Light show's Grade, the colour map at the end of the
chain, was drawn twice every frame, playing or paused, because its window and
the Output each built their own gate curve for its amount and the recipes
never compared equal; at rest the app drew 31 stages a second, and after the
fix under one.

**What it found the first time.** Turning a pedal's knob rebuilt the links
record on every frame, though no link changed (`sameLinked` now dedupes it
by sources); a press on the window already in front built a new workspace
(a raise that moves nothing keeps it, and the log still ends the step); and
`documents$` passed on the log's every emission, including one that changed
only `joining`. No state stream fired twice in a turn, and no window rendered
twice, over Light show playing, a Scene edited, a focus timer, tickets, undo
and scrubbing.

**The console is the second client.** In development, `console$`
(`src/console-client.ts`, at the edge beside `chime$`) puts the app on
`window.hakase` as plain data: `report()`, `windows()` (name, program,
state, follows, frame, which is in front), `history(n)`, `keys(path)` and
`inspect(path)` over the documents (`valueAt`: dots through objects, arrays
and Maps), `dump()` for pasting, and `listen(...words)`, which logs one
`console.info` line per turn (what started it, the step it went into, what it
reached, and a warning if anything fired twice) until `quiet()`. `help()`
says all of it. The object is rebuilt from the latest report and history, so
every call reads the present; `listen` and `quiet` are commands, sent as a
`hakase` event on the window and folded, not flags. An agent with a browser
tool reads it with one `javascript_exec` and the lines with a console read.

**A window's own streams are named too, by window and stream.** `scopedOf`
takes a `named(name, source)` and wraps every stream it hands a window with it
(`playhead`, `clock`, `followedLevel(k1)` and the rest; the global streams the
`AppState` shares are the core's, named already). It is identity unless the
build is a development one, where `pulsedBy(process)` (`window-pulses.ts`)
puts one `tap` on the window's own subscription that announces each value as a
`hakase:pulse` event, like the engine's draws, so nothing is subscribed twice
and a production build does no work at all. The pulses reach the turns as
`note-12 notes` or `sketch-41 playing`. **A double is counted per
subscription**: each subscription of a wrapped stream carries an object of its
own (`by`), because a program may read one stream in two places, and the
timeline does read its `clock` twice in a turn, which is two readers, not two
paths. Planted the usual way (a window's `playing$` combining its clock with
something taken from its clock), the report named `sketch-15687 playing ×2`
and `timeline-15688 playing ×2`, and nothing else; reverted, nothing. A
recording replays in Node with no windows, so a window's double is found in
the live report, not reproduced by a replay.

What it costs, measured with the pane in view: the 46-window test profile
fitted in view with its three clocks playing announces about 2,600 pulses a
second, nearly all `playhead` and `clock`; one announcement through the
inspector's listener takes about 3.6 µs, some 9.5 ms a second. The profile
played at 30 fps (p50 33.3 ms, p95 33.9) with pulses on and at the same 30 fps
(p95 33.6) with them switched off, so the dev server's drawing of 46 windows
holds it there, not the pulses.

**A double and a cascade are told apart.** A turn is cut at every new event
(`inputs`, `actions`, `windows`): a stream that fires twice with no new event
between is in `doubles`, the two-paths bug; one that fires again because a new
event arrived in the same turn is in `cascades`, with the events it ran
`through`. Launching a window is the usual cascade: the launch changes the
documents, the window mounts and sends its first settings, and the documents
change again before the turn ends. It is the app reacting to itself, through
the one cycle, not a combine reached twice, and it was reported as a double
until this split.

**The console speaks the palette's language.** `hakase.commands(word)` lists
what the palette offers now and `hakase.run(id, text)` runs one as if it were
picked (`launch:note`, `capture:todo:tickets` with its text), checked by
`pickedOf` first. It is a `hakase:run` event merged into `intents`' picks
beside the palette's, so it goes through the same routing and refusals and
adds no path of its own. Every method reads the latest report when called, not
when the object was made: an agent's `const h = hakase` went stale at once
otherwise.

**A session can be recorded and replayed in Node.** `hakase.record()` takes
the state as it stands (`snapshot$`, the very combine persistence saves, and
`serialised`) and then every turn of what the core receives (`received$`:
inputs, document actions and workspace actions, each tagged), grouped into
turns as the diagnostics group them. `hakase.stop(name)` writes it through a
dev-only Vite middleware as `src/recordings/<name>.ts`, a **module, not JSON**
(`recordingSource`, `literalOf` writing Maps, Sets and typed arrays as their
constructors), so it is type-checked against today's actions: a stale
recording fails typecheck rather than replaying something else. The
middleware takes only POSTs from loopback (the server listens on every
interface) and names of lowercase, digits and dashes. `replayed(recording)`
(`src/replay.ts`) seeds a fresh core's storage with the start, feeds each turn
in a macrotask of its own with its events together, and resolves with the
diagnostics log and the history, so a test asserts on `doubles`, `cascades`
and the documents. Its first find was in the recording itself: a launch's
viewport carried the visible viewport's `layoutHeight`, a field its type does
not have, which the recording's typecheck caught. Time is not recorded: the
replay's frames never tick and its wall clock stands at the recording's start,
so clocks and timers stand still.

**The loop was proven with a planted bug.** `camera$` was made to combine the
workspace with a count taken from it, the two-paths shape. The live report
named `camera` in `doubles` beside `workspace` on the first launch, with the
launch's own cascade kept apart; the recording saved from that session failed
its Node test with `camera`; the plant reverted, the same recording passed. It
stays as `src/recordings/camera-once.ts`, a guard.

**The Streams window shows the same report** (`streams`, System): a lane per
stream with a mark for each time it fired over the last three seconds, its
rate, its last value and how long ago, the last turns, and a warning while a
stream that fired twice is still in view. **Copy for an agent** puts
`forAgents` on the clipboard. The view is `streamsViewOf`, pure, in
`src/streams-view.ts`.

## Verifying UI changes

The app must actually be looked at, not just compiled. Note that an embedded /
hidden browser pane reports `document.hidden === true`, which **throttles
`requestAnimationFrame` and suppresses `ResizeObserver` delivery entirely**.
It also **freezes CSS transitions mid-flight**, so `getComputedStyle` keeps
reporting the pre-transition value. Anything driven by frames, resizes or
transitions will look broken there, and a transitioned property can read as the
exact opposite of what the CSS says. Force a frame with a screenshot, then read
the DOM — do not conclude the app is broken from a timing-based probe alone.
