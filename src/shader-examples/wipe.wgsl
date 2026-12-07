// k1: softness
// k2: angle
fn picture(uv: vec2f) -> vec3f {
    let turn = k2 * TAU;
    let along = dot(uv - 0.5, vec2f(cos(turn), sin(turn)));
    let edge = sin(t * TAU) * 0.6;
    let soft = 0.002 + k1 * 0.2;

    return mix(a(uv), b(uv), smoothstep(edge - soft, edge + soft, along));
}
