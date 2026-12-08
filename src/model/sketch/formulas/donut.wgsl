fn tumbled(q: vec3f, a: f32, b: f32) -> vec3f {
    let p = vec3f(q.x, cos(a) * q.y - sin(a) * q.z, sin(a) * q.y + cos(a) * q.z);

    return vec3f(cos(b) * p.x - sin(b) * p.y, sin(b) * p.x + cos(b) * p.y, p.z);
}

fn formula(x: f32, y: f32, t: f32) -> vec4f {
    let phase = t * 2.0 * PI;
    let u = x * PI;
    let v = y * PI;
    let ring = 0.68 + 0.32 * cos(v);
    let normal = vec3f(cos(v) * cos(u), cos(v) * sin(u), sin(v));
    let p = tumbled(vec3f(ring * cos(u), ring * sin(u), 0.32 * sin(v)), phase, 2.0 * phase);
    let lit = max(dot(tumbled(normal, phase, 2.0 * phase), normalize(vec3f(0.0, 1.0, 1.0))), 0.0);

    return vec4f(p * 0.78, 0.12 + 0.88 * lit);
}
