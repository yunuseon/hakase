// k1: size
// k2: wave
// k3: colour
// k4: passes
const FONT = array<u32, 59>(
    0u, 8338u, 0u, 0u, 0u, 0u, 0u, 18u, 0u, 0u, 0u, 0u,
    17408u, 448u, 8192u, 0u, 31599u, 29874u, 30862u, 25230u, 5101u, 25511u, 31715u, 9359u,
    31727u, 25583u, 1040u, 0u, 0u, 0u, 0u, 0u, 0u, 23530u, 27566u, 14627u,
    27502u, 31143u, 18855u, 15203u, 23533u, 29847u, 10825u, 23469u, 31012u, 23549u, 23406u, 11114u,
    18862u, 15722u, 23470u, 25251u, 9367u, 31597u, 11117u, 24557u, 23213u, 9389u, 30863u
);
const MESSAGE = array<u32, 212>(
    72u, 65u, 75u, 65u, 83u, 69u, 32u, 80u, 82u, 69u, 83u, 69u,
    78u, 84u, 83u, 32u, 46u, 46u, 46u, 32u, 80u, 72u, 79u, 83u,
    80u, 72u, 79u, 82u, 32u, 46u, 46u, 46u, 32u, 65u, 32u, 68u,
    79u, 85u, 71u, 72u, 78u, 85u, 84u, 44u, 32u, 65u, 32u, 84u,
    85u, 78u, 78u, 69u, 76u, 32u, 65u, 78u, 68u, 32u, 65u, 32u,
    84u, 82u, 65u, 67u, 75u, 69u, 82u, 32u, 73u, 78u, 32u, 79u,
    78u, 69u, 32u, 76u, 79u, 79u, 80u, 32u, 46u, 46u, 46u, 32u,
    67u, 79u, 68u, 69u, 44u, 32u, 80u, 73u, 88u, 69u, 76u, 83u,
    32u, 65u, 78u, 68u, 32u, 67u, 72u, 73u, 80u, 84u, 85u, 78u,
    69u, 44u, 32u, 65u, 76u, 76u, 32u, 79u, 70u, 32u, 73u, 84u,
    32u, 68u, 65u, 84u, 65u, 70u, 76u, 79u, 87u, 32u, 46u, 46u,
    46u, 32u, 71u, 82u, 69u, 69u, 84u, 73u, 78u, 71u, 83u, 32u,
    84u, 79u, 32u, 69u, 86u, 69u, 82u, 89u, 32u, 84u, 82u, 65u,
    67u, 75u, 69u, 82u, 44u, 32u, 69u, 86u, 69u, 82u, 89u, 32u,
    83u, 67u, 69u, 78u, 69u, 82u, 32u, 65u, 78u, 68u, 32u, 69u,
    86u, 69u, 82u, 89u, 79u, 78u, 69u, 32u, 83u, 84u, 73u, 76u,
    76u, 32u, 82u, 69u, 65u, 68u, 73u, 78u, 71u, 33u, 32u, 32u,
    32u, 32u, 32u, 32u, 32u, 32u, 32u, 32u
);
const LENGTH = 212.0;

fn pixel(code: u32, at: vec2i) -> f32 {
    if at.x < 0 || at.x > 2 || at.y < 0 || at.y > 4 {
        return 0.0;
    }
    let glyph = FONT[min(code - 32u, 58u)];
    return f32((glyph >> (u32(at.y) * 3u + 2u - u32(at.x))) & 1u);
}

fn picture(uv: vec2f) -> vec3f {
    let behind = a(uv);
    let size = mix(0.03, 0.12, k1);
    let passes = max(round(k4 * 4.0), 1.0);
    let x = uv.x * aspect() / size + fract(t * passes) * LENGTH;
    let column = floor(x);
    let wave = sin(column * 0.3 + t * 6.2831853 * 8.0) * k2 * 0.06;
    let y = (uv.y - 0.5 - wave) / size;
    let code = MESSAGE[u32(column - floor(column / LENGTH) * LENGTH)];
    let inside = vec2f(fract(x) * 4.0, (0.5 - y / 1.4) * 7.0 - 1.0);
    let lit = pixel(code, vec2i(floor(inside)));
    let shadow = pixel(code, vec2i(floor(inside - vec2f(0.5, 0.6))));
    let ink = ramp(0.55 + 0.45 * sin(column * 0.2 - t * 6.2831853 * round(k3 * 4.0)));

    return mix(mix(behind, behind * 0.25, shadow), ink * 1.2, lit);
}
