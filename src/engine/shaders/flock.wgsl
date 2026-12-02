struct Settings {
    count: u32,
    dt: f32,
    perLoop: f32,
    warmSteps: f32,
    pictured: u32,
    layers: u32,
    samples: u32,
    grid: u32,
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
@group(1) @binding(0) var<storage, read_write> counts: array<atomic<u32>>;
@group(1) @binding(1) var<storage, read_write> starts: array<u32>;
@group(1) @binding(2) var<storage, read_write> fill: array<atomic<u32>>;
@group(1) @binding(3) var<storage, read_write> sorted: array<u32>;
@group(1) @binding(4) var<storage, read_write> cellOf: array<u32>;

const TAU = 6.28318530718;
const LANES = 256u;
const FIXED = 16384.0;
const CLOSE = 0.3;
const SPACE = 1.2;
const SEPARATION = 0u;
const ALIGNMENT = 1u;
const COHESION = 2u;
const SPEED = 3u;
const PULL = 4u;
const TURN = 5u;
const WANDER = 6u;
const RADIUS = 7u;

var<workgroup> partial: array<u32, LANES>;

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

fn cellAt(p: vec2f) -> vec2u {
    let g = settings.grid;

    return min(vec2u((p + 1.0) * 0.5 * f32(g)), vec2u(g - 1u));
}

@compute @workgroup_size(256)
fn clear(@builtin(global_invocation_id) id: vec3u) {
    if id.x < settings.grid * settings.grid {
        atomicStore(&counts[id.x], 0u);
    }
}

@compute @workgroup_size(256)
fn count(@builtin(global_invocation_id) id: vec3u) {
    let i = id.x;

    if i >= settings.count {
        return;
    }

    let at = cellAt(stateIn[i].xy);
    let cell = at.y * settings.grid + at.x;
    cellOf[i] = cell;
    atomicAdd(&counts[cell], 1u);
}

@compute @workgroup_size(256)
fn scan(@builtin(local_invocation_index) lane: u32) {
    let cells = settings.grid * settings.grid;
    let per = (cells + LANES - 1u) / LANES;
    let begin = min(lane * per, cells);
    let end = min(begin + per, cells);
    var total = 0u;

    for (var cell = begin; cell < end; cell++) {
        total += atomicLoad(&counts[cell]);
    }
    partial[lane] = total;
    workgroupBarrier();

    for (var reach = 1u; reach < LANES; reach *= 2u) {
        let before = select(0u, partial[max(lane, reach) - reach], lane >= reach);
        workgroupBarrier();
        partial[lane] += before;
        workgroupBarrier();
    }

    var run = partial[lane] - total;
    for (var cell = begin; cell < end; cell++) {
        starts[cell] = run;
        atomicStore(&fill[cell], run);
        run += atomicLoad(&counts[cell]);
    }
}

@compute @workgroup_size(256)
fn scatter(@builtin(global_invocation_id) id: vec3u) {
    let i = id.x;

    if i < settings.count {
        sorted[atomicAdd(&fill[cellOf[i]], 1u)] = i;
    }
}

// Each neighbouring cell once, however few there are: with two across, the cell left and the cell right are the same one.
fn around(g: u32) -> vec2i {
    return vec2i(select(0, -1, g >= 2u), select(0, 1, g >= 3u));
}

fn fixed(v: vec2f) -> vec2i {
    return vec2i(round(v * FIXED));
}

@compute @workgroup_size(256)
fn advance(@builtin(global_invocation_id) id: vec3u) {
    let i = id.x;
    let alive = i < settings.count;
    let me = stateIn[min(i, settings.count - 1u)];
    let moment = momentOf(current.step);
    let r = curve(RADIUS, moment);
    // Personal space shrinks as the flock grows, or a large flock covers the whole sky and can only tile it.
    let close = min(r * CLOSE, SPACE / sqrt(f32(settings.count)));
    let g = i32(settings.grid);
    let home = vec2i(cellAt(me.xy));
    let span = around(settings.grid);
    var seen = 0u;
    // In integers: the grid lists each cell's birds in whatever order the atomics fell, and an integer sum is the same in any order.
    var away = vec2i(0);
    var heading = vec2i(0);
    var offset = vec2i(0);

    for (var dy = span.x; dy <= span.y; dy++) {
        for (var dx = span.x; dx <= span.y; dx++) {
            let at = (home + vec2i(dx, dy) + g) % g;
            let cell = u32(at.y * g + at.x);
            let first = starts[cell];
            let n = atomicLoad(&counts[cell]);

            for (var k = 0u; k < n; k++) {
                let j = sorted[first + k];
                let other = stateIn[j];
                let d = apart(other.xy - me.xy);
                let near = dot(d, d);

                if j != i && near < r * r && near > 0.0 {
                    let distance = sqrt(near);
                    seen += 1u;
                    away += fixed(-d / distance * max(0.0, 1.0 - distance / close));
                    heading += fixed(other.zw);
                    offset += fixed(d);
                }
            }
        }
    }

    if !alive {
        return;
    }

    let speed = curve(SPEED, moment);
    var steer = vec2f(0.0);

    if seen > 0u {
        let many = f32(seen);
        steer += curve(SEPARATION, moment) * vec2f(away) / FIXED * speed * 2.0;
        steer += curve(ALIGNMENT, moment) * (vec2f(heading) / FIXED / many - me.zw);
        steer += curve(COHESION, moment) * (vec2f(offset) / FIXED / many) / r * speed;
    }

    let time = f32(current.step) * settings.dt;
    let drift = random(i, 4u) * TAU + 3.0 * sin(time * (0.5 + random(i, 5u)) + random(i, 6u) * TAU);
    steer += curve(WANDER, moment) * vec2f(cos(drift), sin(drift)) * speed;

    if settings.pictured != 0u {
        steer += curve(PULL, moment) * slope(me.xy, moment) * speed;
    }

    let most = curve(TURN, moment) * speed;
    let strength = length(steer);
    steer = select(steer, steer / strength * most, strength > most);

    let velocity = me.zw + steer * settings.dt;
    let pace = max(length(velocity), 0.00001);
    let eased = clamp(pace + (speed - pace) * min(1.0, 2.0 * settings.dt), 0.3 * speed, 2.0 * speed);
    let moved = velocity / pace * eased;

    stateOut[i] = vec4f(wrapped(me.xy + moved * settings.dt), moved);
}
