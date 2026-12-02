// Visual layers: moving generative art drawn by a shader, in the spirit of TouchDesigner, kept simple.
// "Room" draws a full 360 picture from the viewing direction, so it wraps seamlessly round every screen.
// "Box" draws a flat picture for a box on the canvas, like any other flat item.
import * as THREE from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';

export const VISUAL_STYLES = ['flow', 'aurora', 'cells', 'contours', 'lattice', 'stars'];

const FRAG = /* glsl */`
precision highp float;
uniform float uTime, uScale, uIntensity, uAspect;
uniform vec3 uC1, uC2, uC3;
uniform int uStyle, uRoom;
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
void main(){
  vec3 P; float y;
  if(uRoom == 1){
    float lon = (vUv.x - 0.5) * 2.0 * PI, lat = (vUv.y - 0.5) * PI;
    P = vec3(cos(lat) * sin(lon), sin(lat), -cos(lat) * cos(lon));
    y = P.y;
  } else {
    vec2 q = (vUv - 0.5) * vec2(uAspect, 1.0);
    P = vec3(q * 2.0, 0.0);
    y = q.y * 2.0;
  }
  vec3 p = P * uScale;
  float t = uTime;
  vec3 col;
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
  col *= 0.25 + uIntensity * 1.25;
  gl_FragColor = vec4(max(col, 0.0), 1.0);
}`;

function rgb(hx) { const n = parseInt(String(hx || '#000000').replace('#', ''), 16) || 0; return new THREE.Vector3(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255); }

export function visualDefaults() {
  return { style: 'flow', fill: 'room', c1: '#0a1428', c2: '#2a6db0', c3: '#f0a860', speed: 50, scale: 50, intensity: 60 };
}

// one visual: its own picture, drawn a set number of times a second
export function createVisual() {
  const mat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uScale: { value: 1 }, uIntensity: { value: 0.6 }, uAspect: { value: 1 }, uC1: { value: new THREE.Vector3() }, uC2: { value: new THREE.Vector3() }, uC3: { value: new THREE.Vector3() }, uStyle: { value: 0 }, uRoom: { value: 1 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: FRAG, depthTest: false, depthWrite: false,
  });
  const quad = new FullScreenQuad(mat);
  const v = { mat, quad, target: null, sizeKey: '', t: 0, last: 0 };
  v.tex = () => v.target && v.target.texture;
  // returns true when the picture changed
  v.update = (renderer, o, w, h, now, fps) => {
    if (now - v.last < 1000 / fps) return false;
    const dt = v.last ? Math.min(0.2, (now - v.last) / 1000) : 0;
    v.last = now;
    const key = w + 'x' + h;
    if (key !== v.sizeKey) {
      if (v.target) v.target.dispose();
      v.target = new THREE.WebGLRenderTarget(w, h, { depthBuffer: false, generateMipmaps: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
      v.target.texture.wrapS = THREE.RepeatWrapping;
      v.sizeKey = key;
    }
    v.t += dt * (o.speed ?? 50) / 50;
    const u = mat.uniforms;
    u.uTime.value = v.t;
    u.uScale.value = 0.3 + ((o.scale ?? 50) / 100) * 3.2;
    u.uIntensity.value = (o.intensity ?? 60) / 100;
    u.uAspect.value = w / h;
    u.uC1.value.copy(rgb(o.c1)); u.uC2.value.copy(rgb(o.c2)); u.uC3.value.copy(rgb(o.c3));
    u.uStyle.value = Math.max(0, VISUAL_STYLES.indexOf(o.style || 'flow'));
    u.uRoom.value = o.fill === 'box' ? 0 : 1;
    const prev = renderer.getRenderTarget();
    renderer.setRenderTarget(v.target);
    quad.render(renderer);
    renderer.setRenderTarget(prev);
    return true;
  };
  v.dispose = () => { if (v.target) v.target.dispose(); mat.dispose(); quad.dispose(); };
  return v;
}
