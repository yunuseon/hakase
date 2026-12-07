// k1: threshold
// k2: strength
// k3: size
fn bright(uv: vec2f) -> vec3f {
    return max(a(uv) - k1, vec3f(0.0)) / max(1.0 - k1, 0.001);
}

fn picture(uv: vec2f) -> vec3f {
    let reach = (0.004 + 0.02 * k3) / vec2f(aspect(), 1.0);
    var glow = vec3f(0.0);

    for (var ring = 1; ring <= 4; ring++) {
        for (var i = 0; i < 8; i++) {
            let angle = (f32(i) + 0.5 * f32(ring)) * TAU / 8.0;
            glow += bright(uv + vec2f(cos(angle), sin(angle)) * reach * f32(ring)) / f32(ring);
        }
    }

    // Screened, not added, so the glow lifts the darks and never clips the brights flat.
    return 1.0 - (1.0 - a(uv)) * (1.0 - min(glow * k2 * 0.2, vec3f(1.0)));
}
