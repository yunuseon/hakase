// k1: swirl
// k2: blend
fn picture(uv: vec2f) -> vec3f {
    let p = uv - 0.5;
    let turn = (k1 - 0.5) * 12.0 * length(p) + sin(t * TAU) * 0.5;
    let q = vec2f(cos(turn) * p.x - sin(turn) * p.y, sin(turn) * p.x + cos(turn) * p.y) + 0.5;

    return mix(a(q), ramp(light(a(q)) + t), k2);
}
