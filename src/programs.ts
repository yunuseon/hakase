import { storybookProgram } from './programs/storybook.program.ts';
import type { Program } from './program.ts';
import type { ProgramId } from './protocol.ts';
import { agendaProgram } from './programs/agenda.program.ts';
import { appearanceProgram } from './programs/appearance.program.ts';
import { bookmarksProgram } from './programs/bookmarks.program.ts';
import { clocksProgram } from './programs/clocks.program.ts';
import { focusProgram } from './programs/focus.program.ts';
import { formulaProgram } from './programs/formula.program.ts';
import { habitsProgram } from './programs/habits.program.ts';
import { historyProgram } from './programs/history.program.ts';
import { streamsProgram } from './programs/streams.program.ts';
import { terminalProgram } from './programs/terminal.program.ts';
import { scriptProgram } from './programs/script.program.ts';
import { stateProgram } from './programs/state.program.ts';
import { noteProgram } from './programs/note.program.ts';
import { playheadProgram } from './programs/playhead.program.ts';
import { paintProgram } from './programs/paint.program.ts';
import { penProgram } from './programs/pen.program.ts';
import { sceneProgram } from './programs/scene.program.ts';
import { particlesProgram } from './programs/particles.program.ts';
import { flockProgram } from './programs/flock.program.ts';
import { trackerProgram } from './programs/tracker.program.ts';
import { mouldProgram } from './programs/mould.program.ts';
import { lifeProgram } from './programs/life.program.ts';
import { voiceProgram } from './programs/voice.program.ts';
import { drumsProgram } from './programs/drums.program.ts';
import { mixerProgram } from './programs/mixer.program.ts';
import { blueprintsProgram } from './programs/blueprints.program.ts';
import { progressProgram } from './programs/progress.program.ts';
import { plotProgram } from './programs/plot.program.ts';
import { outputProgram } from './programs/output.program.ts';
import { pedalProgram } from './programs/pedal.program.ts';
import { effectProgram } from './programs/effect.program.ts';
import { gateProgram } from './programs/gate.program.ts';
import { converterProgram } from './programs/converter.program.ts';
import { boxProgram } from './programs/box.program.ts';
import { signalProgram } from './programs/signal.program.ts';
import { sketchProgram } from './programs/sketch.program.ts';
import { tasksProgram } from './programs/tasks.program.ts';
import { themeProgram } from './programs/theme.program.ts';
import { timelineProgram } from './programs/timeline.program.ts';
import { ticketsProgram } from './programs/tickets.program.ts';

export const programs = {
    formula: formulaProgram,
    theme: themeProgram,
    appearance: appearanceProgram,
    sketch: sketchProgram,
    timeline: timelineProgram,
    playhead: playheadProgram,
    signal: signalProgram,
    plot: plotProgram,
    paint: paintProgram,
    pen: penProgram,
    scene: sceneProgram,
    particles: particlesProgram,
    flock: flockProgram,
    tracker: trackerProgram,
    mould: mouldProgram,
    life: lifeProgram,
    voice: voiceProgram,
    drums: drumsProgram,
    mixer: mixerProgram,
    output: outputProgram,
    colourmap: pedalProgram('colourmap'),
    kaleido: pedalProgram('kaleido'),
    feedback: pedalProgram('feedback'),
    mix: pedalProgram('mix'),
    blur: pedalProgram('blur'),
    noise: pedalProgram('noise'),
    shader: pedalProgram('shader'),
    filter: effectProgram('filter'),
    echo: effectProgram('echo'),
    chorus: effectProgram('chorus'),
    drive: effectProgram('drive'),
    crush: effectProgram('crush'),
    tremolo: effectProgram('tremolo'),
    pump: effectProgram('pump'),
    nand: gateProgram('nand'),
    delay: gateProgram('delay'),
    switch: gateProgram('switch'),
    pattern: gateProgram('pattern'),
    compare: gateProgram('compare'),
    lamp: gateProgram('lamp'),
    'pin-in': gateProgram('pin-in'),
    'pin-out': gateProgram('pin-out'),
    'schedule-level': converterProgram('schedule-level'),
    'sound-level': converterProgram('sound-level'),
    'timer-level': converterProgram('timer-level'),
    'tasks-level': converterProgram('tasks-level'),
    'level-level': converterProgram('level-level'),
    'level-bit': converterProgram('level-bit'),
    'schedule-bit': converterProgram('schedule-bit'),
    'timer-bit': converterProgram('timer-bit'),
    'tasks-bit': converterProgram('tasks-bit'),
    'sound-bit': converterProgram('sound-bit'),
    'clock-level': converterProgram('clock-level'),
    'clock-bit': converterProgram('clock-bit'),
    'zones-level': converterProgram('zones-level'),
    'zones-bit': converterProgram('zones-bit'),
    'habits-level': converterProgram('habits-level'),
    'habits-bit': converterProgram('habits-bit'),
    'picture-level': converterProgram('picture-level'),
    box: boxProgram,
    blueprints: blueprintsProgram,
    tasks: tasksProgram,
    tickets: ticketsProgram,
    note: noteProgram,
    focus: focusProgram,
    agenda: agendaProgram,
    progress: progressProgram,
    habits: habitsProgram,
    clocks: clocksProgram,
    bookmarks: bookmarksProgram,
    history: historyProgram,
    streams: streamsProgram,
    state: stateProgram,
    terminal: terminalProgram,
    script: scriptProgram,
    storybook: storybookProgram,
} satisfies { readonly [K in ProgramId]: Program<K> };

export const programList = Object.values(programs);

export const programOf = (id: ProgramId) => programs[id];
