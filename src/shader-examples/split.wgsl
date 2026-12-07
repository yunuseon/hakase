// k1: spread
// k2: wobble
fn picture(uv: vec2f) -> vec3f {
    let angle = t * TAU;
    let shift = vec2f(cos(angle), sin(angle)) * k1 * 0.03 * (1.0 + k2 * sin(uv.y * 40.0 + angle * 3.0));

    return vec3f(a(uv + shift).r, a(uv).g, a(uv - shift).b);
}
