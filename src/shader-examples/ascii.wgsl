// k1: columns
// k2: colour
// k3: amber
// k4: backlight
const GLYPHS = array<u32, 10>(
    0u, 396u, 12976524u, 14336u, 1016800u, 4357252u, 22511061u, 368389098u, 866259315u, 488364559u
);

fn picture(uv: vec2f) -> vec3f {
    let columns = round(mix(16.0, 100.0, k1));
    let rows = round(columns / aspect() * 0.75);
    let grid = vec2f(columns, rows);
    let cell = floor(uv * grid);
    let inside = fract(uv * grid);
    let centre = (cell + 0.5) / grid;
    let step = 0.25 / grid;
    let seen = 0.25 * (a(centre + vec2f(-step.x, -step.y)) + a(centre + vec2f(step.x, -step.y))
        + a(centre + vec2f(-step.x, step.y)) + a(centre + step));
    let level = clamp(pow(max(light(seen) - 0.08, 0.0) * 1.5, 0.8), 0.0, 1.0);
    let glyph = GLYPHS[min(u32(level * 10.0), 9u)];

    let x = u32(inside.x * 6.0);
    let y = u32((1.0 - inside.y) * 8.0);
    var on = 0.0;
    if (x < 5u && y >= 1u && y <= 6u) {
        on = f32((glyph >> (5u * (6u - y) + (4u - x))) & 1u);
    }

    let phosphor = mix(vec3f(0.25, 1.0, 0.4), vec3f(1.0, 0.62, 0.12), k3);
    let ink = mix(phosphor * (0.45 + 0.75 * level), seen * 1.5 + 0.1, k2);
    let back = mix(vec3f(0.0, 0.02, 0.01), seen * 0.3, k4);

    return mix(back, ink, on);
}
