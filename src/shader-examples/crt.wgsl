// k1: scanlines
// k2: curve
// k3: grain
// k4: vignette
fn picture(uv: vec2f) -> vec3f {
    let centred = uv - 0.5;
    let bent = centred * (1.0 + k2 * 0.3 * dot(centred, centred)) + 0.5;

    if (any(bent < vec2f(0.0)) || any(bent > vec2f(1.0))) {
        return vec3f(0.0);
    }

    let fringe = vec2f(0.002 * (1.0 + 2.0 * k2), 0.0);
    var colour = vec3f(a(bent + fringe).r, a(bent).g, a(bent - fringe).b);
    let line = 0.5 + 0.5 * cos(bent.y * 240.0 * TAU);
    colour *= mix(1.0, 0.55 + 0.45 * line, k1);
    let seed = dot(floor(uv * resolution), vec2f(12.9898, 78.233)) + floor(t * 997.0);
    colour += (fract(sin(seed) * 43758.5453) - 0.5) * k3 * 0.2;

    return colour * mix(1.0, smoothstep(0.85, 0.25, length(centred)), k4);
}
