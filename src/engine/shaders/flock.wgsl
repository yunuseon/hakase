struct Settings {
    count: u32,
    dt: f32,
    radius: f32,
    turn: f32,
    wander: f32,
    pictured: u32,
    layers: u32,
    samples: u32,
    perLoop: f32,
    warmSteps: f32,
    spare: vec2f,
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
@group(0) @binding(5) var<storage, read> stateIn: array<vec4f>;
@group(0) @binding(6) var<storage, read_write> stateOut: array<vec4f>;

const TAU = 6.28318530718;
const TILE = 256u;
const CLOSE = 0.3;
const SPACE = 1.2;
const SEPARATION = 0u;
const ALIGNMENT = 1u;
const COHESION = 2u;
const SPEED = 3u;
const PULL = 4u;

var<workgroup> tile: array<vec4f, TILE>;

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

fn brightness(p: vec2f, moment: f32) -> f32 {
    let at = moment * f32(settings.layers);
    let first = u32(floor(at)) % settings.layers;
    let second = (first + 1u) % settings.layers;
    let uv = vec2f(p.x * 0.5 + 0.5, 0.5 - p.y * 0.5);
    let a = textureSampleLevel(field, bilinear, uv, first, 0.0).rgb;
    let b = textureSampleLevel(field, bilinear, uv, second, 0.0).rgb;

    return dot(mix(a, b, fract(at)), vec3f(0.299, 0.587, 0.114));
}

fn slope(p: vec2f, moment: f32) -> vec2f {
    let e = 0.03;
    let g = vec2f(
        brightness(p + vec2f(e, 0.0), moment) - brightness(p - vec2f(e, 0.0), moment),
        brightness(p + vec2f(0.0, e), moment) - brightness(p - vec2f(0.0, e), moment),
    ) * 8.0;

    return g / max(1.0, length(g));
}

// The short way round the torus, so a bird at one edge sees its neighbours over the other.
fn apart(d: vec2f) -> vec2f {
    return d - 2.0 * round(d * 0.5);
}

fn wrapped(p: vec2f) -> vec2f {
    return p - 2.0 * floor((p + 1.0) * 0.5);
}

@compute @workgroup_size(256)
fn seed(@builtin(global_invocation_id) id: vec3u) {
    let i = id.x;

    if i >= settings.count {
        return;
    }

    let angle = random(i, 3u) * TAU;
    let speed = curve(SPEED, momentOf(0u));

    stateOut[i] = vec4f(
        vec2f(random(i, 1u), random(i, 2u)) * 2.0 - 1.0,
        vec2f(cos(angle), sin(angle)) * speed,
    );
}

@compute @workgroup_size(256)
fn advance(@builtin(global_invocation_id) id: vec3u, @builtin(local_invocation_index) local: u32) {
    let i = id.x;
    let alive = i < settings.count;
    let me = stateIn[min(i, settings.count - 1u)];
    let r = settings.radius;
    // Personal space shrinks as the flock grows, or a large flock covers the whole sky and can only tile it.
    let close = min(r * CLOSE, SPACE / sqrt(f32(settings.count)));
    var seen = 0.0;
    var away = vec2f(0.0);
    var heading = vec2f(0.0);
    var offset = vec2f(0.0);

    // In a fixed order, never by atomics: a sum taken in another order differs in its last bit, and a flock magnifies it.
    for (var base = 0u; base < settings.count; base += TILE) {
        tile[local] = stateIn[min(base + local, settings.count - 1u)];
        workgroupBarrier();

        let n = min(TILE, settings.count - base);
        for (var k = 0u; k < n; k++) {
            let other = tile[k];
            let d = apart(other.xy - me.xy);
            let near = dot(d, d);

            if base + k != i && near < r * r && near > 0.0 {
                let distance = sqrt(near);
                seen += 1.0;
                away -= d / distance * max(0.0, 1.0 - distance / close);
                heading += other.zw;
                offset += d;
            }
        }
        workgroupBarrier();
    }

    if !alive {
        return;
    }

    let moment = momentOf(current.step);
    let speed = curve(SPEED, moment);
    var steer = vec2f(0.0);

    if seen > 0.0 {
        steer += curve(SEPARATION, moment) * away * speed * 2.0;
        steer += curve(ALIGNMENT, moment) * (heading / seen - me.zw);
        steer += curve(COHESION, moment) * (offset / seen) / r * speed;
    }

    let time = f32(current.step) * settings.dt;
    let drift = random(i, 4u) * TAU + 3.0 * sin(time * (0.5 + random(i, 5u)) + random(i, 6u) * TAU);
    steer += settings.wander * vec2f(cos(drift), sin(drift)) * speed;

    if settings.pictured != 0u {
        steer += curve(PULL, moment) * slope(me.xy, moment) * speed;
    }

    let most = settings.turn * speed;
    let strength = length(steer);
    steer = select(steer, steer / strength * most, strength > most);

    let velocity = me.zw + steer * settings.dt;
    let pace = max(length(velocity), 0.00001);
    let eased = clamp(pace + (speed - pace) * min(1.0, 2.0 * settings.dt), 0.3 * speed, 2.0 * speed);
    let moved = velocity / pace * eased;

    stateOut[i] = vec4f(wrapped(me.xy + moved * settings.dt), moved);
}
