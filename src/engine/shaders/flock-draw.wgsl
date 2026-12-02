struct Look {
    resolution: vec2f,
    size: f32,
    streak: f32,
    opacity: f32,
    colouring: u32,
    speed: f32,
    scale: f32,
};

@group(0) @binding(0) var<uniform> look: Look;
@group(0) @binding(1) var<storage, read> birds: array<vec4f>;
@group(0) @binding(2) var palette: texture_2d<f32>;
@group(0) @binding(3) var nearest: sampler;

struct Varying {
    @builtin(position) position: vec4f,
    @location(0) @interpolate(flat) head: vec2f,
    @location(1) @interpolate(flat) tail: vec2f,
    @location(2) @interpolate(flat) radius: f32,
    @location(3) @interpolate(flat) tint: f32,
};

const CORNERS = array<vec2f, 6>(
    vec2f(-1.0, -1.0),
    vec2f(1.0, -1.0),
    vec2f(1.0, 1.0),
    vec2f(-1.0, -1.0),
    vec2f(1.0, 1.0),
    vec2f(-1.0, 1.0),
);

const COLOUR_SPEED = 1u;

fn pixelOf(p: vec2f) -> vec2f {
    return look.resolution * 0.5 + vec2f(p.x, -p.y) * look.scale;
}

@vertex
fn bird(@builtin(vertex_index) vertex: u32, @builtin(instance_index) index: u32) -> Varying {
    let state = birds[index];
    let pace = length(state.zw);
    let direction = select(vec2f(1.0, 0.0), state.zw / pace, pace > 0.00001);
    let head = pixelOf(state.xy);
    let tail = head - vec2f(direction.x, -direction.y) * look.streak * 0.06 * look.scale;
    let along = tail - head;
    let ahead = select(vec2f(1.0, 0.0), normalize(along), length(along) > 0.001);
    let normal = vec2f(-ahead.y, ahead.x);
    let radius = look.size * 0.5;
    let reach = max(radius, 0.5) + 1.0;
    let corner = CORNERS[vertex];
    let end = select(head - ahead * reach, tail + ahead * reach, corner.x > 0.0);
    let at = end + normal * corner.y * reach;
    var out: Varying;

    out.position = vec4f(
        at.x / look.resolution.x * 2.0 - 1.0,
        1.0 - at.y / look.resolution.y * 2.0,
        0.0,
        1.0,
    );
    out.head = head;
    out.tail = tail;
    out.radius = radius;
    // Lifted off the ramp's first colour, which is the backdrop; a sine rather than the angle itself, so no seam where it wraps.
    out.tint = select(
        0.65 + 0.35 * sin(atan2(direction.y, direction.x)),
        0.3 + 0.7 * clamp(pace / max(look.speed * 1.6, 0.00001), 0.0, 1.0),
        look.colouring == COLOUR_SPEED,
    );

    return out;
}

@fragment
fn dab(v: Varying) -> @location(0) vec4f {
    let along = v.tail - v.head;
    let span = max(dot(along, along), 0.0001);
    let onto = clamp(dot(v.position.xy - v.head, along) / span, 0.0, 1.0);
    let off = length(v.position.xy - (v.head + along * onto));
    let thin = min(v.radius * 2.0, 1.0);
    let cover = clamp(max(v.radius, 0.5) + 0.5 - off, 0.0, 1.0) * thin;
    let colour = textureSampleLevel(palette, nearest, vec2f(clamp(v.tint, 0.0, 1.0), 0.5), 0.0).rgb;
    let alpha = look.opacity * cover * (1.0 - 0.6 * onto);

    return vec4f(colour * alpha, alpha);
}
