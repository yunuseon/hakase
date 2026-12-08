# Backlog

Work that is decided but not done, in the order it should be done. Each item
says what done looks like. When an item lands, delete it here and describe the
result in `AGENTS.md`, which says how the app _is_; this file says what is
next. An idea that is not decided yet belongs in a conversation, not here.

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

## The stage, further

Decided with the stage (see "The stage" in AGENTS.md), in this order:

1. **Every starter with a picture gets a stage.** Re-lay each around a large
   Output with its three or four best controls pinned, as Life is. Done when
   every Create blueprint lands on a playing stage.
2. **Macros.** One stage knob that moves several things: a hand-set level
   source pinned to the stage, linked out through Shape converters for each
   target's range. Done when one "chaos" knob on Life moves feed, starve and
   glow together.
3. **Variations.** From a stage, a grid of nudged siblings of the piece (its
   pinned values, a formula, a rule), each a preview; picking one applies it
   as one step. Done when nine Life variations can be compared and one kept.

## Tooling

**TypeScript 7, once typescript-eslint takes it.** TypeScript 7 is out, but
typescript-eslint 8.72 accepts `typescript <6.1.0`, and 7's programmatic API is
still `unstable/*`, which typed linting is built on. Done looks like:
`typescript@^7` with typescript-eslint's typed rules still running, typecheck,
lint and tests green. typescript-eslint 8.74 still takes `typescript <6.1.0`,
with TypeScript 7 only from the 7.1 betas, so this waits for 7.1. `@types/node`
stays on 24 while `.nvmrc` does.
