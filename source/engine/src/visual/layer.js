// A visual layer: a picture drawn by a shader or by a graph of nodes.
import * as THREE from 'three';
import { OPS, graphFromVisual } from '../ops.js';
import { createGraphRunner } from './graphrunner.js';

// The graphics card's complaint about code, in plain words. The result is the explanation, then a line "Details:" and the
// card's own wording, so the code panel can show the first and keep the second out of the way. Line numbers count from
// the first line of the code box.
const SHADER_SAYS = [
  [/'([^']+)'\s*:\s*undeclared identifier/, (match) => `"${match[1]}" isn't defined. Check the spelling, or define it before this line.`],
  [/'([^']+)'\s*:\s*no matching overloaded function found/, (match) => `"${match[1]}" can't take these values. Check how many there are and whether they are numbers or vectors.`],
  [/cannot convert from '(?:const )?(?:highp |mediump |lowp )?([^']+)' to '(?:highp |mediump |lowp )?([^']+)'/, (match) => `This mixes a ${kindOf(match[1])} with a ${kindOf(match[2])}. Wrap one so they match, for example vec3(x) for a colour.`],
  [/'(?:\+|-|\*|\/)' : wrong operand types/, () => 'The two sides of this sum are different kinds of value, such as a vec2 and a vec3.'],
  [/function return is not matching type/, () => 'The function gives back the wrong kind of value. art() must return a vec3 colour.'],
  [/'([^']+)'\s*:\s*function must have a return statement|must return a value/, () => 'The function needs a return line at the end.'],
  [/'([^']+)'\s*:\s*redefinition/, (match) => `"${match[1]}" is defined twice. Rename one of them.`],
  [/syntax error/, () => 'Something is missing or extra here, often a semicolon ; at the end of the line before, or a bracket.'],
  [/'([^']+)'\s*:\s*illegal character|invalid character/, (match) => `There's a character the graphics card can't read${match[1] ? ` ("${match[1]}")` : ''}. Retype it, as copied text sometimes brings odd quotes or spaces.`],
  [/'(\w+)'\s*:\s*l-value required/, (match) => `"${match[1]}" can't be changed here. Copy it into a new variable first.`],
];
const kindOf = (type) => type.replace(/(\d)-component vector of float/, 'vec$1').replace(/^float$/, 'number').replace(/^int$/, 'whole number');
export function explainShader(log, start) {
  const raw = log.split('\n').filter((ln) => /ERROR/.test(ln)).slice(0, 4);
  if (!raw.length) return 'The code could not be used.';
  const plain = raw.slice(0, 3).map((ln) => {
    const lineMatch = /ERROR:\s*\d+:(\d+):/.exec(ln), line = lineMatch ? Math.max(1, +lineMatch[1] - start + 1) : 0;
    const text = ln.replace(/^.*?ERROR:\s*\d+:\d+:\s*/, '');
    const hit = SHADER_SAYS.map(([re, say]) => { const match = re.exec(text); return match ? say(match) : null; }).find(Boolean);
    return (line ? `Line ${line}: ` : '') + (hit || text.replace(/'/g, '"'));
  });
  return [...new Set(plain)].join('\n') + '\nDetails:\n' + raw.map((ln) => ln.replace(/ERROR:\s*\d+:(\d+):/, (x, k) => `Line ${Math.max(1, +k - start + 1)}:`)).join('\n');
}
export function createVisual() {
  const v = { t: 0, last: 0, error: '', graph: null, tex0: null, simpleKey: '', simple: null };
  // a simple style is a one-box graph, so every visual is drawn the same way
  const graphOf = (visual) => {
    if (visual.graph && visual.graph.nodes) return visual.graph;
    const key = JSON.stringify([visual.style, visual.c1, visual.c2, visual.c3, visual.scale, visual.code]);
    if (key !== v.simpleKey) { v.simpleKey = key; v.simple = graphFromVisual(visual); }
    return v.simple;
  };
  v.tex = () => v.tex0;
  // draws the next picture when it is due; clip [u0, v0, u1, v1] limits it to the part on show. True when it changed.
  v.update = (renderer, visual, width, height, now, fps, clip, level) => {
    if (now - v.last < 1000 / fps) return false;
    const dt = v.last ? Math.min(0.2, (now - v.last) / 1000) : 0;
    v.last = now;
    v.t += dt * ((visual.speed ?? 50) / 50);
    if (!v.graph) v.graph = createGraphRunner();
    v.tex0 = v.graph.run(renderer, graphOf(visual), visual, width, height, v.t, clip, level || 0);
    const errs = Object.values(v.graph.errors);
    v.error = errs.length ? errs[0] : '';
    return true;
  };
  v.dispose = () => { if (v.graph) v.graph.dispose(); };
  return v;
}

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
export function opFragment(type, code) {
  const op = OPS[type];
  const decl = (op.params || []).filter((param) => param.type !== 'code').map((param) => `uniform ${glslType(param)} u_${param.k};`).join('\n');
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
export const BLACK = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1); BLACK.needsUpdate = true;
export const hexV = (hx) => { const number = parseInt(String(hx || '#000000').replace('#', ''), 16) || 0; return new THREE.Vector3(((number >> 16) & 255) / 255, ((number >> 8) & 255) / 255, (number & 255) / 255); };
// where the mouse is over the canvas (0..1, y up), for the Mouse In CHOP
export let MOUSE = [0.5, 0.5];
export function setVisualMouse(u, v) { MOUSE = [u, v]; }
export const RAD = Math.PI / 180;
export const linHex = (colour, hx) => colour.setHex(parseInt(String(hx || '#000000').replace('#', ''), 16) || 0, THREE.LinearSRGBColorSpace);

function glslType(param) {
  if (param.type === 'col') return 'vec3';
  return param.type === 'seg' ? 'int' : 'float';
}
