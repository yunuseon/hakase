// In the order of MIX_MODES.
const OVER = 0;
const ADD = 1;
const SCREEN = 2;
const MULTIPLY = 3;

fn blend(uv: vec2f, amount: f32, mode: i32) -> vec3f {
    let under = a(uv);
    let over = b(uv);
    var blended = abs(under - over);

    switch mode {
        case OVER: {
            blended = over;
        }
        case ADD: {
            blended = min(under + over, vec3f(1.0));
        }
        case SCREEN: {
            blended = 1.0 - (1.0 - under) * (1.0 - over);
        }
        case MULTIPLY: {
            blended = under * over;
        }
        default: {}
    }

    return mix(under, blended, amount);
}
