@group(0) @binding(1) var<storage, read> particles: array<Particle>;
@group(0) @binding(2) var palette: texture_2d<f32>;
@group(0) @binding(3) var nearest: sampler;

struct Varying {
    @builtin(position) position: vec4f,
    @location(0) @interpolate(flat) head: vec2f,
    @location(1) @interpolate(flat) tail: vec2f,
    @location(2) @interpolate(flat) radius: f32,
    @location(3) @interpolate(flat) alpha: f32,
    @location(4) @interpolate(flat) tint: f32,
};

const CORNERS = array<vec2f, 6>(
    vec2f(-1.0, -1.0),
    vec2f(1.0, -1.0),
    vec2f(1.0, 1.0),
    vec2f(-1.0, -1.0),
    vec2f(1.0, 1.0),
    vec2f(-1.0, 1.0),
);

fn pixelOf(p: vec2f) -> vec2f {
    return vec2f(
        (p.x / settings.half.x * 0.5 + 0.5) * settings.resolution.x,
        (0.5 - p.y / settings.half.y * 0.5) * settings.resolution.y,
    );
}

fn segments() -> u32 {
    return select(1u, TRAIL - 1u, settings.streak > 0.0);
}

@vertex
fn segment(@builtin(vertex_index) vertex: u32, @builtin(instance_index) instance: u32) -> Varying {
    let count = segments();
    let index = instance / count;
    let piece = instance % count;
    // Fields one by one, never the whole record: every vertex of every segment reads it, dead or alive.
    let look = particles[index].look;
    var out: Varying;

    if look.z <= 0.0 {
        out.position = vec4f(2.0, 2.0, 0.0, 1.0);
        return out;
    }

    let head = pixelOf(particles[index].trail[piece]);
    let tail = select(head, pixelOf(particles[index].trail[piece + 1u]), settings.streak > 0.0);
    let along = tail - head;
    let direction = select(vec2f(1.0, 0.0), normalize(along), length(along) > 0.001);
    let normal = vec2f(-direction.y, direction.x);
    let radius = settings.size * 0.5;
    let reach = max(radius, 0.5) + 1.0;
    let corner = CORNERS[vertex];
    let end = select(head - direction * reach, tail + direction * reach, corner.x > 0.0);
    let at = end + normal * corner.y * reach;

    out.position = vec4f(
        at.x / settings.resolution.x * 2.0 - 1.0,
        1.0 - at.y / settings.resolution.y * 2.0,
        0.0,
        1.0,
    );
    out.head = head;
    out.tail = tail;
    out.radius = radius;
    out.alpha = settings.opacity * look.z * (1.0 - f32(piece) / f32(count));
    out.tint = look.y;

    return out;
}

@fragment
fn dab(v: Varying) -> @location(0) vec4f {
    let along = v.tail - v.head;
    let span = max(dot(along, along), 0.0001);
    let onto = clamp(dot(v.position.xy - v.head, along) / span, 0.0, 1.0);
    let apart = length(v.position.xy - (v.head + along * onto));
    // A line thinner than a pixel draws fainter, not wider, or a size signal could never thin it.
    let thin = min(v.radius * 2.0, 1.0);
    let cover = clamp(max(v.radius, 0.5) + 0.5 - apart, 0.0, 1.0) * thin;
    let colour = textureSampleLevel(palette, nearest, vec2f(clamp(v.tint, 0.0, 1.0), 0.5), 0.0).rgb;
    let alpha = v.alpha * cover;

    return vec4f(colour * alpha, alpha);
}
