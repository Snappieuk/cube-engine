// The shaders that put a layer's picture on a screen.
import * as THREE from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { blankTexture } from './renderer.js';

export const UNFOLD = /* glsl */`
// The screen being drawn. A pixel of its display area (vUv) goes through the screen's turn to the screen's own
// coordinates st (s across, t up). The screen is flat (O, U, V) or part of a cylinder. Mapping is not done here:
// a mapped screen is drawn flat like any other and its finished picture is bent afterwards (see "mapped screens").
uniform int uSurf, uShape; uniform vec3 uO, uU, uV; uniform vec4 uCyl; uniform vec3 uCyl2;
uniform vec4 uCR; uniform vec2 uCM; uniform float uTop;
uniform vec2 uSTA, uSTB, uSTC; uniform vec4 uCut;
vec2 stOf(vec2 uv){ return uSTA + uv.x * uSTB + uv.y * uSTC; }
bool stInside(vec2 st){ return st.x >= -0.0005 && st.x <= 1.0005 && st.y >= -0.0005 && st.y <= 1.0005; }
vec3 posOf(vec2 st){
  if(uShape == 1){ float a = mix(uCyl.w, uCyl2.x, st.x); return vec3(uCyl.x + uCyl.z * sin(a), uCyl2.y + st.y * uCyl2.z, uCyl.y - uCyl.z * cos(a)); }
  return uO + st.x * uU + st.y * uV;
}
vec2 canvasOf(vec2 st){ return vec2(uCR.x + st.x * uCR.z, uCR.y + (1.0 - st.y) * uCR.w); }
vec2 unfoldM(vec2 st){ vec2 c = canvasOf(st); return vec2((c.x - 0.5) * uCM.x, (1.0 - c.y) * uCM.y); }
float gridLine(vec2 c){
  vec2 g = abs(fract(c - 0.5) - 0.5) / max(fwidth(c), vec2(1e-4));
  return 1.0 - min(min(g.x, g.y), 1.0);
}
`;
export function screenUniforms() {
  const v2 = (x = 0, y = 0) => ({ value: new THREE.Vector2(x, y) });
  return { uSurf: { value: 1 }, uShape: { value: 0 }, uO: { value: new THREE.Vector3() }, uU: { value: new THREE.Vector3(1, 0, 0) }, uV: { value: new THREE.Vector3(0, 1, 0) },
    uCyl: { value: new THREE.Vector4() }, uCyl2: { value: new THREE.Vector3() }, uCut: { value: new THREE.Vector4() },
    uCR: { value: new THREE.Vector4(0, 0, 1, 1) }, uCM: { value: new THREE.Vector2(8, 11.25) }, uTop: { value: 2.25 },
    uSTA: v2(), uSTB: v2(1, 0), uSTC: v2(0, 1) };
}
const quadVS = `varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.0,1.0); }`;

// idle + test pattern (full surface passes)
export const baseMat = new THREE.ShaderMaterial({
  uniforms: {
    uMode: { value: 0 }, ...screenUniforms(),
    uPa: { value: new THREE.Vector3() }, uPb: { value: new THREE.Vector3() }, uPc: { value: new THREE.Vector3() },
    uEye: { value: new THREE.Vector3() }, uFade: { value: 1 }, uTime: { value: 0 },
  },
  vertexShader: quadVS,
  fragmentShader: /* glsl */`
  precision highp float;
  uniform int uMode; uniform vec3 uPa, uPb, uPc, uEye; uniform float uFade, uTime;
  varying vec2 vUv;
  ${UNFOLD}
  vec3 testGrid(vec3 P){
    vec3 d = normalize(P - uEye);
    float best = 1e9; int which = -1;
    if(d.z < -1e-4){ float t = (-2.0 - uEye.z) / d.z; if(t > 0.0 && t < best){ best = t; which = 0; } }
    if(d.y < -1e-4){ float t = (-1.0 - uEye.y) / d.y; if(t > 0.0 && t < best){ best = t; which = 1; } }
    if(d.y > 1e-4){ float t = (uTop + 1.0 - uEye.y) / d.y; if(t > 0.0 && t < best){ best = t; which = 2; } }
    if(which < 0) return vec3(0.02);
    vec3 Q = uEye + d * best;
    vec2 c = which == 0 ? Q.xy : Q.xz;
    vec3 col = which == 0 ? vec3(0.2, 0.9, 0.35) : which == 1 ? vec3(1.0, 0.55, 0.15) : vec3(0.2, 0.75, 1.0);
    return col * gridLine(c) * 0.85 + vec3(0.9) * gridLine(c / 3.0) + col * 0.04;
  }
  vec3 idle(vec2 st){
    vec2 X = unfoldM(st);
    vec3 base = mix(vec3(0.02, 0.025, 0.05), vec3(0.05, 0.07, 0.13), smoothstep(0.0, uCM.y, X.y));
    float wave = 0.5 + 0.5 * sin(X.x * 0.7 + uTime * 0.4) * sin(X.y * 0.9 - uTime * 0.3);
    return base + vec3(0.02, 0.04, 0.08) * wave + vec3(gridLine(X * 2.0) * 0.06);
  }
  void main(){
    vec2 st = stOf(vUv);
    vec3 P = posOf(st);
    vec3 col = uMode == 4 ? testGrid(P) : idle(st);
    gl_FragColor = vec4(col * uFade, 1.0);
  }`,
  depthTest: false, depthWrite: false,
});
export const baseQuad = new FullScreenQuad(baseMat);

// a flat layer: a rectangle anywhere on the merged canvas (it folds across the corners)

export const ADJUST = /* glsl */`
  uniform vec4 uAdj;   // brightness, contrast, saturation, hue turn (radians)
  vec3 adjust(vec3 c){
    c = (c - 0.5) * uAdj.y + 0.5 + uAdj.x;
    float l = dot(c, vec3(0.299, 0.587, 0.114));
    c = mix(vec3(l), c, uAdj.z);
    if(uAdj.w != 0.0){
      mat3 toY = mat3(0.299, 0.596, 0.211, 0.587, -0.274, -0.523, 0.114, -0.322, 0.312);
      mat3 toR = mat3(1.0, 1.0, 1.0, 0.956, -0.272, -1.106, 0.621, -0.647, 1.703);
      vec3 q = toY * c; float cs = cos(uAdj.w), sn = sin(uAdj.w);
      q.yz = mat2(cs, sn, -sn, cs) * q.yz; c = toR * q;
    }
    return clamp(c, 0.0, 1.0);
  }`;
export const flatMat = new THREE.ShaderMaterial({
  uniforms: {
    ...screenUniforms(),
    uPa: { value: new THREE.Vector3() }, uPb: { value: new THREE.Vector3() }, uPc: { value: new THREE.Vector3() },
    uTex: { value: blankTexture }, uRect: { value: new THREE.Vector4(0, 0, 1, 1) }, uAspect: { value: 16 / 9 },
    uFit: { value: 0 }, uGlow: { value: 0 }, uOpacity: { value: 1 }, uSwap: { value: 0 },
    uAdj: { value: new THREE.Vector4(0, 1, 1, 0) }, uCrop: { value: new THREE.Vector4() },
    uKey: { value: new THREE.Vector4(0, 1, 0, 0) }, uKeyT: { value: new THREE.Vector2(0.12, 0.08) },
  },
  vertexShader: quadVS,
  fragmentShader: /* glsl */`
  precision highp float;
  uniform vec3 uPa, uPb, uPc; uniform sampler2D uTex; uniform vec4 uRect; uniform float uAspect, uOpacity;
  uniform int uFit, uGlow, uSwap;
  uniform vec4 uCrop, uKey; uniform vec2 uKeyT;
  varying vec2 vUv;
  ${ADJUST}
  vec2 cbcr(vec3 c){ return vec2(-0.169 * c.r - 0.331 * c.g + 0.5 * c.b, 0.5 * c.r - 0.419 * c.g - 0.081 * c.b); }
  vec3 tex3(vec2 uv){ vec3 c = texture(uTex, uv).rgb; return uSwap == 1 ? c.bgr : c; }
  vec2 cropUV(vec2 uv){ return vec2(uCrop.x + uv.x * (1.0 - uCrop.x - uCrop.z), uCrop.w + uv.y * (1.0 - uCrop.y - uCrop.w)); }
  ${UNFOLD}
  void main(){
    vec2 st = stOf(vUv);
    if(!stInside(st)) discard;
    vec2 c = canvasOf(st);
    // work in scene units so the content keeps its shape
    vec2 m = c * uCM;
    vec4 r = vec4(uRect.xy * uCM, uRect.zw * uCM);
    float ra = r.z / r.w;
    vec2 size;
    if(uFit == 2) size = r.zw;
    else if((uAspect > ra) == (uFit == 0)) size = vec2(r.z, r.z / uAspect);
    else size = vec2(r.w * uAspect, r.w);
    vec2 c0 = r.xy + r.zw * 0.5 - size * 0.5;
    vec2 v0 = max(c0, r.xy), v1 = min(c0 + size, r.xy + r.zw);
    vec2 uv = (m - c0) / size; uv.y = 1.0 - uv.y;
    if(all(greaterThanEqual(m, v0)) && all(lessThanEqual(m, v1))){
      vec4 t = texture(uTex, cropUV(uv));
      vec3 col = uSwap == 1 ? t.bgr : t.rgb;
      float a = t.a;   // see-through parts of pictures and text stay see-through
      if(uKey.w > 0.5){   // chroma key: see through the chosen colour
        a = smoothstep(uKeyT.x, uKeyT.x + uKeyT.y, dot(uKey.rgb, vec3(0.299, 0.587, 0.114)) < 0.08 ? length(col - uKey.rgb) : distance(cbcr(col), cbcr(uKey.rgb)));   // a black key goes by brightness
        float l = dot(col, vec3(0.299, 0.587, 0.114));
        col = mix(vec3(l), col, a);       // take the colour cast off the edges
      }
      gl_FragColor = vec4(adjust(col), uOpacity * a);
      return;
    }
    if(uGlow == 1){
      vec2 q = clamp(m, v0, v1);
      float dist = length(m - q);
      vec2 auv = (q - c0) / size; auv.y = 1.0 - auv.y;
      gl_FragColor = vec4(adjust(textureLod(uTex, cropUV(auv), 7.0).rgb) * 0.5, uOpacity * exp(-dist * 0.8));
      return;
    }
    discard;
  }`,
  transparent: true, depthTest: false, depthWrite: false,
});
export const flatQuad = new FullScreenQuad(flatMat);
// curved or mapped screens: the 3D scene comes from a cubemap rendered at the viewer, looked up by direction
// The 3D scene is drawn into a texture first and then put on the screen (sceneMat and sliceMat below). The texture
// keeps the scene's light as it is. SCENE_TO_SCREEN then gives it the exposure curve and colours a screen shows,
// so a model looks the same whichever way it reaches the screen. The 3D library only does this by itself when it
// draws straight onto the canvas, so it is written out here and also works inside a mapped screen's flat picture.
export const SCENE_TO_SCREEN_SETUP = THREE.ShaderChunk.tonemapping_pars_fragment;   // the exposure curves, and toneMappingExposure
export const SCENE_TO_SCREEN = /* glsl */`
  if(c.a < 0.004) discard;
  // the texture holds colour already multiplied by how solid it is
  gl_FragColor = sRGBTransferOETF(vec4(ACESFilmicToneMapping(c.rgb / c.a), c.a));`;
export const sceneExposure = { value: 1 };   // shared by both materials below, set from the model's exposure every frame
