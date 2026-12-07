// k1: scale
// k2: shift
fn picture(uv: vec2f) -> vec3f {
    let p = (uv - 0.5) * vec2f(aspect(), 1.0) * (4.0 + k1 * 12.0);
    let angle = t * TAU;
    let v = sin(p.x + angle) + sin(p.y * 1.3 - angle) + sin(length(p) * 1.7 + angle * 2.0);

    return ramp(v * 0.125 + 0.5 + k2);
}
