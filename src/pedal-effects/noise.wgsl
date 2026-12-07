const PERLIN = 0;
const SIMPLEX = 1;
const VALUE = 2;
const MAX_OCTAVES = 8;

fn pcg4(start: vec4u) -> vec4u {
    var v = start * 1664525u + 1013904223u;
    v.x += v.y * v.w;
    v.y += v.z * v.x;
    v.z += v.x * v.y;
    v.w += v.y * v.z;
    v ^= v >> vec4u(16u);
    v.x += v.y * v.w;
    v.y += v.z * v.x;
    v.z += v.x * v.y;
    v.w += v.y * v.z;

    return v;
}

fn hash4(cell: vec4f) -> vec4f {
    return vec4f(pcg4(bitcast<vec4u>(vec4i(cell)))) / 4294967295.0;
}

fn cornerOf(index: u32) -> vec4f {
    return vec4f(f32(index & 1u), f32((index >> 1u) & 1u), f32((index >> 2u) & 1u), f32((index >> 3u) & 1u));
}

fn weightOf(corner: vec4f, u: vec4f) -> f32 {
    let w = mix(1.0 - u, u, corner);

    return w.x * w.y * w.z * w.w;
}

fn gradient(p: vec4f) -> f32 {
    let cell = floor(p);
    let f = p - cell;
    let u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
    var sum = 0.0;
    for (var index = 0u; index < 16u; index++) {
        let corner = cornerOf(index);
        let g = normalize(hash4(cell + corner) * 2.0 - 1.0 + vec4f(0.0001));
        sum += weightOf(corner, u) * dot(g, f - corner);
    }

    return sum * 1.6;
}

fn valued(p: vec4f) -> f32 {
    let cell = floor(p);
    let f = p - cell;
    let u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
    var sum = 0.0;
    for (var index = 0u; index < 16u; index++) {
        let corner = cornerOf(index);
        sum += weightOf(corner, u) * hash4(cell + corner).x;
    }

    return sum * 2.0 - 1.0;
}

// Nearest of the feature points in the 81 cells around: dark at a point, bright at the cracks between.
fn cellular(p: vec4f) -> f32 {
    let cell = floor(p);
    let f = p - cell;
    var nearest = 4.0;
    for (var step = 0u; step < 81u; step++) {
        // From the middle cell outward, so the nearest point is found early and most cells are skipped.
        let index = (step + 40u) % 81u;
        let offset = vec4f(
            f32(index % 3u),
            f32((index / 3u) % 3u),
            f32((index / 9u) % 3u),
            f32(index / 27u),
        ) - 1.0;
        // How near any point of that cell could be: a cell further than the nearest point found cannot change the minimum.
        let gap = select(select(vec4f(0.0), 1.0 - f, offset > vec4f(0.0)), f, offset < vec4f(0.0));
        if dot(gap, gap) < nearest * nearest {
            let point = cell + offset + hash4(cell + offset);
            nearest = min(nearest, distance(p, point));
        }
    }

    return clamp(nearest, 0.0, 1.0) * 2.0 - 1.0;
}

fn wrap289(x: vec4f) -> vec4f {
    return x - floor(x * (1.0 / 289.0)) * 289.0;
}

fn permute(x: vec4f) -> vec4f {
    return wrap289((x * 34.0 + 1.0) * x);
}

fn shuffled(x: f32) -> f32 {
    let y = x - floor(x * (1.0 / 289.0)) * 289.0;
    let z = (y * 34.0 + 1.0) * y;

    return z - floor(z * (1.0 / 289.0)) * 289.0;
}

fn inverseRoot(r: vec4f) -> vec4f {
    return 1.79284291400159 - 0.85373472095314 * r;
}

fn grad4(j: f32, ip: vec4f) -> vec4f {
    var p = vec4f(floor(fract(vec3f(j) * ip.xyz) * 7.0) * ip.z - 1.0, 0.0);
    p.w = 1.5 - dot(abs(p.xyz), vec3f(1.0));
    let s = select(vec4f(0.0), vec4f(1.0), p < vec4f(0.0));

    return vec4f(p.xyz + (s.xyz * 2.0 - 1.0) * s.www, p.w);
}

// Gustavson and McEwan's simplex noise in four dimensions.
fn simplex(v: vec4f) -> f32 {
    let c = vec4f(0.138196601125011, 0.276393202250021, 0.414589803375032, -0.447213595499958);
    var i = floor(v + dot(v, vec4f(0.309016994374947451)));
    let x0 = v - i + dot(i, c.xxxx);
    let isX = step(x0.yzw, x0.xxx);
    let isYZ = step(x0.zww, x0.yyz);
    var i0 = vec4f(isX.x + isX.y + isX.z, 1.0 - isX);
    i0.y += isYZ.x + isYZ.y;
    i0.z += 1.0 - isYZ.x;
    i0.w += 1.0 - isYZ.y;
    i0.z += isYZ.z;
    i0.w += 1.0 - isYZ.z;
    let i3 = clamp(i0, vec4f(0.0), vec4f(1.0));
    let i2 = clamp(i0 - 1.0, vec4f(0.0), vec4f(1.0));
    let i1 = clamp(i0 - 2.0, vec4f(0.0), vec4f(1.0));
    let x1 = x0 - i1 + c.xxxx;
    let x2 = x0 - i2 + c.yyyy;
    let x3 = x0 - i3 + c.zzzz;
    let x4 = x0 + c.wwww;
    i = wrap289(i);
    let j0 = shuffled(shuffled(shuffled(shuffled(i.w) + i.z) + i.y) + i.x);
    let j1 = permute(
        permute(
            permute(permute(i.w + vec4f(i1.w, i2.w, i3.w, 1.0)) + i.z + vec4f(i1.z, i2.z, i3.z, 1.0)) +
                i.y + vec4f(i1.y, i2.y, i3.y, 1.0),
        ) + i.x + vec4f(i1.x, i2.x, i3.x, 1.0),
    );
    let ip = vec4f(1.0 / 294.0, 1.0 / 49.0, 1.0 / 7.0, 0.0);
    var p0 = grad4(j0, ip);
    var p1 = grad4(j1.x, ip);
    var p2 = grad4(j1.y, ip);
    var p3 = grad4(j1.z, ip);
    var p4 = grad4(j1.w, ip);
    let norm = inverseRoot(vec4f(dot(p0, p0), dot(p1, p1), dot(p2, p2), dot(p3, p3)));
    p0 *= norm.x;
    p1 *= norm.y;
    p2 *= norm.z;
    p3 *= norm.w;
    p4 *= inverseRoot(vec4f(dot(p4, p4))).x;
    var m0 = max(0.6 - vec3f(dot(x0, x0), dot(x1, x1), dot(x2, x2)), vec3f(0.0));
    var m1 = max(0.6 - vec2f(dot(x3, x3), dot(x4, x4)), vec2f(0.0));
    m0 = m0 * m0;
    m1 = m1 * m1;

    return 49.0 *
        (dot(m0 * m0, vec3f(dot(p0, x0), dot(p1, x1), dot(p2, x2))) +
            dot(m1 * m1, vec2f(dot(p3, x3), dot(p4, x4))));
}

fn base(p: vec4f, kind: i32) -> f32 {
    switch kind {
        case PERLIN: {
            return gradient(p);
        }
        case SIMPLEX: {
            return simplex(p);
        }
        case VALUE: {
            return valued(p);
        }
        default: {
            return cellular(p);
        }
    }
}

// Plain at 0, turbulence (folded at zero) at a half, ridges (the fold turned over) at 1.
fn folded(n: f32, fold: f32) -> f32 {
    let turbulent = abs(n) * 2.0 - 1.0;
    let ridged = (1.0 - abs(n)) * (1.0 - abs(n)) * 2.0 - 1.0;

    return select(mix(turbulent, ridged, fold * 2.0 - 1.0), mix(n, turbulent, fold * 2.0), fold < 0.5);
}

// The time goes round a circle in the third and fourth dimensions, so a loop's last frame flows into its first.
fn layered(p: vec2f, circle: vec2f, octaves: f32, roughness: f32, fold: f32, kind: i32) -> f32 {
    let count = i32(clamp(floor(octaves), 1.0, f32(MAX_OCTAVES)));
    var sum = 0.0;
    var total = 0.0;
    var amplitude = 1.0;
    var frequency = 1.0;
    for (var octave = 0; octave < MAX_OCTAVES; octave++) {
        if octave >= count {
            break;
        }
        sum += amplitude * folded(base(vec4f(p * frequency, circle * frequency) + f32(octave) * 17.17, kind), fold);
        total += amplitude;
        amplitude *= roughness;
        frequency *= 2.0;
    }

    // Averaging octaves narrows the range (to about 0.6 at four), so it is widened back before the clip.
    return sum / total * 1.5;
}

fn noise(
    uv: vec2f,
    scale: f32,
    octaves: f32,
    roughness: f32,
    fold: f32,
    warp: f32,
    speed: f32,
    seed: f32,
    kind: i32,
) -> vec3f {
    let wide = aspect();
    let p = (uv - 0.5) * vec2f(max(wide, 1.0), max(1.0 / wide, 1.0)) * scale + floor(seed) * vec2f(37.13, 11.71);
    let angle = TAU * floor(speed) * t;
    let circle = 0.7 * vec2f(cos(angle), sin(angle));
    var bent = p;
    // An if, never select: select computes both of its arms, so a warp of 0 cost two whole noise fields more.
    if warp > 0.0 {
        bent += warp * vec2f(
            layered(p + vec2f(5.2, 1.3), circle, octaves, roughness, fold, kind),
            layered(p + vec2f(1.7, 9.2), circle, octaves, roughness, fold, kind),
        );
    }

    return vec3f(clamp(0.5 + 0.5 * layered(bent, circle, octaves, roughness, fold, kind), 0.0, 1.0));
}
