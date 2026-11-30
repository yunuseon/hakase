struct Settings {
    t: f32,
    count: u32,
    life: f32,
    force: f32,
    scale: f32,
    turns: f32,
    fall: f32,
    spread: f32,
    size: f32,
    opacity: f32,
    streak: f32,
    steps: u32,
    half: vec2f,
    resolution: vec2f,
    field: u32,
    flow: u32,
    emitter: u32,
    colouring: u32,
    pictured: u32,
    bursts: u32,
    layers: u32,
    samples: u32,
    spray: f32,
    shake: f32,
    spare: f32,
};

struct Particle {
    trail: array<vec2f, 8>,
    // Age through its life, tint, alpha.
    look: vec4f,
};

@group(0) @binding(0) var<uniform> settings: Settings;

const TRAIL = 8u;
