struct Settings {
    count: u32,
    grain: u32,
    perLoop: f32,
    warmSteps: f32,
    pictured: u32,
    layers: u32,
    samples: u32,
    start: u32,
};

struct Step {
    step: u32,
    a: u32,
    b: u32,
    c: u32,
};

@group(0) @binding(0) var<uniform> settings: Settings;
@group(0) @binding(1) var<uniform> current: Step;
@group(0) @binding(2) var<storage, read> curves: array<f32>;
@group(0) @binding(3) var field: texture_2d_array<f32>;
@group(0) @binding(4) var bilinear: sampler;
@group(0) @binding(5) var<storage, read> stateIn: array<f32>;
@group(0) @binding(6) var<storage, read_write> stateOut: array<f32>;
@group(1) @binding(0) var<storage, read_write> deposits: array<atomic<u32>>;

const TAU = 6.28318530718;
const FIXED = 1024.0;
const ANGLE = 0u;
const REACH = 1u;
const TURN = 2u;
const SPEED = 3u;
const DEPOSIT = 4u;
const DECAY = 5u;
const SPREAD = 6u;
const WANDER = 7u;
const PULL = 8u;
const START_DISC = 1u;
const START_RING = 2u;

fn pcg(v: u32) -> u32 {
    let state = v * 747796405u + 2891336453u;
    let word = ((state >> ((state >> 28u) + 4u)) ^ state) * 277803737u;

    return (word >> 22u) ^ word;
}

fn random(index: u32, salt: u32) -> f32 {
    return f32(pcg(pcg(index) ^ (salt * 1013904223u))) / 4294967295.0;
}

fn momentOf(step: u32) -> f32 {
    return fract((f32(step) - settings.warmSteps) / settings.perLoop);
}

fn curve(which: u32, moment: f32) -> f32 {
    let slot = min(u32(moment * f32(settings.samples)), settings.samples - 1u);

    return curves[which * settings.samples + slot];
}

fn cells() -> u32 {
    return settings.grain * settings.grain;
}

fn trailBase() -> u32 {
    return settings.count * 4u;
}

fn wrappedCell(p: vec2f) -> vec2f {
    let g = f32(settings.grain);

    return p - g * floor(p / g);
}

fn trailAt(p: vec2f) -> f32 {
    let g = settings.grain;
    let c = vec2u(wrappedCell(p)) % vec2u(g);

    return stateIn[trailBase() + c.y * g + c.x];
}

fn brightness(p: vec2f, moment: f32) -> f32 {
    let at = moment * f32(settings.layers);
    let first = u32(floor(at)) % settings.layers;
    let second = (first + 1u) % settings.layers;
    let uv = vec2f(p.x, 1.0 - p.y) / f32(settings.grain);
    let a = textureSampleLevel(field, bilinear, uv, first, 0.0).rgb;
    let b = textureSampleLevel(field, bilinear, uv, second, 0.0).rgb;

    return dot(mix(a, b, fract(at)), vec3f(0.299, 0.587, 0.114));
}

fn sensed(p: vec2f, moment: f32) -> f32 {
    let pulled = select(0.0, curve(PULL, moment) * brightness(wrappedCell(p), moment) * 64.0, settings.pictured != 0u);

    return trailAt(p) + pulled;
}

@compute @workgroup_size(256)
fn seed(@builtin(global_invocation_id) id: vec3u) {
    let i = id.x;

    if i < cells() {
        stateOut[trailBase() + i] = 0.0;
    }

    if i >= settings.count {
        return;
    }

    let g = f32(settings.grain);
    let centre = vec2f(g * 0.5);
    let around = random(i, 3u) * TAU;
    var p = vec2f(random(i, 1u), random(i, 2u)) * g;
    var heading = around;

    if settings.start == START_DISC {
        p = centre + vec2f(cos(around), sin(around)) * sqrt(random(i, 1u)) * g * 0.15;
        heading = around;
    } else if settings.start == START_RING {
        p = centre + vec2f(cos(around), sin(around)) * g * (0.38 + random(i, 1u) * 0.02);
        heading = around + TAU * 0.5;
    }

    stateOut[i * 4u] = p.x;
    stateOut[i * 4u + 1u] = p.y;
    stateOut[i * 4u + 2u] = heading;
    stateOut[i * 4u + 3u] = 0.0;
}

@compute @workgroup_size(256)
fn clear(@builtin(global_invocation_id) id: vec3u) {
    if id.x < cells() {
        atomicStore(&deposits[id.x], 0u);
    }
}

@compute @workgroup_size(256)
fn crawl(@builtin(global_invocation_id) id: vec3u) {
    let i = id.x;

    if i >= settings.count {
        return;
    }

    let moment = momentOf(current.step);
    let p = vec2f(stateIn[i * 4u], stateIn[i * 4u + 1u]);
    var heading = stateIn[i * 4u + 2u];
    let angle = radians(curve(ANGLE, moment));
    let turn = radians(curve(TURN, moment));
    let reach = curve(REACH, moment);
    let ahead = sensed(p + vec2f(cos(heading), sin(heading)) * reach, moment);
    let left = sensed(p + vec2f(cos(heading + angle), sin(heading + angle)) * reach, moment);
    let right = sensed(p + vec2f(cos(heading - angle), sin(heading - angle)) * reach, moment);
    let coin = random(i, current.step);

    if ahead >= left && ahead >= right {
    } else if ahead < left && ahead < right {
        heading += select(-turn, turn, coin < 0.5);
    } else if left > right {
        heading += turn;
    } else {
        heading -= turn;
    }

    heading += (random(i ^ 0x9e3779b9u, current.step) - 0.5) * curve(WANDER, moment) * TAU * 0.5;
    heading = heading - TAU * floor(heading / TAU);

    let moved = wrappedCell(p + vec2f(cos(heading), sin(heading)) * curve(SPEED, moment));
    let g = settings.grain;
    let c = vec2u(moved) % vec2u(g);

    stateOut[i * 4u] = moved.x;
    stateOut[i * 4u + 1u] = moved.y;
    stateOut[i * 4u + 2u] = heading;
    stateOut[i * 4u + 3u] = 0.0;
    atomicAdd(&deposits[c.y * g + c.x], u32(round(curve(DEPOSIT, moment) * FIXED)));
}

@compute @workgroup_size(256)
fn diffuse(@builtin(global_invocation_id) id: vec3u) {
    let i = id.x;

    if i >= cells() {
        return;
    }

    let moment = momentOf(current.step);
    let g = i32(settings.grain);
    let at = vec2i(i32(i % settings.grain), i32(i / settings.grain));
    var sum = 0.0;

    for (var dy = -1; dy <= 1; dy++) {
        for (var dx = -1; dx <= 1; dx++) {
            let c = (at + vec2i(dx, dy) + g) % g;
            sum += stateIn[trailBase() + u32(c.y * g + c.x)];
        }
    }

    let here = stateIn[trailBase() + i];
    let spread = mix(here, sum / 9.0, curve(SPREAD, moment));

    stateOut[trailBase() + i] = spread * curve(DECAY, moment) + f32(atomicLoad(&deposits[i])) / FIXED;
}
