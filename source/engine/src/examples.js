// Ready-made node networks for visual layers. Each is [name, description, make], where make() returns
// { nodes: [{ type, x, y, params }], links: [[from, to, port or setting name]], out: index of the box shown }.
// The node editor adds them from its menu, and the sample content offers each one as a library item.
export const EXAMPLES = [
  ['Ocean at dusk', 'A calm sea under an evening sky, with the low sun reflected in the waves. Fills the whole room: the sky above, the sea on the floor', () => ({
    nodes: [
      { type: 'code', x: 0, y: 0, params: { code: `// Ocean at dusk: the sky and a sea of moving waves, seen from just above the water
float waves(vec2 p, float t) {
  float h = 0.0, a = 0.5;
  for (int i = 0; i < 5; i++) { h += a * sin(dot(p, vec2(cos(float(i) * 1.7), sin(float(i) * 1.7))) * (1.0 + float(i)) + t * (0.6 + 0.2 * float(i))); a *= 0.55; p *= 1.6; }
  return h;
}
vec3 sky(vec3 d, vec3 sun, float t) {
  float y = max(d.y, 0.0);
  vec3 c = mix(vec3(1.0, 0.45, 0.2), vec3(0.12, 0.1, 0.32), pow(y, 0.45));
  float s = max(dot(d, sun), 0.0);
  c += vec3(1.0, 0.6, 0.3) * pow(s, 8.0) * 0.6 + vec3(1.0, 0.85, 0.6) * pow(s, 400.0) * 3.0;
  float cl = fbm(vec3(d.xz / (y + 0.08) * 1.5, t * 0.02));
  return mix(c, vec3(0.95, 0.5, 0.35) * (0.4 + 0.6 * s), smoothstep(0.55, 0.8, cl) * 0.5 * smoothstep(0.0, 0.2, y));
}
vec3 art(vec3 P, vec2 uv, float t) {
  vec3 d = normalize(P);
  vec3 sun = normalize(vec3(0.0, 0.06, -1.0));
  if (d.y > 0.0) return sky(d, sun, t);
  vec2 p = d.xz / max(-d.y, 0.02) * 2.0;           // where this ray meets the water
  float e = 0.05;
  float h = waves(p, t), hx = waves(p + vec2(e, 0.0), t), hz = waves(p + vec2(0.0, e), t);
  vec3 n = normalize(vec3(h - hx, e * 6.0, h - hz));
  vec3 r = reflect(d, n);
  float fres = pow(1.0 - max(dot(-d, n), 0.0), 4.0);
  vec3 deep = vec3(0.02, 0.05, 0.1);
  vec3 col = mix(deep, sky(normalize(vec3(r.x, abs(r.y), r.z)), sun, t), 0.25 + 0.75 * fres);
  return mix(col, sky(normalize(vec3(d.x, 0.001, d.z)), sun, t), smoothstep(-0.06, 0.0, d.y));   // haze at the horizon
}
` } },
      { type: 'levels', x: 230, y: 0, params: { contrast: 1.05 } },
    ],
    links: [[0, 1, 0]], out: 1,
  })],
  ['Water droplet', 'A still pool with a light overhead. A drop lands in the middle every few seconds and its rings spread out across the water. Fills the whole room: the pool is the floor', () => ({
    nodes: [
      { type: 'code', x: 0, y: 0, params: { code: `// Water droplet: a still pool seen from just above. A drop lands in the middle and its rings spread outwards.
const float EVERY = 2.4;    // seconds between drops
const float SPREAD = 0.5;   // how fast the rings travel
// the height one drop adds at distance r from the middle, when it landed age seconds ago
float rings(float r, float age) {
  float behind = age * SPREAD - r;            // how far behind the first ring this point is
  if (age < 0.0 || behind < 0.0) return 0.0;  // the first ring has not reached it yet
  return sin(behind * 14.0) * exp(-behind * 0.9) * exp(-age * 0.22) / (1.0 + r * 0.4);
}
float water(vec2 p, float t) {
  float r = length(p), h = 0.0, latest = floor(t / EVERY);
  for (int i = 0; i < 6; i++) h += rings(r, t - (latest - float(i)) * EVERY);   // the last six drops are still moving
  return h * 0.05 + 0.01 * (fbm(vec3(p * 0.7, t * 0.12)) - 0.5);                // and the pool is never quite flat
}
// what the water reflects: a soft light straight overhead, fading to dark at the edges
vec3 above(vec3 d) {
  float y = max(d.y, 0.0);
  return mix(vec3(0.01, 0.05, 0.08), vec3(0.1, 0.36, 0.48), pow(y, 0.7)) + vec3(0.8, 0.95, 1.0) * pow(y, 6.0) * 0.9;
}
vec3 art(vec3 P, vec2 uv, float t) {
  vec3 d = normalize(P);
  vec3 dark = above(vec3(d.x, 0.001, d.z)) * 0.6;
  if (d.y > 0.0) return mix(dark, above(d) * 0.6, smoothstep(0.0, 0.5, d.y));
  vec2 p = d.xz / max(-d.y, 0.02) * 1.4;      // where this ray meets the water
  float e = 0.02;
  float h = water(p, t), hx = water(p + vec2(e, 0.0), t), hz = water(p + vec2(0.0, e), t);
  vec3 n = normalize(vec3(h - hx, e, h - hz));
  vec3 r = reflect(d, n);
  float fres = pow(1.0 - max(dot(-d, n), 0.0), 3.0);
  vec3 col = mix(vec3(0.0, 0.03, 0.05), above(normalize(vec3(r.x, abs(r.y), r.z))), 0.25 + 0.75 * fres);
  col += vec3(0.6, 0.85, 1.0) * pow(max(dot(n, normalize(vec3(0.3, 1.0, 0.2))), 0.0), 60.0) * 0.5;   // light catching one side of each ring
  col += vec3(0.8, 0.95, 1.0) * exp(-dot(p, p) * 60.0) * exp(-mod(t, EVERY) * 5.0);                 // the splash as the drop lands
  return mix(col, dark, smoothstep(-0.06, 0.0, d.y));   // the far edge of the pool fades into the dark
}
` } },
      { type: 'levels', x: 230, y: 0, params: { contrast: 1.1 } },
    ],
    links: [[0, 1, 0]], out: 1,
  })],
  ['Tunnel run', 'Flying down an endless tunnel of glowing rings that stretches away in front and passes round you', () => ({
    nodes: [
      { type: 'torus', x: 0, y: 0, params: { r: 1.4, thick: 0.05, rows: 6, cols: 64 } },
      { type: 'copy', x: 230, y: 0, params: { n: 34, tx: 0, ty: 0, tz: -1.2, rx: 0, ry: 0, rz: 9, s: 1 } },
      { type: 'constmat', x: 230, y: 170, params: { col: '#5ef0ff', alpha: 1, wire: 0 } },
      { type: 'geo', x: 460, y: 0, params: { tz: 1.8 } },
      { type: 'lfo', x: 230, y: 330, params: { wave: 2, rate: 0.5, amp: 0.6, offset: 1.8 } },
      { type: 'cam', x: 460, y: 200, params: { tz: 1, fov: 80 } },
      { type: 'render', x: 690, y: 0, params: { view: 0, ambient: 0.2, bg: '#000000' } },
      { type: 'feedback', x: 920, y: 0, params: { amount: 0.75, zoom: 0.01, mode: 0 } },
      { type: 'hsv', x: 1150, y: 0, params: { cycle: 0.03, sat: 1.1 } },
    ],
    links: [[0, 1, 0], [1, 3, 0], [2, 3, 1], [4, 3, 'tz'], [3, 6, 0], [5, 6, 3], [6, 7, 0], [7, 8, 0]], out: 8,
  })],
  ['Lava lamp', 'Slow warm blobs rising and merging, like a lava lamp, with a soft glow round them', () => ({
    nodes: [
      { type: 'noise', x: 0, y: 0, params: { scale: 1.4, speed: 0.12, detail: 2, contrast: 1.4, c1: '#000000', c2: '#ffffff' } },
      { type: 'transform', x: 230, y: 0, params: { y: 0, scale: 1 } },
      { type: 'lfo', x: 0, y: 200, params: { wave: 2, rate: 0.02, amp: 2, offset: 0 } },
      { type: 'warp', x: 460, y: 0, params: { amount: 0.25, scale: 1.5, speed: 0.15 } },
      { type: 'threshold', x: 690, y: 0, params: { level: 0.55, soft: 0.06, c1: '#1a0610', c2: '#ff6a1a' } },
      { type: 'blur', x: 690, y: 200, params: { size: 24 } },
      { type: 'mix', x: 920, y: 60, params: { count: 2, mode: 3, amount: 0.8 } },
      { type: 'ramp', x: 1150, y: 60, params: { offset: 0, repeat: 1, cycle: 0, c1: '#12020a', c2: '#e83a14', c3: '#ffd24a' } },
    ],
    links: [[0, 1, 0], [2, 1, 'y'], [1, 3, 0], [3, 4, 0], [4, 5, 0], [4, 6, 0], [5, 6, 1], [6, 7, 0]], out: 7,
  })],
  ['Underwater', 'Under the sea: rippling light patterns from the surface over deep blue water, with drifting specks', () => ({
    nodes: [
      { type: 'cells', x: 0, y: 0, params: { scale: 2.2, speed: 0.35, edge: 0.6, c1: '#000000', c2: '#000000', c3: '#ffffff' } },
      { type: 'warp', x: 230, y: 0, params: { amount: 0.35, scale: 1.2, speed: 0.25 } },
      { type: 'blur', x: 460, y: 0, params: { size: 3 } },
      { type: 'gradient', x: 0, y: 200, params: { mode: 0, angle: 90, spread: 1, c1: '#02101e', c2: '#0b5e8a' } },
      { type: 'stars', x: 0, y: 380, params: { scale: 1, speed: 0.15, amount: 0.25, c1: '#000000', c2: '#9fd8ff' } },
      { type: 'levels', x: 460, y: 200, params: { gain: 0.45 } },
      { type: 'mix', x: 690, y: 100, params: { count: 3, mode: 1, amount: 1 } },
      { type: 'feedback', x: 920, y: 100, params: { amount: 0.5, zoom: 0, drift: 0.004, mode: 0 } },
    ],
    links: [[0, 1, 0], [1, 2, 0], [2, 5, 0], [3, 6, 0], [5, 6, 1], [4, 6, 2], [6, 7, 0]], out: 7,
  })],
  ['Digital rain', 'Columns of green symbols falling, the code-rain look, with the newest symbol in each column brightest', () => ({
    nodes: [
      { type: 'code', x: 0, y: 0, params: { code: `// Digital rain: a grid of cells, each column falling at its own speed
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float glyph(vec2 f, float seed) {   // a made-up symbol: a few bars in a 3 x 5 grid
  vec2 g = floor(f * vec2(3.0, 5.0));
  return step(0.5, hash(g + seed)) * step(0.08, fract(f.x * 3.0)) * step(0.1, fract(f.y * 5.0));
}
vec3 art(vec3 P, vec2 uv, float t) {
  vec2 grid = vec2(90.0, 40.0);
  vec2 c = uv * grid, id = floor(c), f = fract(c);
  float speed = 4.0 + 10.0 * hash(vec2(id.x, 1.0));
  float head = fract(t * speed / grid.y + hash(vec2(id.x, 7.0)));
  float y = 1.0 - id.y / grid.y;
  float trail = fract(head - y);
  float lit = exp(-trail * 7.0) * step(trail, 0.9);
  float g = glyph(f, floor(hash(id) * 40.0 + t * (trail < 0.03 ? 12.0 : 1.0)));
  vec3 col = mix(vec3(0.05, 0.9, 0.35), vec3(0.85, 1.0, 0.9), step(trail, 0.025));
  return col * g * lit;
}
` } },
      { type: 'blur', x: 230, y: 170, params: { size: 6 } },
      { type: 'mix', x: 460, y: 0, params: { count: 2, mode: 1, amount: 0.7 } },
    ],
    links: [[0, 2, 0], [0, 1, 0], [1, 2, 1]], out: 2,
  })],
  ['Solar system', 'A glowing sun with a planet circling it and a ringed planet further out, over a field of stars', () => ({
    nodes: [
      { type: 'sphere', x: 0, y: 0, params: { r: 0.45, rows: 32, cols: 64 } },
      { type: 'phong', x: 0, y: 150, params: { col: '#ffb347', emit: '#ff8a1f', spec: '#000000', shine: 1, wire: 0 } },
      { type: 'geo', x: 230, y: 0, params: { spiny: 10 } },
      { type: 'sphere', x: 0, y: 300, params: { r: 0.13, rows: 24, cols: 48 } },
      { type: 'xformsop', x: 230, y: 300, params: { tx: 1.2 } },
      { type: 'phong', x: 230, y: 450, params: { col: '#4f8fd8', spec: '#ffffff', shine: 60, wire: 0 } },
      { type: 'geo', x: 460, y: 300, params: { spiny: 40 } },
      { type: 'sphere', x: 0, y: 600, params: { r: 0.2, rows: 24, cols: 48 } },
      { type: 'torus', x: 0, y: 750, params: { r: 0.36, thick: 0.03, rows: 4, cols: 64 } },
      { type: 'xformsop', x: 230, y: 750, params: { rx: 75 } },
      { type: 'merge', x: 460, y: 650, params: {} },
      { type: 'xformsop', x: 690, y: 650, params: { tx: -2.1, rz: 12 } },
      { type: 'phong', x: 690, y: 800, params: { col: '#d9c18f', spec: '#ffffff', shine: 20, wire: 0 } },
      { type: 'geo', x: 920, y: 650, params: { spiny: 16 } },
      { type: 'cam', x: 920, y: 200, params: { ty: 0.7, tz: 1.9, fov: 55 } },
      { type: 'light', x: 920, y: 350, params: { kind: 0, tx: 0, ty: 0, tz: 0, col: '#fff0d8', dimmer: 2 } },
      { type: 'render', x: 1150, y: 0, params: { view: 0, ambient: 0.3, bg: '#000000' } },
      { type: 'stars', x: 1150, y: 250, params: { amount: 0.5, speed: 0.02 } },
      { type: 'mix', x: 1380, y: 60, params: { count: 2, mode: 1, amount: 1 } },
    ],
    links: [[0, 2, 0], [1, 2, 1], [3, 4, 0], [4, 6, 0], [5, 6, 1], [7, 10, 0], [8, 9, 0], [9, 10, 1], [10, 11, 0], [11, 13, 0], [12, 13, 1],
      [2, 16, 0], [6, 16, 1], [13, 16, 2], [14, 16, 3], [15, 16, 4], [16, 18, 0], [17, 18, 1]], out: 18,
  })],
  ['Rocket', 'A little wireframe rocket flying all round the room, across the walls, floor and ceiling. Three Wander numbers move it, and it turns to face where it is going', () => ({
    nodes: [
      { type: 'tube', x: 0, y: 0, params: { r: 0.22, h: 1.1, cols: 14, rows: 4 } },
      { type: 'cone', x: 0, y: 150, params: { r: 0.22, h: 0.5, cols: 14, rows: 3 } },
      { type: 'xformsop', x: 230, y: 150, params: { ty: 0.8 } },
      { type: 'merge', x: 460, y: 60, params: {} },
      { type: 'box', x: 0, y: 300, params: { sx: 0.02, sy: 0.45, sz: 0.3 } },
      { type: 'xformsop', x: 230, y: 300, params: { tx: 0.3, ty: -0.4 } },
      { type: 'copy', x: 460, y: 300, params: { n: 4, ry: 90, tx: 0, ty: 0, tz: 0, s: 1 } },
      { type: 'merge', x: 690, y: 150, params: {} },
      { type: 'constmat', x: 690, y: 330, params: { col: '#d8f4ff', alpha: 1, wire: 1 } },
      { type: 'geo', x: 920, y: 150, params: { s: 0.6, face: 1, spiny: 90 } },
      { type: 'noisechop', x: 690, y: 480, params: { speed: 0.18, amp: 4.5, offset: 0, seed: 3 } },
      { type: 'noisechop', x: 690, y: 630, params: { speed: 0.15, amp: 3, offset: 0, seed: 17 } },
      { type: 'noisechop', x: 690, y: 780, params: { speed: 0.18, amp: 4.5, offset: 0, seed: 41 } },
      { type: 'cam', x: 920, y: 400, params: { tx: 0, ty: 0, tz: 0, fov: 70 } },
      { type: 'render', x: 1150, y: 150, params: { view: 0, ambient: 0.3 } },
      { type: 'feedback', x: 1380, y: 150, params: { amount: 0.86, zoom: 0, mode: 0 } },
      { type: 'stars', x: 1380, y: 330, params: { amount: 0.35 } },
      { type: 'mix', x: 1610, y: 220, params: { count: 2, mode: 1, amount: 1 } },
    ],
    links: [[0, 3, 0], [1, 2, 0], [2, 3, 1], [3, 7, 0], [4, 5, 0], [5, 6, 0], [6, 7, 1], [7, 9, 0], [8, 9, 1], [9, 14, 0], [13, 14, 3], [14, 15, 0], [15, 17, 0], [16, 17, 1],
      [10, 9, 'tx'], [11, 9, 'ty'], [12, 9, 'tz']], out: 17,
  })],
  ['Nebula', 'A gas cloud in deep space: warped noise recoloured in purple and orange, with stars showing through', () => ({
    nodes: [
      { type: 'noise', x: 0, y: 0, params: { scale: 1.4, speed: 0.12, detail: 6, contrast: 1.7, c1: '#000000', c2: '#ffffff' } },
      { type: 'warp', x: 230, y: 0, params: { amount: 0.14, scale: 2, speed: 0.2 } },
      { type: 'ramp', x: 460, y: 0, params: { offset: -0.05, repeat: 1, cycle: 0, c1: '#020108', c2: '#5b1f8a', c3: '#ff9a4a' } },
      { type: 'stars', x: 460, y: 170, params: { amount: 0.55, scale: 1.2 } },
      { type: 'mix', x: 690, y: 60, params: { count: 2, mode: 1, amount: 1 } },
      { type: 'levels', x: 920, y: 60, params: { contrast: 1.2, gain: 1.05 } },
    ],
    links: [[0, 1, 0], [1, 2, 0], [2, 4, 0], [3, 4, 1], [4, 5, 0]], out: 5,
  })],
  ['Liquid metal', 'A ball melting and rippling, lit by a warm and a cold light, leaving soft trails', () => ({
    nodes: [
      { type: 'sphere', x: 0, y: 0, params: { r: 1, rows: 64, cols: 128 } },
      { type: 'noisesop', x: 230, y: 0, params: { amp: 0.35, freq: 1.3, speed: 0.6 } },
      { type: 'phong', x: 230, y: 170, params: { col: '#c9d2dc', spec: '#ffffff', emit: '#05070a', shine: 140, wire: 0 } },
      { type: 'geo', x: 460, y: 0, params: { spiny: 18, spinx: 6 } },
      { type: 'cam', x: 460, y: 200, params: { tz: 1.9, fov: 50 } },
      { type: 'light', x: 460, y: 340, params: { kind: 0, tx: 4, ty: 3, tz: 3, col: '#ffb070', dimmer: 1.3 } },
      { type: 'light', x: 460, y: 480, params: { kind: 0, tx: -4, ty: -2, tz: 2, col: '#5aa8ff', dimmer: 1.1 } },
      { type: 'render', x: 690, y: 0, params: { view: 0, ambient: 0.05, bg: '#000000' } },
      { type: 'feedback', x: 920, y: 0, params: { amount: 0.55, zoom: 0.004, mode: 0 } },
    ],
    links: [[0, 1, 0], [1, 3, 0], [2, 3, 1], [3, 7, 0], [4, 7, 3], [5, 7, 4], [6, 7, 5], [7, 8, 0]], out: 8,
  })],
  ['Ring storm', 'Two dozen rings copied and twisted round each other. A Wave keeps changing the twist, so the shape never settles', () => ({
    nodes: [
      { type: 'torus', x: 0, y: 0, params: { r: 1.3, thick: 0.035, rows: 8, cols: 64 } },
      { type: 'copy', x: 230, y: 0, params: { n: 24, rx: 7.5, ry: 15, rz: 0, tx: 0, ty: 0, tz: 0, s: 0.97 } },
      { type: 'glslmat', x: 230, y: 170, params: {} },
      { type: 'geo', x: 460, y: 0, params: { spinx: 8, spiny: 20 } },
      { type: 'cam', x: 460, y: 200, params: { tz: 2.1 } },
      { type: 'render', x: 690, y: 0, params: { view: 0, ambient: 0.2 } },
      { type: 'feedback', x: 920, y: 0, params: { amount: 0.85, zoom: 0.008, rotate: 0.3, mode: 0 } },
      { type: 'hsv', x: 1150, y: 0, params: { cycle: 0.05, sat: 1.3 } },
      { type: 'lfo', x: 0, y: 200, params: { wave: 0, rate: 0.04, amp: 9, offset: 7.5 } },
    ],
    links: [[0, 1, 0], [1, 3, 0], [2, 3, 1], [3, 5, 0], [4, 5, 3], [5, 6, 0], [6, 7, 0], [8, 1, 'rx']], out: 7,
  })],
  ['Neon grid', 'A glowing 3D lattice flying past, with its colours turning and a blurred copy added on top for glow', () => ({
    nodes: [
      { type: 'lattice', x: 0, y: 0, params: { scale: 2.4, speed: 1.2, width: 1.2, c1: '#000000', c2: '#ff3cac' } },
      { type: 'hsv', x: 230, y: 0, params: { cycle: 0.08, sat: 1.2 } },
      { type: 'blur', x: 460, y: 170, params: { size: 14 } },
      { type: 'mix', x: 690, y: 0, params: { count: 2, mode: 1, amount: 1.0 } },
      { type: 'feedback', x: 920, y: 0, params: { amount: 0.6, zoom: 0.01, mode: 0 } },
    ],
    links: [[0, 1, 0], [1, 3, 0], [1, 2, 0], [2, 3, 1], [3, 4, 0]], out: 4,
  })],
  ['Plasma', 'A classic plasma written as shader code, with a slow colour cycle and a soft glow', () => ({
    nodes: [
      { type: 'code', x: 0, y: 0, params: { code: `// Plasma: overlapping sine waves turned into colour
vec3 art(vec3 P, vec2 uv, float t) {
  vec3 p = P * 2.5;
  float v = sin(p.x * 2.0 + t) + sin(p.y * 3.0 - t * 1.3) + sin(p.z * 2.5 + t * 0.7)
          + sin(length(p.xy) * 4.0 - t * 2.0) + sin(fbm(p + t * 0.2) * 9.0);
  vec3 c = 0.5 + 0.5 * cos(v * 1.2 + vec3(0.0, 0.7, 1.5) + t * 0.2);
  return pow(c, vec3(1.8)) * 0.9;   // deeper, less candy-coloured
}
` } },
      { type: 'blur', x: 230, y: 170, params: { size: 10 } },
      { type: 'mix', x: 460, y: 0, params: { count: 2, mode: 3, amount: 0.6 } },
      { type: 'levels', x: 690, y: 0, params: { contrast: 1.1, gamma: 1.0 } },
    ],
    links: [[0, 2, 0], [0, 1, 0], [1, 2, 1], [2, 3, 0]], out: 3,
  })],
  ['Galaxy', 'A hundred small boxes copied into a widening spiral, rendered in 3D over a star field with trails', () => ({
    nodes: [
      { type: 'box', x: 0, y: 0, params: { sx: 0.04, sy: 0.04, sz: 0.04 } },
      { type: 'xformsop', x: 230, y: 0, params: { tx: 0.25 } },
      { type: 'copy', x: 460, y: 0, params: { n: 100, ry: 11, s: 1.022, tx: 0, ty: 0, tz: 0 } },
      { type: 'constmat', x: 460, y: 170, params: { col: '#ffe2b8', alpha: 1, wire: 0 } },
      { type: 'geo', x: 690, y: 0, params: { rx: 70, spiny: 12 } },
      { type: 'cam', x: 690, y: 200, params: { tz: 2.4, ty: 0.6 } },
      { type: 'render', x: 920, y: 0, params: { view: 0 } },
      { type: 'feedback', x: 1150, y: 0, params: { amount: 0.8, zoom: 0.003, mode: 0 } },
      { type: 'stars', x: 920, y: 200, params: { amount: 0.4 } },
      { type: 'mix', x: 1380, y: 60, params: { count: 2, mode: 1, amount: 1 } },
    ],
    links: [[0, 1, 0], [1, 2, 0], [2, 4, 0], [3, 4, 1], [4, 6, 0], [5, 6, 3], [6, 7, 0], [7, 9, 0], [8, 9, 1]], out: 9,
  })],
  ['Audio', 'The sound level, smoothed, making a pattern grow and shrink', () => ({
    nodes: [
      { type: 'shapes', x: 0, y: 0, params: { shape: 0, count: 8 } },
      { type: 'transform', x: 230, y: 0, params: {} },
      { type: 'audioin', x: 0, y: 190, params: { gain: 3 } },
      { type: 'lag', x: 230, y: 190, params: { up: 0.05, down: 0.4 } },
      { type: 'math', x: 460, y: 190, params: { comb: 0, from0: 0, from1: 1, to0: 1, to1: 2.5 } },
    ],
    links: [[0, 1, 0], [2, 3, 0], [3, 4, 0], [4, 1, 'scale']], out: 1,
  })],
  ['Aurora over stars', 'A night sky: the northern lights over a field of stars', () => ({
    nodes: [
      { type: 'stars', x: 0, y: 0, params: {} },
      { type: 'aurora', x: 0, y: 170, params: {} },
      { type: 'mix', x: 230, y: 60, params: { mode: 1, amount: 1 } },
    ],
    links: [[0, 2, 0], [1, 2, 1]], out: 2,
  })],
  ['Wireframe planet', 'A wireframe ball in front of stars', () => ({
    nodes: [
      { type: 'sphere', x: 0, y: 0, params: { rows: 24, cols: 48 } },
      { type: 'constmat', x: 0, y: 170, params: { col: '#9ad0ff', wire: 1 } },
      { type: 'geo', x: 230, y: 0, params: { spiny: 15 } },
      { type: 'cam', x: 230, y: 200, params: { tz: 3.2 } },
      { type: 'render', x: 460, y: 0, params: {} },
      { type: 'stars', x: 460, y: 200, params: {} },
      { type: 'mix', x: 700, y: 60, params: { mode: 3, amount: 1 } },
    ],
    links: [[0, 2, 0], [1, 2, 1], [2, 4, 0], [3, 4, 3], [5, 6, 0], [4, 6, 1]], out: 6,
  })],
  ['Follow the mouse', 'A circle that follows the mouse on the canvas, leaving trails', () => ({
    nodes: [
      { type: 'shapes', x: 0, y: 0, params: { shape: 4, count: 3, width: 0.1 } },
      { type: 'transform', x: 230, y: 0, params: { scale: 2 } },
      { type: 'mousein', x: 0, y: 190, params: { axis: 0, range: 1 } },
      { type: 'mousein', x: 0, y: 340, params: { axis: 1, range: 1 } },
      { type: 'feedback', x: 460, y: 0, params: { amount: 0.92 } },
    ],
    links: [[0, 1, 0], [2, 1, 'x'], [3, 1, 'y'], [1, 4, 0]], out: 4,
  })],
  ['Glitch', 'Cells broken into blocks and pushed around by fast noise', () => ({
    nodes: [
      { type: 'cells', x: 0, y: 0, params: {} },
      { type: 'pixelate', x: 230, y: 0, params: { size: 80 } },
      { type: 'noise', x: 230, y: 170, params: { scale: 6, speed: 2 } },
      { type: 'displace', x: 460, y: 0, params: { amount: 0.15 } },
      { type: 'edges', x: 690, y: 0, params: { keep: 1, strength: 3 } },
    ],
    links: [[0, 1, 0], [1, 3, 0], [2, 3, 1], [3, 4, 0]], out: 4,
  })],
  ['Custom surface', 'A twisted ring coloured by a few lines of shader code', () => ({
    nodes: [
      { type: 'torus', x: 0, y: 0, params: { rows: 32, cols: 96 } },
      { type: 'twist', x: 230, y: 0, params: { angle: 270, axis: 0 } },
      { type: 'glslmat', x: 230, y: 170, params: {} },
      { type: 'geo', x: 460, y: 0, params: { spiny: 20, spinx: 10 } },
      { type: 'cam', x: 460, y: 200, params: { tz: 3.5 } },
      { type: 'render', x: 700, y: 0, params: {} },
    ],
    links: [[0, 1, 0], [1, 3, 0], [2, 3, 1], [3, 5, 0], [4, 5, 3]], out: 5,
  })],
];

// a whole graph from an example, the same shape as a visual layer's graph
export function exampleGraph(ex, defaultsOf, freshName) {
  const g = { nodes: [], links: [], next: 1 };
  const made = ex.nodes.map((d) => {
    const n = { id: 'n' + g.next++, type: d.type, name: freshName(g, d.type), x: d.x, y: d.y, params: { ...defaultsOf(d.type), ...d.params } };
    g.nodes.push(n); return n;
  });
  for (const [a, b, p] of ex.links) g.links.push(typeof p === 'string' ? { from: made[a].id, to: made[b].id, param: p } : { from: made[a].id, to: made[b].id, port: p });
  const src = made[ex.out];
  g.nodes.push({ id: 'out', type: 'out', name: 'out1', x: src.x + 240, y: src.y, params: {} });
  g.links.push({ from: src.id, to: 'out', port: 0 });
  return g;
}
