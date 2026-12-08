struct Look {
    resolution: vec2f,
    weight: f32,
    glow: f32,
    trail: f32,
    gap: f32,
    grain: u32,
    a: u32,
};

@group(0) @binding(0) var<uniform> look: Look;
@group(0) @binding(1) var<storage, read> main: array<f32>;
@group(0) @binding(2) var<storage, read> ghost: array<f32>;
@group(0) @binding(3) var palette: texture_2d<f32>;
@group(0) @binding(4) var nearest: sampler;

const LONG = 100000.0;

struct Varying {
    @builtin(position) position: vec4f,
    @location(0) uv: vec2f,
};

@vertex
fn fullscreen(@builtin(vertex_index) id: u32) -> Varying {
    let corner = vec2f(f32((id << 1u) & 2u), f32(id & 2u));

    return Varying(vec4f(corner * 2.0 - 1.0, 0.0, 1.0), corner);
}

// How bright a cell is and how much of it is drawn: newborns flash, the old settle, the dead shrink as they fade.
fn lit(v: f32) -> vec2f {
    if v >= 1.0 {
        return vec2f(0.62 + 0.38 * exp(-(v - 1.0) / max(look.glow * 12.0, 0.01)), 1.0);
    }

    if v > -LONG && look.trail > 0.0 {
        let fade = exp(-(-v - 1.0) / (look.trail * 24.0));

        return vec2f(0.42 * fade, 0.4 + 0.5 * fade);
    }

    return vec2f(0.0);
}

fn covered(local: vec2f, size: f32, cellPixels: f32) -> f32 {
    let extent = (0.5 - look.gap * 0.5) * size;
    let corner = extent * 0.35;
    let q = abs(local - 0.5) - (extent - corner);
    let edge = length(max(q, vec2f(0.0))) + min(max(q.x, q.y), 0.0) - corner;

    return clamp(0.5 - edge * cellPixels, 0.0, 1.0);
}

@fragment
fn shade(v: Varying) -> @location(0) vec4f {
    let side = max(look.resolution.x, look.resolution.y);
    let square = (v.uv - 0.5) * look.resolution / side + 0.5;
    let g = look.grain;
    let p = square * f32(g);
    let cell = vec2u(vec2i(floor(p)) % vec2i(i32(g)) + vec2i(i32(g))) % vec2u(g);
    let local = fract(p);
    let index = cell.y * g + cell.x;
    let cellPixels = side / f32(g);
    let a = lit(main[index]);
    let b = lit(ghost[index]);
    let level = mix(a.x * covered(local, a.y, cellPixels), b.x * covered(local, b.y, cellPixels), look.weight);

    return vec4f(textureSample(palette, nearest, vec2f(min(level, 0.999), 0.5)).rgb, 1.0);
}
