// Visual layers: moving generative art drawn by a shader, in the spirit of TouchDesigner, kept simple.
// "Room" draws a 360 picture from the viewing direction, so it wraps seamlessly round every screen. It is sized from
// the screens and only the part they show is drawn, so it is as sharp as the screens and costs no more than needed.
// "Box" draws a flat picture for a box on the canvas, at the number of screen pixels the box covers.
// Every style runs through the same chain of effects (kaleidoscope, mirror, warp, spin, trails and so on), and a
// Custom style takes your own shader code: an art(p, uv, t) function, or a Shadertoy shader pasted as it is.
import * as THREE from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { VISUAL_TEMPLATE } from './shared.js';
import { OPS, MAT_CODE, insOf } from './ops.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
export { VISUAL_TEMPLATE };

export const VISUAL_STYLES = ['flow', 'aurora', 'cells', 'contours', 'lattice', 'stars', 'custom'];

const HEAD = /* glsl */`
precision highp float;
uniform float uTime, uScale, uIntensity, uAspect, uLevel;
uniform float uKaleido, uWarp, uAngle, uPixel, uSteps, uHue, uTrail;
uniform int uMirror, uStyle, uRoom;
uniform vec3 uC1, uC2, uC3;
uniform vec2 uRes, uPan;
uniform sampler2D uPrev;
varying vec2 vUv;
const float PI = 3.14159265;
float h31(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
vec3 h33(vec3 p){ return vec3(h31(p), h31(p + 17.17), h31(p + 31.31)); }
float vnoise(vec3 x){
  vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(h31(i), h31(i + vec3(1,0,0)), f.x), mix(h31(i + vec3(0,1,0)), h31(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(h31(i + vec3(0,0,1)), h31(i + vec3(1,0,1)), f.x), mix(h31(i + vec3(0,1,1)), h31(i + vec3(1,1,1)), f.x), f.y), f.z);
}
float fbm(vec3 p){ float a = 0.5, s = 0.0; for(int i = 0; i < 4; i++){ s += a * vnoise(p); p = p * 2.03 + vec3(1.7, 9.2, 3.1); a *= 0.5; } return s / 0.9375; }
vec3 pal(float t){ t = clamp(t, 0.0, 1.0); return t < 0.5 ? mix(uC1, uC2, t * 2.0) : mix(uC2, uC3, t * 2.0 - 1.0); }
mat2 rot(float a){ float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }
vec3 hueShift(vec3 c, float a){
  const vec3 k = vec3(0.57735);
  float ca = cos(a);
  return c * ca + cross(k, c) * sin(a) + k * dot(k, c) * (1.0 - ca);
}
`;

function fragment(style, code) {
  let user = '', call;
  if (style === 'custom' && code && /mainImage\s*\(/.test(code)) {
    user = 'vec3 iResolution; float iTime; vec4 iMouse; float iTimeDelta; int iFrame; vec4 iDate;\n' + code;
    call = '{ vec4 c = vec4(0.0); iResolution = vec3(uRes, 1.0); iTime = t; iMouse = vec4(0.0); iTimeDelta = 0.033; iFrame = int(t * 30.0); iDate = vec4(0.0); mainImage(c, uv * uRes); return c.rgb; }';
  } else if (style === 'custom' && code) {
    user = code;
    call = 'return art(p, uv, t);';
  } else call = null;
  return HEAD + '\n// ---- your code ----\n' + user + '\n// ---- end of your code ----\n' + `
vec3 styleColor(vec3 p, vec2 uv, float y, float t){
${call || BUILTIN}
}
void main(){
  float t = uTime;
  vec2 uv = vUv;
  if(uPixel > 0.0){ vec2 n = vec2(mix(600.0, 20.0, uPixel)) * vec2(uRoom == 1 ? 2.0 : uAspect, 1.0); uv = (floor(uv * n) + 0.5) / n; }
  vec3 P; float y;
  if(uRoom == 1){
    float lon = (uv.x - 0.5) * 2.0 * PI + uAngle, lat = (uv.y - 0.5) * PI;
    if(uKaleido >= 2.0){ float sg = 2.0 * PI / uKaleido; lon = abs(mod(lon + sg * 0.5, sg) - sg * 0.5); }
    if(uMirror == 1 || uMirror == 3) lon = abs(lon);
    if(uMirror == 2 || uMirror == 3) lat = abs(lat);
    P = vec3(cos(lat) * sin(lon), sin(lat), -cos(lat) * cos(lon));
    if(uWarp > 0.0) P = normalize(P + uWarp * 0.6 * (vec3(fbm(P * 2.0 + t * 0.15), fbm(P * 2.0 + 7.3 - t * 0.12), fbm(P * 2.0 + 3.1 + t * 0.1)) - 0.5));
    y = P.y;
  } else {
    vec2 q = (uv - 0.5) * vec2(uAspect, 1.0) - uPan;
    q = rot(uAngle) * q;
    if(uKaleido >= 2.0){ float sg = 2.0 * PI / uKaleido, a = atan(q.y, q.x), r = length(q); a = abs(mod(a + sg * 0.5, sg) - sg * 0.5); q = r * vec2(cos(a), sin(a)); }
    if(uMirror == 1 || uMirror == 3) q.x = abs(q.x);
    if(uMirror == 2 || uMirror == 3) q.y = abs(q.y);
    if(uWarp > 0.0) q += uWarp * 0.35 * (vec2(fbm(vec3(q * 2.0, t * 0.15)), fbm(vec3(q * 2.0 + 5.0, -t * 0.12))) - 0.5);
    uv = q / vec2(uAspect, 1.0) + 0.5;
    P = vec3(q * 2.0, 0.0);
    y = q.y * 2.0;
  }
  float pulse = 1.0 + uLevel;
  vec3 col = styleColor(P * uScale / mix(1.0, pulse, 0.25), uv, y, t);
  col *= (0.25 + uIntensity * 1.25) * pulse;
  if(uHue != 0.0) col = hueShift(col, uHue);
  if(uSteps >= 2.0) col = floor(col * uSteps + 0.5) / uSteps;
  if(uTrail > 0.0){
    vec2 pv = uRoom == 1 ? vUv : (vUv - 0.5) * 0.985 + 0.5;    // in a box the trails drift inwards
    col = max(col, texture2D(uPrev, pv).rgb * uTrail);
  }
  gl_FragColor = vec4(max(col, 0.0), 1.0);
}`;
}
const BUILTIN = `  vec3 col;
  if(uStyle == 0){            // flow: noise folded into itself
    vec3 w = vec3(fbm(p + vec3(0.0, 0.0, t * 0.10)), fbm(p + vec3(5.2, 1.3, -t * 0.12)), 0.0);
    float n = fbm(p + 2.2 * w + vec3(0.0, t * 0.05, 0.0));
    col = pal(smoothstep(0.2, 0.85, n));
    col += uC3 * pow(smoothstep(0.55, 0.95, w.x * n * 1.6), 3.0) * 0.6;
  } else if(uStyle == 1){     // aurora: soft curtains of light above a dark horizon
    float wav = fbm(vec3(p.x * 0.9, p.z * 0.9, t * 0.10));
    float c1 = exp(-pow((y - 0.30 - 0.45 * (wav - 0.5)) * 5.0, 2.0));
    float c2 = exp(-pow((y - 0.55 - 0.35 * (fbm(vec3(p.z, p.x, t * 0.07 + 4.0)) - 0.5)) * 7.0, 2.0));
    float rays = 0.55 + 0.45 * vnoise(vec3(p.x * 7.0, p.z * 7.0, t * 0.35));
    col = mix(uC1 * 0.6, uC1 * 0.15, clamp(y * 0.5 + 0.5, 0.0, 1.0));
    col += (uC2 * c1 + uC3 * c2 * 0.7) * rays * 1.05;
  } else if(uStyle == 2){     // cells: drifting cells with glowing edges
    vec3 g = p * 1.4 + vec3(0.0, 0.0, t * 0.08);
    vec3 i = floor(g), f = fract(g);
    float d1 = 9.0, d2 = 9.0, id = 0.0;
    for(int x = -1; x <= 1; x++) for(int yy = -1; yy <= 1; yy++) for(int z = -1; z <= 1; z++){
      vec3 o = vec3(float(x), float(yy), float(z));
      vec3 r = o + 0.5 + 0.4 * sin(t * 0.5 + 6.2831 * h33(i + o)) - f;
      float d = dot(r, r);
      if(d < d1){ d2 = d1; d1 = d; id = h31(i + o); } else if(d < d2) d2 = d;
    }
    float edge = sqrt(d2) - sqrt(d1);
    col = pal(id * 0.7) * (0.25 + 0.5 * (1.0 - sqrt(d1)));
    col = mix(uC3 * 1.4, col, smoothstep(0.0, 0.07, edge));
  } else if(uStyle == 3){     // contours: height lines over moving noise
    float n = fbm(p * 0.8 + vec3(0.0, 0.0, t * 0.08)) * 10.0;
    float d = abs(fract(n) - 0.5), wdt = fwidth(n);
    float line = 1.0 - smoothstep(wdt * 0.6, wdt * 1.8, 0.5 - d);
    col = mix(uC1, uC2, fract(n * 0.1)) * 0.45 + uC3 * line;
  } else if(uStyle == 4){     // lattice: a turning wireframe grid
    vec3 g = p * 1.2;
    g.xz *= rot(t * 0.12); g.yz *= rot(0.35 + 0.1 * sin(t * 0.07));
    g += vec3(0.0, 0.0, t * 0.15);
    vec3 a = 0.5 - abs(fract(g) - 0.5);
    float e = max(min(a.x, a.y), min(max(a.x, a.y), a.z));   // nearest cube edge
    float face = min(a.x, min(a.y, a.z));
    col = mix(uC1, uC2 * 0.5, clamp(y * 0.5 + 0.5, 0.0, 1.0)) * 0.35;
    float wdt = fwidth(face) * 1.5 + 0.004;
    col += uC3 * (1.0 - smoothstep(0.0, wdt, face)) * 0.9 + uC3 * exp(-face * 22.0) * 0.25;   // where the surface crosses the grid
    col += mix(uC3, vec3(1.0), 0.4) * exp(-e * 40.0) * 0.8;                                       // brighter where lines meet
  } else {                    // stars: points drifting past, with a soft glow behind
    col = mix(uC1 * 0.5, uC2 * 0.35, fbm(p * 0.6 + vec3(0.0, 0.0, t * 0.03)));
    for(int k = 0; k < 3; k++){
      float sc = 4.0 + float(k) * 5.0;
      vec3 g = p * sc + vec3(0.0, 0.0, t * (0.25 + float(k) * 0.2));
      vec3 i = floor(g), c = h33(i);
      float d = length(fract(g) - (0.2 + 0.6 * c));
      float on = step(0.3, h31(i + 3.0));
      float tw = 0.6 + 0.4 * sin(t * 2.0 + c.x * 40.0);
      float sz = 0.06 + 0.06 * c.y;
      col += mix(uC3, vec3(1.0), 0.35) * on * tw * (smoothstep(sz, 0.0, d) * 1.5 + exp(-d * 18.0) * 0.25);
    }
  }
  return col;
`;

function rgb(hx) { const n = parseInt(String(hx || '#000000').replace('#', ''), 16) || 0; return new THREE.Vector3(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255); }
export function visualDefaults() {
  return { style: 'flow', fill: 'room', c1: '#0a1428', c2: '#2a6db0', c3: '#f0a860', speed: 50, scale: 50, intensity: 60 };
}

export function createVisual() {
  const uniforms = {
    uTime: { value: 0 }, uScale: { value: 1 }, uIntensity: { value: 0.6 }, uAspect: { value: 1 }, uLevel: { value: 0 },
    uKaleido: { value: 0 }, uWarp: { value: 0 }, uAngle: { value: 0 }, uPixel: { value: 0 }, uSteps: { value: 0 }, uHue: { value: 0 }, uTrail: { value: 0 },
    uMirror: { value: 0 }, uStyle: { value: 0 }, uRoom: { value: 1 },
    uC1: { value: new THREE.Vector3() }, uC2: { value: new THREE.Vector3() }, uC3: { value: new THREE.Vector3() },
    uRes: { value: new THREE.Vector2(1, 1) }, uPan: { value: new THREE.Vector2() }, uPrev: { value: null },
  };
  const quad = new FullScreenQuad(null);
  const v = { quad, targets: [], cur: 0, sizeKey: '', t: 0, angle: 0, hue: 0, last: 0, mats: new Map(), good: null, error: '' };
  const vert = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
  // one compiled shader per style (and per piece of custom code); a custom shader that does not compile keeps the last good one
  const matFor = (renderer, style, code) => {
    const key = style === 'custom' ? 'custom:' + code : 'builtin';
    if (v.mats.has(key)) return v.mats.get(key);
    const mat = new THREE.ShaderMaterial({ uniforms, vertexShader: vert, fragmentShader: fragment(style, code), depthTest: false, depthWrite: false });
    let err = '';
    const prev = renderer.debug.onShaderError;
    renderer.debug.onShaderError = (gl, program, vs, fs) => {
      const log = (gl.getShaderInfoLog(fs) || '') + (gl.getProgramInfoLog(program) || '');
      const src = (gl.getShaderSource(fs) || '').split('\n');
      const start = src.findIndex((ln) => ln.includes('---- your code ----')) + 2;
      // report lines as they are in the code box
      err = log.split('\n').filter((ln) => /ERROR/.test(ln)).slice(0, 3).map((ln) => ln.replace(/ERROR:\s*\d+:(\d+):/, (m, n) => `Line ${Math.max(1, +n - start + 1)}:`)).join('\n') || 'The code could not be used.';
    };
    try { const probe = new THREE.WebGLRenderTarget(4, 4); renderer.setRenderTarget(probe); quad.material = mat; quad.render(renderer); probe.dispose(); } catch (e) { err = err || String(e.message || e); }
    renderer.debug.onShaderError = prev;
    const out = { mat, err };
    if (v.mats.size > 8) { for (const [k, m] of v.mats) { if (k !== 'builtin') { m.mat.dispose(); v.mats.delete(k); break; } } }
    v.mats.set(key, out);
    return out;
  };
  v.tex = () => (v.graphTex && (v.lastO && v.lastO.graph) ? v.graphTex : v.targets[v.cur] && v.targets[v.cur].texture);
  // draws the next picture when it is due; clip [u0, v0, u1, v1] limits it to the part on show. True when it changed.
  v.update = (renderer, o, w, h, now, fps, clip, level) => {
    v.lastO = o;
    if (now - v.last < 1000 / fps) return false;
    const dt = v.last ? Math.min(0.2, (now - v.last) / 1000) : 0;
    v.last = now;
    const key = w + 'x' + h;
    if (key !== v.sizeKey) {
      for (const t of v.targets) t.dispose();
      v.targets = [0, 1].map(() => { const t = new THREE.WebGLRenderTarget(w, h, { depthBuffer: false, generateMipmaps: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter }); t.texture.wrapS = THREE.RepeatWrapping; return t; });
      v.sizeKey = key;
    }
    const fx = o.fx || {};
    const sp = (o.speed ?? 50) / 50;
    v.t += dt * sp;
    v.angle += dt * ((fx.spin || 0) / 100) * 0.6;
    v.hue += dt * ((fx.hue || 0) / 100) * 0.8;
    const u = uniforms;
    u.uTime.value = v.t; u.uAngle.value = v.angle; u.uHue.value = v.hue;
    u.uScale.value = 0.3 + ((o.scale ?? 50) / 100) * 3.2;
    u.uIntensity.value = (o.intensity ?? 60) / 100;
    u.uAspect.value = w / h; u.uRes.value.set(w, h);
    u.uPan.value.set((o.pan && o.pan[0]) || 0, (o.pan && o.pan[1]) || 0);
    u.uC1.value.copy(rgb(o.c1)); u.uC2.value.copy(rgb(o.c2)); u.uC3.value.copy(rgb(o.c3));
    u.uStyle.value = Math.max(0, VISUAL_STYLES.indexOf(o.style || 'flow'));
    u.uRoom.value = o.fill === 'box' ? 0 : 1;
    u.uKaleido.value = fx.kaleido || 0; u.uMirror.value = fx.mirror || 0; u.uWarp.value = (fx.warp || 0) / 100;
    u.uPixel.value = (fx.pixel || 0) / 100; u.uSteps.value = fx.steps || 0; u.uTrail.value = Math.min(0.97, (fx.trails || 0) / 100);
    u.uLevel.value = (level || 0) * ((fx.react || 0) / 100) * 1.5;
    if (o.graph && o.graph.nodes) {   // a graph of operators from the node editor
      if (!v.graph) v.graph = createGraphRunner();
      v.graphTex = v.graph.run(renderer, o.graph, o, w, h, v.t, clip, (level || 0));
      const errs = Object.values(v.graph.errors);
      v.error = errs.length ? errs[0] : '';
      return true;
    }
    const style = o.style === 'custom' ? 'custom' : 'builtin';
    let m = matFor(renderer, style, o.style === 'custom' ? (o.code || VISUAL_TEMPLATE) : '');
    v.error = m.err;
    if (m.err) m = v.good || matFor(renderer, 'builtin', '');
    else v.good = m;
    quad.material = m.mat;
    const prevT = v.targets[v.cur], nextT = v.targets[1 - v.cur];
    u.uPrev.value = prevT.texture;
    if (clip) { nextT.scissor.set(Math.floor(clip[0] * w), Math.floor(clip[1] * h), Math.ceil((clip[2] - clip[0]) * w) + 2, Math.ceil((clip[3] - clip[1]) * h) + 2); nextT.scissorTest = true; }
    else nextT.scissorTest = false;
    const prev = renderer.getRenderTarget();
    renderer.setRenderTarget(nextT);
    quad.render(renderer);
    renderer.setRenderTarget(prev);
    v.cur = 1 - v.cur;
    return true;
  };
  v.dispose = () => { if (v.graph) v.graph.dispose(); for (const t of v.targets) t.dispose(); for (const m of v.mats.values()) m.mat.dispose(); quad.dispose(); };
  return v;
}

// ---------------------------------------------------------------- graphs of operators (the node editor)
const GHEAD = /* glsl */`
precision highp float;
uniform float uTime, uAspect, uLevel;
uniform int uRoom;
uniform vec2 uRes;
uniform sampler2D uIn0, uIn1, uPrev;
uniform vec3 uC1, uC2, uC3;   // the layer's three colours, so code written for the simple style also works here
varying vec2 vUv;
const float PI = 3.14159265;
float h31(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
vec3 h33(vec3 p){ return vec3(h31(p), h31(p + 17.17), h31(p + 31.31)); }
float vnoise(vec3 x){
  vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(h31(i), h31(i + vec3(1,0,0)), f.x), mix(h31(i + vec3(0,1,0)), h31(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(h31(i + vec3(0,0,1)), h31(i + vec3(1,0,1)), f.x), mix(h31(i + vec3(0,1,1)), h31(i + vec3(1,1,1)), f.x), f.y), f.z);
}
float fbm(vec3 p){ float a = 0.5, s = 0.0; for(int i = 0; i < 4; i++){ s += a * vnoise(p); p = p * 2.03 + vec3(1.7, 9.2, 3.1); a *= 0.5; } return s / 0.9375; }
float fbmN(vec3 p, int n){ float a = 0.5, s = 0.0, tot = 0.0; for(int i = 0; i < 8; i++){ if(i >= n) break; s += a * vnoise(p); tot += a; p = p * 2.03 + vec3(1.7, 9.2, 3.1); a *= 0.5; } return s / tot; }
vec3 pal3(vec3 a, vec3 b, vec3 c, float t){ t = clamp(t, 0.0, 1.0); return t < 0.5 ? mix(a, b, t * 2.0) : mix(b, c, t * 2.0 - 1.0); }
vec3 pal(float t){ return pal3(uC1, uC2, uC3, t); }
mat2 rot(float a){ float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }
vec3 hueShift(vec3 c, float a){ const vec3 k = vec3(0.57735); float ca = cos(a); return c * ca + cross(k, c) * sin(a) + k * dot(k, c) * (1.0 - ca); }
float lum(vec4 c){ return dot(c.rgb, vec3(0.299, 0.587, 0.114)); }
vec4 tex0(vec2 q){ return texture2D(uIn0, uRoom == 1 ? vec2(fract(q.x), clamp(q.y, 0.0, 1.0)) : q); }
vec4 tex1(vec2 q){ return texture2D(uIn1, uRoom == 1 ? vec2(fract(q.x), clamp(q.y, 0.0, 1.0)) : q); }
`;
function opFragment(type, code) {
  const op = OPS[type];
  const decl = (op.params || []).filter((p) => p.type !== 'code').map((p) => `uniform ${p.type === 'col' ? 'vec3' : p.type === 'seg' ? 'int' : 'float'} u_${p.k};`).join('\n');
  let user = '', body;
  if (type === 'code') {
    const src = code || '';
    if (/mainImage\s*\(/.test(src)) {
      user = 'vec3 iResolution; float iTime; vec4 iMouse; float iTimeDelta; int iFrame; vec4 iDate;\n#define iChannel0 uIn0\n#define iChannel1 uIn1\n' + src;
      body = 'vec4 c = vec4(0.0); iResolution = vec3(uRes, 1.0); iTime = t; iMouse = vec4(0.0); iTimeDelta = 0.033; iFrame = int(t * 30.0); iDate = vec4(0.0); mainImage(c, uv * uRes); return vec4(c.rgb, 1.0);';
    } else { user = src; body = 'return vec4(art(P, uv, t), 1.0);'; }
  } else body = op.glsl;
  return GHEAD + decl + '\n// ---- your code ----\n' + user + '\n// ---- end of your code ----\n' + `
vec4 op(vec3 P, vec2 uv, float t){
${body}
}
void main(){
  vec2 uv = vUv; vec3 P;
  if(uRoom == 1){ float lon = (uv.x - 0.5) * 2.0 * PI, lat = (uv.y - 0.5) * PI; P = vec3(cos(lat) * sin(lon), sin(lat), -cos(lat) * cos(lon)); }
  else P = vec3((uv - 0.5) * vec2(uAspect, 1.0) * 2.0, 0.0);
  gl_FragColor = op(P, uv, uTime);
}`;
}
const BLACK = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1); BLACK.needsUpdate = true;
const hexV = (hx) => { const n = parseInt(String(hx || '#000000').replace('#', ''), 16) || 0; return new THREE.Vector3(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255); };
// where the mouse is over the canvas (0..1, y up), for the Mouse In CHOP
let MOUSE = [0.5, 0.5];
export function setVisualMouse(u, v) { MOUSE = [u, v]; }
const RAD = Math.PI / 180;
const linHex = (c, hx) => c.setHex(parseInt(String(hx || '#000000').replace('#', ''), 16) || 0, THREE.LinearSRGBColorSpace);
// smooth 1D and 3D value noise for the CHOPs and SOPs (0..1)
const hash1 = (n) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
const noise1 = (x) => { const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f); return hash1(i) * (1 - u) + hash1(i + 1) * u; };
const hash3 = (x, y, z) => { const v = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return v - Math.floor(v); };
function noise3(x, y, z) {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
  const fx = x - ix, fy = y - iy, fz = z - iz, ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy), uz = fz * fz * (3 - 2 * fz);
  const L = (a, b, t) => a + (b - a) * t;
  const c = (dx, dy, dz) => hash3(ix + dx, iy + dy, iz + dz);
  return L(L(L(c(0, 0, 0), c(1, 0, 0), ux), L(c(0, 1, 0), c(1, 1, 0), ux), uy), L(L(c(0, 0, 1), c(1, 0, 1), ux), L(c(0, 1, 1), c(1, 1, 1), ux), uy), uz);
}
const EQUI = /* glsl */`
precision highp float;
uniform samplerCube uCube; uniform mat3 uRot; varying vec2 vUv;
void main(){
  float lon = (vUv.x - 0.5) * 6.2831853, lat = (vUv.y - 0.5) * 3.14159265;
  vec3 d = uRot * vec3(cos(lat) * sin(lon), sin(lat), -cos(lat) * cos(lon));
  gl_FragColor = vec4(textureCube(uCube, d).rgb, 1.0);
}`;

const MAT_VERT = `varying vec3 vN, vP; varying vec2 vUv;
void main(){ vUv = uv; vec4 wp = modelMatrix * vec4(position, 1.0); vP = wp.xyz; vN = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * viewMatrix * wp; }`;
const MAT_HEAD = `precision highp float;
uniform float uTime; uniform sampler2D uIn0; varying vec3 vN, vP; varying vec2 vUv;
const float PI = 3.14159265;
float lit(vec3 n){ return max(dot(normalize(n), normalize(vec3(0.5, 0.8, 0.6))), 0.0); }
float rim(vec3 n, vec3 p){ return pow(1.0 - max(dot(normalize(n), normalize(cameraPosition - p)), 0.0), 2.0); }
vec4 tex0(vec2 q){ return texture2D(uIn0, q); }
float h31(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float vnoise(vec3 x){ vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(h31(i), h31(i + vec3(1,0,0)), f.x), mix(h31(i + vec3(0,1,0)), h31(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(h31(i + vec3(0,0,1)), h31(i + vec3(1,0,1)), f.x), mix(h31(i + vec3(0,1,1)), h31(i + vec3(1,1,1)), f.x), f.y), f.z); }`;
const MAT_MAIN = `void main(){ vec3 n = normalize(vN); if(!gl_FrontFacing) n = -n; gl_FragColor = vec4(surface(n, vP, vUv, uTime), 1.0); }`;

export function createGraphRunner() {
  const G = { mats: new Map(), rts: new Map(), quad: new FullScreenQuad(null), errors: {}, out: null,
    chops: new Map(), sops: new Map(), mat3: new Map(), meshes: new Map(), cams: new Map(), lights: new Map(), scenes: new Map(),
    lastT: null, histT: 0, cookAllUntil: 0, graph: null, nodes: new Map() };
  const vert = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
  const compMat = new THREE.ShaderMaterial({ uniforms: { uA: { value: BLACK }, uB: { value: BLACK }, uOp: { value: 1 }, uMode: { value: 0 } }, vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: 'uniform sampler2D uA, uB; uniform float uOp; uniform int uMode; varying vec2 vUv; void main(){ vec3 a = texture2D(uA, vUv).rgb, b = texture2D(uB, vUv).rgb; vec3 o = uMode == 1 ? a + b : uMode == 2 ? 1.0 - (1.0 - a) * (1.0 - b) : b; gl_FragColor = vec4(mix(a, o, uOp), 1.0); }', depthTest: false, depthWrite: false });
  const equiMat = new THREE.ShaderMaterial({ uniforms: { uCube: { value: null }, uRot: { value: new THREE.Matrix3() } }, vertexShader: vert, fragmentShader: EQUI, depthTest: false, depthWrite: false });
  const matFor = (renderer, type, code) => {
    const key = type === 'code' ? 'code:' + code : type;
    if (G.mats.has(key)) return G.mats.get(key);
    const op = OPS[type];
    const uniforms = { uTime: { value: 0 }, uAspect: { value: 1 }, uLevel: { value: 0 }, uRoom: { value: 1 }, uRes: { value: new THREE.Vector2(1, 1) }, uIn0: { value: BLACK }, uIn1: { value: BLACK }, uPrev: { value: BLACK }, uC1: { value: new THREE.Vector3() }, uC2: { value: new THREE.Vector3() }, uC3: { value: new THREE.Vector3() } };
    for (const p of op.params || []) if (p.type !== 'code') uniforms['u_' + p.k] = { value: p.type === 'col' ? hexV(p.def) : p.type === 'seg' ? 0 : p.def };
    const mat = new THREE.ShaderMaterial({ uniforms, vertexShader: vert, fragmentShader: opFragment(type, code), depthTest: false, depthWrite: false });
    let err = '';
    const prev = renderer.debug.onShaderError;
    renderer.debug.onShaderError = (gl, program, vs, fs) => {
      const log = (gl.getShaderInfoLog(fs) || '') + (gl.getProgramInfoLog(program) || '');
      const src = (gl.getShaderSource(fs) || '').split('\n');
      const start = src.findIndex((ln) => ln.includes('---- your code ----')) + 2;
      err = log.split('\n').filter((ln) => /ERROR/.test(ln)).slice(0, 3).map((ln) => ln.replace(/ERROR:\s*\d+:(\d+):/, (m, n) => `Line ${Math.max(1, +n - start + 1)}:`)).join('\n') || 'The code could not be used.';
    };
    try { const probe = new THREE.WebGLRenderTarget(4, 4); const keep = renderer.getRenderTarget(); renderer.setRenderTarget(probe); G.quad.material = mat; G.quad.render(renderer); renderer.setRenderTarget(keep); probe.dispose(); } catch (e) { err = err || String(e.message || e); }
    renderer.debug.onShaderError = prev;
    const m = { mat, err };
    G.mats.set(key, m);
    return m;
  };
  const rtFor = (id, w, h, two, depth) => {
    let e = G.rts.get(id);
    if (e && (e.w !== w || e.h !== h || !!e.depth !== !!depth)) { e.a.dispose(); if (e.b) e.b.dispose(); e = null; }
    if (!e) {
      const mk = () => { const t = new THREE.WebGLRenderTarget(w, h, { depthBuffer: !!depth, generateMipmaps: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, type: THREE.HalfFloatType }); t.texture.wrapS = THREE.RepeatWrapping; t.texture.wrapT = THREE.RepeatWrapping; return t; };
      e = { a: mk(), b: two ? mk() : null, w, h, cur: 'a', depth: !!depth };
      G.rts.set(id, e);
    }
    if (two && !e.b) e.b = new THREE.WebGLRenderTarget(w, h, { depthBuffer: false, generateMipmaps: false, type: THREE.HalfFloatType });
    return e;
  };
  const famOf = (n) => (OPS[n.type] ? OPS[n.type].fam : '');
  const outOf = (n) => (OPS[n.type] ? OPS[n.type].out : null);

  // draws the graph; the picture of the Out node is returned
  G.run = (renderer, graph, o, w, h, t, clip, level) => {
    const nodes = new Map((graph.nodes || []).map((n) => [n.id, n])), links = graph.links || [];
    G.graph = graph; G.nodes = nodes;
    const dt = G.lastT === null ? 0 : Math.max(0, Math.min(0.25, t - G.lastT)); G.lastT = t;
    const room = o.fill !== 'box';
    // which node feeds each port, and which CHOP drives each setting
    const feed = new Map(), drive = new Map();
    for (const l of links) {
      const a = nodes.get(l.from); if (!a || !nodes.has(l.to)) continue;
      if (l.param) { if (famOf(a) === 'CHOP') drive.set(l.to + '|' + l.param, a); }
      else feed.set(l.to + '|' + (l.port | 0), a);
    }
    const inputOf = (n, k) => { const a = feed.get(n.id + '|' + k); return a && outOf(a) === insOf(n)[k] ? a : null; };
    // ---- CHOPs
    const val = new Map();
    const P = (n, k) => {
      const d = drive.get(n.id + '|' + k);
      if (d) { const v = chop(d); if (Number.isFinite(v)) return v; }
      const p = OPS[n.type].params.find((x) => x.k === k);
      const v = n.params && n.params[k] !== undefined ? n.params[k] : p ? p.def : 0;
      return p && p.type === 'num' ? +v : v;
    };
    function chop(n) {
      if (val.has(n.id)) return val.get(n.id);
      val.set(n.id, 0);   // a loop reads 0
      let st = G.chops.get(n.id); if (!st || st.type !== n.type) { st = { type: n.type, v: 0, hist: [] }; G.chops.set(n.id, st); }
      const inV = (k) => { const a = inputOf(n, k); return a ? chop(a) : null; };
      let v = 0;
      switch (n.type) {
        case 'constant': v = P(n, 'value'); break;
        case 'lfo': {
          const ph = t * P(n, 'rate') + P(n, 'phase'), f = ph - Math.floor(ph);
          const wv = [Math.sin(ph * 2 * Math.PI), 1 - 4 * Math.abs(((ph + 0.25) % 1 + 1) % 1 - 0.5), f * 2 - 1, f < 0.5 ? 1 : -1, f < 0.1 ? 1 : 0][P(n, 'wave') | 0] || 0;
          v = P(n, 'offset') + P(n, 'amp') * wv; break;
        }
        case 'noisechop': { const x = t * P(n, 'speed') + P(n, 'seed') * 17.31; v = P(n, 'offset') + P(n, 'amp') * ((noise1(x) * 0.7 + noise1(x * 2.1 + 5) * 0.3) * 2 - 1); break; }
        case 'mousein': { const m = MOUSE[(P(n, 'axis') | 0) ? 1 : 0]; v = (P(n, 'range') | 0) ? m * 2 - 1 : m; break; }
        case 'audioin': v = (level || 0) * P(n, 'gain'); break;
        case 'timer': { const L = Math.max(0.1, P(n, 'length')); v = ((t * P(n, 'rate')) % L) / L; break; }
        case 'math': {
          const a = inV(0), b = inV(1), c = P(n, 'comb') | 0;
          if (a === null && b === null) v = 0;
          else if (a === null || b === null) v = a === null ? b : a;
          else v = [a + b, a - b, a * b, Math.max(a, b), Math.min(a, b)][c];
          const f0 = P(n, 'from0'), f1 = P(n, 'from1');
          if (f1 !== f0) v = (v - f0) / (f1 - f0) * (P(n, 'to1') - P(n, 'to0')) + P(n, 'to0');
          break;
        }
        case 'lag': { const x = inV(0) ?? 0, T = x > st.v ? P(n, 'up') : P(n, 'down'); st.v = T <= 0 ? x : st.v + (x - st.v) * (1 - Math.exp(-dt / T)); v = st.v; break; }
        case 'speed': { st.v += (inV(0) ?? 0) * dt; const L = P(n, 'limit'); if (L > 0) st.v = ((st.v % L) + L) % L; v = st.v; break; }
      }
      if (!Number.isFinite(v)) v = 0;
      st.last = v;
      val.set(n.id, v);
      return v;
    }
    for (const n of nodes.values()) if (famOf(n) === 'CHOP') chop(n);
    G.histT += dt;
    if (G.histT >= 1 / 30) { G.histT = 0; for (const n of nodes.values()) { const st = G.chops.get(n.id); if (st) { st.hist.push(st.last); if (st.hist.length > 120) st.hist.shift(); } } }

    // ---- SOPs: shapes, rebuilt only when their settings change
    const sopMemo = new Map();
    function sop(n) {
      if (sopMemo.has(n.id)) return sopMemo.get(n.id);
      sopMemo.set(n.id, null);
      const op = OPS[n.type];
      const ins = op.ins.map((_, k) => { const a = inputOf(n, k); return a ? sop(a) : null; });
      const vals = op.params.map((p) => P(n, p.k));
      const key = JSON.stringify([n.type, vals, ins.map((x) => x && x.key), n.type === 'noisesop' && P(n, 'speed') ? Math.round(t * 30) : 0]);
      let e = G.sops.get(n.id);
      if (!e || e.key !== key) {
        let geo = null;
        try { geo = buildSop(n.type, (k) => vals[op.params.findIndex((p) => p.k === k)], ins.map((x) => x && x.geo), t); } catch (err) { G.errors[n.id] = String(err.message || err); }
        if (e && e.geo) e.geo.dispose();
        e = geo ? { key, geo } : { key, geo: null };
        G.sops.set(n.id, e);
      }
      const r = e.geo ? e : null;
      sopMemo.set(n.id, r);
      return r;
    }
    // ---- MATs
    const matMemo = new Map();
    function mat(n) {
      if (matMemo.has(n.id)) return matMemo.get(n.id);
      matMemo.set(n.id, null);
      if (n.type === 'glslmat') { const cm = customMat(n); matMemo.set(n.id, cm); return cm; }
      let m = G.mat3.get(n.id);
      const want = n.type === 'phong' ? 'MeshPhongMaterial' : 'MeshBasicMaterial';
      if (!m || m.type !== want) { if (m) m.dispose(); m = new THREE[want]({ side: THREE.DoubleSide }); G.mat3.set(n.id, m); }
      linHex(m.color, P(n, 'col'));
      m.wireframe = (P(n, 'wire') | 0) === 1;
      if (n.type === 'phong') { linHex(m.specular, P(n, 'spec')); linHex(m.emissive, P(n, 'emit')); m.shininess = P(n, 'shine'); }
      else { m.opacity = P(n, 'alpha'); m.transparent = m.opacity < 1; }
      const src = inputOf(n, 0), map = src ? top(src) : null;
      if ((m.map || null) !== map) { m.map = map; m.needsUpdate = true; }
      matMemo.set(n.id, m);
      return m;
    }
    // a surface the user writes in GLSL. It is compiled once per change of code, and a broken one shows as dark red.
    function customMat(n) {
      const code = (n.params && n.params.code) || MAT_CODE;
      let e = G.mat3.get(n.id);
      if (!e || e.code !== code) {
        if (e && e.dispose) e.dispose();
        const m = new THREE.ShaderMaterial({ uniforms: { uTime: { value: 0 }, uIn0: { value: BLACK } }, vertexShader: MAT_VERT, fragmentShader: MAT_HEAD + '\n// ---- your code ----\n' + code + '\n// ---- end of your code ----\n' + MAT_MAIN, side: THREE.DoubleSide });
        m.code = code; m.err = '';
        const prev = renderer.debug.onShaderError;
        renderer.debug.onShaderError = (gl, program, vs, fs) => {
          const log = (gl.getShaderInfoLog(fs) || '') + (gl.getProgramInfoLog(program) || '');
          const src = (gl.getShaderSource(fs) || '').split('\n'), start = src.findIndex((ln) => ln.includes('---- your code ----')) + 2;
          m.err = log.split('\n').filter((ln) => /ERROR/.test(ln)).slice(0, 3).map((ln) => ln.replace(/ERROR:\s*\d+:(\d+):/, (x, k) => `Line ${Math.max(1, +k - start + 1)}:`)).join('\n') || 'The code could not be used.';
        };
        try { const probe = new THREE.WebGLRenderTarget(4, 4), sc = new THREE.Scene(), cam = new THREE.PerspectiveCamera(); sc.add(new THREE.Mesh(pv.ball, m)); const k = renderer.getRenderTarget(); renderer.setRenderTarget(probe); renderer.render(sc, cam); renderer.setRenderTarget(k); probe.dispose(); } catch (err) { m.err = m.err || String(err.message || err); }
        renderer.debug.onShaderError = prev;
        G.mat3.set(n.id, m); e = m;
      }
      if (e.err) { G.errors[n.id] = e.err; return G.badMat || (G.badMat = new THREE.MeshBasicMaterial({ color: 0x400404 })); }
      e.uniforms.uTime.value = t;
      const src = inputOf(n, 0); e.uniforms.uIn0.value = (src && top(src)) || BLACK;
      e.wireframe = (P(n, 'wire') | 0) === 1;
      return e;
    }
    // ---- COMPs
    const defMat = G.defMat || (G.defMat = new THREE.MeshPhongMaterial({ color: 0xbfbfbf, side: THREE.DoubleSide }));
    function geoComp(n) {
      const s = inputOf(n, 0), shape = s ? sop(s) : null;
      if (!shape) return null;
      const mn = inputOf(n, 1), m = mn ? mat(mn) : defMat;
      let mesh = G.meshes.get(n.id); if (!mesh) { mesh = new THREE.Mesh(); G.meshes.set(n.id, mesh); }
      mesh.geometry = shape.geo; mesh.material = m || defMat;
      const pos = new THREE.Vector3(P(n, 'tx'), P(n, 'ty'), P(n, 'tz'));
      if ((P(n, 'face') | 0) === 1) {
        // turn so the shape's up (its Y axis) points the way it is moving, smoothly, rolling with Spin Y
        const prev = mesh.userData.prev, vel = prev ? pos.clone().sub(prev) : null;
        if (vel && vel.lengthSq() > 1e-10) { const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), vel.normalize()); mesh.userData.face = (mesh.userData.face || q.clone()).slerp(q, 0.15); }
        mesh.userData.prev = pos.clone();
        const roll = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), (P(n, 'ry') + P(n, 'spiny') * t) * RAD);
        mesh.quaternion.copy(mesh.userData.face || new THREE.Quaternion()).multiply(roll);
      } else mesh.rotation.set((P(n, 'rx') + P(n, 'spinx') * t) * RAD, (P(n, 'ry') + P(n, 'spiny') * t) * RAD, P(n, 'rz') * RAD);
      mesh.position.copy(pos);
      mesh.scale.setScalar(P(n, 's'));
      return mesh;
    }
    function camComp(n) {
      let c = G.cams.get(n.id); if (!c) { c = new THREE.PerspectiveCamera(50, 1, 0.05, 2000); G.cams.set(n.id, c); }
      const a = P(n, 'orbit') * t * RAD, x = P(n, 'tx'), z = P(n, 'tz');
      c.position.set(x * Math.cos(a) + z * Math.sin(a), P(n, 'ty'), -x * Math.sin(a) + z * Math.cos(a));
      c.fov = P(n, 'fov'); if (c.position.lengthSq() > 1e-6) c.lookAt(0, 0, 0); else c.rotation.set(0, 0, 0); c.updateMatrixWorld();   // a camera in the middle looks ahead
      return c;
    }
    function lightComp(n) {
      const kind = (P(n, 'kind') | 0) ? 'DirectionalLight' : 'PointLight';
      let L = G.lights.get(n.id); if (!L || L.type !== kind) { L = new THREE[kind](0xffffff, 1); if (L.isPointLight) L.decay = 0; G.lights.set(n.id, L); }
      linHex(L.color, P(n, 'col')); L.intensity = P(n, 'dimmer') * Math.PI;
      L.position.set(P(n, 'tx'), P(n, 'ty'), P(n, 'tz'));
      return L;
    }
    // ---- TOPs
    const topMemo = new Map();
    const keep = renderer.getRenderTarget();
    function render3d(n) {
      let S = G.scenes.get(n.id);
      if (!S) { S = { scene: new THREE.Scene(), amb: new THREE.AmbientLight(0xffffff, 0.15), head: new THREE.DirectionalLight(0xffffff, Math.PI), cam: new THREE.PerspectiveCamera(50, 1, 0.05, 2000), cube: null, cubeCam: null }; S.cam.position.set(0, 0, 5); S.cam.lookAt(0, 0, 0); G.scenes.set(n.id, S); }
      const sc = S.scene;
      sc.clear();
      sc.background = linHex(new THREE.Color(), P(n, 'bg'));
      S.amb.intensity = P(n, 'ambient') * Math.PI; sc.add(S.amb);
      for (let k = 0; k < 3; k++) { const g = inputOf(n, k), m = g && geoComp(g); if (m) sc.add(m); }
      const cn = inputOf(n, 3), cam = cn ? camComp(cn) : S.cam;
      let lit = false;
      for (let k = 4; k < 6; k++) { const ln = inputOf(n, k); if (ln) { sc.add(lightComp(ln)); lit = true; } }
      if (!lit) { S.head.position.copy(cam.position).add(new THREE.Vector3(1, 2, 0)); sc.add(S.head); }
      const view = P(n, 'view') | 0, pano = view === 2 || (view === 0 && room);
      const e = rtFor(n.id, w, h, false, !pano);
      e.a.scissorTest = false; e.cur = 'a';
      if (pano) {
        const size = Math.max(128, Math.min(1024, 2 ** Math.round(Math.log2(h * 0.6))));
        if (!S.cube || S.cube.width !== size) { if (S.cube) S.cube.dispose(); S.cube = new THREE.WebGLCubeRenderTarget(size, { type: THREE.HalfFloatType }); S.cubeCam = new THREE.CubeCamera(0.05, 2000, S.cube); }
        S.cubeCam.position.copy(cam.position);
        S.cubeCam.update(renderer, sc);
        equiMat.uniforms.uCube.value = S.cube.texture;
        equiMat.uniforms.uRot.value.setFromMatrix4(cam.matrixWorld);
        G.quad.material = equiMat; renderer.setRenderTarget(e.a); G.quad.render(renderer);
      } else {
        cam.aspect = w / h; cam.updateProjectionMatrix();
        renderer.setRenderTarget(e.a); renderer.render(sc, cam);
      }
      return e.a.texture;
    }
    function top(n) {
      if (topMemo.has(n.id)) return topMemo.get(n.id);
      topMemo.set(n.id, null);
      const op = OPS[n.type];
      let tex;
      if (n.type === 'render') tex = render3d(n);
      else {
        let m = matFor(renderer, n.type, n.type === 'code' ? (n.params && n.params.code) || '' : '');
        if (m.err) { G.errors[n.id] = m.err; m = matFor(renderer, 'solid', ''); m.mat.uniforms.u_c1.value.set(0.25, 0.02, 0.02); }
        const nIns = insOf(n).length;
        const ins = [0, 1].map((k) => { const a = k < nIns ? inputOf(n, k) : null; return a ? top(a) : null; });
        const extra = n.type === 'mix' ? Array.from({ length: Math.max(0, nIns - 2) }, (_, k) => { const a = inputOf(n, k + 2); return a ? top(a) : null; }) : [];
        const u = m.mat.uniforms;
        u.uTime.value = t; u.uAspect.value = w / h; u.uLevel.value = level || 0; u.uRoom.value = room ? 1 : 0; u.uRes.value.set(w, h);
        if (u.uC1) { u.uC1.value.copy(hexV(o.c1 || '#0a1428')); u.uC2.value.copy(hexV(o.c2 || '#2a6db0')); u.uC3.value.copy(hexV(o.c3 || '#f0a860')); }
        if (!m.err) for (const p of op.params || []) {
          if (p.type === 'code') continue;
          const v = P(n, p.k);
          if (p.type === 'col') u['u_' + p.k].value.copy(hexV(v)); else u['u_' + p.k].value = p.type === 'seg' ? (v | 0) : +v;
        }
        if (n.type === 'out' && u.u_gain) u.u_gain.value = 0.25 + ((o.intensity ?? 60) / 100) * 1.25;
        u.uIn0.value = ins[0] || BLACK; u.uIn1.value = ins[1] || BLACK;
        const e = rtFor(n.id, w, h, n.type === 'feedback');
        let target;
        if (n.type === 'feedback') { const prevT = e[e.cur]; const nx = e.cur === 'a' ? 'b' : 'a'; u.uPrev.value = prevT.texture; target = e[nx]; e.cur = nx; }
        else { u.uPrev.value = BLACK; target = e.a; e.cur = 'a'; }
        if (clip) { target.scissor.set(Math.floor(clip[0] * w), Math.floor(clip[1] * h), Math.ceil((clip[2] - clip[0]) * w) + 2, Math.ceil((clip[3] - clip[1]) * h) + 2); target.scissorTest = true; } else target.scissorTest = false;
        G.quad.material = m.mat;
        renderer.setRenderTarget(target);
        G.quad.render(renderer);
        tex = target.texture;
        // a Mix with more than two inputs: each further picture is mixed onto the result so far
        if (extra.some(Boolean)) {
          const f = rtFor(n.id + '#fold', w, h, true);
          for (const t2 of extra) {
            if (!t2) continue;
            const nx = f.cur === 'a' ? 'b' : 'a';
            u.uIn0.value = tex; u.uIn1.value = t2;
            f[nx].scissorTest = target.scissorTest; f[nx].scissor.copy(target.scissor);
            renderer.setRenderTarget(f[nx]); G.quad.render(renderer);
            f.cur = nx; tex = f[nx].texture;
          }
          topMemo.set(n.id, tex);
        }
      }
      topMemo.set(n.id, tex);
      return tex;
    }
    G.errors = {};
    // every Out that is switched on, laid on top of each other in order (left to right, then top to bottom)
    const outs = [...nodes.values()].filter((n) => n.type === 'out').sort((a, b) => a.x - b.x || a.y - b.y);
    const live = outs.filter((n) => (P(n, 'show') | 0) === 0);
    for (const n of live) top(n);
    let outTex = null;
    if (live.length === 1 && P(live[0], 'opacity') >= 1 && (P(live[0], 'blend') | 0) === 0) outTex = topMemo.get(live[0].id);
    else if (live.length) {
      const c = rtFor('__comp', w, h, true);
      let acc = BLACK;
      for (const n of live) {
        const nx = c.cur === 'a' ? 'b' : 'a';
        compMat.uniforms.uA.value = acc; compMat.uniforms.uB.value = topMemo.get(n.id) || BLACK;
        compMat.uniforms.uOp.value = P(n, 'opacity'); compMat.uniforms.uMode.value = P(n, 'blend') | 0;
        c[nx].scissorTest = false; G.quad.material = compMat; renderer.setRenderTarget(c[nx]); G.quad.render(renderer);
        c.cur = nx; acc = c[nx].texture;
      }
      outTex = acc;
    }
    // while the node editor is watching, everything cooks so every node has a picture
    if (performance.now() < G.cookAllUntil) for (const n of nodes.values()) {
      const f = famOf(n);
      if (f === 'TOP') top(n); else if (f === 'SOP') sop(n); else if (f === 'MAT') mat(n); else if (n.type === 'geo') geoComp(n);
    }
    renderer.setRenderTarget(keep);
    // forget what belongs to nodes that are gone
    for (const [id, e] of [...G.rts]) if (!nodes.has(id.split('#')[0]) && id !== '__comp') { e.a.dispose(); if (e.b) e.b.dispose(); G.rts.delete(id); }
    for (const [id, e] of [...G.sops]) if (!nodes.has(id)) { if (e.geo) e.geo.dispose(); G.sops.delete(id); }
    for (const [id, m] of [...G.mat3]) if (!nodes.has(id)) { m.dispose(); G.mat3.delete(id); }
    for (const [id, S] of [...G.scenes]) if (!nodes.has(id)) { if (S.cube) S.cube.dispose(); G.scenes.delete(id); }
    for (const M of [G.chops, G.meshes, G.cams, G.lights]) for (const id of [...M.keys()]) if (!nodes.has(id)) M.delete(id);
    G.out = outTex; G.topTex = topMemo;
    return G.out;
  };

  // small pictures of every node for the editor, and the recent values of every CHOP
  let thumbRT = null;
  const copyMat = new THREE.ShaderMaterial({ uniforms: { uT: { value: null } }, vertexShader: vert, fragmentShader: 'uniform sampler2D uT; varying vec2 vUv; void main(){ gl_FragColor = vec4(texture2D(uT, vUv).rgb, 1.0); }', depthTest: false, depthWrite: false });
  const pv = { scene: new THREE.Scene(), cam: new THREE.PerspectiveCamera(35, 2, 0.01, 1000), mesh: new THREE.Mesh(), ball: new THREE.SphereGeometry(1, 32, 20),
    wire: new THREE.MeshBasicMaterial({ color: 0xd0d0d0, wireframe: true }), key: new THREE.DirectionalLight(0xffffff, 2.6), amb: new THREE.AmbientLight(0xffffff, 0.6) };
  pv.scene.background = new THREE.Color(0x101010); pv.scene.add(pv.mesh, pv.key, pv.amb);
  let bigRT = null;
  // every picture is drawn into one atlas and read back in a single readPixels, which keeps big thumbnails cheap.
  // only: the ids the editor can see (others are skipped)
  G.thumbs = (renderer, tw, th, bw, bh, only) => {
    G.cookAllUntil = performance.now() + 1500;
    const want = (id) => G.nodes.has(id) && (!only || only.includes(id));
    const chops = {}, list = [];
    for (const [id] of G.rts) if (want(id)) list.push({ id, kind: 'top' });
    for (const n of G.nodes.values()) {
      if (!want(n.id)) continue;
      const f = OPS[n.type] ? OPS[n.type].fam : '';
      if (f === 'CHOP') { const st = G.chops.get(n.id); if (st) chops[n.id] = { v: st.last || 0, hist: st.hist.slice() }; continue; }
      let geo = null, m = null;
      if (f === 'SOP') { const e = G.sops.get(n.id); geo = e && e.geo; m = pv.wire; }
      else if (f === 'MAT') { geo = pv.ball; m = G.mat3.get(n.id); }
      else if (n.type === 'geo') { const me = G.meshes.get(n.id); if (me && me.geometry) { geo = me.geometry; m = me.material; } }
      if (geo && m && !m.err) list.push({ id: n.id, kind: '3d', geo, m });
    }
    const out = {}, keep = renderer.getRenderTarget();
    if (list.length) {
      const cols = Math.max(1, Math.min(list.length, Math.floor(4096 / tw))), rows = Math.ceil(list.length / cols);
      const W = cols * tw, H = rows * th;
      if (!thumbRT || thumbRT.width !== W || thumbRT.height !== H) { if (thumbRT) thumbRT.dispose(); thumbRT = new THREE.WebGLRenderTarget(W, H, { depthBuffer: true }); }
      renderer.setRenderTarget(thumbRT); renderer.setClearColor(0x000000, 1); renderer.clear();
      const spin = performance.now() / 1000 * 0.5;
      list.forEach((it, i) => {
        const x = (i % cols) * tw, y = Math.floor(i / cols) * th;
        thumbRT.viewport.set(x, y, tw, th); thumbRT.scissor.set(x, y, tw, th); thumbRT.scissorTest = true;
        renderer.setRenderTarget(thumbRT);
        if (it.kind === 'top') { const e = G.rts.get(it.id); copyMat.uniforms.uT.value = (G.topTex && G.topTex.get(it.id)) || e[e.cur].texture; G.quad.material = copyMat; G.quad.render(renderer); return; }
        const geo = it.geo; if (!geo.boundingSphere) geo.computeBoundingSphere();
        const bs = geo.boundingSphere, r = Math.max(0.01, bs.radius);
        pv.mesh.geometry = geo; pv.mesh.material = it.m;
        pv.mesh.position.copy(bs.center).multiplyScalar(-1); pv.mesh.rotation.set(0, 0, 0);
        const d = r / Math.sin(17.5 * RAD) * 1.05;
        pv.cam.aspect = tw / th; pv.cam.position.set(Math.sin(spin) * d * 0.85, d * 0.35, Math.cos(spin) * d * 0.85); pv.cam.lookAt(0, 0, 0); pv.cam.updateProjectionMatrix();
        pv.key.position.copy(pv.cam.position).add(new THREE.Vector3(r, r * 2, 0));
        renderer.render(pv.scene, pv.cam);
      });
      thumbRT.scissorTest = false; thumbRT.viewport.set(0, 0, W, H);
      const all = new Uint8Array(W * H * 4);
      renderer.readRenderTargetPixels(thumbRT, 0, 0, W, H, all);
      list.forEach((it, i) => {
        const x = (i % cols) * tw, y = Math.floor(i / cols) * th, data = new Uint8Array(tw * th * 4);
        for (let r = 0; r < th; r++) data.set(all.subarray(((y + r) * W + x) * 4, ((y + r) * W + x + tw) * 4), r * tw * 4);
        out[it.id] = { w: tw, h: th, data };
      });
    }
    pv.mesh.geometry = pv.ball; pv.mesh.material = pv.wire;
    // a bigger picture of what Out shows, for the viewer in the editor
    let big = null;
    if (bw && bh && G.out) {
      if (!bigRT || bigRT.width !== bw || bigRT.height !== bh) { if (bigRT) bigRT.dispose(); bigRT = new THREE.WebGLRenderTarget(bw, bh, { depthBuffer: false }); }
      copyMat.uniforms.uT.value = G.out; G.quad.material = copyMat; renderer.setRenderTarget(bigRT); G.quad.render(renderer);
      const data = new Uint8Array(bw * bh * 4); renderer.readRenderTargetPixels(bigRT, 0, 0, bw, bh, data); big = { w: bw, h: bh, data };
    }
    renderer.setRenderTarget(keep);
    return { thumbs: out, chops, big };
  };
  G.dispose = () => {
    for (const e of G.rts.values()) { e.a.dispose(); if (e.b) e.b.dispose(); }
    for (const m of G.mats.values()) m.mat.dispose();
    for (const e of G.sops.values()) if (e.geo) e.geo.dispose();
    for (const m of G.mat3.values()) m.dispose();
    for (const S of G.scenes.values()) if (S.cube) S.cube.dispose();
    G.quad.dispose(); copyMat.dispose(); equiMat.dispose(); compMat.dispose(); pv.ball.dispose(); pv.wire.dispose(); if (G.defMat) G.defMat.dispose(); if (thumbRT) thumbRT.dispose(); if (bigRT) bigRT.dispose();
  };
  return G;
}

// builds a SOP's shape. v(key) reads a setting, ins are the wired shapes
function buildSop(type, v, ins, t) {
  const A = ins[0];
  switch (type) {
    case 'sphere': return new THREE.SphereGeometry(v('r'), v('cols') | 0, v('rows') | 0);
    case 'box': { const d = Math.max(1, v('div') | 0); return new THREE.BoxGeometry(v('sx'), v('sy'), v('sz'), d, d, d); }
    case 'torus': return new THREE.TorusGeometry(v('r'), v('thick'), v('rows') | 0, v('cols') | 0);
    case 'grid': return new THREE.PlaneGeometry(v('sx'), v('sy'), v('cols') | 0, v('rows') | 0);
    case 'tube': return new THREE.CylinderGeometry(v('r'), v('r'), v('h'), v('cols') | 0, v('rows') | 0, true);
    case 'circle': return new THREE.CircleGeometry(v('r'), v('div') | 0);
    case 'cone': return new THREE.ConeGeometry(v('r'), v('h'), v('cols') | 0, v('rows') | 0);
    case 'xformsop': {
      if (!A) return null;
      const g = A.clone();
      g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(v('tx'), v('ty'), v('tz')), new THREE.Quaternion().setFromEuler(new THREE.Euler(v('rx') * RAD, v('ry') * RAD, v('rz') * RAD)), new THREE.Vector3().setScalar(v('s'))));
      return g;
    }
    case 'noisesop': {
      if (!A) return null;
      const g = A.clone(); if (!g.attributes.normal) g.computeVertexNormals();
      const pos = g.attributes.position, nor = g.attributes.normal, f = v('freq'), a = v('amp') * 2, z = t * v('speed');
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i), y = pos.getY(i), w = pos.getZ(i);
        const d = (noise3(x * f + z, y * f, w * f - z * 0.7) - 0.5) * a;
        pos.setXYZ(i, x + nor.getX(i) * d, y + nor.getY(i) * d, w + nor.getZ(i) * d);
      }
      g.computeVertexNormals(); return g;
    }
    case 'twist': {
      if (!A) return null;
      const g = A.clone(); g.computeBoundingBox();
      const ax = v('axis') | 0, bb = g.boundingBox, lo = bb.min.getComponent(ax), span = Math.max(1e-6, bb.max.getComponent(ax) - lo), ang = v('angle') * RAD;
      const pos = g.attributes.position, p = new THREE.Vector3(), axis = new THREE.Vector3().setComponent(ax, 1);
      for (let i = 0; i < pos.count; i++) { p.fromBufferAttribute(pos, i); p.applyAxisAngle(axis, ((p.getComponent(ax) - lo) / span - 0.5) * ang); pos.setXYZ(i, p.x, p.y, p.z); }
      g.computeVertexNormals(); return g;
    }
    case 'copy': {
      if (!A) return null;
      const n = Math.max(1, Math.min(100, v('n') | 0)), parts = [];
      for (let i = 0; i < n; i++) {
        const g = A.clone();
        g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(v('tx') * i, v('ty') * i, v('tz') * i), new THREE.Quaternion().setFromEuler(new THREE.Euler(v('rx') * i * RAD, v('ry') * i * RAD, v('rz') * i * RAD)), new THREE.Vector3().setScalar(Math.pow(v('s'), i))));
        parts.push(g);
      }
      const merged = mergeGeometries(parts); parts.forEach((g) => g.dispose());
      return merged;
    }
    case 'merge': {
      const [a, b] = ins;
      if (!a && !b) return null;
      if (!a || !b) return (a || b).clone();
      const x = a.index ? a.toNonIndexed() : a.clone(), y = b.index ? b.toNonIndexed() : b.clone();
      for (const g of [x, y]) for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
      const merged = mergeGeometries([x, y]) || x.clone(); x.dispose(); y.dispose();
      return merged;
    }
  }
  return null;
}
