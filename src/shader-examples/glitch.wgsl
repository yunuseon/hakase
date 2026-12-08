// k1: tear
// k2: bands
// k3: split
// k4: rate
fn noise(p: vec2f) -> f32 {
    return fract(sin(dot(p, vec2f(127.1, 311.7))) * 43758.5453);
}

fn picture(uv: vec2f) -> vec3f {
    let moment = floor(t * mix(60.0, 600.0, k4));
    let band = floor(uv.y * mix(6.0, 60.0, k2));
    let roll = noise(vec2f(band, moment));
    var shifted = uv;

    if (roll > 1.0 - k1 * 0.7) {
        shifted.x += (noise(vec2f(moment, band)) - 0.5) * k1 * 0.35;
    }

    let block = floor(uv * vec2f(12.0, 9.0));
    if (noise(block + moment * 0.37) > 1.0 - k1 * 0.12) {
        shifted = (block + vec2f(noise(block), noise(block + 7.0))) / vec2f(12.0, 9.0);
    }

    let split = vec2f((k3 * 0.01) * (1.0 + 4.0 * k1 * roll), 0.0);
    let colour = vec3f(a(shifted + split).r, a(shifted).g, a(shifted - split).b);
    let line = step(0.997 - k1 * 0.01, noise(vec2f(floor(uv.y * resolution.y), moment)));

    return colour + line * 0.6;
}
