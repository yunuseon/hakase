// k1: levels
// k2: pixel
// k3: palette
const BAYER = array<f32, 16>(
    0.0, 8.0, 2.0, 10.0, 12.0, 4.0, 14.0, 6.0, 3.0, 11.0, 1.0, 9.0, 15.0, 7.0, 13.0, 5.0
);

fn picture(uv: vec2f) -> vec3f {
    let size = round(mix(1.0, 8.0, k2));
    let pixel = floor(uv * resolution / size);
    let seen = a((pixel + 0.5) * size / resolution);
    let index = u32(pixel.x % 4.0) + 4u * u32(pixel.y % 4.0);
    let threshold = (BAYER[index] + 0.5) / 16.0 - 0.5;
    let levels = round(mix(2.0, 8.0, k1)) - 1.0;
    let own = floor((seen + threshold / levels) * levels + 0.5) / levels;
    let shade = floor((light(seen) + threshold / levels) * levels + 0.5) / levels;

    return mix(clamp(own, vec3f(0.0), vec3f(1.0)), ramp(clamp(shade, 0.0, 0.999)), k3);
}
