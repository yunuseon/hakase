// k1: hold
// k2: cycles
// k3: spread
fn rainbow(phase: f32) -> vec3f {
    return 0.5 + 0.5 * cos(TAU * (phase + vec3f(0.0, 0.33, 0.67)));
}

// The picture is lit in a hue that goes round the wheel whole times a loop, and what it left grows outward, so rings of colour stream out.
fn picture(uv: vec2f) -> vec3f {
    let back = (uv - 0.5) * (1.0 - 0.03 * k3) + 0.5;
    let lit = smoothstep(0.2, 0.7, light(a(uv))) * rainbow(t * round(1.0 + k2 * 15.0) - length(uv - 0.5));

    return max(lit, past(back) * (0.8 + 0.19 * k1));
}
