const TAPS = 12;

fn weightAt(i: i32) -> f32 {
    let x = f32(i) / f32(TAPS);

    return exp(-4.0 * x * x);
}

fn reach(radius: f32) -> vec2f {
    return radius * 0.04 * max(resolution.x, resolution.y) / resolution / f32(TAPS);
}

// One axis at a time, the built-in's two passes.
fn blur(uv: vec2f, radius: f32, direction: vec2f) -> vec3f {
    let step = direction * reach(radius);
    var sum = vec3f(0.0);
    var weights = 0.0;

    for (var i = -TAPS; i <= TAPS; i++) {
        sum += a(uv + step * f32(i)) * weightAt(i);
        weights += weightAt(i);
    }

    return sum / weights;
}

// Both axes in one pass: 625 samples a pixel where the two passes take 50.
fn blurred(uv: vec2f, radius: f32) -> vec3f {
    let step = reach(radius);
    var sum = vec3f(0.0);
    var weights = 0.0;

    for (var i = -TAPS; i <= TAPS; i++) {
        for (var j = -TAPS; j <= TAPS; j++) {
            let weight = weightAt(i) * weightAt(j);
            sum += a(uv + step * vec2f(f32(i), f32(j))) * weight;
            weights += weight;
        }
    }

    return sum / weights;
}
