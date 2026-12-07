var<private> t: f32;
var<private> k1: f32;
var<private> k2: f32;
var<private> k3: f32;
var<private> k4: f32;
var<private> resolution: vec2f;

// Sampled at level 0, never textureSample: that may only run in uniform control flow, and a pedal's code branches.
fn a(uv: vec2f) -> vec3f {
    return textureSampleLevel(in0, bilinear, at(uv), 0.0).rgb;
}

fn b(uv: vec2f) -> vec3f {
    return textureSampleLevel(in1, bilinear, at(uv), 0.0).rgb;
}

fn past(uv: vec2f) -> vec3f {
    return textureSampleLevel(previous, bilinear, at(uv), 0.0).rgb;
}

fn ramp(x: f32) -> vec3f {
    return textureSampleLevel(palette, nearest, vec2f(fract(x), 0.5), 0.0).rgb;
}

fn light(colour: vec3f) -> f32 {
    return dot(colour, vec3f(0.2126, 0.7152, 0.0722));
}

fn aspect() -> f32 {
    return resolution.x / max(resolution.y, 1.0);
}
