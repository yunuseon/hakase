struct Look {
    resolution: vec2f,
    exposure: f32,
    weight: f32,
    count: u32,
    grain: u32,
    a: u32,
    b: u32,
};

@group(0) @binding(0) var<uniform> look: Look;
@group(0) @binding(1) var<storage, read> main: array<f32>;
@group(0) @binding(2) var<storage, read> ghost: array<f32>;
@group(0) @binding(3) var palette: texture_2d<f32>;
@group(0) @binding(4) var nearest: sampler;

struct Varying {
    @builtin(position) position: vec4f,
    @location(0) uv: vec2f,
};

@vertex
fn fullscreen(@builtin(vertex_index) id: u32) -> Varying {
    let corner = vec2f(f32((id << 1u) & 2u), f32(id & 2u));

    return Varying(vec4f(corner * 2.0 - 1.0, 0.0, 1.0), corner);
}

fn cellOf(c: vec2i) -> u32 {
    let g = i32(look.grain);
    let w = (c % g + g) % g;

    return look.count * 4u + u32(w.y * g + w.x);
}

fn trail(p: vec2f) -> f32 {
    let below = floor(p - 0.5);
    let f = p - 0.5 - below;
    let c = vec2i(below);
    let corners = array<u32, 4>(
        cellOf(c),
        cellOf(c + vec2i(1, 0)),
        cellOf(c + vec2i(0, 1)),
        cellOf(c + vec2i(1, 1)),
    );
    var values = array<f32, 4>();

    for (var k = 0; k < 4; k++) {
        values[k] = mix(main[corners[k]], ghost[corners[k]], look.weight);
    }

    return mix(mix(values[0], values[1], f.x), mix(values[2], values[3], f.x), f.y);
}

@fragment
fn shade(v: Varying) -> @location(0) vec4f {
    let side = max(look.resolution.x, look.resolution.y);
    let square = (v.uv - 0.5) * look.resolution / side + 0.5;
    let level = 1.0 - exp(-trail(square * f32(look.grain)) * look.exposure * 0.02);

    return vec4f(textureSample(palette, nearest, vec2f(min(level, 0.999), 0.5)).rgb, 1.0);
}
