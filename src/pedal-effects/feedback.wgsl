fn feedback(uv: vec2f, decay: f32, zoom: f32, rotate: f32, x: f32, y: f32) -> vec3f {
    let stretch = vec2f(aspect(), 1.0);
    let turn = -rotate * TAU;
    let p = mat2x2f(cos(turn), sin(turn), -sin(turn), cos(turn)) * ((uv - 0.5) * stretch) / max(zoom, 0.0001);

    return mix(a(uv), past(p / stretch + 0.5 - vec2f(x, y)), decay);
}
