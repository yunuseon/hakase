// k1: hold
// k2: zoom
// k3: turn
fn picture(uv: vec2f) -> vec3f {
    let p = uv - 0.5;
    let turn = (k3 - 0.5) * 0.1;
    let r = vec2f(cos(turn) * p.x - sin(turn) * p.y, sin(turn) * p.x + cos(turn) * p.y);
    let back = r / (1.0 + (k2 - 0.5) * 0.1) + 0.5;

    return max(a(uv), past(back) * (0.8 + 0.19 * k1));
}
