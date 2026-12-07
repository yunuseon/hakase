fn colourmap(uv: vec2f, amount: f32, offset: f32) -> vec3f {
    let picture = a(uv);

    return mix(picture, ramp(light(picture) + offset), amount);
}
