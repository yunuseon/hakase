@group(0) @binding(1) var field: texture_2d_array<f32>;
@group(0) @binding(2) var bilinear: sampler;
@group(0) @binding(3) var<storage, read> curves: array<f32>;
@group(0) @binding(4) var<storage, read_write> particles: array<Particle>;

const TAU = 6.28318530718;
const SPEED = 3.0;
const FIELD_PICTURE = 1u;
const FIELD_PLATE = 2u;
const PI = 3.14159265359;
const FLOW_DOWNHILL = 0u;
const FLOW_UPHILL = 1u;
const EMIT_EVERYWHERE = 0u;
const EMIT_CENTRE = 1u;
const EMIT_RING = 2u;
const EMIT_TOP = 3u;
const EMIT_BOTTOM = 4u;
const EMIT_BRIGHT = 5u;

fn pcg(v: u32) -> u32 {
    let state = v * 747796405u + 2891336453u;
    let word = ((state >> ((state >> 28u) + 4u)) ^ state) * 277803737u;

    return (word >> 22u) ^ word;
}

fn random(index: u32, salt: u32) -> f32 {
    return f32(pcg(pcg(index) ^ (salt * 1013904223u))) / 4294967295.0;
}

fn corner(cell: vec3i) -> vec3f {
    var v = bitcast<vec3u>(cell) * 1664525u + 1013904223u;
    v.x += v.y * v.z;
    v.y += v.z * v.x;
    v.z += v.x * v.y;
    v ^= v >> vec3u(16u);
    v.x += v.y * v.z;
    v.y += v.z * v.x;
    v.z += v.x * v.y;

    return vec3f(v) / 2147483647.5 - 1.0;
}

// Gradient noise with its derivatives (x is the value, yzw the gradient), so a curl needs no neighbours.
fn noised(p: vec3f) -> vec4f {
    let i = vec3i(floor(p));
    let f = fract(p);
    let u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
    let du = 30.0 * f * f * (f * (f - 2.0) + 1.0);
    let ga = corner(i);
    let gb = corner(i + vec3i(1, 0, 0));
    let gc = corner(i + vec3i(0, 1, 0));
    let gd = corner(i + vec3i(1, 1, 0));
    let ge = corner(i + vec3i(0, 0, 1));
    let gf = corner(i + vec3i(1, 0, 1));
    let gg = corner(i + vec3i(0, 1, 1));
    let gh = corner(i + vec3i(1, 1, 1));
    let va = dot(ga, f);
    let vb = dot(gb, f - vec3f(1.0, 0.0, 0.0));
    let vc = dot(gc, f - vec3f(0.0, 1.0, 0.0));
    let vd = dot(gd, f - vec3f(1.0, 1.0, 0.0));
    let ve = dot(ge, f - vec3f(0.0, 0.0, 1.0));
    let vf = dot(gf, f - vec3f(1.0, 0.0, 1.0));
    let vg = dot(gg, f - vec3f(0.0, 1.0, 1.0));
    let vh = dot(gh, f - vec3f(1.0, 1.0, 1.0));
    let k = -va + vb + vc - vd + ve - vf - vg + vh;
    let value =
        va + u.x * (vb - va) + u.y * (vc - va) + u.z * (ve - va) + u.x * u.y * (va - vb - vc + vd) +
        u.y * u.z * (va - vc - ve + vg) + u.z * u.x * (va - vb - ve + vf) + k * u.x * u.y * u.z;
    let gradient =
        ga + u.x * (gb - ga) + u.y * (gc - ga) + u.z * (ge - ga) + u.x * u.y * (ga - gb - gc + gd) +
        u.y * u.z * (ga - gc - ge + gg) + u.z * u.x * (ga - gb - ge + gf) +
        (-ga + gb + gc - gd + ge - gf - gg + gh) * u.x * u.y * u.z +
        du * (vec3f(vb, vc, ve) - va + u.yzx * vec3f(va - vb - vc + vd, va - vc - ve + vg, va - vb - ve + vf) +
            u.zxy * vec3f(va - vb - ve + vf, va - vb - vc + vd, va - vc - ve + vg) + u.yzx * u.zxy * k);

    return vec4f(value, gradient);
}

// Periodic in time: the loop's last moment flows into its first.
fn curl(p: vec2f, time: f32) -> vec2f {
    let q = p * settings.scale;
    let angle = TAU * settings.turns * time;
    let rising = noised(vec3f(q, 0.8 * cos(angle))).yz + noised(vec3f(q + 31.4, 0.8 * sin(angle))).yz;

    return vec2f(rising.y, -rising.x) * 0.5;
}

fn uvOf(p: vec2f) -> vec2f {
    return vec2f(p.x / settings.half.x * 0.5 + 0.5, 0.5 - p.y / settings.half.y * 0.5);
}

fn brightness(p: vec2f, time: f32) -> f32 {
    let at = fract(time) * f32(settings.layers);
    let first = u32(floor(at)) % settings.layers;
    let second = (first + 1u) % settings.layers;
    let uv = uvOf(p);
    let a = textureSampleLevel(field, bilinear, uv, first, 0.0).rgb;
    let b = textureSampleLevel(field, bilinear, uv, second, 0.0).rgb;

    return dot(mix(a, b, fract(at)), vec3f(0.299, 0.587, 0.114));
}

fn slope(p: vec2f, time: f32) -> vec2f {
    let h = 0.02;
    let g = vec2f(
        brightness(p + vec2f(h, 0.0), time) - brightness(p - vec2f(h, 0.0), time),
        brightness(p + vec2f(0.0, h), time) - brightness(p - vec2f(0.0, h), time),
    ) / (2.0 * h);
    let steep = g / max(length(g), 1.0);

    if settings.flow == FLOW_DOWNHILL {
        return -steep;
    }
    if settings.flow == FLOW_UPHILL {
        return steep;
    }

    return vec2f(-steep.y, steep.x);
}

fn pushedBy(p: vec2f, time: f32, kick: vec2f) -> vec2f {
    if settings.field == FIELD_PLATE {
        return plate(p, time, kick);
    }
    if settings.field == FIELD_PICTURE && settings.pictured == 1u {
        return slope(p, time);
    }

    return curl(p, time);
}

fn velocity(p: vec2f, time: f32, push: vec2f, kick: vec2f) -> vec2f {
    let pushed = pushedBy(p, time, kick);

    return (settings.force * pushed + vec2f(0.0, -settings.fall) + push) * SPEED;
}

fn emitted(index: u32) -> vec2f {
    let a = random(index, 1u);
    let b = random(index, 2u);
    let spread = max(settings.spread, 0.02);

    switch settings.emitter {
        case EMIT_CENTRE: {
            return spread * 0.5 * sqrt(a) * vec2f(cos(TAU * b), sin(TAU * b));
        }
        case EMIT_RING: {
            let radius = 0.05 + spread * 0.9 + 0.02 * (a - 0.5);

            return radius * vec2f(cos(TAU * b), sin(TAU * b));
        }
        case EMIT_TOP: {
            return vec2f((a * 2.0 - 1.0) * settings.half.x * spread, settings.half.y * (0.98 - 0.04 * b));
        }
        case EMIT_BOTTOM: {
            return vec2f((a * 2.0 - 1.0) * settings.half.x * spread, -settings.half.y * (0.98 - 0.04 * b));
        }
        default: {
            return (vec2f(a, b) * 2.0 - 1.0) * settings.half;
        }
    }
}

fn slotOf(time: f32) -> u32 {
    return u32(floor(fract(time) * f32(settings.samples))) % settings.samples;
}

fn plate(p: vec2f, time: f32, kick: vec2f) -> vec2f {
    let at = slotOf(time);
    let m = curves[settings.samples + at];
    let n = curves[2u * settings.samples + at];
    let a = PI * p;
    let figure = cos(n * a.x) * cos(m * a.y) - cos(m * a.x) * cos(n * a.y);
    let gradient = PI * vec2f(
        -n * sin(n * a.x) * cos(m * a.y) + m * sin(m * a.x) * cos(n * a.y),
        -m * cos(n * a.x) * sin(m * a.y) + n * cos(m * a.x) * sin(n * a.y),
    );

    return -figure * gradient / (PI * (m + n)) + kick * settings.shake * abs(figure);
}

fn burstAt(time: f32) -> f32 {
    return curves[slotOf(time)];
}

@compute @workgroup_size(64)
fn advance(@builtin(global_invocation_id) id: vec3u) {
    let index = id.x;

    if index >= settings.count {
        return;
    }

    let birth = random(index, 0u);
    let age = fract(settings.t - birth);
    let start = emitted(index);
    let bright = settings.emitter == EMIT_BRIGHT && settings.pictured == 1u;
    let alive =
        age < settings.life &&
        (settings.bursts == 0u || burstAt(birth) >= 0.5) &&
        (!bright || brightness(start, birth) > random(index, 3u));

    if !alive {
        particles[index].look = vec4f(0.0);
        return;
    }

    let through = age / settings.life;
    let total = through * f32(settings.steps);
    let whole = u32(floor(total));
    let dt = settings.life / f32(settings.steps);
    let stride = max(1u, u32(round(settings.streak * f32(settings.steps) / f32(TRAIL - 1u))));
    var trail: array<vec2f, 8>;
    for (var j = 0u; j < TRAIL; j++) {
        trail[j] = start;
    }

    let heading = TAU * random(index, 4u);
    let thrown = settings.spray * (0.5 + random(index, 5u)) * vec2f(cos(heading), sin(heading));
    var p = start;
    for (var k = 0u; k < whole; k++) {
        let fading = 1.0 - f32(k) / f32(settings.steps);
        let shaken = TAU * random(index ^ (k * 2654435761u), 6u);
        p += velocity(p, birth + f32(k) * dt, thrown * fading * fading, vec2f(cos(shaken), sin(shaken))) * dt;
        let back = whole - (k + 1u);
        if back % stride == 0u && back / stride + 1u < TRAIL {
            trail[back / stride + 1u] = p;
        }
    }
    let left = 1.0 - through;
    let moving = velocity(p, birth + f32(whole) * dt, thrown * left * left, vec2f(0.0));
    p += moving * dt * (total - f32(whole));
    trail[0] = p;

    let fastest = SPEED * (settings.force + abs(settings.fall) + settings.spray) + 0.0001;
    let raw = select(through, clamp(length(moving) / fastest, 0.0, 1.0), settings.colouring == 1u);
    // The ramp's first colour is the backdrop: a tint near 0 would vanish into it.
    let tint = 0.3 + 0.7 * raw;
    let fade = smoothstep(0.0, 0.08, through) * (1.0 - smoothstep(0.8, 1.0, through));

    particles[index].trail = trail;
    particles[index].look = vec4f(through, tint, fade, 0.0);
}
