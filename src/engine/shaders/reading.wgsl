struct Settings {
    moment: u32,
    side: u32,
    a: u32,
    b: u32,
};

@group(0) @binding(0) var<uniform> settings: Settings;
@group(0) @binding(1) var cell: texture_2d<f32>;
@group(0) @binding(2) var<storage, read_write> before: array<f32>;
@group(0) @binding(3) var<storage, read_write> first: array<f32>;
@group(0) @binding(4) var<storage, read_write> readings: array<f32>;

const LANES = 256u;
const FIELDS = 5u;

var<workgroup> colours: array<vec4f, LANES>;
var<workgroup> moved: array<f32, LANES>;

fn luma(colour: vec3f) -> f32 {
    return dot(colour, vec3f(0.2126, 0.7152, 0.0722));
}

// A tree in a fixed shape, so the same picture always sums to the same bits.
fn summed(lane: u32) {
    for (var span = LANES / 2u; span > 0u; span /= 2u) {
        workgroupBarrier();
        if lane < span {
            colours[lane] += colours[lane + span];
            moved[lane] += moved[lane + span];
        }
    }
    workgroupBarrier();
}

@compute @workgroup_size(256)
fn reduce(@builtin(local_invocation_index) lane: u32) {
    let pixels = settings.side * settings.side;
    var colour = vec4f(0.0);
    var motion = 0.0;

    for (var pixel = lane; pixel < pixels; pixel += LANES) {
        let rgb = textureLoad(cell, vec2u(pixel % settings.side, pixel / settings.side), 0).rgb;
        let bright = luma(rgb);
        colour += vec4f(rgb, bright);
        motion += abs(bright - before[pixel]);
        before[pixel] = bright;
        if settings.moment == 0u {
            first[pixel] = bright;
        }
    }

    colours[lane] = colour;
    moved[lane] = motion;
    summed(lane);

    if lane == 0u {
        let base = settings.moment * FIELDS;
        let total = colours[0] / f32(pixels);
        readings[base] = total.r;
        readings[base + 1u] = total.g;
        readings[base + 2u] = total.b;
        readings[base + 3u] = total.a;
        readings[base + 4u] = moved[0] / f32(pixels);
    }
}

// The first moment's motion is against the last, which is only drawn at the end.
@compute @workgroup_size(256)
fn close(@builtin(local_invocation_index) lane: u32) {
    let pixels = settings.side * settings.side;
    var motion = 0.0;

    for (var pixel = lane; pixel < pixels; pixel += LANES) {
        motion += abs(first[pixel] - before[pixel]);
    }

    colours[lane] = vec4f(0.0);
    moved[lane] = motion;
    summed(lane);

    if lane == 0u {
        readings[4u] = moved[0] / f32(pixels);
    }
}
