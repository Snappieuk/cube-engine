// Visual layers: moving generative art drawn by a shader, in the spirit of TouchDesigner, kept simple.
// "Room" draws a 360 picture from the viewing direction, so it wraps seamlessly round every screen. It is sized from
// the screens and only the part they show is drawn, so it is as sharp as the screens and costs no more than needed.
// "Box" draws a flat picture for a box on the canvas, at the number of screen pixels the box covers.
// Every style runs through the same chain of effects (kaleidoscope, mirror, warp, spin, trails and so on), and a
// Custom style takes your own shader code: an art(p, uv, t) function, or a Shadertoy shader pasted as it is.
import * as THREE from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { VISUAL_TEMPLATE } from './shared.js';
import { OPS } from './ops.js';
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
export function createGraphRunner() {
  const G = { mats: new Map(), rts: new Map(), quad: new FullScreenQuad(null), errors: {}, out: null, size: '' };
  const vert = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
  const matFor = (renderer, type, code) => {
    const key = type === 'code' ? 'code:' + code : type;
    if (G.mats.has(key)) return G.mats.get(key);
    const op = OPS[type];
    const uniforms = { uTime: { value: 0 }, uAspect: { value: 1 }, uLevel: { value: 0 }, uRoom: { value: 1 }, uRes: { value: new THREE.Vector2(1, 1) }, uIn0: { value: BLACK }, uIn1: { value: BLACK }, uPrev: { value: BLACK } };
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
  const rtFor = (id, w, h, two) => {
    let e = G.rts.get(id);
    if (!e || e.w !== w || e.h !== h) {
      if (e) { e.a.dispose(); if (e.b) e.b.dispose(); }
      const mk = () => { const t = new THREE.WebGLRenderTarget(w, h, { depthBuffer: false, generateMipmaps: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, type: THREE.HalfFloatType }); t.texture.wrapS = THREE.RepeatWrapping; t.texture.wrapT = THREE.RepeatWrapping; return t; };
      e = { a: mk(), b: two ? mk() : null, w, h, cur: 'a' };
      G.rts.set(id, e);
    }
    if (two && !e.b) e.b = new THREE.WebGLRenderTarget(w, h, { depthBuffer: false, generateMipmaps: false, type: THREE.HalfFloatType });
    return e;
  };
  // draws the graph; the picture of the Out node is returned
  G.run = (renderer, graph, o, w, h, t, clip, level) => {
    const nodes = new Map((graph.nodes || []).map((n) => [n.id, n]));
    const inputOf = (id, port) => { const l = (graph.links || []).find((x) => x.to === id && (x.port | 0) === port); return l && nodes.get(l.from); };
    const out = [...nodes.values()].find((n) => n.type === 'out');
    if (!out) return null;
    const order = [], seen = new Set();
    const visit = (n, depth) => { if (!n || seen.has(n.id) || depth > 64 || !OPS[n.type]) return; seen.add(n.id); for (let k = 0; k < (OPS[n.type].inputs || 0); k++) visit(inputOf(n.id, k), depth + 1); order.push(n); };
    visit(out, 0);
    const keep = renderer.getRenderTarget();
    G.errors = {};
    for (const n of order) {
      const op = OPS[n.type];
      let m = matFor(renderer, n.type, n.type === 'code' ? (n.params && n.params.code) || '' : '');
      if (m.err) { G.errors[n.id] = m.err; m = matFor(renderer, 'solid', ''); m.mat.uniforms.u_c1.value.set(0.25, 0.02, 0.02); }
      const u = m.mat.uniforms;
      u.uTime.value = t; u.uAspect.value = w / h; u.uLevel.value = level || 0; u.uRoom.value = o.fill === 'box' ? 0 : 1; u.uRes.value.set(w, h);
      if (!m.err) for (const p of op.params || []) {
        if (p.type === 'code') continue;
        const v = n.params && n.params[p.k] !== undefined ? n.params[p.k] : p.def;
        if (p.type === 'col') u['u_' + p.k].value.copy(hexV(v)); else u['u_' + p.k].value = p.type === 'seg' ? (v | 0) : +v;
      }
      if (n.type === 'out' && u.u_gain) u.u_gain.value = 0.25 + ((o.intensity ?? 60) / 100) * 1.25;
      for (let k = 0; k < 2; k++) { const src = inputOf(n.id, k); const e = src && G.rts.get(src.id); u['uIn' + k].value = e ? e[e.cur].texture : BLACK; }
      const e = rtFor(n.id, w, h, n.type === 'feedback');
      let target;
      if (n.type === 'feedback') { const prevT = e[e.cur]; const nx = e.cur === 'a' ? 'b' : 'a'; u.uPrev.value = prevT.texture; target = e[nx]; e.cur = nx; }
      else { u.uPrev.value = BLACK; target = e.a; e.cur = 'a'; }
      if (clip) { target.scissor.set(Math.floor(clip[0] * w), Math.floor(clip[1] * h), Math.ceil((clip[2] - clip[0]) * w) + 2, Math.ceil((clip[3] - clip[1]) * h) + 2); target.scissorTest = true; } else target.scissorTest = false;
      G.quad.material = m.mat;
      renderer.setRenderTarget(target);
      G.quad.render(renderer);
    }
    renderer.setRenderTarget(keep);
    // forget the pictures of nodes that are gone
    for (const id of [...G.rts.keys()]) if (!nodes.has(id)) { const e = G.rts.get(id); e.a.dispose(); if (e.b) e.b.dispose(); G.rts.delete(id); }
    const oe = G.rts.get(out.id);
    G.out = oe ? oe[oe.cur].texture : null;
    return G.out;
  };
  // small pictures of every node, for the editor: { id: { w, h, data } }
  let thumbRT = null; const copyMat = new THREE.ShaderMaterial({ uniforms: { uT: { value: null } }, vertexShader: vert, fragmentShader: 'uniform sampler2D uT; varying vec2 vUv; void main(){ gl_FragColor = vec4(texture2D(uT, vUv).rgb, 1.0); }', depthTest: false, depthWrite: false });
  G.thumbs = (renderer, tw, th) => {
    if (!thumbRT || thumbRT.width !== tw || thumbRT.height !== th) { if (thumbRT) thumbRT.dispose(); thumbRT = new THREE.WebGLRenderTarget(tw, th, { depthBuffer: false }); }
    const out = {}, keep = renderer.getRenderTarget();
    for (const [id, e] of G.rts) {
      copyMat.uniforms.uT.value = e[e.cur].texture; G.quad.material = copyMat;
      renderer.setRenderTarget(thumbRT); G.quad.render(renderer);
      const data = new Uint8Array(tw * th * 4); renderer.readRenderTargetPixels(thumbRT, 0, 0, tw, th, data);
      out[id] = { w: tw, h: th, data };
    }
    renderer.setRenderTarget(keep);
    return out;
  };
  G.dispose = () => { for (const e of G.rts.values()) { e.a.dispose(); if (e.b) e.b.dispose(); } for (const m of G.mats.values()) m.mat.dispose(); G.quad.dispose(); copyMat.dispose(); if (thumbRT) thumbRT.dispose(); };
  return G;
}
