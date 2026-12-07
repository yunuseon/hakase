// k1: speed
// k2: twist
// k3: fog
fn mirrored(x: vec2f) -> vec2f {
    return 1.0 - abs(1.0 - vec2f(floorMod(x.x, 2.0), floorMod(x.y, 2.0)));
}

// The picture wrapped round the inside of a tube flying past; whole laps a loop, so it loops.
fn picture(uv: vec2f) -> vec3f {
    let p = (uv - 0.5) * vec2f(aspect(), 1.0);
    let r = max(length(p), 0.001);
    let depth = 0.3 / r;
    let laps = round(k1 * 4.0) * 2.0;
    let around = atan2(p.y, p.x) / TAU + (k2 - 0.5) * depth * 0.25;
    let fog = mix(1.0, clamp(r * 2.5, 0.0, 1.0), k3);

    return a(mirrored(vec2f(around * 4.0, depth + t * laps))) * fog;
}
