struct Look {
    resolution: vec2f,
    t: f32,
    rows: u32,
};

@group(0) @binding(0) var<uniform> look: Look;
@group(0) @binding(1) var<storage, read> cells: array<u32>;
@group(0) @binding(2) var palette: texture_2d<f32>;
@group(0) @binding(3) var bilinear: sampler;

@vertex
fn fullscreen(@builtin(vertex_index) id: u32) -> @builtin(position) vec4f {
    let corner = vec2f(f32((id << 1u) & 2u), f32(id & 2u));

    return vec4f(corner * 2.0 - 1.0, 0.0, 1.0);
}

// 3 x 5 pixels a glyph, top row in the high bits: 0-9, A-G, # - . | K T S R H O X.
const GLYPHS = array<u32, 28>(
    31599u, 29874u, 30862u, 25230u, 5101u, 25511u, 31715u, 9359u, 31727u, 25583u,
    23530u, 27566u, 14627u, 27502u, 31143u, 18855u, 15203u, 24445u, 448u, 8192u,
    9362u, 23469u, 9367u, 25251u, 23470u, 23533u, 11114u, 23213u,
);
const SPACE = 99u;
const SHARP = 17u;
const DASH = 18u;
const DOT = 19u;
const BAR = 20u;
const RULE = 98u;
const LETTERS = array<u32, 12>(12u, 12u, 13u, 13u, 14u, 15u, 15u, 16u, 16u, 10u, 10u, 11u);
const SHARPS = array<bool, 12>(false, true, false, true, false, false, true, false, true, false, true, false);
const LOW = array<u32, 3>(SPACE, 21u, 22u);
const MID = array<u32, 4>(SPACE, 23u, 12u, 24u);
const HIGH = array<u32, 5>(SPACE, 25u, 26u, 27u, 11u);

const COLUMNS = 28.0;
const CHANNELS = 4u;

struct Char {
    glyph: u32,
    tint: f32,
};

fn ramp(x: f32) -> vec3f {
    return textureSampleLevel(palette, bilinear, vec2f(clamp(x, 0.0, 1.0), 0.5), 0.0).rgb;
}

fn hex(value: u32) -> u32 {
    return value & 15u;
}

// One of the five characters a cell shows: as cellText in model/tracker.ts.
fn cellChar(cell: u32, at: u32) -> Char {
    let kind = cell & 3u;
    let velocity = (cell >> 9u) & 15u;
    let loud = 0.55 + 0.45 * f32(velocity) / 15.0;

    if kind == 1u {
        let pitch = (cell >> 2u) & 127u;
        let name = pitch % 12u;
        switch at {
            case 0u: { return Char(LETTERS[name], loud); }
            case 1u: { return Char(select(DASH, SHARP, SHARPS[name]), loud); }
            case 2u: { return Char(u32(clamp(i32(pitch / 12u) - 1, 0, 9)), loud); }
            case 4u: { return Char(hex(velocity), 0.45); }
            default: { return Char(SPACE, 0.0); }
        }
    }
    if kind == 2u {
        return Char(select(SPACE, BAR, at == 1u), 0.35);
    }
    if kind == 3u {
        switch at {
            case 0u: { return Char(LOW[min((cell >> 2u) & 3u, 2u)], loud); }
            case 1u: { return Char(MID[(cell >> 4u) & 3u], loud); }
            case 2u: { return Char(HIGH[min((cell >> 6u) & 7u, 4u)], loud); }
            case 4u: { return Char(hex(velocity), 0.45); }
            default: { return Char(SPACE, 0.0); }
        }
    }
    return Char(select(DOT, SPACE, at == 3u), 0.22);
}

fn charAt(row: u32, column: u32, beat: bool) -> Char {
    if column == 0u || column >= 27u {
        return Char(SPACE, 0.0);
    }
    if column <= 2u {
        let number = select(row & 15u, row >> 4u, column == 1u);
        return Char(number, select(0.3, 0.6, beat));
    }
    let inside = column - 3u;
    let channel = inside / 6u;
    let at = inside % 6u;
    if at == 0u {
        return Char(RULE, 0.2);
    }
    return cellChar(cells[row * CHANNELS + channel], at - 1u);
}

fn lit(glyph: u32, inside: vec2f) -> bool {
    let x = u32(floor(inside.x * 4.0));
    let y = i32(floor(inside.y * 7.0)) - 1;
    if glyph >= 28u || x >= 3u || y < 0 || y >= 5 {
        return false;
    }
    return ((GLYPHS[glyph] >> (u32(y) * 3u + 2u - x)) & 1u) == 1u;
}

@fragment
fn shade(@builtin(position) position: vec4f) -> @location(0) vec4f {
    let width = look.resolution.x / COLUMNS;
    let height = width * 1.75;
    let rows = max(look.rows, 1u);
    let cursor = u32(floor(fract(look.t) * f32(rows))) % rows;
    let offset = (position.y - (look.resolution.y - height) * 0.5) / height;
    let away = i32(floor(offset));
    let row = u32((i32(cursor) + away % i32(rows) + i32(rows)) % i32(rows));
    let column = u32(max(floor(position.x / width), 0.0));
    let inside = vec2f(fract(position.x / width), fract(offset));
    let beat = row % max(rows / 16u, 1u) == 0u;
    let fade = 1.0 - 0.6 * smoothstep(0.2, 0.5, abs(position.y / look.resolution.y - 0.5));

    var tint = 0.0;
    if away == 0 {
        tint = 0.16;
    } else if beat {
        tint = 0.06;
    }
    var colour = ramp(tint);

    let shown = charAt(row, column, beat);
    let ruled = shown.glyph == RULE && abs(inside.x - 0.5) < 0.0625;
    if ruled || lit(shown.glyph, inside) {
        let boost = select(0.0, 0.15, away == 0);
        colour = mix(ramp(0.0), ramp(min(shown.tint + boost, 1.0)), fade);
    }

    return vec4f(colour, 1.0);
}
