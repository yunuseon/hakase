const MIRROR = 0;

fn kaleido(uv: vec2f, segments: f32, rotate: f32, x: f32, y: f32, mode: i32) -> vec3f {
    let stretch = vec2f(aspect(), 1.0);
    let centre = vec2f(x, y) * 0.5 + 0.5;
    let p = (uv - centre) * stretch;
    let slice = TAU / max(segments, 1.0);
    var angle = floorMod(atan2(p.y, p.x) + rotate * TAU, slice);

    if (mode == MIRROR) {
        angle = abs(angle - 0.5 * slice);
    }

    let folded = centre + length(p) * vec2f(cos(angle), sin(angle)) / stretch;
    // Mirrored at the edges, so a fold that reaches past the picture finds picture rather than a clamp smear.
    return a(1.0 - abs(1.0 - vec2f(floorMod(folded.x, 2.0), floorMod(folded.y, 2.0))));
}
