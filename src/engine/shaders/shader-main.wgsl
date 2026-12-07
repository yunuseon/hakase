@fragment
fn main(v: Varying) -> @location(0) vec4f {
    t = settings.time;
    k1 = knob(0);
    k2 = knob(1);
    k3 = knob(2);
    k4 = knob(3);
    resolution = settings.resolution;

    return vec4f(clamp(picture(v.uv), vec3f(0.0), vec3f(1.0)), 1.0);
}
