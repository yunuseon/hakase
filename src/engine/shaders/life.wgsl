struct Settings {
    grain: u32,
    perLoop: f32,
    warmSteps: f32,
    pictured: u32,
    layers: u32,
    samples: u32,
    seed: u32,
    born: u32,
    stays: u32,
    a: u32,
    b: u32,
    c: u32,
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

const NEVER = -1000000.0;
const LONG = 100000.0;
const DENSITY = 0u;
const FEED = 1u;
const THRESHOLD = 2u;
const SPLASH = 3u;
const STARVE = 4u;
const DROP = 5u;
const SEED_PICTURE = 1u;
const SEED_EMPTY = 2u;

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

fn slotOf(moment: f32) -> u32 {
    return min(u32(moment * f32(settings.samples)), settings.samples - 1u);
}

fn curveAt(which: u32, slot: u32) -> f32 {
    return curves[which * settings.samples + slot];
}

fn curve(which: u32, moment: f32) -> f32 {
    return curveAt(which, slotOf(moment));
}

fn brightness(cell: vec2u, moment: f32) -> f32 {
    let g = f32(settings.grain);
    let at = moment * f32(settings.layers);
    let first = u32(floor(at)) % settings.layers;
    let second = (first + 1u) % settings.layers;
    let uv = vec2f((f32(cell.x) + 0.5) / g, 1.0 - (f32(cell.y) + 0.5) / g);
    let a = textureSampleLevel(field, bilinear, uv, first, 0.0).rgb;
    let b = textureSampleLevel(field, bilinear, uv, second, 0.0).rgb;

    return dot(mix(a, b, fract(at)), vec3f(0.299, 0.587, 0.114));
}

fn bright(cell: vec2u, moment: f32) -> bool {
    return settings.pictured != 0u && brightness(cell, moment) > curve(THRESHOLD, moment);
}

// The first slot in this step whose drop bit rose, or none: a hit between two steps still lands.
fn dropSlot(at: u32) -> i32 {
    if at == 0u {
        return -1;
    }

    let n = settings.samples;
    let end = slotOf(momentOf(at));
    var k = slotOf(momentOf(at - 1u));

    for (var guard = 0u; guard < n && k != end; guard++) {
        k = (k + 1u) % n;

        if curveAt(DROP, k) > 0.5 && curveAt(DROP, (k + n - 1u) % n) <= 0.5 {
            return i32(k);
        }
    }

    return -1;
}

fn splashed(cell: vec2u, at: u32, moment: f32) -> bool {
    let slot = dropSlot(at);

    if slot < 0 {
        return false;
    }

    let g = f32(settings.grain);
    let centre = vec2f(random(at, 11u), random(at, 13u)) * g;
    let away = abs(vec2f(cell) + 0.5 - centre);
    let short = min(away, g - away);

    return length(short) <= curve(SPLASH, moment) && random(cell.y * settings.grain + cell.x, at ^ 0x5bd1e995u) < 0.5;
}

@compute @workgroup_size(256)
fn seed(@builtin(global_invocation_id) id: vec3u) {
    let i = id.x;
    let g = settings.grain;

    if i >= g * g {
        return;
    }

    let moment = momentOf(0u);
    let cell = vec2u(i % g, i / g);
    let chance = random(i, 0x51edu) < curve(DENSITY, moment);
    var alive = chance;

    if settings.seed == SEED_EMPTY {
        alive = false;
    } else if settings.seed == SEED_PICTURE && settings.pictured != 0u {
        alive = chance && bright(cell, moment);
    }

    stateOut[i] = select(NEVER, 1.0, alive);
}

@compute @workgroup_size(256)
fn grow(@builtin(global_invocation_id) id: vec3u) {
    let i = id.x;
    let g = settings.grain;

    if i >= g * g {
        return;
    }

    let now = current.step;
    let moment = momentOf(now);
    let at = vec2i(i32(i % g), i32(i / g));
    let side = i32(g);
    var around = 0u;

    for (var dy = -1; dy <= 1; dy++) {
        for (var dx = -1; dx <= 1; dx++) {
            if dx != 0 || dy != 0 {
                let c = (at + vec2i(dx, dy) + side) % side;
                around += select(0u, 1u, stateIn[u32(c.y * side + c.x)] >= 1.0);
            }
        }
    }

    let here = stateIn[i];
    let was = here >= 1.0;
    let rule = select(settings.born, settings.stays, was);
    let cell = vec2u(at);
    var next = ((rule >> around) & 1u) == 1u;

    if !next && curve(FEED, moment) > 0.0 && bright(cell, moment) {
        next = random(i, now * 3u + 1u) < curve(FEED, moment) * 0.1;
    }

    if next && curve(STARVE, moment) > 0.0 && settings.pictured != 0u && !bright(cell, moment) {
        next = random(i, now * 5u + 2u) >= curve(STARVE, moment) * 0.25;
    }

    if !next {
        next = splashed(cell, now, moment);
    }

    var out = NEVER;

    if next {
        out = select(1.0, min(here + 1.0, LONG), was);
    } else if was {
        out = -1.0;
    } else if here > -LONG {
        out = here - 1.0;
    }

    stateOut[i] = out;
}
