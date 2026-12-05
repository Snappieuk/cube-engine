// Operators for visual graphs, a small TouchDesigner: TOPs make and change pictures (each one is a shader pass),
// CHOPs make moving numbers that can drive any setting, SOPs make 3D shapes, MATs colour them,
// and COMPs (geometry, camera, light) go into a Render TOP.
// Used by the node editor (names, ports, settings) and by the renderer in visual.js.
// In a shader: uv is 0..1 across the picture, P is the direction (Whole room) or the position (A box),
// t is time, tex0(uv) and tex1(uv) read the inputs, and each setting is a uniform named u_<key>.

const C = (k, label, def) => ({ k, label, type: 'col', def });
const N = (k, label, min, max, def, step = 0.01) => ({ k, label, type: 'num', min, max, def, step });
const S = (k, label, opts, def = 0) => ({ k, label, type: 'seg', opts, def });

export const OP_CATS = [['gen', 'Make'], ['filter', 'Change'], ['combine', 'Combine'], ['out', 'Show on the canvas']];
// families, in TouchDesigner's order and colours
export const FAMS = [['TOP', 'Pictures', '#6a5490', 'Picture'], ['CHOP', 'Numbers', '#3e7c50', 'Number'], ['SOP', 'Shapes', '#456a94', 'Shape'], ['MAT', 'Materials', '#8c8040', 'Material'], ['COMP', '3D scene', '#6e7175', '3D scene']];
// what each kind of port carries
export const PORT = { TOP: ['a picture', '#6a5490'], CHOP: ['a number', '#3e7c50'], SOP: ['a shape', '#456a94'], MAT: ['a material', '#8c8040'], GEO: ['an object', '#74777b'], CAM: ['a camera', '#74777b'], LIGHT: ['a light', '#74777b'] };

export const OPS = {
  // ---------------------------------------------------------------- make
  noise: { name: 'Noise', cat: 'gen', inputs: 0, params: [N('scale', 'Scale', 0.2, 12, 2.5), N('speed', 'Speed', 0, 3, 0.4), N('detail', 'Detail', 1, 8, 4, 1), N('contrast', 'Contrast', 0, 4, 1.2), C('c1', 'Dark', '#000000'), C('c2', 'Light', '#ffffff')],
    glsl: `float v = fbmN(P * u_scale + vec3(0.0, 0.0, t * u_speed), int(u_detail));
    return vec4(mix(u_c1, u_c2, clamp((v - 0.5) * u_contrast + 0.5, 0.0, 1.0)), 1.0);` },
  flow: { name: 'Flow', cat: 'gen', inputs: 0, params: [N('scale', 'Scale', 0.2, 8, 1.8), N('speed', 'Speed', 0, 3, 0.5), N('warp', 'Warp', 0, 5, 2.2), C('c1', 'Dark', '#0a1428'), C('c2', 'Main', '#2a6db0'), C('c3', 'Highlight', '#f0a860')],
    glsl: `vec3 p = P * u_scale;
    vec3 w = vec3(fbm(p + vec3(0.0, 0.0, t * 0.10 * u_speed)), fbm(p + vec3(5.2, 1.3, -t * 0.12 * u_speed)), 0.0);
    float n = fbm(p + u_warp * w + vec3(0.0, t * 0.05 * u_speed, 0.0));
    vec3 col = pal3(u_c1, u_c2, u_c3, smoothstep(0.2, 0.85, n)) + u_c3 * pow(smoothstep(0.55, 0.95, w.x * n * 1.6), 3.0) * 0.6;
    return vec4(col, 1.0);` },
  cells: { name: 'Cells', cat: 'gen', inputs: 0, params: [N('scale', 'Scale', 0.2, 8, 2.2), N('speed', 'Speed', 0, 3, 0.5), N('edge', 'Edge', 0, 0.3, 0.07), C('c1', 'Dark', '#0a1428'), C('c2', 'Cells', '#2a6db0'), C('c3', 'Edges', '#f0a860')],
    glsl: `vec3 g = P * u_scale + vec3(0.0, 0.0, t * 0.08 * u_speed);
    vec3 i = floor(g), f = fract(g);
    float d1 = 9.0, d2 = 9.0, id = 0.0;
    for(int x = -1; x <= 1; x++) for(int y = -1; y <= 1; y++) for(int z = -1; z <= 1; z++){
      vec3 o = vec3(float(x), float(y), float(z));
      vec3 r = o + 0.5 + 0.4 * sin(t * 0.5 * u_speed + 6.2831 * h33(i + o)) - f;
      float d = dot(r, r);
      if(d < d1){ d2 = d1; d1 = d; id = h31(i + o); } else if(d < d2) d2 = d;
    }
    vec3 col = mix(u_c1, u_c2, id) * (0.35 + 0.65 * (1.0 - sqrt(d1)));
    return vec4(mix(u_c3, col, smoothstep(0.0, max(0.002, u_edge), sqrt(d2) - sqrt(d1))), 1.0);` },
  aurora: { name: 'Aurora', cat: 'gen', inputs: 0, params: [N('scale', 'Scale', 0.2, 6, 1.6), N('speed', 'Speed', 0, 3, 0.5), N('height', 'Height', -0.5, 0.9, 0.3), C('c1', 'Sky', '#05060f'), C('c2', 'Lower', '#18e0a0'), C('c3', 'Upper', '#7b2ff7')],
    glsl: `float y = uRoom == 1 ? P.y : P.y * 0.5;
    vec3 p = P * u_scale;
    float wav = fbm(vec3(p.x * 0.9, p.z * 0.9, t * 0.10 * u_speed));
    float a1 = exp(-pow((y - u_height - 0.45 * (wav - 0.5)) * 5.0, 2.0));
    float a2 = exp(-pow((y - u_height - 0.25 - 0.35 * (fbm(vec3(p.z, p.x, t * 0.07 * u_speed + 4.0)) - 0.5)) * 7.0, 2.0));
    float rays = 0.55 + 0.45 * vnoise(vec3(p.x * 7.0, p.z * 7.0, t * 0.35 * u_speed));
    return vec4(u_c1 + (u_c2 * a1 + u_c3 * a2 * 0.8) * rays * 1.2, 1.0);` },
  lattice: { name: 'Lattice', cat: 'gen', inputs: 0, params: [N('scale', 'Scale', 0.2, 8, 2), N('speed', 'Speed', 0, 3, 0.4), N('width', 'Line width', 0.2, 4, 1), C('c1', 'Background', '#05060f'), C('c2', 'Lines', '#18e0d0')],
    glsl: `vec3 g = P * u_scale;
    g.xz *= rot(t * 0.12 * u_speed); g.yz *= rot(0.35 + 0.1 * sin(t * 0.07 * u_speed));
    g += vec3(0.0, 0.0, t * 0.15 * u_speed);
    vec3 a = 0.5 - abs(fract(g) - 0.5);
    float e = max(min(a.x, a.y), min(max(a.x, a.y), a.z));
    float face = min(a.x, min(a.y, a.z));
    float wdt = (fwidth(face) * 1.5 + 0.004) * u_width;
    vec3 col = u_c1 + u_c2 * ((1.0 - smoothstep(0.0, wdt, face)) * 0.9 + exp(-face * 22.0 / u_width) * 0.25) + mix(u_c2, vec3(1.0), 0.4) * exp(-e * 40.0) * 0.8;
    return vec4(col, 1.0);` },
  stars: { name: 'Stars', cat: 'gen', inputs: 0, params: [N('scale', 'Scale', 0.2, 6, 1.5), N('speed', 'Speed', 0, 3, 0.5), N('amount', 'Amount', 0, 1, 0.6), C('c1', 'Space', '#04040a'), C('c2', 'Stars', '#ffffff')],
    glsl: `vec3 col = u_c1;
    for(int k = 0; k < 3; k++){
      float sc = (4.0 + float(k) * 5.0) * u_scale;
      vec3 g = P * sc + vec3(0.0, 0.0, t * (0.25 + float(k) * 0.2) * u_speed);
      vec3 i = floor(g), c = h33(i);
      float d = length(fract(g) - (0.2 + 0.6 * c));
      float on = step(1.0 - u_amount, h31(i + 3.0));
      float tw = 0.6 + 0.4 * sin(t * 2.0 + c.x * 40.0);
      float sz = 0.06 + 0.06 * c.y;
      col += u_c2 * on * tw * (smoothstep(sz, 0.0, d) * 1.5 + exp(-d * 18.0) * 0.25);
    }
    return vec4(col, 1.0);` },
  gradient: { name: 'Gradient', cat: 'gen', inputs: 0, params: [S('mode', 'Kind', ['Linear', 'Radial', 'Around']), N('angle', 'Angle', -180, 180, 90, 1), N('spread', 'Spread', 0.1, 4, 1), C('c1', 'From', '#0a1428'), C('c2', 'To', '#f0a860')],
    glsl: `vec2 q = uRoom == 1 ? vec2(atan(P.x, -P.z) / PI, asin(clamp(P.y, -1.0, 1.0)) / (PI * 0.5)) : P.xy * 0.5;
    float a = radians(u_angle), v;
    if(u_mode == 0) v = dot(q, vec2(cos(a), sin(a))) * 0.5 + 0.5;
    else if(u_mode == 1) v = length(q);
    else v = fract(atan(q.y, q.x) / (2.0 * PI) + 0.5 + a / (2.0 * PI));
    v = clamp((v - 0.5) / u_spread + 0.5, 0.0, 1.0);
    return vec4(mix(u_c1, u_c2, v), 1.0);` },
  shapes: { name: 'Shapes', cat: 'gen', inputs: 0, params: [S('shape', 'Shape', ['Rings', 'Stripes', 'Grid', 'Dots', 'Circle']), N('count', 'Count', 1, 40, 6, 1), N('width', 'Width', 0.01, 1, 0.15), N('speed', 'Speed', -3, 3, 0.3), N('soft', 'Softness', 0, 1, 0.1), C('c1', 'Background', '#000000'), C('c2', 'Shape', '#ffffff')],
    glsl: `vec2 q = uRoom == 1 ? vec2(atan(P.x, -P.z) / PI * 2.0, asin(clamp(P.y, -1.0, 1.0)) / (PI * 0.5)) : P.xy * 0.5;
    float d, n = u_count, s = max(0.002, u_soft * 0.5);
    if(u_shape == 0) d = abs(fract(length(q) * n - t * u_speed) - 0.5) * 2.0;
    else if(u_shape == 1) d = abs(fract(q.x * n - t * u_speed) - 0.5) * 2.0;
    else if(u_shape == 2) { vec2 g = abs(fract(q * n + vec2(t * u_speed, 0.0)) - 0.5) * 2.0; d = min(g.x, g.y); }
    else if(u_shape == 3) { vec2 g = fract(q * n + vec2(t * u_speed, 0.0)) - 0.5; d = 1.0 - length(g) * 2.0; d = 1.0 - d; }
    else d = abs(length(q) - 0.5 - 0.1 * sin(t * u_speed)) * n;
    float m = u_shape == 3 || u_shape == 4 ? 1.0 - smoothstep(u_width - s, u_width + s, d) : 1.0 - smoothstep(u_width - s, u_width + s, d);
    return vec4(mix(u_c1, u_c2, m), 1.0);` },
  solid: { name: 'Solid', cat: 'gen', inputs: 0, params: [C('c1', 'Colour', '#2a6db0')], glsl: `return vec4(u_c1, 1.0);` },
  code: { name: 'Code', cat: 'gen', inputs: 2, params: [{ k: 'code', label: 'Code', type: 'code', def: '' }] },
  // ---------------------------------------------------------------- change
  levels: { name: 'Levels', cat: 'filter', inputs: 1, params: [N('bright', 'Brightness', -1, 1, 0), N('contrast', 'Contrast', 0, 3, 1), N('gamma', 'Gamma', 0.2, 3, 1), N('gain', 'Gain', 0, 4, 1), N('sound', 'Pulse with sound', 0, 2, 0)],
    glsl: `vec3 c = tex0(uv).rgb;
    c = (c - 0.5) * u_contrast + 0.5 + u_bright;
    c = pow(max(c, 0.0), vec3(1.0 / u_gamma)) * u_gain * (1.0 + uLevel * u_sound);
    return vec4(c, 1.0);` },
  hsv: { name: 'Hue and saturation', cat: 'filter', inputs: 1, params: [N('hue', 'Hue', -180, 180, 0, 1), N('cycle', 'Cycle', -2, 2, 0), N('sat', 'Saturation', 0, 3, 1), N('val', 'Value', 0, 3, 1)],
    glsl: `vec3 c = hueShift(tex0(uv).rgb, radians(u_hue) + t * u_cycle);
    float l = dot(c, vec3(0.299, 0.587, 0.114));
    return vec4(mix(vec3(l), c, u_sat) * u_val, 1.0);` },
  ramp: { name: 'Colour ramp', cat: 'filter', inputs: 1, params: [N('offset', 'Offset', -1, 1, 0), N('repeat', 'Repeat', 1, 8, 1, 1), N('cycle', 'Cycle', -2, 2, 0), C('c1', 'Dark', '#05060f'), C('c2', 'Middle', '#7b2ff7'), C('c3', 'Light', '#18e0d0')],
    glsl: `float l = dot(tex0(uv).rgb, vec3(0.299, 0.587, 0.114));
    float v = fract(l * u_repeat + u_offset + t * u_cycle * 0.1);
    if(u_repeat < 1.5 && u_cycle == 0.0) v = clamp(l + u_offset, 0.0, 1.0);
    return vec4(pal3(u_c1, u_c2, u_c3, v), 1.0);` },
  transform: { name: 'Transform', cat: 'filter', inputs: 1, params: [N('x', 'Move across', -1, 1, 0), N('y', 'Move up', -1, 1, 0), N('scale', 'Scale', 0.1, 6, 1), N('rotate', 'Rotate', -180, 180, 0, 1), N('spin', 'Spin', -2, 2, 0), N('sound', 'Grow with sound', 0, 1, 0), S('tile', 'Edges', ['Repeat', 'Mirror', 'Black'])],
    glsl: `float sc = u_scale * (1.0 + uLevel * u_sound);
    vec2 q;
    if(uRoom == 1) q = vec2(uv.x - u_x * 0.5 - (radians(u_rotate) + t * u_spin) / (2.0 * PI), (uv.y - 0.5 - u_y * 0.5) / sc + 0.5);
    else { q = (uv - 0.5) * vec2(uAspect, 1.0) - vec2(u_x, u_y) * 0.5; q = rot(radians(u_rotate) + t * u_spin) * q / sc; q = q / vec2(uAspect, 1.0) + 0.5; }
    if(u_tile == 1) q = 1.0 - abs(mod(q, 2.0) - 1.0);
    if(u_tile == 2 && (any(lessThan(q, vec2(0.0))) || any(greaterThan(q, vec2(1.0)))) && uRoom == 0) return vec4(0.0, 0.0, 0.0, 1.0);
    return vec4(tex0(fract(q)).rgb, 1.0);` },
  kaleido: { name: 'Kaleidoscope', cat: 'filter', inputs: 1, params: [N('segments', 'Segments', 2, 24, 6, 1), N('rotate', 'Rotate', -180, 180, 0, 1), N('spin', 'Spin', -2, 2, 0.1)],
    glsl: `float sg = 2.0 * PI / u_segments, a0 = radians(u_rotate) + t * u_spin;
    if(uRoom == 1){ float lon = (uv.x - 0.5) * 2.0 * PI + a0; lon = abs(mod(lon + sg * 0.5, sg) - sg * 0.5); return vec4(tex0(vec2(lon / (2.0 * PI) + 0.5, uv.y)).rgb, 1.0); }
    vec2 q = (uv - 0.5) * vec2(uAspect, 1.0);
    float a = atan(q.y, q.x) + a0, r = length(q);
    a = abs(mod(a + sg * 0.5, sg) - sg * 0.5);
    q = r * vec2(cos(a), sin(a));
    return vec4(tex0(q / vec2(uAspect, 1.0) + 0.5).rgb, 1.0);` },
  mirror: { name: 'Mirror', cat: 'filter', inputs: 1, params: [S('mode', 'Mirror', ['Left-right', 'Up-down', 'Both'])],
    glsl: `vec2 q = uv;
    if(u_mode != 1) q.x = 0.5 - abs(q.x - 0.5);
    if(u_mode != 0) q.y = 0.5 - abs(q.y - 0.5);
    return vec4(tex0(q).rgb, 1.0);` },
  warp: { name: 'Warp', cat: 'filter', inputs: 1, params: [N('amount', 'Amount', 0, 0.4, 0.06), N('scale', 'Scale', 0.5, 12, 3), N('speed', 'Speed', 0, 3, 0.4)],
    glsl: `vec3 p = P * u_scale + vec3(0.0, 0.0, t * u_speed);
    vec2 d = vec2(fbm(p), fbm(p + 7.3)) - 0.5;
    return vec4(tex0(uv + d * u_amount * vec2(1.0 / max(1.0, uAspect * 0.5), 1.0)).rgb, 1.0);` },
  blur: { name: 'Blur', cat: 'filter', inputs: 1, params: [N('size', 'Size', 0, 30, 4, 0.5)],
    glsl: `vec2 px = u_size / uRes;
    vec3 c = vec3(0.0); float wsum = 0.0;
    for(int i = -3; i <= 3; i++) for(int j = -3; j <= 3; j++){ float w = exp(-float(i * i + j * j) / 8.0); c += tex0(uv + vec2(float(i), float(j)) * px / 3.0).rgb * w; wsum += w; }
    return vec4(c / wsum, 1.0);` },
  feedback: { name: 'Feedback', cat: 'filter', inputs: 1, params: [N('amount', 'Trail', 0, 0.99, 0.85), N('zoom', 'Zoom', -0.05, 0.05, 0.01, 0.001), N('rotate', 'Turn', -5, 5, 0, 0.1), N('drift', 'Drift up', -0.02, 0.02, 0, 0.001), S('mode', 'Keep', ['Brightest', 'Add', 'Mix'])],
    glsl: `vec2 q = uv;
    if(uRoom == 1) q = vec2(uv.x + radians(u_rotate) / (2.0 * PI), (uv.y - 0.5) * (1.0 - u_zoom) + 0.5 - u_drift);
    else { q = (uv - 0.5) * vec2(uAspect, 1.0); q = rot(radians(u_rotate)) * q * (1.0 - u_zoom); q = q / vec2(uAspect, 1.0) + 0.5 - vec2(0.0, u_drift); }
    vec3 prev = texture2D(uPrev, q).rgb * u_amount, c = tex0(uv).rgb;
    vec3 o = u_mode == 0 ? max(c, prev) : u_mode == 1 ? c + prev : mix(c, prev, u_amount);
    return vec4(o, 1.0);` },
  pixelate: { name: 'Pixelate', cat: 'filter', inputs: 1, params: [N('size', 'Blocks across', 4, 2000, 240, 1)],
    glsl: `vec2 n = vec2(u_size, u_size / uAspect);
    return vec4(tex0((floor(uv * n) + 0.5) / n).rgb, 1.0);` },
  posterise: { name: 'Posterise', cat: 'filter', inputs: 1, params: [N('steps', 'Steps', 2, 16, 4, 1)],
    glsl: `return vec4(floor(tex0(uv).rgb * u_steps + 0.5) / u_steps, 1.0);` },
  edges: { name: 'Edges', cat: 'filter', inputs: 1, params: [N('strength', 'Strength', 0, 8, 2), N('width', 'Width', 0.5, 6, 1.5), S('keep', 'Picture', ['Edges only', 'Edges over picture'])],
    glsl: `vec2 px = u_width / uRes;
    float l = lum(tex0(uv)), lx = lum(tex0(uv + vec2(px.x, 0.0))) - lum(tex0(uv - vec2(px.x, 0.0))), ly = lum(tex0(uv + vec2(0.0, px.y))) - lum(tex0(uv - vec2(0.0, px.y)));
    float e = length(vec2(lx, ly)) * u_strength;
    vec3 base = u_keep == 1 ? tex0(uv).rgb : vec3(0.0);
    return vec4(base + tex0(uv).rgb * e + vec3(e) * 0.3, 1.0);` },
  threshold: { name: 'Threshold', cat: 'filter', inputs: 1, params: [N('level', 'Level', 0, 1, 0.5), N('soft', 'Softness', 0, 0.5, 0.05), C('c1', 'Below', '#000000'), C('c2', 'Above', '#ffffff')],
    glsl: `float l = lum(tex0(uv));
    return vec4(mix(u_c1, u_c2, smoothstep(u_level - u_soft, u_level + u_soft, l)), 1.0);` },
  invert: { name: 'Invert', cat: 'filter', inputs: 1, params: [], glsl: `return vec4(1.0 - tex0(uv).rgb, 1.0);` },
  // ---------------------------------------------------------------- combine
  mix: { name: 'Mix', cat: 'combine', inputs: 2, params: [N('count', 'Inputs', 2, 8, 2, 1), S('mode', 'Mode', ['Over', 'Add', 'Multiply', 'Screen', 'Difference', 'Lighten', 'Darken']), N('amount', 'Amount', 0, 1, 0.5)],
    dynIns: (n) => Array(Math.max(2, Math.min(8, (n.params && n.params.count) | 0 || 2))).fill('TOP'),
    glsl: `vec3 a = tex0(uv).rgb, b = tex1(uv).rgb, o;
    if(u_mode == 0) o = mix(a, b, u_amount);
    else if(u_mode == 1) o = a + b * u_amount;
    else if(u_mode == 2) o = mix(a, a * b, u_amount);
    else if(u_mode == 3) o = mix(a, 1.0 - (1.0 - a) * (1.0 - b), u_amount);
    else if(u_mode == 4) o = mix(a, abs(a - b), u_amount);
    else if(u_mode == 5) o = mix(a, max(a, b), u_amount);
    else o = mix(a, min(a, b), u_amount);
    return vec4(o, 1.0);` },
  displace: { name: 'Displace', cat: 'combine', inputs: 2, params: [N('amount', 'Amount', 0, 0.5, 0.05)],
    glsl: `vec2 d = tex1(uv).rg - 0.5;
    return vec4(tex0(uv + d * u_amount).rgb, 1.0);` },
  mask: { name: 'Mask', cat: 'combine', inputs: 2, params: [N('soft', 'Softness', 0, 1, 0.2), S('flip', 'Keep', ['Where bright', 'Where dark'])],
    glsl: `float m = lum(tex1(uv)); if(u_flip == 1) m = 1.0 - m;
    m = smoothstep(0.5 - u_soft * 0.5 - 0.001, 0.5 + u_soft * 0.5 + 0.001, m);
    return vec4(tex0(uv).rgb * m, 1.0);` },
  // ---------------------------------------------------------------- 3D into a picture
  render: { name: 'Render', cat: 'gen', fam: 'TOP', ins: ['GEO', 'GEO', 'GEO', 'CAM', 'LIGHT', 'LIGHT'], inNames: ['Object 1', 'Object 2', 'Object 3', 'Camera', 'Light 1', 'Light 2'],
    params: [S('view', 'View', ['Auto', 'Camera', '360']), N('ambient', 'Fill light', 0, 1, 0.15), C('bg', 'Background', '#000000')] },

  // ---------------------------------------------------------------- CHOPs: numbers that change over time
  constant: { name: 'Constant', cat: 'gen', fam: 'CHOP', ins: [], params: [N('value', 'Value', -10, 10, 1)] },
  lfo: { name: 'LFO', cat: 'gen', fam: 'CHOP', ins: [], params: [S('wave', 'Wave', ['Sine', 'Triangle', 'Ramp', 'Square', 'Pulse']), N('rate', 'Waves per second', 0, 5, 0.25), N('amp', 'Size', 0, 10, 1), N('offset', 'Middle', -10, 10, 0), N('phase', 'Start point', 0, 1, 0)] },
  noisechop: { name: 'Noise', cat: 'gen', fam: 'CHOP', ins: [], params: [N('speed', 'Speed', 0, 5, 0.5), N('amp', 'Size', 0, 10, 1), N('offset', 'Middle', -10, 10, 0), N('seed', 'Variation', 0, 100, 1, 1)] },
  mousein: { name: 'Mouse In', cat: 'gen', fam: 'CHOP', ins: [], params: [S('axis', 'Channel', ['X (across)', 'Y (up)']), S('range', 'Range', ['0 to 1', '-1 to 1'])] },
  audioin: { name: 'Audio In', cat: 'gen', fam: 'CHOP', ins: [], params: [N('gain', 'Gain', 0, 10, 1)] },
  timer: { name: 'Timer', cat: 'gen', fam: 'CHOP', ins: [], params: [N('length', 'Length (seconds)', 0.1, 60, 4), N('rate', 'Rate', 0, 4, 1)] },
  math: { name: 'Math', cat: 'filter', fam: 'CHOP', ins: ['CHOP', 'CHOP'], params: [S('comb', 'Combine', ['Add', 'Subtract', 'Multiply', 'Maximum', 'Minimum']), N('from0', 'Input low', -10, 10, 0), N('from1', 'Input high', -10, 10, 1), N('to0', 'Becomes low', -10, 10, 0), N('to1', 'Becomes high', -10, 10, 1)] },
  lag: { name: 'Lag', cat: 'filter', fam: 'CHOP', ins: ['CHOP'], params: [N('up', 'Seconds going up', 0, 5, 0.3), N('down', 'Seconds going down', 0, 5, 0.3)] },
  speed: { name: 'Speed', cat: 'filter', fam: 'CHOP', ins: ['CHOP'], params: [N('limit', 'Start again at (0 = never)', 0, 100, 0)] },

  // ---------------------------------------------------------------- SOPs: 3D shapes
  sphere: { name: 'Sphere', cat: 'gen', fam: 'SOP', ins: [], params: [N('r', 'Radius', 0.05, 5, 1), N('rows', 'Rows', 3, 64, 24, 1), N('cols', 'Columns', 3, 96, 32, 1)] },
  box: { name: 'Box', cat: 'gen', fam: 'SOP', ins: [], params: [N('sx', 'Size X', 0.05, 10, 1), N('sy', 'Size Y', 0.05, 10, 1), N('sz', 'Size Z', 0.05, 10, 1), N('div', 'Divisions', 1, 32, 1, 1)] },
  torus: { name: 'Torus', cat: 'gen', fam: 'SOP', ins: [], params: [N('r', 'Radius', 0.05, 5, 1), N('thick', 'Thickness', 0.01, 2, 0.35), N('rows', 'Rows', 3, 64, 16, 1), N('cols', 'Columns', 3, 128, 48, 1)] },
  grid: { name: 'Grid', cat: 'gen', fam: 'SOP', ins: [], params: [N('sx', 'Size X', 0.1, 40, 4), N('sy', 'Size Y', 0.1, 40, 4), N('rows', 'Rows', 1, 200, 20, 1), N('cols', 'Columns', 1, 200, 20, 1)] },
  tube: { name: 'Tube', cat: 'gen', fam: 'SOP', ins: [], params: [N('r', 'Radius', 0.05, 5, 0.5), N('h', 'Height', 0.05, 10, 2), N('cols', 'Columns', 3, 96, 32, 1), N('rows', 'Rows', 1, 64, 8, 1)] },
  cone: { name: 'Cone', cat: 'gen', fam: 'SOP', ins: [], params: [N('r', 'Radius', 0.05, 5, 0.5), N('h', 'Height', 0.05, 10, 1), N('cols', 'Columns', 3, 96, 24, 1), N('rows', 'Rows', 1, 32, 4, 1)] },
  circle: { name: 'Circle', cat: 'gen', fam: 'SOP', ins: [], params: [N('r', 'Radius', 0.05, 5, 1), N('div', 'Divisions', 3, 128, 32, 1)] },
  xformsop: { name: 'Transform', cat: 'filter', fam: 'SOP', ins: ['SOP'], params: [N('tx', 'Move X', -10, 10, 0), N('ty', 'Move Y', -10, 10, 0), N('tz', 'Move Z', -10, 10, 0), N('rx', 'Rotate X', -180, 180, 0, 1), N('ry', 'Rotate Y', -180, 180, 0, 1), N('rz', 'Rotate Z', -180, 180, 0, 1), N('s', 'Scale', 0.01, 10, 1)] },
  noisesop: { name: 'Noise', cat: 'filter', fam: 'SOP', ins: ['SOP'], params: [N('amp', 'Bump height', 0, 2, 0.3), N('freq', 'Bumps', 0.1, 10, 1.5), N('speed', 'Speed', 0, 5, 0.5)] },
  twist: { name: 'Twist', cat: 'filter', fam: 'SOP', ins: ['SOP'], params: [N('angle', 'Twist', -720, 720, 180, 1), S('axis', 'Axis', ['X', 'Y', 'Z'], 1)] },
  copy: { name: 'Copy', cat: 'filter', fam: 'SOP', ins: ['SOP'], params: [N('n', 'Copies', 1, 100, 8, 1), N('tx', 'Move X each', -5, 5, 0), N('ty', 'Move Y each', -5, 5, 0), N('tz', 'Move Z each', -5, 5, 0), N('rx', 'Rotate X each', -180, 180, 0, 1), N('ry', 'Rotate Y each', -180, 180, 45, 1), N('rz', 'Rotate Z each', -180, 180, 0, 1), N('s', 'Scale each', 0.5, 1.5, 1)] },
  merge: { name: 'Merge', cat: 'combine', fam: 'SOP', ins: ['SOP', 'SOP'], params: [] },

  // ---------------------------------------------------------------- MATs
  phong: { name: 'Phong', cat: 'gen', fam: 'MAT', ins: ['TOP'], inNames: ['Picture on the surface'], params: [C('col', 'Colour', '#d8d8d8'), C('spec', 'Shine colour', '#ffffff'), C('emit', 'Glow colour', '#000000'), N('shine', 'Shine', 1, 200, 40, 1), S('wire', 'Wireframe', ['Off', 'On'])] },
  glslmat: { name: 'Custom', cat: 'gen', fam: 'MAT', ins: ['TOP'], inNames: ['Picture (read with tex0)'], params: [{ k: 'code', label: 'Code', type: 'code', def: '' }, S('wire', 'Wireframe', ['Off', 'On'])],
    codeHint: 'Write surface(n, p, uv, t) returning a colour. n is the direction the surface faces, p is the position, uv is the position on the surface, t is the time. lit(n) is how much light falls there, from 0 to 1. rim(n, p) is bright at the edges. tex0(uv) reads a picture connected to this box.' },
  constmat: { name: 'Constant', cat: 'gen', fam: 'MAT', ins: ['TOP'], inNames: ['Picture on the surface'], params: [C('col', 'Colour', '#ffffff'), N('alpha', 'Opacity', 0, 1, 1), S('wire', 'Wireframe', ['Off', 'On'])] },

  // ---------------------------------------------------------------- COMPs
  geo: { name: 'Geometry', cat: 'gen', fam: 'COMP', out: 'GEO', ins: ['SOP', 'MAT'], inNames: ['Shape', 'Surface'], params: [N('tx', 'Move X', -20, 20, 0), N('ty', 'Move Y', -20, 20, 0), N('tz', 'Move Z', -20, 20, 0), N('rx', 'Rotate X', -180, 180, 0, 1), N('ry', 'Rotate Y', -180, 180, 0, 1), N('rz', 'Rotate Z', -180, 180, 0, 1), N('spinx', 'Spin X (°/s)', -180, 180, 0, 1), N('spiny', 'Spin Y (°/s)', -180, 180, 20, 1), N('s', 'Scale', 0.01, 10, 1), S('face', 'Point where it is going', ['Off', 'On'])] },
  cam: { name: 'Camera', cat: 'gen', fam: 'COMP', out: 'CAM', ins: [], params: [N('tx', 'Position X', -50, 50, 0), N('ty', 'Position Y', -50, 50, 0), N('tz', 'Position Z', -50, 50, 5), N('fov', 'Field of view', 10, 120, 50, 1), N('orbit', 'Orbit (°/s)', -180, 180, 0, 1)] },
  light: { name: 'Light', cat: 'gen', fam: 'COMP', out: 'LIGHT', ins: [], params: [S('kind', 'Type', ['Point', 'Directional']), N('tx', 'Position X', -50, 50, 3), N('ty', 'Position Y', -50, 50, 4), N('tz', 'Position Z', -50, 50, 5), C('col', 'Colour', '#ffffff'), N('dimmer', 'Dimmer', 0, 5, 1)] },

  // ---------------------------------------------------------------- the picture on the canvas
  out: { name: 'Out', cat: 'out', fam: 'TOP', ins: ['TOP'], params: [{ k: 'gain', type: 'num', hidden: true, def: 1 }, S('show', 'Shown', ['On', 'Off']), N('opacity', 'Opacity', 0, 1, 1), S('blend', 'Blend', ['Over', 'Add', 'Screen'])], glsl: `return vec4(tex0(uv).rgb * u_gain, 1.0);` },
};

// plain names and one-line descriptions, for people who have never used TouchDesigner
const PLAIN = {
  noise: ['Noise', 'Cloudy random pattern.'], flow: ['Flow', 'Slowly swirling colours.'], cells: ['Cells', 'Moving cells, like stained glass.'],
  aurora: ['Aurora', 'Northern lights across the sky.'], lattice: ['Lattice', 'Glowing grid lines in 3D.'], stars: ['Stars', 'A twinkling star field.'],
  gradient: ['Gradient', 'A smooth blend between two colours.'], shapes: ['Pattern', 'Rings, stripes, a grid, dots or a circle.'], solid: ['Colour', 'One flat colour.'],
  code: ['Shader code', 'Write your own GLSL, or paste a Shadertoy shader.'], render: ['Render 3D', 'Turns a 3D scene into a picture. Connect objects, a camera and lights to it.'],
  levels: ['Brightness', 'Brightness, contrast and gamma.'], hsv: ['Hue and saturation', 'Shifts the colours, or makes them stronger or greyer.'],
  ramp: ['Recolour', 'Repaints the picture in three colours of your choice.'], transform: ['Move and scale', 'Moves, scales, turns or tiles the picture.'],
  kaleido: ['Kaleidoscope', 'Mirrored slices around the middle.'], mirror: ['Mirror', 'Copies one half of the picture onto the other.'], warp: ['Warp', 'Wobbles the picture.'],
  blur: ['Blur', 'Softens the picture.'], feedback: ['Trails', 'Leaves fading trails behind anything that moves.'], pixelate: ['Pixelate', 'Big square pixels.'],
  posterise: ['Posterise', 'Fewer colours, like a printed poster.'], edges: ['Outline', 'Finds the edges and makes them glow.'], threshold: ['Two colours', 'Light parts become one colour, dark parts another.'],
  invert: ['Invert', 'Swaps light and dark.'], mix: ['Mix', 'Blends pictures together, one on top of the next. Set how many inputs it has in its settings.'], displace: ['Push', 'Uses the second picture to push the first one around.'],
  mask: ['Mask', 'Shows the first picture only where the second one is light.'], out: ['Out', 'Whatever is connected here shows on the canvas. With several Outs, they are laid on top of each other in order, and you can switch each one on or off.'],
  constant: ['Number', 'A number that stays where you set it.'], lfo: ['Wave', 'Goes up and down, again and again. Good for pulsing and swaying.'],
  noisechop: ['Wander', 'Drifts up and down at random, smoothly.'], mousein: ['Mouse', 'Where the mouse is on the canvas.'], audioin: ['Sound level', 'How loud the sound is right now.'],
  timer: ['Timer', 'Counts from 0 to 1, then starts again.'], math: ['Maths', 'Adds or multiplies two numbers, and turns one range into another.'],
  lag: ['Smooth', 'Makes a jumpy number change gently.'], speed: ['Keep adding', 'Keeps adding the number up, so a speed becomes a position.'],
  sphere: ['Ball', 'A sphere.'], box: ['Box', 'A cube or box.'], torus: ['Ring', 'A doughnut shape.'], grid: ['Flat sheet', 'A flat surface made of squares.'],
  tube: ['Tube', 'An open-ended tube.'], circle: ['Disc', 'A flat circle.'], cone: ['Cone', 'A cone, pointing up.'], xformsop: ['Move shape', 'Moves, turns or resizes a shape.'],
  noisesop: ['Bumpy', 'Pushes the surface in and out at random.'], twist: ['Twist', 'Twists the shape from one end to the other.'],
  copy: ['Copies', 'Repeats the shape, moving each copy a little further.'], merge: ['Combine shapes', 'Puts two shapes together as one.'],
  phong: ['Shiny surface', 'A surface lit by the lights, with a shine. Can show a picture on it.'], constmat: ['Flat colour surface', 'One colour that ignores the lights. Good for wireframes.'], glslmat: ['Custom surface', 'Write a few lines of shader code to colour the surface however you like.'],
  geo: ['Object', 'Puts a shape into the 3D scene with a surface. Move and spin it here.'], cam: ['Camera', 'Where Render 3D looks from.'], light: ['Light', 'Lights the objects. Without one, Render 3D adds a light by the camera.'],
};
const FAM_WORD = Object.fromEntries(FAMS.map((f) => [f[0], f[3]]));
for (const [type, op] of Object.entries(OPS)) {
  if (!op.fam) op.fam = 'TOP';
  if (PLAIN[type]) [op.name, op.desc] = PLAIN[type];
  if (!op.ins) op.ins = Array(op.inputs || 0).fill('TOP');
  op.inputs = op.ins.length;
  if (!op.out) op.out = type === 'out' ? null : op.fam;
  op.kind = FAM_WORD[op.fam];
  op.full = op.name;
  op.base = op.name.toLowerCase().replace(/[^a-z]/g, '');
}
// the inputs a box has: usually fixed, but a Mix has as many as its settings say
export function insOf(n) { const op = OPS[n.type]; return op ? (op.dynIns ? op.dynIns(n) : op.ins) : []; }
// a node's name, TouchDesigner style: noise1, level2
export function nodeName(node) { return node.name || (OPS[node.type] ? OPS[node.type].base : node.type) + String(node.id).replace(/\D/g, ''); }
export function defaultsOf(type) {
  return Object.fromEntries((OPS[type].params || []).filter((p) => !p.hidden).map((p) => [p.k, p.type === 'code' ? (type === 'glslmat' ? MAT_CODE : CODE_START) : p.def]));
}
export function freshName(g, type) {
  const base = OPS[type].base, used = new Set(g.nodes.map(nodeName));
  let k = 1; while (used.has(base + k)) k++;
  return base + k;
}

export const MAT_CODE = `// Colour the surface of an object.
// n: the direction the surface faces. p: the position. uv: the position on the surface. t: the time.
// lit(n) is how much light falls there (0 to 1). rim(n, p) is bright at the edges. tex0(uv) reads a connected picture.
vec3 surface(vec3 n, vec3 p, vec2 uv, float t) {
  vec3 colour = 0.5 + 0.5 * sin(p * 3.0 + t + vec3(0.0, 2.0, 4.0));
  return colour * (0.25 + 0.75 * lit(n)) + vec3(0.6, 0.8, 1.0) * rim(n, p);
}
`;
export const CODE_START = `// P: the direction (Whole room) or the position (A box)
// uv: 0 to 1 across the picture, t: time in seconds
// The layer's colours: uC1 background, uC2 main, uC3 highlight
// Wired inputs: tex0(uv) and tex1(uv)
// Helpers: fbm(p), vnoise(p), pal(0 to 1), rot(angle), hueShift(colour, angle)
vec3 art(vec3 P, vec2 uv, float t) {
  float n = fbm(P * 1.5 + vec3(0.0, 0.0, t * 0.2));
  float rings = 0.5 + 0.5 * sin(n * 20.0 - t * 2.0);
  return pal(n) + uC3 * pow(rings, 8.0) * 0.6;
}
`;

// the graph a simple visual turns into when it is opened in the node editor
export function graphFromVisual(o) {
  const style = o.style || 'flow';
  const gen = { id: 'n1', type: style === 'custom' ? 'code' : style === 'contours' ? 'noise' : style, x: 60, y: 80, params: {} };
  if (gen.type === 'code') gen.params.code = o.code || CODE_START;
  else {
    const P = Object.fromEntries((OPS[gen.type].params || []).map((p) => [p.k, p.def]));
    if ('c1' in P) P.c1 = o.c1 || P.c1;
    if ('c2' in P) P.c2 = o.c2 || P.c2;
    if ('c3' in P) P.c3 = o.c3 || P.c3;
    if ('scale' in P) P.scale = +(P.scale * (0.3 + ((o.scale ?? 50) / 100) * 3.2) / 1.9).toFixed(2);
    gen.params = P;
  }
  const nodes = [gen], links = [];
  let last = gen, x = 300;
  if (style === 'contours') {   // noise drawn as height lines
    const ramp = { id: 'n2', type: 'ramp', x, y: 80, params: { offset: 0, repeat: 8, cycle: 0.3, c1: o.c1 || '#0a1428', c2: o.c2 || '#2a6db0', c3: o.c3 || '#f0a860' } };
    nodes.push(ramp); links.push({ from: last.id, to: ramp.id, port: 0 }); last = ramp; x += 240;
  }
  const out = { id: 'out', type: 'out', x, y: 80, params: {} };
  nodes.push(out); links.push({ from: last.id, to: out.id, port: 0 });
  return { nodes, links, next: nodes.length + 1 };
}
