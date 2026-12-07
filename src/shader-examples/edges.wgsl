// k1: strength
// k2: width
fn picture(uv: vec2f) -> vec3f {
    let step = (1.0 + k2 * 4.0) / resolution;
    let x = light(a(uv + vec2f(step.x, 0.0))) - light(a(uv - vec2f(step.x, 0.0)));
    let y = light(a(uv + vec2f(0.0, step.y))) - light(a(uv - vec2f(0.0, step.y)));
    let edge = clamp(length(vec2f(x, y)) * (2.0 + k1 * 12.0), 0.0, 1.0);

    return ramp(edge * 0.7 + 0.3) * edge;
}
