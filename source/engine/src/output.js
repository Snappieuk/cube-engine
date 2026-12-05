// Engine³ renderer. The same page runs in two places:
// role=span / main : the canvas window across the displays (main = tiled, one picture the H9 crops). It owns sound,
//                    video, web pages and cube builds, and reports its state to the control panel.
// role=preview     : the preview inside the control panel. While the canvas window is open it shows a capture of that
//                    window, so the preview is exactly what the screens show. While it is closed it plays everything itself.
import * as THREE from 'three';
import { createPerfSampler } from './perfsample.js';
import { createCanvasCopier } from './canvascopy.js';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { createVisual, setVisualMouse } from './visual.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { KTX2Loader } from 'three/examples/jsm/loaders/KTX2Loader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js';
import { MTLLoader } from 'three/examples/jsm/loaders/MTLLoader.js';
import { STLLoader } from 'three/examples/jsm/loaders/STLLoader.js';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
import { PLYLoader } from 'three/examples/jsm/loaders/PLYLoader.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { mergeConfig, eyeOf, cornersFor, buildParams, contentUrl, stackLayout, tiledLayout,
  drawSurfaceLabels, canvasDims, MODEL_DEFAULTS, PERF, panoCoverage, resolveProj, presets,
  rigOf, rigNames, rigMaster, surfacePx, surfacePos, buildsFit, withBackWall, surfaceCanvas, stAxes, stAt, pinsOf, bowsOf, patchPoint, mapHandles, moveMapHandle, patchOutline, surfLabel, roomTextCovers, roomTextMoved } from './shared.js';

const chan = new BroadcastChannel('cube-engine');
const Q = new URLSearchParams(location.search);
// Two kinds of window run this page: the canvas window the desktop app opens across the displays ('span', or
// 'main' when everything is tiled into one output), and the preview inside the control panel ('preview').
const ROLE = ['span', 'main', 'preview'].includes(Q.get('role')) ? Q.get('role') : 'main';
const PREVIEW = ROLE === 'preview';
const MASTER = !PREVIEW;   // the canvas window
const SHELL = MASTER && !!(window.cubeShell && window.cubeShell.isShell);
// web pages are drawn off-screen by the app and arrive as pictures, in the canvas and in the preview alike
const WEB = !!(window.cubeShell && window.cubeShell.webCreate);
// When the assigned displays don't all touch (an unused display between them), the canvas is one window per group of
// touching displays. The lead window holds the main screen: it plays the sound, reports to the control panel, keeps
// the web pages and the walking position. The others draw their own screens from the same layers and follow it.
const GROUP = +Q.get('group') || 0;
const SPLIT = MASTER && Q.get('split') === '1';
const LEAD = MASTER && Q.get('lead') !== '0';
let cfg = mergeConfig({});
// Goes up by one every time the settings change. Anything worked out from the settings remembers the number it was
// worked out at, and works it out again only when the number has moved on.
let settingsVersion = 0;
const $ = (id) => document.getElementById(id);
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const EYE = new THREE.Vector3();
if (PREVIEW) document.body.classList.add('preview');

// ============================================================ renderer
// the preview keeps its last frame, so the control panel's 3D view can copy it onto the screens
// The canvas itself is drawn without smoothing (anti-aliasing): pictures, videos and visuals have no 3D edges to
// smooth, and it would cost four samples for every pixel of the canvas. Only 3D models are smoothed, in their own pass.
// It has no depth layer either: everything put on the canvas is a flat pass, and the 3D scene has its own depth.
const renderer = new THREE.WebGLRenderer({ antialias: false, depth: false, stencil: false, powerPreference: 'high-performance', preserveDrawingBuffer: PREVIEW });
const MODEL_SAMPLES = Q.get('aa') !== '0' ? 4 : 0;
renderer.setPixelRatio(1);
// which graphics card is drawing the canvas, for the control panel to show. A software renderer here means the
// graphics card isn't being used at all, and everything will be very slow.
const GPU_NAME = (() => {
  const gl = renderer.getContext(), info = gl.getExtension('WEBGL_debug_renderer_info');
  return String(info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
})();
// a small copy of the finished picture, sent to the control panel for its preview and Live view (canvascopy.js)
const canvasCopier = MASTER ? createCanvasCopier(renderer.getContext()) : null;
const copyChan = MASTER ? new BroadcastChannel('cube-engine-canvas-copy') : null;
// how the canvas is keeping up, measured once a second for the Performance tab (the preview is not measured)
const perfSampler = PREVIEW ? null : createPerfSampler(renderer.getContext());
let perfSample = null, contextLosses = 0, videoFramesSeen = 0, videoDropsSeen = 0;
renderer.domElement.addEventListener('webglcontextlost', () => { contextLosses++; });
renderer.setClearColor(0x000000, 1);
renderer.autoClear = false;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.shadowMap.autoUpdate = false;
renderer.domElement.id = 'engine-canvas';
$('stage').appendChild(renderer.domElement);
const overlay = $('overlay');
const octx = overlay.getContext('2d');
const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
const blankTex = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
blankTex.needsUpdate = true;

// ============================================================ shaders
const UNFOLD = /* glsl */`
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
function surfUniforms() {
  const v2 = (x = 0, y = 0) => ({ value: new THREE.Vector2(x, y) });
  return { uSurf: { value: 1 }, uShape: { value: 0 }, uO: { value: new THREE.Vector3() }, uU: { value: new THREE.Vector3(1, 0, 0) }, uV: { value: new THREE.Vector3(0, 1, 0) },
    uCyl: { value: new THREE.Vector4() }, uCyl2: { value: new THREE.Vector3() }, uCut: { value: new THREE.Vector4() },
    uCR: { value: new THREE.Vector4(0, 0, 1, 1) }, uCM: { value: new THREE.Vector2(8, 11.25) }, uTop: { value: 2.25 },
    uSTA: v2(), uSTB: v2(1, 0), uSTC: v2(0, 1) };
}
const quadVS = `varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.0,1.0); }`;

// idle + test pattern (full surface passes)
const baseMat = new THREE.ShaderMaterial({
  uniforms: {
    uMode: { value: 0 }, ...surfUniforms(),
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
const baseQuad = new FullScreenQuad(baseMat);

// a flat layer: a rectangle anywhere on the merged canvas (it folds across the corners)

const ADJUST = /* glsl */`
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
const flatMat = new THREE.ShaderMaterial({
  uniforms: {
    ...surfUniforms(),
    uPa: { value: new THREE.Vector3() }, uPb: { value: new THREE.Vector3() }, uPc: { value: new THREE.Vector3() },
    uTex: { value: blankTex }, uRect: { value: new THREE.Vector4(0, 0, 1, 1) }, uAspect: { value: 16 / 9 },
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
const flatQuad = new FullScreenQuad(flatMat);
// curved or mapped screens: the 3D scene comes from a cubemap rendered at the viewer, looked up by direction
// The 3D scene is drawn into a texture first and then put on the screen (sceneMat and sliceMat below). The texture
// keeps the scene's light as it is. SCENE_TO_SCREEN then gives it the exposure curve and colours a screen shows,
// so a model looks the same whichever way it reaches the screen. The 3D library only does this by itself when it
// draws straight onto the canvas, so it is written out here and also works inside a mapped screen's flat picture.
const SCENE_TO_SCREEN_SETUP = THREE.ShaderChunk.tonemapping_pars_fragment;   // the exposure curves, and toneMappingExposure
const SCENE_TO_SCREEN = /* glsl */`
  if(c.a < 0.004) discard;
  // the texture holds colour already multiplied by how solid it is
  gl_FragColor = sRGBTransferOETF(vec4(ACESFilmicToneMapping(c.rgb / c.a), c.a));`;
const sceneExposure = { value: 1 };   // shared by both materials below, set from the model's exposure every frame
// flat screens: the 3D scene is drawn for that screen with smoothed edges, then put on the canvas
const sceneMat = new THREE.ShaderMaterial({
  uniforms: { uScene: { value: null }, toneMappingExposure: sceneExposure },
  vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.0,1.0); }`,
  fragmentShader: /* glsl */`
  precision highp float;
  uniform sampler2D uScene;
  varying vec2 vUv;
  ${SCENE_TO_SCREEN_SETUP}
  void main(){
    vec4 c = texture2D(uScene, vUv);
    ${SCENE_TO_SCREEN}
  }`,
  transparent: true, depthTest: false, depthWrite: false, toneMapped: false,
});
const sceneQuad = new FullScreenQuad(sceneMat);
const sceneTargets = new Map();   // the 3D scene as drawn for each flat screen, and for each slice of a curved one
function sceneTargetFor(name, width, height) {
  let target = sceneTargets.get(name);
  if (target && (target.width !== width || target.height !== height)) { target.dispose(); target = null; }
  if (!target) { target = new THREE.WebGLRenderTarget(width, height, { type: THREE.HalfFloatType, samples: MODEL_SAMPLES }); sceneTargets.set(name, target); }
  return target;
}
function freeSceneTargets() { for (const target of sceneTargets.values()) target.dispose(); sceneTargets.clear(); sceneDrawnOn.clear(); }
// Draws the 3D scene into its texture `key`, as the viewer sees it through the flat window with corners pa (bottom
// left), pb (bottom right) and pc (top left). Leaves the canvas, or the flat picture being drawn, as the place to draw.
// A texture already drawn this frame is used again, which happens when two displays show parts of one screen.
const sceneCamera = new THREE.PerspectiveCamera(), sceneDrawnOn = new Map();   // key -> the frame it was last drawn on
function drawSceneThrough(key, width, height, pa, pb, pc) {
  if (sceneDrawnOn.get(key) === fpsFrame && sceneTargets.has(key)) return sceneTargets.get(key).texture;
  sceneDrawnOn.set(key, fpsFrame);
  const clearAlpha = renderer.getClearAlpha(), drawingTo = renderer.getRenderTarget(), target = sceneTargetFor(key, width, height);
  surfaceCamera(sceneCamera, pa, pb, pc, EYE);
  renderer.setRenderTarget(target);
  renderer.setClearColor(0x000000, 0);
  renderer.clear();
  renderer.render(scene, sceneCamera);
  renderer.setClearColor(0x000000, clearAlpha);
  renderer.setRenderTarget(drawingTo);
  return target.texture;
}
// A flat screen is itself the window: one drawing, the size of the screen at the quality setting's detail.
function drawSceneFlat(name, region, corners) {
  const P = PERF[cfg.perf] || PERF.balanced, k = PREVIEW ? 1 : P.detail / P.canvas;   // the region is already at the canvas size
  sceneMat.uniforms.uScene.value = drawSceneThrough(name, Math.ceil(region.w * k), Math.ceil(region.h * k), V(corners.pa), V(corners.pb), V(corners.pc));
  sceneQuad.render(renderer);
}

// ---- 3D models on a curved screen
// A camera looks through a flat window, and one flat window cannot wrap round a curve. So a curved screen is covered
// by a few flat windows side by side ("slices"), each facing its own part of the curve and only as tall as the
// screen. The scene is drawn once through each, and every pixel of the screen reads from the slice that faces it.
// Nothing is drawn that does not end up on the screen.
const SLICE_MAX_ANGLE = Math.PI / 3;   // one slice covers at most 60 degrees of the curve, to keep its edges sharp
const SLICE_OUTLINE_STEPS = 8;         // points checked along a slice's top and bottom edge to size its window
const SLICE_MARGIN = 0.01;             // each window is drawn a little larger than needed, so neighbours meet cleanly
const sliceMat = new THREE.ShaderMaterial({
  uniforms: { ...surfUniforms(), uScene: { value: null }, uEye: { value: new THREE.Vector3() }, toneMappingExposure: sceneExposure,
    uFrom: { value: 0 }, uTo: { value: 1 }, uWinO: { value: new THREE.Vector3() }, uWinU: { value: new THREE.Vector3() }, uWinV: { value: new THREE.Vector3() }, uWinN: { value: new THREE.Vector3() } },
  vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.0,1.0); }`,
  fragmentShader: /* glsl */`
  precision highp float;
  uniform sampler2D uScene; uniform vec3 uEye;
  uniform float uFrom, uTo;                 // the part of the screen, across, that this slice faces
  uniform vec3 uWinO, uWinU, uWinV, uWinN;  // the slice's window: a corner, its two sides (divided by their length squared) and its facing
  varying vec2 vUv;
  ${UNFOLD}
  ${SCENE_TO_SCREEN_SETUP}
  void main(){
    vec2 st = stOf(vUv);
    if(!stInside(st) || st.x < uFrom || st.x >= uTo) discard;
    // where the line from the viewer to this point of the screen passes through the slice's window
    vec3 ray = posOf(st) - uEye;
    vec3 onWindow = uEye + ray * (dot(uWinO - uEye, uWinN) / dot(ray, uWinN)) - uWinO;
    vec4 c = texture2D(uScene, vec2(dot(onWindow, uWinU), dot(onWindow, uWinV)));
    ${SCENE_TO_SCREEN}
  }`,
  transparent: true, depthTest: false, depthWrite: false, toneMapped: false,
});
const sliceQuad = new FullScreenQuad(sliceMat);
// The window for the part of curved screen `geo` between `from` and `to` across (0 to 1): the smallest upright
// rectangle, standing on the straight line between the part's two ends, that the viewer sees the whole part through.
// Null when the viewer stands in the plane of that rectangle and cannot look through it.
function sliceWindow(geo, from, to) {
  const start = V(surfacePos(geo, from, 0)), end = V(surfacePos(geo, to, 0));
  const up = new THREE.Vector3(0, 1, 0), along = end.clone().sub(start).setY(0).normalize();
  const facing = new THREE.Vector3().crossVectors(along, up);
  let left = Infinity, right = -Infinity, bottom = Infinity, top = -Infinity;
  for (let i = 0; i <= SLICE_OUTLINE_STEPS; i++) for (const t of [0, 1]) {
    const ray = V(surfacePos(geo, from + (to - from) * i / SLICE_OUTLINE_STEPS, t)).sub(EYE);
    const reach = start.clone().sub(EYE).dot(facing) / ray.dot(facing);
    if (!(reach > 0) || !Number.isFinite(reach)) return null;
    const seen = EYE.clone().addScaledVector(ray, reach).sub(start);
    left = Math.min(left, seen.dot(along)); right = Math.max(right, seen.dot(along));
    bottom = Math.min(bottom, seen.y); top = Math.max(top, seen.y);
  }
  const marginX = (right - left) * SLICE_MARGIN, marginY = (top - bottom) * SLICE_MARGIN;
  left -= marginX; right += marginX; bottom -= marginY; top += marginY;
  const corner = (x, y) => start.clone().addScaledVector(along, x).addScaledVector(up, y);
  // the camera must look at the window's front: if the viewer is behind it, the window is taken from its other side
  const viewerInFront = EYE.clone().sub(start).dot(facing) > 0;
  return viewerInFront ? { pa: corner(left, bottom), pb: corner(right, bottom), pc: corner(left, top) }
    : { pa: corner(right, bottom), pb: corner(left, bottom), pc: corner(right, top) };
}
// Draws the 3D scene onto a curved screen, slice by slice, onto the area set for that screen.
function drawSceneCurved(name, index, region, corners) {
  const geo = rigOf(cfg).geo[name], u = sliceMat.uniforms;
  const slices = Math.max(1, Math.ceil(Math.abs(geo.cyl.a1 - geo.cyl.a0) / SLICE_MAX_ANGLE));
  // each slice is drawn at the screen's own sharpness: its share of the screen's pixels across, and all of them up
  const quality = (PERF[cfg.perf] || PERF.balanced).detail, pixels = surfacePx(cfg, name);
  const width = PREVIEW ? Math.ceil(region.w / slices) : Math.ceil(pixels[0] * quality / slices), height = PREVIEW ? region.h : Math.ceil(pixels[1] * quality);
  // the part of the screen, across, that this display shows: slices outside it are not drawn
  const ax = stAxes(PREVIEW ? NOROT() : cfg, name), ends = [ax.A[0], ax.A[0] + ax.B[0], ax.A[0] + ax.C[0], ax.A[0] + ax.B[0] + ax.C[0]];
  const shownFrom = Math.min(...ends), shownTo = Math.max(...ends);
  setSurfaceUniforms(u, name, index, corners);
  u.uEye.value.copy(EYE);
  for (let i = 0; i < slices; i++) {
    const from = i / slices, to = (i + 1) / slices;
    if (to <= shownFrom || from >= shownTo) continue;
    const win = sliceWindow(geo, from, to);
    if (!win) continue;
    const across = win.pb.clone().sub(win.pa), upward = win.pc.clone().sub(win.pa);
    u.uScene.value = drawSceneThrough(`${name}/${i}`, width, height, win.pa, win.pb, win.pc);
    u.uFrom.value = from; u.uTo.value = i === slices - 1 ? 1.001 : to;
    u.uWinO.value.copy(win.pa);
    u.uWinU.value.copy(across).divideScalar(across.lengthSq());
    u.uWinV.value.copy(upward).divideScalar(upward.lengthSq());
    u.uWinN.value.crossVectors(across, upward).normalize();
    sliceQuad.render(renderer);
  }
}
// black where a mapped screen has no picture, or a floor or ceiling corner falls behind a curved wall
const cutMat = new THREE.ShaderMaterial({
  uniforms: surfUniforms(),
  vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.0,1.0); }`,
  fragmentShader: /* glsl */`
  precision highp float;
  varying vec2 vUv;
  ${UNFOLD}
  void main(){
    vec2 st = stOf(vUv);
    bool gone = !stInside(st);
    if(!gone && uCut.x > 0.5){ vec3 P = posOf(st); gone = length(vec2(P.x - uCut.y, P.z - uCut.z)) > uCut.w; }
    if(!gone) discard;
    gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0);
  }`,
  depthTest: false, depthWrite: false,
});
const cutQuad = new FullScreenQuad(cutMat);
const dimMat = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0, depthTest: false, depthWrite: false });
const dimQuad = new FullScreenQuad(dimMat);

// ============================================================ 3D scene (true perspective)
const scene = new THREE.Scene();
const roomGroup = new THREE.Group();          // showcase models: fixed in the room, in front of the viewer
const world = new THREE.Group();              // walk-mode models: moved by navigation
world.matrixAutoUpdate = false;
scene.add(roomGroup, world);

const hemi = new THREE.HemisphereLight(0xdfe8ff, 0x2a2622, 0.6);
const sun = new THREE.DirectionalLight(0xffffff, 2.2);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.02;
scene.add(hemi, sun, sun.target);

const pmrem = new THREE.PMREMGenerator(renderer);
const studioEnv = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
let panoEnv = null, panoEnvSrc = null;

// The background: a 360 layer, or a studio / outdoor sky behind a 3D model. It is never part of the 3D scene: each
// screen pixel works out which way it faces from the viewer and reads the sky directly (skyDirectMat below).
let skyTurn = 0;   // how far the sky is turned about the viewer, while walking through a model
// the 360 picture (or a studio / outdoor sky) seen in direction d
const SKYFN = /* glsl */`
  const float PI = 3.14159265359;
  ${ADJUST}
  // 3D (stereo) videos: use the left eye. Top-bottom puts it in the top half, side-by-side in the left half.
  // the picture may be stored turned by quarter turns (anticlockwise): read it the right way round
  vec2 srcRot(vec2 t){
    if(uSrcRot == 1) return vec2(1.0 - t.y, t.x);
    if(uSrcRot == 2) return vec2(1.0 - t.x, 1.0 - t.y);
    if(uSrcRot == 3) return vec2(t.y, 1.0 - t.x);
    return t;
  }
  vec2 eyeUV(vec2 t){ t = srcRot(t); if(uStereo == 1) return vec2(t.x, 0.5 + t.y * 0.5); if(uStereo == 2) return vec2(t.x * 0.5, t.y); return t; }
  vec2 eyeD(vec2 g){ if(uSrcRot == 1 || uSrcRot == 3) g = vec2(g.y, g.x); if(uStereo == 1) return vec2(g.x, g.y * 0.5); if(uStereo == 2) return vec2(g.x * 0.5, g.y); return g; }
  // Equi-angular cubemap, the layout YouTube streams 360 video in (same as ffmpeg's v360 "eac").
  // Top row: left, front, right. Bottom row: down (turned 270), back (turned 90), up (turned 270).
  vec2 eacUV(vec3 e){
    vec3 v = vec3(e.x, -e.y, -e.z);                 // ffmpeg axes: x right, y down, z forward
    float phi = atan(v.x, v.z), theta = asin(clamp(v.y, -1.0, 1.0));
    int dir; float pn;                               // 0 right, 1 left, 2 up, 3 down, 4 front, 5 back
    if(phi >= -PI * 0.25 && phi < PI * 0.25){ dir = 4; pn = phi; }
    else if(phi >= -PI * 0.75 && phi < -PI * 0.25){ dir = 1; pn = phi + PI * 0.5; }
    else if(phi >= PI * 0.25 && phi < PI * 0.75){ dir = 0; pn = phi - PI * 0.5; }
    else { dir = 5; pn = phi + (phi > 0.0 ? -PI : PI); }
    float tt = atan(cos(pn));
    if(theta > tt) dir = 3; else if(theta < -tt) dir = 2;
    float uf, vf;
    if(dir == 0){ uf = -v.z / v.x; vf = v.y / v.x; }
    else if(dir == 1){ uf = -v.z / v.x; vf = -v.y / v.x; }
    else if(dir == 2){ uf = -v.x / v.y; vf = -v.z / v.y; }
    else if(dir == 3){ uf = v.x / v.y; vf = -v.z / v.y; }
    else if(dir == 4){ uf = v.x / v.z; vf = v.y / v.z; }
    else { uf = v.x / v.z; vf = -v.y / v.z; }
    int face, rot;
    if(dir == 0){ face = 2; rot = 0; } else if(dir == 1){ face = 0; rot = 0; } else if(dir == 2){ face = 5; rot = 270; }
    else if(dir == 3){ face = 3; rot = 270; } else if(dir == 4){ face = 1; rot = 0; } else { face = 4; rot = 90; }
    float tmp;
    if(rot == 90){ tmp = uf; uf = -vf; vf = tmp; } else if(rot == 270){ tmp = -uf; uf = vf; vf = tmp; }
    uf = (2.0 / PI) * atan(uf) + 0.5; vf = (2.0 / PI) * atan(vf) + 0.5;
    float fu = float(face - (face / 3) * 3), fv = float(face / 3);
    // the frame has a 2 pixel margin round each row of faces
    return vec2((uf + fu) * (1.0 - 2.0 * uPad.x) / 3.0 + uPad.x, 1.0 - (vf * (0.5 - 2.0 * uPad.y) + uPad.y + 0.5 * fv));
  }
  vec4 skyColor(vec3 d){
    if(uMode == 1 && uZoom != 1.0){
      // field of view: spread the angles round and up, the way the Igloo's cylinder does, so more of the picture fits
      // on the screens while the horizon and upright lines stay straight
      float lo = atan(d.x, -d.z) * uZoom, la = clamp(asin(clamp(d.y, -1.0, 1.0)) * uZoom, -PI * 0.5, PI * 0.5);
      d = vec3(cos(la) * sin(lo), sin(la), -cos(la) * cos(lo));
    }
    if(uMode == 1){
      float cp = cos(uPitch), sp = sin(uPitch);
      vec3 e = vec3(d.x, d.y*cp - d.z*sp, d.y*sp + d.z*cp);
      float lon = atan(e.x, -e.z) + uYaw;
      float lat = asin(clamp(e.y, -1.0, 1.0));
      if(uProj == 1){
        vec3 er = vec3(cos(lat) * sin(lon), sin(lat), -cos(lat) * cos(lon));
        return vec4(textureLod(uTex, eyeUV(eacUV(er)), 0.0).rgb, 1.0);
      }
      if(uProj == 2){
        #ifdef SKY_ALPHA
        if(uAim == 1){
          // text in the room is aimed like a camera: turned left or right first, then tilted up or down
          float cy = cos(uYaw), sy = sin(uYaw);
          vec3 a = vec3(d.x * cy - d.z * sy, d.y, d.z * cy + d.x * sy);
          e = vec3(a.x, a.y * cp - a.z * sp, a.y * sp + a.z * cp);
          lon = atan(e.x, -e.z); lat = asin(clamp(e.y, -1.0, 1.0));
        }
        #endif
        // a game's view: an ordinary flat picture from a camera with a known field of view. Each direction in the room
        // is looked up in it the way the game drew it, so it wraps round the corners. What it doesn't cover is black.
        vec3 g = vec3(cos(lat) * sin(lon), sin(lat), -cos(lat) * cos(lon));
        // Text placed in the room works the same way, with its see-through parts kept (SKY_ALPHA).
        #ifdef SKY_ALPHA
        const float OUT = 0.0;
        #else
        const float OUT = 1.0;
        #endif
        // the picture's position and its rate of change are worked out before any early return, so the edges
        // of the picture pick the right level of detail (a guessed level shows as a faint outline)
        float gz = min(g.z, -0.0001);
        vec2 q = vec2(g.x / -gz / tan(uHf * 0.5), g.y / -gz / tan(uVf * 0.5));
        vec2 t = q * 0.5 + 0.5, tdx = dFdx(t), tdy = dFdy(t);
        if(g.z > -0.0001) return vec4(0.0, 0.0, 0.0, OUT);
        if(abs(q.x) > 1.0 || abs(q.y) > 1.0) return vec4(0.0, 0.0, 0.0, OUT);
        float m = smoothstep(0.0, 0.003, t.x) * smoothstep(1.0, 0.997, t.x) * smoothstep(0.0, 0.003, t.y) * smoothstep(1.0, 0.997, t.y);
        vec4 px = textureGrad(uTex, eyeUV(t), tdx, tdy);
        #ifdef SKY_ALPHA
        return vec4(px.rgb, px.a * m);
        #else
        return vec4(px.rgb * m, 1.0);
        #endif
      }
      float v = lat / uVf + 0.5;
      float vm = smoothstep(0.0, 0.004, v) * smoothstep(1.0, 0.996, v);
      if(v < 0.0 || v > 1.0){ return vec4(0.0, 0.0, 0.0, 1.0); }
      if(uHf < 6.28){              // partial panorama: covers uHf radians across, centred on the front
        float lw = mod(lon + PI, 2.0*PI) - PI;
        float u = lw / uHf + 0.5;
        if(u < 0.0 || u > 1.0){ return vec4(0.0, 0.0, 0.0, 1.0); }
        float um = smoothstep(0.0, 0.004, u) * smoothstep(1.0, 0.996, u);
        return vec4(texture(uTex, eyeUV(vec2(u, v))).rgb * um * vm, 1.0);
      }
      float u1 = fract(lon / (2.0*PI) + 0.5), u2 = fract(lon / (2.0*PI));
      vec2 dx1 = dFdx(vec2(u1, v)), dy1 = dFdy(vec2(u1, v)), dx2 = dFdx(vec2(u2, v)), dy2 = dFdy(vec2(u2, v));
      vec2 dx = abs(dx1.x) < abs(dx2.x) ? dx1 : dx2, dy = abs(dy1.x) < abs(dy2.x) ? dy1 : dy2;
      return vec4(textureGrad(uTex, eyeUV(vec2(u1, v)), eyeD(dx), eyeD(dy)).rgb * vm, 1.0);
    }
    vec3 c;
    if(uMode == 2){            // studio: soft dark grey dome
      float t = smoothstep(-0.3, 0.8, d.y);
      c = mix(vec3(0.10, 0.105, 0.115), vec3(0.025, 0.028, 0.035), t);
    } else {                   // outdoor: daylight sky with a pale horizon
      float t = smoothstep(0.0, 0.6, d.y);
      c = mix(vec3(0.72, 0.80, 0.88), vec3(0.25, 0.47, 0.80), t);
      if(d.y < 0.0) c = mix(vec3(0.72, 0.80, 0.88), vec3(0.34, 0.33, 0.30), smoothstep(0.0, -0.08, d.y));
    }
    return vec4(c, 1.0);
  }
`;
const skyUniforms = { uTex: { value: blankTex }, uMode: { value: 0 }, uYaw: { value: 0 }, uPitch: { value: 0 }, uOpacity: { value: 1 }, uHf: { value: Math.PI * 2 }, uVf: { value: Math.PI }, uProj: { value: 0 }, uStereo: { value: 0 }, uPad: { value: new THREE.Vector2() }, uSrcRot: { value: 0 }, uZoom: { value: 1 }, uAdj: { value: new THREE.Vector4(0, 1, 1, 0) } };
// Each screen pixel works out which way it faces from the viewer and reads the sky directly. No sphere, no 3D scene
// and no cube texture, so it is cheap and as sharp as it can be.
// Glass in a model shows what is behind it. The 3D library works that out from a picture it takes of the solid
// things in the scene, and the sky is not one of them, so see-through parts would show black. This sphere carries
// the sky for that picture only. In the scene's own drawing it writes nothing, and the direct pass below draws the sky.
const glassSky = new THREE.Mesh(new THREE.SphereGeometry(800, 48, 24), new THREE.ShaderMaterial({
  uniforms: skyUniforms, side: THREE.BackSide, depthTest: false, depthWrite: false,
  vertexShader: `varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */`
  precision highp float;
  uniform sampler2D uTex; uniform int uMode; uniform float uYaw, uPitch, uOpacity, uHf, uVf;
  uniform int uProj, uStereo, uSrcRot; uniform vec2 uPad; uniform float uZoom;
  varying vec3 vDir;
  ${SKYFN}
  void main(){
    gl_FragColor = skyColor(normalize(vDir));
    if(uMode == 1) gl_FragColor.rgb = adjust(gl_FragColor.rgb);
  }`,
}));
glassSky.renderOrder = -1000; glassSky.frustumCulled = false;
// the scene's own drawing goes to one of sceneTargets: anything else is the library's picture for glass
glassSky.onBeforeRender = (drawer) => { glassSky.material.colorWrite = ![...sceneTargets.values()].includes(drawer.getRenderTarget()); };
scene.add(glassSky);
const skyDirectMat = new THREE.ShaderMaterial({
  uniforms: { ...skyUniforms, ...surfUniforms(), uEye: { value: new THREE.Vector3() }, uTurn: { value: 0 } },
  vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.0,1.0); }`,
  fragmentShader: /* glsl */`
  precision highp float;
  uniform sampler2D uTex; uniform int uMode; uniform float uYaw, uPitch, uOpacity, uHf, uVf;
  uniform int uProj, uStereo, uSrcRot; uniform vec2 uPad; uniform float uZoom;
  uniform vec3 uEye; uniform float uTurn;
  varying vec2 vUv;
  ${UNFOLD}
  ${SKYFN}
  void main(){
    vec2 st = stOf(vUv);
    if(!stInside(st)) discard;
    vec3 d = normalize(posOf(st) - uEye);
    float co = cos(uTurn), si = sin(uTurn);
    gl_FragColor = skyColor(vec3(d.x * co - d.z * si, d.y, d.x * si + d.z * co));   // the sky turned about the viewer
    if(uMode == 1) gl_FragColor.rgb = adjust(gl_FragColor.rgb);
  }`,
  depthTest: false, depthWrite: false,
});
const skyDirectQuad = new FullScreenQuad(skyDirectMat);
// a see-through 360 layer over the one below it: a chroma key and opacity, with its own values
const skyOverMat = new THREE.ShaderMaterial({
  uniforms: { ...THREE.UniformsUtils.clone(skyUniforms), ...surfUniforms(), uEye: { value: new THREE.Vector3() },
    uKey: { value: new THREE.Vector4(0, 1, 0, 0) }, uKeyT: { value: new THREE.Vector2(0.12, 0.08) }, uAlpha: { value: 1 }, uAim: { value: 0 } },
  vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.0,1.0); }`,
  fragmentShader: /* glsl */`
  precision highp float;
  uniform sampler2D uTex; uniform int uMode; uniform float uYaw, uPitch, uOpacity, uHf, uVf, uAlpha;
  uniform int uProj, uStereo, uSrcRot; uniform vec2 uPad; uniform float uZoom;
  uniform vec3 uEye; uniform vec4 uKey; uniform vec2 uKeyT; uniform int uAim;
  varying vec2 vUv;
  #define SKY_ALPHA
  ${UNFOLD}
  ${SKYFN}
  vec2 cbcr(vec3 c){ return vec2(-0.169 * c.r - 0.331 * c.g + 0.5 * c.b, 0.5 * c.r - 0.419 * c.g - 0.081 * c.b); }
  void main(){
    vec2 st = stOf(vUv);
    if(!stInside(st)) discard;
    vec4 sc = skyColor(normalize(posOf(st) - uEye));
    vec3 col = sc.rgb;
    float a = 1.0;
    if(uKey.w > 0.5){
      a = smoothstep(uKeyT.x, uKeyT.x + uKeyT.y, dot(uKey.rgb, vec3(0.299, 0.587, 0.114)) < 0.08 ? length(col - uKey.rgb) : distance(cbcr(col), cbcr(uKey.rgb)));   // a black key goes by brightness
      float l = dot(col, vec3(0.299, 0.587, 0.114));
      col = mix(vec3(l), col, a);
    }
    gl_FragColor = vec4(adjust(col), a * sc.a * uAlpha);
  }`,
  depthTest: false, depthWrite: false, transparent: true,
});
const skyOverQuad = new FullScreenQuad(skyOverMat);
function setSkyUniforms(U, p) {
  if (U.uAim) U.uAim.value = roomText(p.d) ? 1 : 0;
    U.uMode.value = 1; U.uTex.value = texOf(p.r);
  U.uAdj.value.fromArray(adjOf(p.d));
  U.uZoom.value = fovK(p.d);
  U.uYaw.value = (p.d.yaw || 0) * Math.PI / 180; U.uPitch.value = (p.d.pitch || 0) * Math.PI / 180;
  const pr = resolveProj(p.d, p.r.aspect, p.r.yt && p.r.yt.proj);
  const ptex = texOf(p.r), pimg = ptex && ptex.image;
  const pw = pimg && (pimg.videoWidth || pimg.width), ph = pimg && (pimg.videoHeight || pimg.height);
  // the 2 pixel margin, measured in the cubemap's own (unturned) frame
  const ew = pw ? (pr.stereo === 'sbs' ? pw / 2 : pw) : 0, eh = ph ? (pr.stereo === 'tb' ? ph / 2 : ph) : 0;
  const odd = pr.rot % 2 === 1;
  U.uPad.value.set(ew ? 2 / (odd ? eh : ew) : 0, eh ? 2 / (odd ? ew : eh) : 0);
  U.uSrcRot.value = pr.rot;
  const cov = pr.proj === 'eac' || p.d.type === 'youtube' ? [360, 180] : panoCoverage(pr.eyeAspect);   // YouTube 360 is always the full sphere
  U.uHf.value = (p.d.hfov || cov[0]) * Math.PI / 180; U.uVf.value = (p.d.vfov || cov[1]) * Math.PI / 180;
  U.uProj.value = pr.proj === 'eac' ? 1 : 0; U.uStereo.value = { mono: 0, tb: 1, sbs: 2 }[pr.stereo] || 0;
  if (roomText(p.d)) {
    // text in the room: its own picture, spread over the chosen angle across, centred where it is aimed
    const a = (pw && ph) ? pw / ph : (p.r.aspect || 4), hf = clamp(+p.d.across || 90, 5, 170) * Math.PI / 360;
    U.uHf.value = 2 * hf; U.uVf.value = 2 * Math.atan(Math.tan(hf) / a);
    U.uProj.value = 2; U.uZoom.value = 1; U.uStereo.value = 0; U.uSrcRot.value = 0; U.uPad.value.set(0, 0);
    U.uYaw.value = -(p.d.yaw || 0) * Math.PI / 180; U.uPitch.value = -(p.d.pitch || 0) * Math.PI / 180;
  } else if (p.d.as === 'game') {
    // the game's field of view, measured across (most games) or up and down, and the picture's shape give the rest
    const a = (pw && ph) ? pw / ph : (p.r.aspect || 16 / 9), f = clamp(+p.d.gfov || 100, 20, 175) * Math.PI / 360;
    const hf = p.d.gfovAxis === 'v' ? Math.atan(Math.tan(f) * a) : f;
    U.uHf.value = 2 * hf; U.uVf.value = 2 * Math.atan(Math.tan(hf) / a);
    U.uProj.value = 2; U.uZoom.value = 1; U.uStereo.value = 0; U.uSrcRot.value = 0;
  }
}
const blendOf = (d) => (d.type === 'visual' && d.visual && d.visual.blend) || 'normal';
const roomText = (d) => d.type === 'text' && d.place === 'room';
const seeThrough = (d) => !!(roomText(d) || (d.key && d.key.on) || (d.opacity ?? 1) < 0.999 || blendOf(d) !== 'normal');
// Add and Screen: black disappears and the bright parts light up what is underneath
function setBlend(mat, mode) {
  if (mode === 'add') { mat.blending = THREE.AdditiveBlending; }
  else if (mode === 'screen') { mat.blending = THREE.CustomBlending; mat.blendEquation = THREE.AddEquation; mat.blendSrc = THREE.OneMinusDstColorFactor; mat.blendDst = THREE.OneFactor; }
  else mat.blending = THREE.NormalBlending;
}

// ground: shadow catcher + soft stage disc (showcase) or grid (walk)
const groundShadow = new THREE.Mesh(new THREE.PlaneGeometry(400, 400).rotateX(-Math.PI / 2), new THREE.ShadowMaterial({ opacity: 0.35 }));
groundShadow.receiveShadow = true;
const stageTex = (() => {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const x = c.getContext('2d'); const g = x.createRadialGradient(128, 128, 0, 128, 128, 128);
  g.addColorStop(0, 'rgba(255,255,255,0.22)'); g.addColorStop(0.6, 'rgba(255,255,255,0.07)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 256, 256);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
})();
const stage = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: stageTex, transparent: true, depthWrite: false }));
stage.position.y = 0.002;
const grid = new THREE.GridHelper(200, 200, 0x445066, 0x2a3242);
grid.material.transparent = true; grid.material.opacity = 0.35;
roomGroup.add(groundShadow, stage);
world.add(grid);

// a camera that looks through a flat window from where the viewer stands
function surfaceCamera(cam, pa, pb, pc, pe, n = 0.03, f = 3000) {
  const vr = pb.clone().sub(pa).normalize(), vu = pc.clone().sub(pa).normalize();
  const vn = new THREE.Vector3().crossVectors(vr, vu).normalize();
  const va = pa.clone().sub(pe), vb = pb.clone().sub(pe), vc = pc.clone().sub(pe);
  const d = -va.dot(vn);
  cam.position.copy(pe);
  cam.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(vr, vu, vn));
  cam.updateMatrixWorld(true);
  cam.projectionMatrix.makePerspective(vr.dot(va) * n / d, vr.dot(vb) * n / d, vu.dot(vc) * n / d, vu.dot(va) * n / d, n, f);
  cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
}
const V = (a) => new THREE.Vector3(a[0], a[1], a[2]);

// ============================================================ loaders
const draco = new DRACOLoader().setDecoderPath('/engine/draco/');
const ktx2 = new KTX2Loader().setTranscoderPath('/engine/basis/').detectSupport(renderer);
const gltfLoader = new GLTFLoader().setDRACOLoader(draco).setKTX2Loader(ktx2).setMeshoptDecoder(MeshoptDecoder);
const texLoader = new THREE.TextureLoader();
function prepTex(t) {
  t.anisotropy = maxAniso; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
  t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.ClampToEdgeWrapping; t.needsUpdate = true;
  return t;
}
async function loadImage(rel) { return prepTex(await texLoader.loadAsync(contentUrl(rel))); }
async function loadModel(rel) {
  const url = contentUrl(rel);
  const ext = (rel.match(/\.[^.\/]+$/) || [''])[0].toLowerCase();
  let obj, animations = [];
  if (ext === '.glb' || ext === '.gltf') {
    const g = await gltfLoader.loadAsync(url); obj = g.scene; animations = g.animations || [];
  } else if (ext === '.obj') {
    const loader = new OBJLoader();
    const mtlRel = rel.replace(/\.obj$/i, '.mtl');
    try {
      const r = await fetch(contentUrl(mtlRel), { method: 'HEAD' });
      if (r.ok) {
        const ml = new MTLLoader(); ml.setResourcePath(contentUrl(rel.replace(/[^/]*$/, '')));
        const mats = await ml.loadAsync(contentUrl(mtlRel)); mats.preload(); loader.setMaterials(mats);
      }
    } catch (e) { /* no materials */ }
    obj = await loader.loadAsync(url);
  } else if (ext === '.fbx') {
    obj = await new FBXLoader().loadAsync(url); animations = obj.animations || [];
  } else if (ext === '.stl') {
    const geo = await new STLLoader().loadAsync(url); geo.computeVertexNormals();
    obj = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: 0xb8bcc6, metalness: 0.3, roughness: 0.45 }));
  } else if (ext === '.ply') {
    const geo = await new PLYLoader().loadAsync(url);
    const colors = !!geo.attributes.color;
    if (geo.index || (geo.attributes.normal && geo.attributes.position.count % 3 === 0 && !colors)) {
      if (!geo.attributes.normal) geo.computeVertexNormals();
      obj = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: colors ? 0xffffff : 0xb8bcc6, vertexColors: colors, roughness: 0.8 }));
    } else {
      geo.computeBoundingBox();
      const s = geo.boundingBox.getSize(new THREE.Vector3()).length();
      obj = new THREE.Points(geo, new THREE.PointsMaterial({ size: s / 600, vertexColors: colors, color: colors ? 0xffffff : 0xcfd6e6 }));
    }
  } else throw new Error('This 3D format is not supported. Use GLB, glTF, OBJ, FBX, STL or PLY.');
  obj.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = true; o.receiveShadow = true;
      const ms = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of ms) if (m && m.map) m.map.anisotropy = maxAniso;
    }
  });
  return { obj, animations };
}

// ============================================================ layout: which surfaces this window draws
// regions: { name: {x,y,w,h} } in canvas pixels. visible: [{ name, rect }] in window CSS pixels.
let regions = {}, visible = [];
let layoutAt = null;   // where the window was when the surfaces were placed
// where each display sits inside the canvas window, from the app (null in a normal window)
let placement = null;
if (SHELL && ROLE === 'span') {
  // a page shown directly may belong to another window once the screens are known, so the layers are looked at again
  window.cubeShell.onPlacement((p) => { if (JSON.stringify(p) !== JSON.stringify(placement)) { placement = p; resize(); setLayers(defs); } });
  window.cubeShell.placement().then((p) => { if (p) { placement = p; resize(); setLayers(defs); } });
}
let scale = 1;
const NOROT = () => ({ ...cfg, rot: {}, flip: {} });
function cornersOf(n) { return cornersFor(n, PREVIEW ? NOROT() : cfg); }
function computeLayout() {
  const P = PERF[cfg.perf] || PERF.balanced;
  const dpr = devicePixelRatio;
  scale = PREVIEW ? 1 : P.canvas;
  const Wc = Math.max(16, Math.round(innerWidth * dpr * scale)), Hc = Math.max(16, Math.round(innerHeight * dpr * scale));
  if (ROLE === 'main') {
    regions = tiledLayout(Wc, Hc, cfg).regions;
    visible = rigNames(cfg).map((n) => { const r = regions[n]; return { name: n, rect: { x: r.x / Wc * innerWidth, y: r.y / Hc * innerHeight, w: r.w / Wc * innerWidth, h: r.h / Hc * innerHeight } }; });
  } else if (ROLE === 'span') {
    // one window across the displays: each surface is drawn where its display sits inside the window. The app works
    // that out (as fractions of the window, in real pixels) and tells this page; a surface with no display draws nothing.
    layoutAt = [window.screenX, window.screenY];
    regions = {}; visible = [];
    if (placement) {
      for (const n of rigNames(cfg)) {
        const f = placement[n]; if (!f) continue;
        const sub = (cfg.sub && cfg.sub[n]) || [0, 0, 1, 1];
        const css = { x: (f[0] + sub[0] * f[2]) * innerWidth, y: (f[1] + sub[1] * f[3]) * innerHeight, w: sub[2] * f[2] * innerWidth, h: sub[3] * f[3] * innerHeight };
        visible.push({ name: n, rect: css });
        // each edge is rounded to a whole pixel, and the size is the gap between edges. Rounding the size itself can
        // leave a one-pixel black line between two screens that share a display.
        const px = (v) => Math.round(v * dpr * scale), left = px(css.x), top = px(css.y);
        regions[n] = { x: left, y: top, w: px(css.x + css.w) - left, h: px(css.y + css.h) - top };
      }
    } else {   // a normal window while the displays aren't all assigned: the surfaces side by side
      regions = tiledLayout(Wc, Hc, cfg).regions;
      visible = rigNames(cfg).map((n) => { const r = regions[n]; return { name: n, rect: { x: r.x / Wc * innerWidth, y: r.y / Hc * innerHeight, w: r.w / Wc * innerWidth, h: r.h / Hc * innerHeight } }; });
    }
  } else {
    regions = {};
    // the canvas, unfolded, fills the preview
    const rg = rigOf(cfg);
    for (const n of rg.names) { const c = rg.geo[n].canvas, left = Math.round(c[0] * Wc), top = Math.round(c[1] * Hc); regions[n] = { x: left, y: top, w: Math.round((c[0] + c[2]) * Wc) - left, h: Math.round((c[1] + c[3]) * Hc) - top }; }
    visible = [];
  }
  const size = renderer.getSize(new THREE.Vector2());
  if (size.x !== Wc || size.y !== Hc) renderer.setSize(Wc, Hc, false);
  const sm = P.shadow || 0;
  sun.castShadow = sm > 0;
  if (sm && sun.shadow.mapSize.x !== sm) { sun.shadow.mapSize.set(sm, sm); if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; } }
  renderer.shadowMap.type = P.soft ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
  EYE.fromArray(eyeOf(cfg));
  computeBuildLayout();
  dirty = true;
}
// the screens' areas in this window, for the mouse. The preview draws nothing over itself (its list of visible
// screens stays empty) but still needs to know where each screen is, as the unfolded canvas fills it.
function ptrRegions() {
  if (!PREVIEW) return visible;
  const rg = rigOf(cfg);
  return rg.names.map((n) => { const c = rg.geo[n].canvas; return { name: n, rect: { x: c[0] * innerWidth, y: c[1] * innerHeight, w: c[2] * innerWidth, h: c[3] * innerHeight } }; });
}
function wallRect() { const v = visible.find((x) => x.name === rigMaster(cfg)); return v ? v.rect : { x: 0, y: 0, w: innerWidth, h: innerHeight }; }

// Cube builds draw one canvas covering the back wall, floor and ceiling. The canvas window shows it where the
// screens are. The preview, while it plays everything itself, runs it hidden in a stacked layout and shows each part.
let BL = null, view = { sx: 1, sy: 1, tx: 0, ty: 0 };
function computeBuildLayout() {
  if (PREVIEW) { BL = stackLayout(cfg); view = { sx: 1, sy: 1, tx: 0, ty: 0 }; }
  else if (ROLE === 'span') {
    const regionsCss = {};
    for (const v of visible) regionsCss[v.name] = { x: Math.round(v.rect.x), y: Math.round(v.rect.y), w: Math.round(v.rect.w), h: Math.round(v.rect.h) };
    BL = { Wc: innerWidth, Hc: innerHeight, regions: withBackWall(cfg, regionsCss) };
    view = { sx: 1, sy: 1, tx: 0, ty: 0 };
  } else {
    const dpr = devicePixelRatio;
    BL = tiledLayout(Math.round(innerWidth * dpr), Math.round(innerHeight * dpr), cfg);
    view = { sx: 1 / dpr, sy: 1 / dpr, tx: 0, ty: 0 };
  }
  Object.assign($('world').style, { width: BL.Wc + 'px', height: BL.Hc + 'px', transform: `translate(${view.tx}px, ${view.ty}px) scale(${view.sx}, ${view.sy})` });
}

// ============================================================ layers
let defs = [];
const rt = new Map();
let testOn = false;
let fade = 0;
let muted = false;
let dirty = true;
const nav = { pos: new THREE.Vector3(), yaw: 0, v: { fwd: 0, strafe: 0, turn: 0, rise: 0 }, vt: 0, owner: null };

// layer adjustments, the same on every kind of layer
// cue transitions: dip to black, swap the layers while it is dark, wait for them to load, then come back up
let cueGen = 0;
// Cues fade to black, swap the layers, wait briefly for them to load, then fade back up. The fade is timed by the
// clock, not by drawn frames, so a cue always finishes on time even if the canvas is busy, hidden or covered.
const sleep = (ms) => new Promise((res) => setTimeout(res, ms));
async function fadeTo(to, ms, gen) {
  const from = fade, t0 = performance.now();
  for (;;) {
    if (gen !== cueGen) return false;
    const k = Math.min(1, (performance.now() - t0) / Math.max(1, ms));
    fade = from + (to - from) * (k * k * (3 - 2 * k));
    dirty = true;
    if (k >= 1) return true;
    await sleep(16);
  }
}
async function startCue(m) {
  const gen = ++cueGen;
  if (m.trans !== 'fade') { setLayers(m.layers || []); fade = 1; dirty = true; return; }
  const half = Math.max(50, (m.dur || 0.8) * 500);
  if (!(await fadeTo(0, half * fade, gen))) return;
  setLayers(m.layers || []);
  const t1 = performance.now();
  while (performance.now() - t1 < 4000 && defs.some((d) => { const r = rt.get(d.id); return r && !r.loaded && !r.error; })) { await sleep(60); if (gen !== cueGen) return; }
  await fadeTo(1, half, gen);
}
// Field of view for 360 layers: 100% is true perspective. Auto keeps true perspective when the screens surround the
// viewer (a room), and on flatter setups (a desk, a single wall) fits about 70 degrees top to bottom on the main
// screen, close to what YouTube's own player or the Igloo shows, so the picture does not look zoomed in.
let surroundAt = -1, surroundVal = false;
function surrounds() {
  if (surroundAt === settingsVersion) return surroundVal;
  surroundAt = settingsVersion;
  // how far round the viewer the screens reach, from the left-most to the right-most edge
  const rg = rigOf(cfg), az = [];
  for (const n of rg.names) {
    const g = rg.geo[n];
    for (let k = 0; k <= 8; k++) { const p = surfacePos(g, k / 8, 0.5); if (Math.abs(p[1] - EYE.y) < 50) az.push(Math.atan2(p[0] - EYE.x, -(p[2] - EYE.z))); }
  }
  surroundVal = az.length > 0 && (Math.max(...az) - Math.min(...az)) * 180 / Math.PI >= 150;
  return surroundVal;
}
function fovK(d) {
  if (d.fov) return clamp(d.fov / 100, 0.3, 4);
  if (surrounds()) return 1;
  const g = rigOf(cfg).geo[rigMaster(cfg)];
  const top = surfacePos(g, 0.5, 1), bot = surfacePos(g, 0.5, 0);
  const ang = (p) => Math.atan2(p[1] - EYE.y, Math.hypot(p[0] - EYE.x, p[2] - EYE.z));
  const v = ang(top) - ang(bot);
  return clamp((70 * Math.PI / 180) / Math.max(0.05, v), 1, 4);
}
function adjOf(d) { const a = d.adj || {}; return [(a.b || 0) / 100, 1 + (a.c || 0) / 100, 1 + (a.s || 0) / 100, (a.h || 0) * Math.PI / 180]; }
function cropOf(d) { const c = d.crop || [0, 0, 0, 0]; return c.map((x) => clamp((x || 0) / 100, 0, 0.45)); }
function hexRgb(hx) { const n = parseInt(String(hx || '#00ff00').replace('#', ''), 16) || 0; return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]; }
// ============================================================ direct pages
// On flat screens (a desk, one wall) a web page or game is best shown as a live window placed straight over the
// screens it covers: the browser draws it with no copying, and it gets the real mouse and keyboard. A game made for
// the Igloo then runs in its own desktop mode, with its own mouse look. In a room that surrounds the viewer, or on a
// curved, mapped or turned screen, the page has to be drawn through the engine instead so it can wrap and bend.
function directRect(d) {
  if (d.rect) return d.rect;
  return d.as === 'pano' ? rigOf(cfg).geo[rigMaster(cfg)].canvas : [0, 0.4, 1, 0.2];
}
function coveredScreens(rect) {
  const rg = rigOf(cfg);
  return rg.names.filter((n) => { const c = rg.geo[n].canvas; return !(rect[0] >= c[0] + c[2] || rect[0] + rect[2] <= c[0] || rect[1] >= c[1] + c[3] || rect[1] + rect[3] <= c[1]); });
}
function directSafe(d) {
  const ns = coveredScreens(directRect(d));
  // a page shown as itself cannot be bent, turned or flipped, so the screens under it must be flat, unmapped and upright
  return ns.length > 0 && ns.every((n) => !curvedSurface(n) && !pinsOf(cfg, n) && !(((cfg.rot && cfg.rot[n]) || 0) % 360) && !(cfg.flip && cfg.flip[n]));
}
// A web layer is an ordinary page, or a 360 game (an Igloo-style page). A 360 game is played as a flat game in its
// own desktop mode, or as 360 wrapped round the room. Auto: 360 when the screens surround the viewer, else flat.
function pageMode(d) {
  if (d.type !== 'web') return '';
  if (d.as !== 'pano') return 'page';
  const v = d.view || (d.display === 'direct' ? 'flat' : d.display === 'mapped' ? '360' : '');
  return v === 'flat' ? 'game' : v === '360' ? '360' : surrounds() ? '360' : 'game';
}
// A page shown directly is one frame, so with several canvas windows it lives in the window whose screen holds most of it
function ownsDirect(d) {
  if (!SPLIT || !d.rect) return true;
  const geo = rigOf(cfg).geo, [x, y, w, h] = d.rect;
  let best = null, most = 0;
  for (const n of rigNames(cfg)) {
    const c = geo[n] && geo[n].canvas; if (!c) continue;
    const a = Math.max(0, Math.min(x + w, c[0] + c[2]) - Math.max(x, c[0])) * Math.max(0, Math.min(y + h, c[1] + c[3]) - Math.max(y, c[1]));
    if (a > most) { most = a; best = n; }
  }
  return !best || !placement || !!placement[best];
}
function directMode(d) {
  const m = pageMode(d);
  if (!m || m === '360') return false;
  if (d.display === 'direct') return true;
  if (d.display === 'mapped') return false;
  return !surrounds() && directSafe(d);
}
function pageUrl(d) {
  let url = d.url || location.origin + contentUrl(d.src);
  if (pageMode(d) === 'game') url = /[?&]mode=/.test(url) ? url.replace(/([?&]mode=)[^&#]*/, '$1desktop') : url + (url.includes('?') ? '&' : '?') + 'mode=desktop';
  return url;
}
// where the page goes in this window: the box round every part of the screens it covers
function directBox(d) {
  const rect = directRect(d), rg = rigOf(cfg), e = 1e-4;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const n of coveredScreens(rect)) {
    const c = rg.geo[n].canvas;
    const u0 = Math.max(rect[0], c[0]) + e, u1 = Math.min(rect[0] + rect[2], c[0] + c[2]) - e;
    const v0 = Math.max(rect[1], c[1]) + e, v1 = Math.min(rect[1] + rect[3], c[1] + c[3]) - e;
    for (const [cu, cv] of [[u0, v0], [u1, v0], [u0, v1], [u1, v1]]) {
      const p = clientOfCanvas(cu, cv); if (!p) continue;
      x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]);
    }
  }
  if (!(x1 > x0 && y1 > y0)) return null;
  return { x: Math.round(x0), y: Math.round(y0), w: Math.round(x1 - x0), h: Math.round(y1 - y0) };
}
function frontDirect() {
  for (let i = defs.length - 1; i >= 0; i--) {
    const d = defs[i], r = rt.get(d.id);
    if (!r || !r.loaded || d.visible === false) continue;
    return r.direct && r.iframe ? r.iframe : null;
  }
  return null;
}
// Escape inside the page still gets out of the canvas, unless the game is holding the mouse (then it lets go first)
function hookDirectFrame(f) {
  f.addEventListener('load', () => {
    let win; try { win = f.contentWindow; if (!win.document) return; } catch (e) { return; }
    win.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape' || e.shiftKey || win.document.pointerLockElement) return;
      e.preventDefault(); e.stopImmediatePropagation();
      if (SHELL) window.cubeShell.hideCanvas();
    }, true);
    if (MASTER && !arranging() && frontDirect() === f) try { win.focus(); } catch (e) { /* ignore */ }
  });
}
// The size of a visual's picture. Whole room: a 360 picture as sharp as the screens, of which only the part on
// show is drawn. A box: the number of screen pixels it covers. The preview draws at half size.
function visualSize(d) {
  // a budget of pixels actually drawn, from the performance setting, so a visual never costs more than the card can take
  const P = PERF[cfg.perf] || PERF.balanced, budget = (P.detail >= 1 ? 3.5e6 : P.detail >= 0.75 ? 2.0e6 : 1.1e6) * (PREVIEW ? 0.25 : 1);
  const max = Math.min(8192, renderer.capabilities.maxTextureSize || 8192);
  if ((d.visual || {}).fill !== 'box') {
    const b = panoBand(d), frac = Math.max(0.05, (b[2] - b[0]) * (b[3] - b[1]));
    const want = panoPpd(d) * 360, cap = Math.sqrt(2 * budget / frac);
    const w = clamp(Math.ceil(Math.min(want, cap) / 64) * 64, 512, max);
    return [w, w / 2];
  }
  const [pw, ph] = webPageSize(d);
  const f = Math.min(1, Math.sqrt(budget / (pw * ph)));
  return [Math.max(16, Math.round(pw * f)), Math.max(16, Math.round(ph * f))];
}
// sound for visuals that react to it: the microphone or line-in, measured on the canvas window only
let sound = null;
function soundLevel() {
  if (PREVIEW) return 0;
  if (!sound) {
    sound = { level: 0, an: null, buf: null };
    navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } }).then((st) => {
      const ac = new AudioContext(), an = ac.createAnalyser();
      an.fftSize = 1024; ac.createMediaStreamSource(st).connect(an);
      sound.an = an; sound.buf = new Float32Array(an.fftSize);
    }).catch(() => { toast('Visuals cannot hear any sound: no microphone or line-in was found', 5000); });
  }
  if (sound.an) {
    sound.an.getFloatTimeDomainData(sound.buf);
    let s = 0; for (let i = 0; i < sound.buf.length; i++) s += sound.buf[i] * sound.buf[i];
    const rms = Math.min(1, Math.sqrt(s / sound.buf.length) * 4);
    sound.level += (rms - sound.level) * (rms > sound.level ? 0.5 : 0.08);   // quick to rise, slow to fall
  }
  return sound.level;
}
const visualFps = () => (PREVIEW && canvasOpen() ? 10 : 30);
function srcKey(d) { return [d.type === 'visual' ? 'vis-' + ((d.visual || {}).fill || 'room') : '', pageMode(d), directMode(d) ? (ownsDirect(d) ? 'direct' : 'away') : '', d.type === 'auto' || d.type === 'pano' || d.type === 'flat' ? 'media' : d.type, d.src, d.url, (d.files || []).join('|'), d.media, d.yt, d.type === 'web' ? (d.as === 'pano' ? 'pano' + (d.res || '') : 'flat') : ''].join('#'); }
// a short message in the middle of the main screen (canvas only)
function toast(msg, ms = 2500) {
  if (PREVIEW || !LEAD) return;
  const el = $('toast');
  const v = visible.find((x) => x.name === rigMaster(cfg)) || visible[0];
  if (v) { el.style.left = (v.rect.x + v.rect.w / 2) + 'px'; el.style.top = (v.rect.y + v.rect.h * 0.82) + 'px'; }
  el.textContent = msg; el.classList.add('on');
  clearTimeout(toast._h); toast._h = setTimeout(() => el.classList.remove('on'), ms);
}
function disposeRt(r) {
  if (!r) return;
  r.dead = true;
  if (r.live) { r.live.getTracks().forEach((t) => t.stop()); r.live = null; }
  if (r.vis) { r.vis.dispose(); r.vis = null; }
  if (r.page) { clearInterval(r.page.poll); if (r.page.frame) r.page.frame.remove(); if (r.pageStream) r.pageStream.getTracks().forEach((t) => t.stop()); r.page = null; }
  if (r.yt) {
    clearInterval(r.yt.poll);
    if (r.yt.frame) { r.yt.frame.remove(); r.video = null; }
    if (r.video && r.video.srcObject) r.video.srcObject = null;
  }
  if (r.video) { r.video.pause(); if (r.video.srcObject) r.video.srcObject = null; else { r.video.removeAttribute('src'); r.video.load(); } }
  if (r.tex) r.tex.dispose();
  if (r.slides) r.slides.texs.forEach((t) => t && t.dispose && t.dispose());
  if (r.iframe) r.iframe.remove();
  if (r.web) { stopWebStream(r); if (!SPLIT || LEAD) window.cubeShell.webDestroy(r.id); r.web = null; }
  if (r.pivot) { r.pivot.parent && r.pivot.parent.remove(r.pivot); r.pivot.traverse((o) => { if (o.geometry) o.geometry.dispose(); }); }
  dirty = true;
}
// One rule for every kind of content: the canvas window plays it. The preview plays it only while the canvas window
// is closed. While the canvas is open the preview shows the canvas window itself (see the mirror), so it loads nothing.
async function createRt(d) {
  const r = { id: d.id, key: srcKey(d), kind: d.type, loaded: false, error: '', aspect: 16 / 9, spin: { yaw: 0, pitch: 0, zoom: 0, auto: 0 } };
  rt.set(d.id, r);
  if (PREVIEW && !(await previewPlays(r))) { r.loaded = true; r.kind = 'none'; dirty = true; return; }
  if (r.dead) return;
  try {
    if (d.type === 'youtube') {
      await createYouTube(d, r);
      if (r.dead) return;
    } else if (d.type === 'visual') {
      r.vis = createVisual();
      const room = (d.visual || {}).fill !== 'box';
      r.kind = room ? 'pano' : 'flat';
      const [w, h] = visualSize(d);
      r.vis.update(renderer, d.visual || {}, w, h, performance.now(), 1000, null, 0);
      r.tex = r.vis.tex(); r.aspect = w / h; r.loaded = true;
    } else if (d.type === 'text' || d.type === 'colour') {
      drawGenerated(d, r);
      r.kind = roomText(d) ? 'pano' : 'flat'; r.loaded = true;
    } else if (d.type === 'camera' || d.type === 'screen') {
      await createLive(d, r);
      if (r.dead) return;
    } else if (d.type === 'web' && directMode(d) && !ownsDirect(d)) {
      r.kind = 'none'; r.loaded = true;   // another canvas window shows this page
    } else if (d.type === 'web' && directMode(d)) {
      r.direct = true; r.kind = 'flat';
      r.iframe = makeFrame(pageUrl(d), 'web'); r.iframe.classList.add('direct'); hookDirectFrame(r.iframe);
      r.loaded = true; placeFrames();
    } else if (d.type === 'web' && pageMode(d) === '360') {
      await createPanoPage(d, r);
      if (r.dead) return;
    } else if (d.type === 'web') {
      // the page runs in a hidden window of the app and arrives here as a picture, so it can go anywhere on the canvas
      if (!WEB) throw new Error('Web pages need the Engine³ desktop app.');
      const [pw, ph] = webPageSize(d);
      r.web = { w: pw, h: ph, url: pageUrl(d), zoom: d.zoom || 100, stream: null };
      r.tex = makeWebTexture(pw, ph);
      r.aspect = pw / ph; r.kind = 'flat'; r.swap = 1;
      // with several canvas windows the lead makes the page, and every window shows its picture
      const page = { id: d.id, url: r.web.url, width: pw, height: ph, zoom: r.web.zoom / 100 };
      if (!SPLIT || LEAD) await window.cubeShell.webCreate({ ...page, stream: WEB_STREAM });
      if (WEB_STREAM && !(await startWebStream(d.id, r)) && !r.dead && (!SPLIT || LEAD)) {
        await window.cubeShell.webCreate({ ...page, stream: false });   // no stream: have the app send raw frames
      }
      if (r.dead) return;
      r.loaded = true;
    } else if (d.type === 'cube' && !buildsFit(cfg)) {
      throw new Error('Cube builds were made for the older one-wall layout and do not run on this setup yet.');
    } else if (d.type === 'cube') {
      // a cube build is one hidden frame covering every surface
      r.iframe = makeFrame(cubeSrc(d), 'cube');
      r.loaded = true; placeFrames();
    } else if (d.type === 'model') {
      const { obj, animations } = await loadModel(d.src);
      if (r.dead) return;
      const box = new THREE.Box3().setFromObject(obj);
      r.box = box; r.size0 = box.getSize(new THREE.Vector3()); r.center0 = box.getCenter(new THREE.Vector3());
      r.obj = obj; r.pivot = new THREE.Group(); r.inner = new THREE.Group();
      r.inner.add(obj); r.pivot.add(r.inner);
      if (animations.length) { r.mixer = new THREE.AnimationMixer(obj); animations.forEach((a) => r.mixer.clipAction(a).play()); }
      r.loaded = true;
    } else if (d.media === 'slides') {
      const i0 = clamp(d.slide | 0, 0, d.files.length - 1);   // a cue can start the deck part-way through
      r.slides = { files: d.files, index: i0, texs: [] };
      r.slides.texs[i0] = await loadImage(d.files[i0]);
      r.aspect = r.slides.texs[i0].image.width / r.slides.texs[i0].image.height;
      r.kind = 'flat'; r.loaded = true;
      preloadSlide(r, i0 + 1); preloadSlide(r, i0 - 1);
    } else if (d.media === 'video') {
      const v = document.createElement('video');
      v.src = contentUrl(d.src); v.loop = d.loop !== false; v.playsInline = true; v.preload = 'auto'; v.volume = cfg.volume; v.muted = muted || !!d.muted;
      await new Promise((res, rej) => {
        v.addEventListener('loadeddata', res, { once: true });
        v.addEventListener('error', () => rej(new Error('This video format could not be played. Try H.264 MP4.')), { once: true });
      });
      if (r.dead) { v.removeAttribute('src'); return; }
      try { await v.play(); } catch (e) { v.muted = true; try { await v.play(); } catch (e2) { /* ignore */ } }
      r.video = v; r.aspect = v.videoWidth / v.videoHeight;
      r.tex = prepTex(new THREE.VideoTexture(v));
      r.tex.generateMipmaps = false; r.tex.minFilter = THREE.LinearFilter;   // mipmapping a 4K video every frame is expensive
      r.loaded = true;
    } else {
      r.tex = await loadImage(d.src);
      if (r.dead) return;
      r.aspect = r.tex.image.width / r.tex.image.height; r.loaded = true;
    }
    if (d.type === 'auto') r.kind = Math.abs(r.aspect - 2) < 0.04 ? 'pano' : 'flat';
    if (d.type === 'pano' || d.type === 'flat') r.kind = d.type;
    if (d.type === 'youtube') r.kind = d.as === 'flat' ? 'flat' : 'pano';
    if (d.type === 'camera' || d.type === 'screen') r.kind = d.as === 'pano' || d.as === 'game' ? 'pano' : 'flat';
    if (r.kind === 'model' && modelOpts(d).mode === 'walk') resetWalk(d, r);
  } catch (e) {
    r.error = (e && e.message) || 'Could not load this item';
    toast(`${d.name}: ${r.error}`, 6000);
  }
  dirty = true;
  if (MASTER) postStatus();
}
// ============================================================ text and colour layers
// drawn into a picture that is sized to the layer's box on the canvas, so the text keeps its shape
const genKey = (d) => JSON.stringify([d.type, d.text, d.colour, d.place, d.rect && d.type === 'text' && !roomText(d) ? d.rect.map((x) => +x.toFixed(3)) : null]);
function drawGenerated(d, r) {
  r.genKey = genKey(d);
  const c = document.createElement('canvas');
  const g = c.getContext('2d');
  if (d.type === 'colour') {
    const o = d.colour || {};
    c.width = 512; c.height = 512;
    if (o.mode === 'gradient') {
      const a = ((o.angle ?? 90) - 90) * Math.PI / 180, R = 362;
      const gr = g.createLinearGradient(256 - Math.cos(a) * R, 256 - Math.sin(a) * R, 256 + Math.cos(a) * R, 256 + Math.sin(a) * R);
      gr.addColorStop(0, o.c1 || '#1a2a44'); gr.addColorStop(1, o.c2 || '#000000');
      g.fillStyle = gr;
    } else g.fillStyle = o.c1 || '#1a2a44';
    g.fillRect(0, 0, 512, 512);
    r.aspect = 1;
  } else {
    const o = d.text || {};
    const lines = String(o.value ?? 'Text').split('\n');
    const weight = o.bold === false ? 400 : 600;
    const font = (px) => `${weight} ${px}px "Segoe UI", system-ui, sans-serif`;
    const room = roomText(d);
    let aspect;
    if (room) {
      // in the room the picture takes the shape of the words, and its size is set by the angle it covers
      g.font = font(100);
      const wide = Math.max(1, ...lines.map((ln) => g.measureText(ln).width));
      aspect = clamp((wide + 40 + (o.panel ? 60 : 0)) / (lines.length * 120 + 40), 0.1, 20);
    } else {
      const { W, T } = canvasDims(cfg);
      const rect = d.rect || [0, 0.4, 1, 0.2];
      aspect = clamp((rect[2] * W) / Math.max(1e-3, rect[3] * T), 0.1, 20);
    }
    c.width = Math.round(aspect >= 1 ? 2560 : 2560 * aspect); c.height = Math.round(aspect >= 1 ? 2560 / aspect : 2560);
    if (o.panel) { g.fillStyle = 'rgba(16,16,16,0.82)'; g.fillRect(0, 0, c.width, c.height); g.fillStyle = o.accent || '#4d7fa8'; g.fillRect(0, 0, Math.max(6, c.width * 0.004), c.height); }
    const pad = (room ? c.height * 0.15 / lines.length : c.height * 0.12) + (o.panel ? c.width * 0.02 : 0);
    // the biggest size that fits, unless a size was chosen (in the room the angle across sets the size)
    let px = (o.size || 0) > 0 && !room ? o.size / 100 * c.height : c.height;
    const fits = (p0) => { g.font = font(p0); return lines.every((ln) => g.measureText(ln).width <= c.width - 2 * pad) && p0 * 1.2 * lines.length <= c.height - 2 * pad * 0.6; };
    if (!(o.size > 0) || room) while (px > 8 && !fits(px)) px *= 0.94;
    g.font = font(px); g.fillStyle = o.color || '#e6e6e6'; g.textBaseline = 'middle';
    const align = o.align || 'center';
    g.textAlign = align;
    const x = align === 'left' ? pad : align === 'right' ? c.width - pad : c.width / 2;
    const lh = px * 1.2, y0 = c.height / 2 - (lines.length - 1) * lh / 2;
    lines.forEach((ln, i) => g.fillText(ln, x, y0 + i * lh));
    r.aspect = c.width / c.height;
  }
  if (r.tex) r.tex.dispose();
  r.tex = new THREE.CanvasTexture(c); r.tex.colorSpace = THREE.SRGBColorSpace;
  dirty = true;
}

// ============================================================ 360 web pages (Igloo games and other pages that draw a 360 picture)
// The page runs in a hidden frame behind the canvas, in Igloo mode, so it draws a 2:1 equirectangular picture.
// That picture is wrapped round the room like a 360 video. Clicks on the screens are turned back into the point
// of the page's picture in that direction, so the page's own click handling works unchanged.
function pageCanvas(doc) {
  let best = null;
  for (const c of doc.querySelectorAll('canvas')) if (c.width * c.height > (best ? best.width * best.height : 0) && c.offsetParent !== null) best = c;
  return best;
}
// Auto detail for a 360 page: no sharper than the screens can show. The sharpest screen's pixels per degree sets
// the picture (360° across) and the game's cube camera (90° a face), so small setups never pay for an 8K render.
function panoPageAuto(d) {
  const P = PERF[cfg.perf] || PERF.balanced, rg = rigOf(cfg), eye = eyeOf(cfg);
  let ppd = 6;
  for (const n of rg.names) {
    const g = rg.geo[n], px = surfacePx(cfg, n), sub = (cfg.sub && cfg.sub[n]) || [0, 0, 1, 1];
    const dir = (p) => { const v = [p[0] - eye[0], p[1] - eye[1], p[2] - eye[2]], l = Math.hypot(...v) || 1; return v.map((c) => c / l); };
    const a = dir(surfacePos(g, 0, 0.5)), m = dir(surfacePos(g, 0.5, 0.5)), b = dir(surfacePos(g, 1, 0.5));
    const ang = (p, q) => Math.acos(Math.max(-1, Math.min(1, p[0] * q[0] + p[1] * q[1] + p[2] * q[2])));
    const deg = (ang(a, m) + ang(m, b)) * 180 / Math.PI;
    if (deg > 1) ppd = Math.max(ppd, px[0] * sub[2] * P.detail / deg);
  }
  ppd /= fovK(d);   // on a desk the picture is shown zoomed out, so each screen pixel covers more of it
  const strong = P.detail >= 1;
  const W = clamp(Math.ceil(ppd * 360 / 512) * 512, 2048, strong ? 7680 : 3072);
  const cube = clamp(Math.ceil(ppd * 90 / 256) * 256, 768, strong ? 2048 : 1536);
  return [W, W / 2, cube];
}
async function createPanoPage(d, r) {
  let url = d.url || location.origin + contentUrl(d.src);
  // Igloo mode, and a cube camera sharp enough for the detail chosen (unless the address already sets them)
  const [W, H, cubeRes] = d.res === 'max' ? [7680, 3840, 2048] : d.res === 'high' ? [4096, 2048, 2048] : d.res === 'low' ? [2048, 1024, 1024] : d.res === 'std' ? [3072, 1536, 1536] : panoPageAuto(d);
  const add = (k, v) => { if (!new RegExp('[?&]' + k + '=').test(url)) url += (url.includes('?') ? '&' : '?') + k + '=' + v; };
  add('mode', 'igloo'); add('cube', cubeRes);
  const f = document.createElement('iframe');
  f.allow = 'autoplay; fullscreen';
  f.name = 'cube-page';
  Object.assign(f.style, { position: 'fixed', left: '0px', top: '0px', width: W + 'px', height: H + 'px', border: '0', zIndex: '-1', pointerEvents: 'none', background: '#000' });
  f.src = url;
  document.body.append(f);
  r.page = { frame: f, W, H, canvas: null, poll: 0 };
  const t0 = performance.now();
  let c = null;
  while (!r.dead && !c) {
    let doc = null;
    try { doc = f.contentDocument; } catch (e) { doc = null; }
    if (doc && doc.readyState !== 'loading') { const k = pageCanvas(doc); if (k && k.width > 64) c = k; }
    if (!c && performance.now() - t0 > 25000) throw new Error(doc ? 'The page did not draw a 360 picture. It needs a full-window canvas, like the Igloo games have.' : 'The page could not be opened.');
    if (!c) await new Promise((res) => setTimeout(res, 250));
  }
  if (r.dead) return;
  r.page.cull = { on: true, none: false, rect: null, gen: 0, key: '' };
  try { hookGL(f.contentWindow, r.page.cull); } catch (e) { /* another address: drawn in full */ }
  usePageCanvas(r, c);
  r.page.poll = setInterval(() => {   // the page may replace its canvas (a new level, a resize)
    let doc = null; try { doc = f.contentDocument; } catch (e) { return; }
    const k = doc && pageCanvas(doc);
    if (k && k !== r.page.canvas) usePageCanvas(r, k);
    try { if (f.contentWindow.__cubeCull !== r.page.cull) { r.page.cull.key = ''; hookGL(f.contentWindow, r.page.cull); } } catch (e) { /* ignore */ }   // reloaded
  }, 1000);
  r.kind = 'pano'; r.loaded = true;
}
// ---- only draw what the screens show
// A 360 game draws a whole 360 picture (and its bloom) even where no screen is looking. The page is on our own
// address, so the engine can listen in on its drawing calls without changing the game: the 360 picture is only
// drawn over the part the screens show, and a hidden game draws nothing at all. The six cube views are always
// drawn in full, because a game may turn its own camera and the engine cannot tell which of them it needs.
function hookGL(win, cull) {
  win.__cubeCull = cull;
  if (!win.__cubeRaf) {   // counts the game's own frames, for the performance stats
    win.__cubeRaf = true;
    const raf = win.requestAnimationFrame.bind(win);
    win.requestAnimationFrame = (cb) => raf((t) => {
      const c = win.__cubeCull; if (c) c.frames = (c.frames || 0) + 1;
      cb(t);
      if (c && c.onFrame) c.onFrame();   // the frame is complete and still in the canvas: the engine takes it now
    });
  }
  for (const C of [win.WebGL2RenderingContext, win.WebGLRenderingContext]) {
    if (!C || C.prototype.__cubeHooked) continue;
    const P = C.prototype; P.__cubeHooked = true;
    const o = {};
    for (const k of ['bindFramebuffer', 'framebufferTexture2D', 'drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced', 'drawRangeElements', 'clear', 'viewport', 'enable', 'disable', 'scissor']) o[k] = P[k];
    const FB = 0x8D40, SC = 0x0C11, CUBE0 = 0x8515;
    const faces = new WeakMap();
    const faceOf = (gl, fb) => {
      if (!fb) return -1;
      let f = faces.get(fb);
      if (f === undefined) {
        f = -1;
        try {
          if (gl.getFramebufferAttachmentParameter(FB, 0x8CE0, 0x8CD0) === 0x1702) {   // colour attachment is a texture
            const cf = gl.getFramebufferAttachmentParameter(FB, 0x8CE0, 0x8CD3);       // which cube side, 0 if none
            if (cf >= CUBE0 && cf < CUBE0 + 6) f = cf - CUBE0;
          }
        } catch (e) { f = -1; }
        faces.set(fb, f);
      }
      return f;
    };
    const st = (gl) => gl.__cs || (gl.__cs = { face: -1, vp: [0, 0, 1, 1], sc: false, sr: [0, 0, 1, 1], key: '' });
    P.bindFramebuffer = function (t, fb) { o.bindFramebuffer.call(this, t, fb); if (t === FB || t === 0x8CA9) { const s = st(this); s.fbo = fb; s.face = faceOf(this, fb); s.key = ''; } };
    // three.js attaches the cube side it is about to draw to each time it switches to it
    P.framebufferTexture2D = function (t, att, tt, tex, lvl) {
      o.framebufferTexture2D.call(this, t, att, tt, tex, lvl);
      if (att !== 0x8CE0) return;
      const s = st(this), f = tt >= CUBE0 && tt < CUBE0 + 6 ? tt - CUBE0 : -1;
      if (s.fbo) faces.set(s.fbo, f);
      s.face = f; s.key = '';
    };
    P.viewport = function (x, y, w, h) { o.viewport.call(this, x, y, w, h); const s = st(this); s.vp = [x, y, w, h]; s.key = ''; };
    P.enable = function (c) { if (c === SC) { const s = st(this); s.sc = true; s.key = ''; } return o.enable.call(this, c); };
    P.disable = function (c) { if (c === SC) { const s = st(this); s.sc = false; s.key = ''; } return o.disable.call(this, c); };
    P.scissor = function (x, y, w, h) { const s = st(this); s.sr = [x, y, w, h]; s.key = ''; return o.scissor.call(this, x, y, w, h); };
    // false: skip this draw. Otherwise clip it to the part of the 360 picture on show.
    const prep = (gl) => {
      const c = win.__cubeCull, s = st(gl);
      if (!c || !c.on) { if (s.key !== 'off') { s.key = 'off'; s.sc ? o.enable.call(gl, SC) : o.disable.call(gl, SC); o.scissor.apply(gl, s.sr); } return true; }
      if (c.none) return false;
      if (s.face >= 0) {
        if (s.key !== 'cube') { s.key = 'cube'; s.sc ? o.enable.call(gl, SC) : o.disable.call(gl, SC); o.scissor.apply(gl, s.sr); }
        return true;
      }
      const key = c.gen + ':' + s.vp.join(',');
      if (s.key === key) return true;
      s.key = key;
      const [x, y, w, h] = s.vp, cw = gl.drawingBufferWidth, ch = gl.drawingBufferHeight;
      // the 360 picture and the bloom steps: the whole canvas, or the same shape at a half, a quarter...
      let full = false;
      for (let k = 0; k < 7 && !full; k++) full = Math.abs(w - (cw >> k)) <= 1 && Math.abs(h - (ch >> k)) <= 1;
      if (!full || !c.rect || s.sc) { s.sc ? o.enable.call(gl, SC) : o.disable.call(gl, SC); o.scissor.apply(gl, s.sr); return true; }
      const [u0, v0, u1, v1] = c.rect;
      o.enable.call(gl, SC);
      o.scissor.call(gl, Math.floor(x + u0 * w), Math.floor(y + v0 * h), Math.ceil((u1 - u0) * w) + 1, Math.ceil((v1 - v0) * h) + 1);
      return true;
    };
    for (const k of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced', 'drawRangeElements', 'clear']) {
      if (!o[k]) continue;
      const f = o[k];
      P[k] = function () { if (!prep(this)) return; const c = win.__cubeCull; if (c && c.count) c.count[st(this).face + 1]++; return f.apply(this, arguments); };
    }
  }
}
// which part of the 360 picture the screens show, from the same sums the screens use
let cullGen = 1;
// The part of a 360 picture [u0, v0, u1, v1] the screens show, for a layer's turn, tilt and field of view.
const bandCache = new Map();
function panoBand(d) {
  const zoom = fovK(d), yaw = (d.yaw || 0) * Math.PI / 180, pitch = (d.pitch || 0) * Math.PI / 180;
  const key = `${settingsVersion}:${zoom}:${yaw}:${pitch}`;
  if (bandCache.has(key)) return bandCache.get(key);
  const rg = rigOf(cfg), lons = [];
  let la0 = 9, la1 = -9;
  const cp = Math.cos(pitch), sp = Math.sin(pitch);
  for (const n of rg.names) {
    const g = rg.geo[n];
    for (let i = 0; i <= 16; i++) for (let j = 0; j <= 10; j++) {
      const p = surfacePos(g, i / 16, j / 10);
      let x = p[0] - EYE.x, y = p[1] - EYE.y, z = p[2] - EYE.z;
      const l = Math.hypot(x, y, z) || 1; x /= l; y /= l; z /= l;
      if (zoom !== 1) {
        const lo = Math.atan2(x, -z) * zoom, la = clamp(Math.asin(clamp(y, -1, 1)) * zoom, -Math.PI / 2, Math.PI / 2);
        x = Math.cos(la) * Math.sin(lo); y = Math.sin(la); z = -Math.cos(la) * Math.cos(lo);
      }
      const ey = y * cp - z * sp, ez = y * sp + z * cp;
      const lon = Math.atan2(x, -ez) + yaw, lat = Math.asin(clamp(ey, -1, 1));
      lons.push(lon); la0 = Math.min(la0, lat); la1 = Math.max(la1, lat);
    }
  }
  // the narrowest band round the circle that holds every direction, plus a margin
  const TAU = Math.PI * 2, mg = 12 * Math.PI / 180;
  const a = lons.map((x) => ((x % TAU) + TAU) % TAU).sort((p, q) => p - q);
  let gap = 0, at = 0;
  for (let i = 0; i < a.length; i++) { const nx = i + 1 < a.length ? a[i + 1] : a[0] + TAU, g = nx - a[i]; if (g > gap) { gap = g; at = i; } }
  const span = TAU - gap;
  const lat0 = Math.max(-Math.PI / 2, la0 - mg), lat1 = Math.min(Math.PI / 2, la1 + mg);
  const v0 = lat0 / Math.PI + 0.5, v1 = lat1 / Math.PI + 0.5;
  let rect;
  if (!lons.length) rect = [0, 0, 1, 1];
  else if (span + 2 * mg >= TAU * 0.95) rect = [0, v0, 1, v1];
  else {
    const start = (at + 1 < a.length ? a[at + 1] : a[0]) - mg;      // lon where the band starts, going east
    let u0 = (start / TAU + 0.5) % 1;
    if (u0 < 0) u0 += 1;
    const u1 = u0 + (span + 2 * mg) / TAU;
    rect = u1 <= 1 ? [u0, v0, u1, v1] : [0, v0, 1, v1];          // a band across the seam: draw the full width
  }
  if (bandCache.size > 50) bandCache.clear();
  bandCache.set(key, rect);
  return rect;
}
function updateCull(d, r, showing) {
  const c = r.page && r.page.cull; if (!c) return;
  if (!showing) { if (!c.none) { c.none = true; c.gen = ++cullGen; } return; }
  const rect = panoBand(d);
  if (rect === c.rect && !c.none) return;
  c.none = false; c.gen = ++cullGen; c.on = true; c.rect = rect;
}
// pixels per degree the screens need from a 360 picture: the sharpest screen, allowing for the field of view
function panoPpd(d) {
  const rg = rigOf(cfg), eye = eyeOf(cfg);
  let ppd = 4;
  for (const n of rg.names) {
    const g = rg.geo[n], px = surfacePx(cfg, n), sub = (cfg.sub && cfg.sub[n]) || [0, 0, 1, 1];
    const dir = (p) => { const v = [p[0] - eye[0], p[1] - eye[1], p[2] - eye[2]], l = Math.hypot(...v) || 1; return v.map((c) => c / l); };
    const a = dir(surfacePos(g, 0, 0.5)), m = dir(surfacePos(g, 0.5, 0.5)), b = dir(surfacePos(g, 1, 0.5));
    const ang = (p, q) => Math.acos(Math.max(-1, Math.min(1, p[0] * q[0] + p[1] * q[1] + p[2] * q[2])));
    const deg = (ang(a, m) + ang(m, b)) * 180 / Math.PI;
    if (deg > 1) ppd = Math.max(ppd, px[0] * sub[2] / deg);
  }
  return ppd / fovK(d);
}
// WebGL games clear their picture once it is on screen, so copying the canvas from outside gets nothing.
// A capture stream takes each frame as it is shown, so the picture comes through a video element instead.
function usePageCanvas(r, c) {
  r.page.canvas = c;
  r.aspect = c.width / c.height;
  if (r.pageStream) r.pageStream.getTracks().forEach((t) => t.stop());
  r.pageStream = null;
  // A page on our own address: copy each finished frame straight from its canvas into the engine's texture, on the
  // graphics card, the moment the game has drawn it (before the browser clears it). No video capture is involved.
  let hooked = false; try { hooked = r.page.frame.contentWindow.__cubeCull === r.page.cull; } catch (e) { hooked = false; }
  if (hooked) {
    if (r.video) { r.video.srcObject = null; r.video = null; }
    if (r.tex) r.tex.dispose();
    r.tex = prepTex(new THREE.Texture(c)); r.tex.generateMipmaps = false; r.tex.minFilter = THREE.LinearFilter;
    r.page.cull.onFrame = () => {
      if (r.dead || !r.tex || r.tex.image !== c || !c.width) return;
      r.tex.needsUpdate = true;
      try { renderer.initTexture(r.tex); } catch (e) { /* drawn on the next picture instead */ }
      dirty = true;
    };
    return;
  }
  // another address: the picture comes through a capture stream instead
  if (r.page.cull) r.page.cull.onFrame = null;
  try { r.pageStream = c.captureStream(); } catch (e) { r.pageStream = null; }
  if (!r.pageStream) return;
  const v = r.video || document.createElement('video');
  v.muted = true; v.playsInline = true; v.autoplay = true;
  v.srcObject = r.pageStream; v.play().catch(() => {});
  if (r.video !== v) {
    r.video = v;
    if (r.tex) r.tex.dispose();
    r.tex = prepTex(new THREE.VideoTexture(v)); r.tex.generateMipmaps = false; r.tex.minFilter = THREE.LinearFilter;
  }
}
// the 360 page in front, if it is the 3D item showing
function frontPage() {
  for (let i = defs.length - 1; i >= 0; i--) {
    const d = defs[i], r = rt.get(d.id);
    if (!r || !r.loaded || d.visible === false) continue;
    if (r.kind === 'model') return null;
    if (r.kind === 'pano') return r.page ? { d, r } : null;
  }
  return null;
}
// a point in this window -> where that direction lands in the page's picture (page CSS pixels)
function pagePointAt(x, y, d, r) {
  for (const v of ptrRegions()) {
    const R = v.rect;
    if (x < R.x || x > R.x + R.w || y < R.y || y > R.y + R.h) continue;
    const st = stAt(cfg, v.name, (x - R.x) / R.w, 1 - (y - R.y) / R.h);
    const P = new THREE.Vector3(...surfacePos(rigOf(cfg).geo[v.name], st[0], st[1]));
    let dir = P.sub(EYE).normalize();
    const k = fovK(d);
    if (k !== 1) {
      const lo = Math.atan2(dir.x, -dir.z) * k, la = clamp(Math.asin(clamp(dir.y, -1, 1)) * k, -Math.PI / 2, Math.PI / 2);
      dir = new THREE.Vector3(Math.cos(la) * Math.sin(lo), Math.sin(la), -Math.cos(la) * Math.cos(lo));
    }
    const pt = (d.pitch || 0) * Math.PI / 180, cp = Math.cos(pt), sp = Math.sin(pt);
    const e = [dir.x, dir.y * cp - dir.z * sp, dir.y * sp + dir.z * cp];
    let lon = Math.atan2(e[0], -e[2]) + (d.yaw || 0) * Math.PI / 180;
    const lat = Math.asin(clamp(e[1], -1, 1));
    let pu = lon / (2 * Math.PI) + 0.5; pu -= Math.floor(pu);
    const pv = 0.5 - lat / Math.PI;
    return { x: pu * r.page.W, y: pv * r.page.H };
  }
  return null;
}
function forwardToFrame(frame, m) {
  let doc; try { doc = frame.contentDocument; } catch (e) { return; }
  if (!doc) return;
  const target = doc.elementFromPoint(m.x, m.y) || doc.body;
  const win = frame.contentWindow;
  const base = { bubbles: true, cancelable: true, composed: true, clientX: m.x, clientY: m.y, screenX: m.x, screenY: m.y, button: m.button || 0, buttons: m.buttons || 0, view: win };
  const P = win.PointerEvent || PointerEvent, M = win.MouseEvent || MouseEvent;
  const pe = (type) => new P(type, { ...base, pointerId: 1, pointerType: 'mouse', isPrimary: true });
  if (m.type === 'down') { target.dispatchEvent(pe('pointerdown')); target.dispatchEvent(new M('mousedown', base)); }
  else if (m.type === 'move') { target.dispatchEvent(pe('pointermove')); target.dispatchEvent(new M('mousemove', base)); }
  else if (m.type === 'up') { target.dispatchEvent(pe('pointerup')); target.dispatchEvent(new M('mouseup', base)); if (!m.button) target.dispatchEvent(new M('click', base)); }
  else if (m.type === 'wheel') target.dispatchEvent(new (win.WheelEvent || WheelEvent)('wheel', { ...base, deltaY: m.deltaY || 0 }));
}
function forwardKey(frame, e, type) {
  let win; try { win = frame.contentWindow; if (!win.document) return; } catch (err) { return; }
  const K = win.KeyboardEvent || KeyboardEvent;
  const make = (t) => {
    const ev = new K(t, { key: e.key, code: e.code, location: e.location, repeat: e.repeat, shiftKey: e.shiftKey, ctrlKey: e.ctrlKey, altKey: e.altKey, metaKey: e.metaKey, bubbles: true, cancelable: true, view: win });
    // the browser leaves the old number codes at 0 on made-up key events, and many games still read them
    const kc = e.keyCode || 0, cc = t === 'keypress' ? (e.key.length === 1 ? e.key.charCodeAt(0) : 13) : 0;
    Object.defineProperty(ev, 'keyCode', { get: () => (t === 'keypress' ? cc : kc) });
    Object.defineProperty(ev, 'which', { get: () => (t === 'keypress' ? cc : kc) });
    Object.defineProperty(ev, 'charCode', { get: () => cc });
    return ev;
  };
  const target = win.document.activeElement && win.document.activeElement !== win.document.body ? win.document.activeElement : (win.document.body || win.document.documentElement);
  target.dispatchEvent(make(type));
  // older games listen for keypress as well
  if (type === 'keydown' && (e.key.length === 1 || e.key === 'Enter') && !e.ctrlKey && !e.metaKey) target.dispatchEvent(make('keypress'));
}

// ============================================================ camera and screen layers
// A camera, capture card or captured window is opened by whichever window is playing the content, so never twice.
async function createLive(d, r) {
  let stream;
  try {
    if (d.type === 'screen') {
      stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { mandatory: { chromeMediaSource: 'desktop', chromeMediaSourceId: d.source, maxWidth: 3840, maxHeight: 2160, maxFrameRate: 60 } } });
    } else {
      const v = { width: { ideal: 3840 }, height: { ideal: 2160 }, frameRate: { ideal: 30 } };
      stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: d.device ? { ...v, deviceId: { exact: d.device } } : v });
    }
  } catch (e) {
    throw new Error(d.type === 'screen' ? 'That window or screen could not be captured. It may have been closed. Pick it again.'
      : 'The camera could not be opened. It may be unplugged or in use by another program.');
  }
  if (r.dead) { stream.getTracks().forEach((t) => t.stop()); return; }
  const v = document.createElement('video');
  v.muted = true; v.playsInline = true; v.srcObject = stream;
  await new Promise((res) => { v.onloadeddata = res; setTimeout(res, 5000); });
  v.play().catch(() => {});
  r.video = v; r.live = stream;
  const upd = () => { if (v.videoWidth) { r.aspect = v.videoWidth / v.videoHeight; dirty = true; } };
  upd(); v.addEventListener('resize', upd);
  r.tex = prepTex(new THREE.VideoTexture(v)); r.tex.generateMipmaps = false; r.tex.minFilter = THREE.LinearFilter;
  stream.getVideoTracks()[0].addEventListener('ended', () => { r.error = d.type === 'screen' ? 'The captured window was closed.' : 'The camera was disconnected.'; postStatus(); });
  r.loaded = true;
}

// ============================================================ YouTube (desktop app only)
// Like Igloo's YouTube player: the normal YouTube embed plays in a hidden frame behind the canvas, adverts included,
// and the engine draws the frames of its video onto the cube with the right 360 projection.
// The desktop app turns off the cross-origin wall for the canvas window so the engine can reach that video.
// ---- is the canvas window open? The preview hears its status messages, and a goodbye when it closes.
let canvasSeen = 0;
const previewBorn = performance.now();
// The canvas says when it closes. Until then a busy canvas that is slow to report still counts as open, so the
// preview never starts a second copy of a game or video alongside it.
const canvasOpen = () => canvasSeen > 0 && performance.now() - canvasSeen < 10000;
// ---- the mirror: while the canvas window is open, the preview shows the canvas window itself (captured by the control
// panel), cut back into its surfaces and turned the right way up. Then every kind of content looks the same here as on the screens.
const canvasLayouts = new Map();   // canvas window group -> { win, vis }
const mirrorTex = new Map();
const mirrorMat = new THREE.ShaderMaterial({
  uniforms: { uTex: { value: null }, uRect: { value: new THREE.Vector4(0, 0, 1, 1) }, uQ0: { value: new THREE.Vector2() }, uQ1: { value: new THREE.Vector2() }, uQ2: { value: new THREE.Vector2() }, uQ3: { value: new THREE.Vector2() } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
  fragmentShader: `uniform sampler2D uTex; uniform vec4 uRect; uniform vec2 uQ0, uQ1, uQ2, uQ3; varying vec2 vUv;
    void main(){ vec2 p = vec2(vUv.x, 1.0 - vUv.y);
      vec2 q = mix(mix(uQ0, uQ1, p.x), mix(uQ3, uQ2, p.x), p.y);
      vec2 w = uRect.xy + q * uRect.zw;
      gl_FragColor = vec4(texture2D(uTex, vec2(w.x, 1.0 - w.y)).rgb, 1.0); }`,
  depthTest: false, depthWrite: false,
});
const mirrorQuad = new FullScreenQuad(mirrorMat);
// The control panel holds a picture of each canvas window: the small copy the window sends, or a capture of the
// window while a web page or game is on top of it. The preview shows that picture in place of drawing the content.
const mirrorVideos = new Map();   // group -> this page's own video element playing a capture
function mirrorEl(g) {
  let picture = null; try { picture = window.parent.__canvasPicture && window.parent.__canvasPicture(g); } catch (e) { return null; }
  if (!picture) return null;
  if (picture.tagName === 'CANVAS') return picture;
  let el = mirrorVideos.get(g);
  if (!el) { el = Object.assign(document.createElement('video'), { muted: true, autoplay: true, playsInline: true }); mirrorVideos.set(g, el); }
  if (el.srcObject !== picture.srcObject) { el.srcObject = picture.srcObject; el.play().catch(() => {}); }
  return el.readyState >= 2 && el.videoWidth ? el : null;
}
function mirrorVideo() {
  if (!PREVIEW || !canvasOpen() || !canvasLayouts.size) return false;
  let any = false;
  for (const g of canvasLayouts.keys()) if (mirrorEl(g)) any = true;
  return any;
}
// where each corner of the upright surface ended up inside its region on the canvas, after the screen's turn and flip
function mirrorCorners(n) {
  const R = [[0, 0], [1, 0], [1, 1], [0, 1]];
  let order = [0, 1, 2, 3];
  if (cfg.flip && cfg.flip[n]) order = [order[1], order[0], order[3], order[2]];
  const k = ((Math.round(((cfg.rot && cfg.rot[n]) || 0) / 90) % 4) + 4) % 4;
  order = [0, 1, 2, 3].map((i) => order[(i + k) % 4]);
  const Q = [];
  order.forEach((s, i) => { Q[s] = R[i]; });
  return Q;
}
function drawMirror(n) {
  let g = null, L = null;
  for (const [k, lay] of canvasLayouts) if (lay.vis.has(n)) { g = k; L = lay; break; }
  const v = g === null ? null : mirrorEl(g); if (!v) return false;
  let tex = mirrorTex.get(g);
  if (!tex || tex.image !== v) {
    if (tex) tex.dispose();
    tex = v.tagName === 'CANVAS' ? new THREE.CanvasTexture(v) : new THREE.VideoTexture(v);
    tex.minFilter = THREE.LinearFilter; tex.generateMipmaps = false; tex.colorSpace = THREE.NoColorSpace; mirrorTex.set(g, tex);
  }
  if (v.tagName === 'CANVAS' && tex.userData.copyNo !== v.dataset.copyNo) { tex.userData.copyNo = v.dataset.copyNo; tex.needsUpdate = true; }
  const R = L.vis.get(n), [W, H] = L.win, u = mirrorMat.uniforms, Q = mirrorCorners(n);
  u.uTex.value = tex; u.uRect.value.set(R[0] / W, R[1] / H, R[2] / W, R[3] / H);
  u.uQ0.value.fromArray(Q[0]); u.uQ1.value.fromArray(Q[1]); u.uQ2.value.fromArray(Q[2]); u.uQ3.value.fromArray(Q[3]);
  mirrorQuad.render(renderer);
  return true;
}
// The preview plays content only while the canvas window is closed. Just after it starts it waits a moment to hear
// from an open canvas, so it never starts a second copy of a game or video alongside it.
// The one exception is the visual open in the node editor: its boxes' pictures are drawn from it, so the preview keeps
// running it (without showing it) while the canvas is open.
let nodeFocus = null;
const previewWants = (d) => !canvasOpen() || (d.type === 'visual' && d.id === nodeFocus);
async function previewPlays(r) {
  while (performance.now() - previewBorn < 1500 && !canvasOpen()) await new Promise((res) => setTimeout(res, 100));
  const d = defs.find((x) => x.id === r.id);
  r.previewPlays = d ? previewWants(d) : !canvasOpen();
  return r.previewPlays;
}
// when the canvas opens or closes, or another visual is opened in the node editor, the preview drops or loads its copies
function recheckPreview() {
  for (const d of defs) {
    const r = rt.get(d.id);
    if (!r || r.previewPlays === undefined || r.dead) continue;
    if (r.previewPlays !== previewWants(d)) { disposeRt(r); rt.delete(d.id); createRt(d); }
  }
}
if (PREVIEW) setInterval(recheckPreview, 1000);
async function createYouTube(d, r) {
  r.ytId = d.yt;
  const id = encodeURIComponent(d.yt);
  const f = document.createElement('iframe');
  f.allow = 'autoplay; encrypted-media; fullscreen; picture-in-picture';
  f.referrerPolicy = 'strict-origin-when-cross-origin';
  // big enough that YouTube picks a sharp stream, and behind the canvas so it is never seen
  Object.assign(f.style, { position: 'fixed', left: '0px', top: '0px', width: '2560px', height: '1440px', border: '0', zIndex: '-1', pointerEvents: 'none' });
  const base = Q.get('ytbase') || 'https://www.youtube.com/embed/';   // ytbase is only for testing
  f.src = `${base}${id}?autoplay=1&controls=0&loop=1&playlist=${id}&playsinline=1&enablejsapi=1&rel=0&iv_load_policy=3&disablekb=1&fs=0&vq=hd2160&origin=${encodeURIComponent(location.origin)}`;
  document.body.append(f);
  r.yt = { frame: f, ad: false, title: '', poll: 0 };
  const t0 = performance.now();
  let v = null;
  while (!r.dead) {
    let doc = null;
    try { doc = f.contentDocument; } catch (e) { doc = null; }
    if (doc) {
      const err = doc.querySelector('.ytp-error, .ytp-error-content');
      if (err && err.offsetParent !== null && err.textContent.trim()) throw new Error('YouTube says: ' + err.textContent.trim().replace(/\s+/g, ' ').slice(0, 160));
      v = doc.querySelector('video');
      if (v && v.videoWidth > 0 && v.readyState >= 2) break;
    }
    if (performance.now() - t0 > 30000) {
      throw new Error(doc ? 'The YouTube video did not start. Check the link and the internet connection.'
        : 'The engine could not reach the YouTube player. Restart the Engine³ app.');
    }
    await new Promise((res) => setTimeout(res, 300));
  }
  if (r.dead) return;
  ytStyle(f);
  ytUse(r, v);
  ytQuality(r, d);
  r.yt.poll = setInterval(() => ytPoll(d.id), 500);
  r.loaded = true;
}
function ytDoc(r) { try { return r.yt.frame.contentDocument; } catch (e) { return null; } }
function ytPlayer(r) { const doc = ytDoc(r); return doc && doc.getElementById('movie_player'); }
function ytStyle(f) {
  // YouTube also draws its own 360 view, which nobody sees here. Hiding it saves graphics work.
  try {
    const doc = f.contentDocument;
    if (doc.getElementById('cube-yt')) return;
    const st = doc.createElement('style'); st.id = 'cube-yt';
    st.textContent = 'canvas{display:none !important}';
    doc.head.append(st);
  } catch (e) { /* ignore */ }
}
function ytUse(r, v) {
  if (r.video === v) return;
  if (r.tex) r.tex.dispose();
  const d = defs.find((x) => rt.get(x.id) === r);
  r.video = v; v.volume = cfg.volume; if (muted || r.userMuted || (d && d.muted)) v.muted = true;
  r.aspect = v.videoWidth / Math.max(1, v.videoHeight);
  r.tex = prepTex(new THREE.VideoTexture(v));
  r.tex.generateMipmaps = false; r.tex.minFilter = THREE.LinearFilter;
}
// YouTube streams most 360 videos as a cubemap in a 16:9 frame, but some as a stretched equirectangular picture.
// The frame shape cannot tell them apart, so look at the picture: a cubemap has hard seams between its two rows of faces.
const detCanvas = document.createElement('canvas'); detCanvas.width = 192; detCanvas.height = 108;
function ytDetect(r) {
  const v = r.video;
  if (!v || v.readyState < 2 || !v.videoWidth) return null;
  const a = v.videoWidth / v.videoHeight;
  if (Math.abs(a - 2) < 0.06) return { proj: 'equirect' };
  if (a < 1) return { proj: 'eac', rot: 1 };                 // a tall frame: a cubemap turned a quarter turn
  if (a < 1.6 || a > 1.9) return null;
  r.yt.det = r.yt.det || { eac: 0, equi: 0, last: 0 };
  const D = r.yt.det, now = performance.now();
  const verdict = () => (D.sbs >= 2 ? { proj: 'eac', stereo: 'sbs', rot: 1 } : D.eac + D.equi >= 3 ? { proj: D.eac > D.equi ? 'eac' : 'equirect' } : null);
  D.sbs = D.sbs || 0;
  if (now - D.last < 1500 || D.eac + D.equi + D.sbs >= 6) return verdict();
  D.last = now;
  let px;
  try { const g = detCanvas.getContext('2d', { willReadFrequently: true }); g.drawImage(v, 0, 0, 192, 108); px = g.getImageData(0, 0, 192, 108).data; } catch (e) { return null; }
  const lum = (x, y) => { const i = (y * 192 + x) * 4; return px[i] * 0.3 + px[i + 1] * 0.59 + px[i + 2] * 0.11; };
  const colDiff = (x, x2 = x + 1) => { let t = 0; for (let y = 4; y < 104; y++) t += Math.abs(lum(x, y) - lum(x2, y)); return t / 100; };
  let spread = 0; for (let i = 0; i < px.length; i += 16) spread += px[i]; spread /= px.length / 16;
  if (spread < 6) return null;                               // a black frame says nothing
  // 1. a 360 equirectangular picture wraps round: its left and right edges join up. A cubemap's do not.
  const cols = []; for (let x = 4; x < 187; x += 3) cols.push(colDiff(x));
  cols.sort((p, q) => p - q);
  const cbase = cols[cols.length >> 1] + 0.5;
  const wrapJoins = colDiff(0, 191) < cbase * 2.5 + 3;
  // 2. its top and bottom rows are the poles, smeared to nearly one colour. A cubemap's are full of detail.
  const rowSpread = (y) => { let m = 0, q = 0; for (let x = 0; x < 192; x++) { const l = lum(x, y); m += l; q += l * l; } m /= 192; return Math.sqrt(Math.max(0, q / 192 - m * m)); };
  const polesFlat = (rowSpread(1) + rowSpread(106)) / 2 < 10;
  // 3. a 3D video holds two nearly identical pictures side by side, one for each eye
  let same = 0, shifted = 0;
  for (let y = 4; y < 104; y += 2) for (let x = 2; x < 94; x += 2) { same += Math.abs(lum(x, y) - lum(x + 96, y)); shifted += Math.abs(lum(x, y) - lum(x + 48, y)); }
  if (same < shifted * 0.45 && shifted > 600) { D.sbs++; return verdict(); }
  if (wrapJoins && polesFlat) D.equi++;
  else if (!wrapJoins && !polesFlat) D.eac++;
  else D.unsure = (D.unsure || 0) + 1;
  if (D.unsure >= 8 && D.eac + D.equi < 3) return { proj: 'eac' };   // no clear answer: most YouTube 360 streams are cubemaps
  return verdict();
}
function ytQuality(r, d) {
  const p = ytPlayer(r);
  try {
    // YouTube picks a stream for the player's size and the connection. Ask for the best one up to the limit, and
    // again whenever it drops. The limit is the layer's own Resolution if it has one, otherwise YouTube quality in
    // Settings. 8K is too heavy for most PCs to play smoothly.
    const ORDER = ['highres', 'hd2880', 'hd2160', 'hd1440', 'hd1080', 'hd720', 'large', 'medium', 'small', 'tiny'];
    const cap = ORDER.indexOf(d.ytQuality || cfg.ytQuality || 'hd2160');
    const lv = p && p.getAvailableQualityLevels && p.getAvailableQualityLevels().filter((q) => ORDER.indexOf(q) >= cap);
    if (!lv || !lv.length) return;
    const want = lv.sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b))[0];
    const now = p.getPlaybackQuality && p.getPlaybackQuality();
    if (now === want) return;
    if (p.setPlaybackQualityRange) p.setPlaybackQualityRange(want, want);
    if (p.setPlaybackQuality) p.setPlaybackQuality(want);
  } catch (e) { /* ignore */ }
}
function ytPoll(id) {
  const r = rt.get(id), d = defs.find((x) => x.id === id);
  if (!r || r.dead || !d) return;
  const doc = ytDoc(r);
  if (!doc) return;
  ytStyle(r.yt.frame);
  const v = doc.querySelector('video');
  if (v && v !== r.video && v.videoWidth > 0) ytUse(r, v);
  const p = doc.getElementById('movie_player');
  const ad = !!(p && p.classList.contains('ad-showing'));
  const asp = r.video && r.video.videoWidth ? r.video.videoWidth / r.video.videoHeight : r.aspect;
  const title = ((p && p.getVideoData && p.getVideoData() || {}).title) || '';
  const changed = ad !== r.yt.ad || Math.abs(asp - r.aspect) > 0.01 || title !== r.yt.title;
  if ((ad !== r.yt.ad && !ad) || (!ad && (r.yt.qn = (r.yt.qn || 0) + 1) % 6 === 0)) ytQuality(r, d);
  r.yt.ad = ad; r.aspect = asp; r.yt.title = title;
  if (!ad && r.video && !r.video.paused) {
    const pj = ytDetect(r);
    if (pj && JSON.stringify(pj) !== JSON.stringify(r.yt.proj)) { r.yt.proj = pj; dirty = true; postStatus(); }
  }
  r.kind = ad || d.as === 'flat' ? 'flat' : 'pano';
  if (changed) { dirty = true; postStatus(); }
}
async function preloadSlide(r, i) {
  if (!r.slides || i < 0 || i >= r.slides.files.length || r.slides.texs[i]) return;
  r.slides.texs[i] = 'loading';
  try { r.slides.texs[i] = await loadImage(r.slides.files[i]); } catch (e) { r.slides.texs[i] = null; }
}
async function gotoSlide(r, i) {
  if (!r.slides) return;
  const s = r.slides;
  i = clamp(i, 0, s.files.length - 1);
  if (i === s.index) return;
  if (!(s.texs[i] instanceof THREE.Texture)) { try { s.texs[i] = await loadImage(s.files[i]); } catch (e) { toast('Could not load that slide'); return; } }
  s.index = i;
  r.aspect = s.texs[i].image.width / s.texs[i].image.height;
  preloadSlide(r, i + 1); preloadSlide(r, i - 1);
  dirty = true;
  if (MASTER) postStatus();
}
function texOf(r) {
  if (!r || !r.loaded) return null;
  if (r.slides) { const t = r.slides.texs[r.slides.index]; return t instanceof THREE.Texture ? t : null; }
  return r.tex || null;
}
function setLayers(newDefs) {
  const ids = new Set(newDefs.map((d) => d.id));
  for (const [id, r] of rt) if (!ids.has(id)) { disposeRt(r); rt.delete(id); }
  defs = newDefs;
  for (const d of defs) {
    const r = rt.get(d.id);
    if (!r || r.key !== srcKey(d)) { if (r) disposeRt(r); createRt(d); }
    else {
      if (r.video && !r.yt) r.video.loop = d.loop !== false;
      if ((d.type === 'pano' || d.type === 'flat') && r.loaded && !r.slides) r.kind = d.type;
      if ((d.type === 'text' || d.type === 'colour') && r.loaded && r.genKey !== genKey(d)) drawGenerated(d, r);
      if (d.type === 'text' && r.loaded) r.kind = roomText(d) ? 'pano' : 'flat';
      if ((d.type === 'camera' || d.type === 'screen') && r.loaded) r.kind = d.as === 'pano' || d.as === 'game' ? 'pano' : 'flat';
      if (d.type === 'youtube' && r.loaded) r.kind = (r.yt && r.yt.ad) || d.as === 'flat' ? 'flat' : 'pano';
      if (r.web && r.loaded && (!SPLIT || LEAD)) {
        const [pw, ph] = webPageSize(d);
        if ((d.zoom || 100) !== r.web.zoom) { r.web.zoom = d.zoom || 100; window.cubeShell.webZoom(d.id, r.web.zoom / 100); }
        if (Math.abs(pw / ph - r.web.w / r.web.h) / (r.web.w / r.web.h) > 0.06 || Math.abs(pw - r.web.w) / r.web.w > 0.15) {
          clearTimeout(r.resizeT);
          r.resizeT = setTimeout(async () => {
            const res = await window.cubeShell.webResize(d.id, pw, ph);
            if (!res || r.dead) return;
            r.web.w = res.width; r.web.h = res.height; r.aspect = res.width / res.height;
            if (r.web.stream) await startWebStream(d.id, r);   // a stream keeps the size it started at: start it again
            else { r.tex.dispose(); r.tex = makeWebTexture(res.width, res.height); }
            dirty = true;
          }, 400);
        }
      }
    }
  }
  if (MASTER) { placeFrames(); postStatus(); }
  dirty = true;
}

// ============================================================ web page layers (desktop app only)
// The page is drawn at the real number of display pixels it covers, so text stays sharp even across every screen.
// Zoom makes everything on the page bigger (the page is laid out narrower, then stretched to fill its box).
function webPageSize(d) {
  const { W, T } = canvasDims(cfg);
  const rect = d.rect || [0, 0.4, 1, 0.2];
  const aspect = clamp((rect[2] * W) / Math.max(1e-3, rect[3] * T), 0.1, 40);
  const rg = rigOf(cfg);
  let k = 0;      // display pixels per canvas unit across, from the sharpest screen the page touches
  for (const n of rg.names) {
    const c = rg.geo[n].canvas;
    if (rect[0] > c[0] + c[2] || rect[0] + rect[2] < c[0] || rect[1] > c[1] + c[3] || rect[1] + rect[3] < c[1]) continue;
    k = Math.max(k, surfacePx(cfg, n)[0] / c[2]);
  }
  if (!k) k = 1920 / Math.max(0.05, rect[2]);
  const zoom = clamp((d.zoom || 100) / 100, 0.25, 5);
  let w = rect[2] * k / zoom, h = w / aspect;
  // keep within what the graphics card and the off-screen browser can take
  const f = Math.min(1, 10240 / w, 5120 / h, Math.sqrt(2.0e7 / (w * h)));
  w *= f; h *= f;
  return [Math.round(clamp(w, 160, 10240)), Math.round(clamp(h, 120, 5120))];
}
// ---- a hidden page as a video stream
// The app can run the page as an ordinary hidden window, which this window records as a video stream. The picture
// then stays on the graphics card from the page to the canvas. Without a stream, the app sends each changed part of
// the page as raw pixels (onWebFrame below), which copies every picture through the processor.
const WEB_STREAM = WEB && !!window.cubeShell.webStream;
const WEB_STREAM_WAIT_MS = 4000;   // how long to wait for the page to exist and for its first picture
const WEB_STREAM_RELOAD_MS = 1200;  // with no picture after this long, the page is loaded again to make it draw
function stopWebStream(r) {
  if (!r.web || !r.web.stream) return;
  r.web.stream.getTracks().forEach((track) => track.stop());
  r.web.stream = null;
}
// Starts (or restarts) the stream of layer r's page and shows it as the layer's picture. False if there is no stream.
async function startWebStream(id, r) {
  stopWebStream(r);
  const giveUpAt = performance.now() + WEB_STREAM_WAIT_MS;
  try {
    let source = null;   // with several canvas windows the lead may not have made the page yet: ask until it has
    while (!(source = await window.cubeShell.webStream(id))) {
      if (r.dead || performance.now() > giveUpAt) return false;
      await new Promise((done) => setTimeout(done, 200));
    }
    const { w, h } = r.web;
    const stream = await navigator.mediaDevices.getUserMedia({ audio: false,
      video: { mandatory: { chromeMediaSource: 'tab', chromeMediaSourceId: source, minWidth: w, maxWidth: w, minHeight: h, maxHeight: h, maxFrameRate: 30 } } });
    const video = Object.assign(document.createElement('video'), { muted: true, playsInline: true, srcObject: stream });
    video.play().catch(() => {});   // not waited for: it only finishes once a picture has arrived
    // The stream has its first picture once the video knows its size. A page that is not changing sends nothing by
    // itself, so it is asked to draw again until that picture arrives.
    // If that is not enough the page is loaded again once, which always makes it draw.
    const reloadAt = performance.now() + WEB_STREAM_RELOAD_MS;
    let reloaded = false;
    while (!video.videoWidth && !r.dead && performance.now() < giveUpAt) {
      if (!reloaded && performance.now() > reloadAt && (!SPLIT || LEAD)) { reloaded = true; window.cubeShell.webNav(id, 'reload'); }
      else window.cubeShell.webInvalidate(id);
      await new Promise((done) => setTimeout(done, 200));
    }
    if (!video.videoWidth || r.dead || !r.web) { stream.getTracks().forEach((track) => track.stop()); return false; }
    const redraw = () => { if (r.web && r.web.stream === stream) { dirty = true; video.requestVideoFrameCallback(redraw); } };
    video.requestVideoFrameCallback(redraw);
    r.web.stream = stream;
    if (r.tex) r.tex.dispose();
    r.tex = new THREE.VideoTexture(video);
    r.tex.generateMipmaps = false; r.tex.minFilter = THREE.LinearFilter; r.tex.colorSpace = THREE.NoColorSpace;
    r.swap = 0;   // a stream's colours arrive the right way round, raw frames arrive with red and blue swapped
    dirty = true;
    return true;
  } catch (e) { return false; }
}
function makeWebTexture(w, h) {
  const t = new THREE.DataTexture(new Uint8Array(w * h * 4), w, h, THREE.RGBAFormat);
  t.flipY = true; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; t.magFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}
if (WEB) {
  // each frame is acknowledged once used, so the app only sends the next one then (nothing queues up)
  const ack = (id) => { if (window.cubeShell.webAck && (!SPLIT || LEAD)) window.cubeShell.webAck(id); };
  window.cubeShell.onWebFrame((f) => {
    ack(f.id);
    const r = rt.get(f.id);
    if (!r || !r.web || !r.tex || r.web.stream) return;
    const img = r.tex.image;
    if (f.W !== img.width || f.H !== img.height) {     // page size changed: start a fresh texture and ask for a full frame
      r.tex.dispose(); r.tex = makeWebTexture(f.W, f.H); r.web.w = f.W; r.web.h = f.H; r.aspect = f.W / f.H;
      if (!(f.x === 0 && f.y === 0 && f.w === f.W && f.h === f.H)) { window.cubeShell.webInvalidate(f.id); return; }
    }
    const src = f.data instanceof Uint8Array ? f.data : new Uint8Array(f.data);
    const dst = r.tex.image.data, rowBytes = f.w * 4;
    for (let y = 0; y < f.h; y++) dst.set(src.subarray(y * rowBytes, y * rowBytes + rowBytes), ((f.y + y) * f.W + f.x) * 4);
    r.tex.needsUpdate = true;
    dirty = true;
  });
}
// which web layer (and where on its page) is under a point in this window
function webHit(clientX, clientY) {
  for (const v of ptrRegions()) {
    const R = v.rect;
    if (clientX < R.x || clientX > R.x + R.w || clientY < R.y || clientY > R.y + R.h) continue;
    const st = stAt(cfg, v.name, (clientX - R.x) / R.w, 1 - (clientY - R.y) / R.h);
    if (st[0] < 0 || st[0] > 1 || st[1] < 0 || st[1] > 1) return null;
    const [cu, cv] = surfaceCanvas(rigOf(cfg).geo[v.name], st[0], st[1]);
    for (let i = defs.length - 1; i >= 0; i--) {
      const d = defs[i], r = rt.get(d.id);
      if (!r || d.visible === false) continue;
      if (r.kind === 'flat' && d.rect) {
        const [x, y, w, h] = d.rect;
        if (cu >= x && cu <= x + w && cv >= y && cv <= y + h) {
          if (!r.web) return null;   // a picture is on top here
          return { id: d.id, x: Math.round((cu - x) / w * r.web.w), y: Math.round((cv - y) / h * r.web.h) };
        }
      }
    }
    return null;
  }
  return null;
}
let webFocus = null, webDown = null;
if (WEB) {
  const btn = (b) => (b === 2 ? 'right' : b === 1 ? 'middle' : 'left');
  addEventListener('pointerdown', (e) => {
    if (activeCube() || arranging()) return;
    const hit = webHit(e.clientX, e.clientY);
    webFocus = hit ? hit.id : null; webDown = hit;
    if (hit) window.cubeShell.webInput(hit.id, { type: 'mouseDown', x: hit.x, y: hit.y, button: btn(e.button), clickCount: e.detail || 1 });
  });
  addEventListener('pointermove', (e) => {
    showCursor();
    if (activeCube() || arranging()) return;
    const hit = webDown ? webHit(e.clientX, e.clientY) || webDown : webHit(e.clientX, e.clientY);
    if (hit) window.cubeShell.webInput(hit.id, { type: 'mouseMove', x: hit.x, y: hit.y, button: webDown ? 'left' : undefined });
  });
  addEventListener('pointerup', (e) => {
    if (activeCube() || arranging()) return;
    const hit = webHit(e.clientX, e.clientY) || webDown;
    if (hit) window.cubeShell.webInput(hit.id, { type: 'mouseUp', x: hit.x, y: hit.y, button: btn(e.button), clickCount: e.detail || 1 });
    webDown = null;
  });
  addEventListener('wheel', (e) => {
    if (activeCube() || arranging()) return;
    const hit = webHit(e.clientX, e.clientY);
    if (hit) window.cubeShell.webInput(hit.id, { type: 'mouseWheel', x: hit.x, y: hit.y, deltaX: -e.deltaX, deltaY: -e.deltaY, canScroll: true });
  }, { passive: true });
}
// ============================================================ using the mouse on the canvas itself
// Drag a picture, video or text to move it, scroll over it to resize it. Click slides to go on (right-click goes back),
// click a video to play or pause it. Drag anywhere else to turn the 360 or the 3D model, scroll to zoom the model.
// The control panel owns the layers, so every change is sent there and comes back to every window.
let cvDrag = null, cvSendT = 0, wheelT = null;
// Interact: clicks go to the content (pages, games, slides, videos), dragging looks round a 360 or turns a model.
// Arrange: drag any item to move it, scroll over it to resize it. Nothing reaches the content.
const canvasLocked = () => cfg.canvasMouse !== 'arrange';
const arranging = () => cfg.canvasMouse === 'arrange';
// the other way: a canvas point -> where it is in this window (the control panel's 3D view clicks through this)
// A point in canvas units (the unfolded room) to this window's pixels, on the surface it falls on. A drag that started
// on one of this window's surfaces keeps following that surface when it leaves it.
let vpSurf = null;
function clientOfCanvas(cu, cv, keep) {
  const geo = rigOf(cfg).geo;
  for (const v of ptrRegions()) {
    const c = geo[v.name] && geo[v.name].canvas;
    if (!c || cu < c[0] || cu > c[0] + c[2] || cv < c[1] || cv > c[1] + c[3]) continue;
    if (keep !== undefined) vpSurf = keep ? v.name : null;
    return surfPoint(v, cu, cv);
  }
  const v = keep === false && vpSurf && ptrRegions().find((x) => x.name === vpSurf);
  return v ? surfPoint(v, cu, cv) : null;
}
// Where a point of the canvas (cu, cv) lands in a screen's flat picture: x across and y UP, both 0 to 1, after
// the screen's turn and before its mapping.
function flatPointOf(name, cu, cv) {
  const c = rigOf(cfg).geo[name].canvas;
  const st = [(cu - c[0]) / c[2], 1 - (cv - c[1]) / c[3]];
  const ax = stAxes(PREVIEW ? NOROT() : cfg, name);
  // st = A + x B + y C: solve for the point (x, y)
  const det = ax.B[0] * ax.C[1] - ax.B[1] * ax.C[0], dx = st[0] - ax.A[0], dy = st[1] - ax.A[1];
  return [(dx * ax.C[1] - dy * ax.C[0]) / det, (ax.B[0] * dy - ax.B[1] * dx) / det];
}
// The same point on the display itself, after the screen's mapping.
function displayPointOf(name, cu, cv) {
  const q = flatPointOf(name, cu, cv), pins = !PREVIEW && pinsOf(cfg, name);
  return pins ? patchPoint(pins, bowsOf(cfg, name), q[0], q[1]) : q;
}
function surfPoint(v, cu, cv) {
  const q = displayPointOf(v.name, cu, cv), R = v.rect;
  return [R.x + q[0] * R.w, R.y + (1 - q[1]) * R.h];
}
// The part of a screen's picture (region, in pixels from the top left) that a layer's box covers, as
// [x, y, width, height]. Null when the box misses the screen. Layers are drawn before mapping, where a box is
// still a straight-sided shape, so its four corners are enough.
const BOX_MARGIN_PX = 2;
function layerAreaOn(name, region, box) {
  const c = rigOf(cfg).geo[name].canvas;
  const x0 = Math.max(box[0], c[0]), y0 = Math.max(box[1], c[1]), x1 = Math.min(box[0] + box[2], c[0] + c[2]), y1 = Math.min(box[1] + box[3], c[1] + c[3]);
  if (x1 <= x0 || y1 <= y0) return null;
  let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
  for (const [cu, cv] of [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]) {
    const q = flatPointOf(name, cu, cv), px = region.x + q[0] * region.w, py = region.y + (1 - q[1]) * region.h;
    left = Math.min(left, px); right = Math.max(right, px); top = Math.min(top, py); bottom = Math.max(bottom, py);
  }
  left = Math.max(region.x, Math.floor(left) - BOX_MARGIN_PX); top = Math.max(region.y, Math.floor(top) - BOX_MARGIN_PX);
  right = Math.min(region.x + region.w, Math.ceil(right) + BOX_MARGIN_PX); bottom = Math.min(region.y + region.h, Math.ceil(bottom) + BOX_MARGIN_PX);
  return right > left && bottom > top ? [left, top, right - left, bottom - top] : null;
}
function canvasPoint(x, y) {
  for (const v of ptrRegions()) {
    const R = v.rect;
    if (x < R.x || x > R.x + R.w || y < R.y || y > R.y + R.h) continue;
    const st = stAt(PREVIEW ? NOROT() : cfg, v.name, (x - R.x) / R.w, 1 - (y - R.y) / R.h, PREVIEW);
    if (st[0] < 0 || st[0] > 1 || st[1] < 0 || st[1] > 1) return null;
    return surfaceCanvas(rigOf(cfg).geo[v.name], st[0], st[1]);
  }
  return null;
}
function flatUnder(cp) {
  for (let i = defs.length - 1; i >= 0; i--) {
    const d = defs[i], r = rt.get(d.id);
    if (!r || !r.loaded || d.visible === false || r.kind !== 'flat' || !d.rect || (!arranging() && (r.web || (r.yt && r.yt.ad)))) continue;
    const [x, y, w, h] = d.rect;
    if (cp[0] >= x && cp[0] <= x + w && cp[1] >= y && cp[1] <= y + h) return d;
  }
  return null;
}
// which way the viewer looks to see a point of the screens, or null off the screens
function lookDirAt(x, y) {
  for (const v of ptrRegions()) {
    const R = v.rect;
    if (x < R.x || x > R.x + R.w || y < R.y || y > R.y + R.h) continue;
    const st = stAt(PREVIEW ? NOROT() : cfg, v.name, (x - R.x) / R.w, 1 - (y - R.y) / R.h, PREVIEW);
    if (st[0] < 0 || st[0] > 1 || st[1] < 0 || st[1] > 1) return null;
    return new THREE.Vector3(...surfacePos(rigOf(cfg).geo[v.name], st[0], st[1])).sub(EYE).normalize();
  }
  return null;
}
// is the text placed in the room under this point?
function roomTextAt(x, y, d, r) { const v = lookDirAt(x, y); return !!v && roomTextCovers(d, v.toArray(), r.aspect); }
// what a drag turns: the top 360 layer or 3D model. Text in the room only moves when the drag starts on it.
function turnTarget(x, y) {
  for (let i = defs.length - 1; i >= 0; i--) {
    const d = defs[i], r = rt.get(d.id);
    if (!r || !r.loaded || d.visible === false || (r.kind !== 'model' && r.kind !== 'pano')) continue;
    if (roomText(d)) { if (x !== undefined && roomTextAt(x, y, d, r)) return d; continue; }
    return d;
  }
  return null;
}
function sendEdit(id, patch, done) {
  const d = defs.find((x) => x.id === id); if (d) Object.assign(d, patch);
  dirty = true;
  const now = performance.now();
  if (done || now - cvSendT > 50) { cvSendT = now; chan.postMessage({ t: 'canvasEdit', id, patch, done: !!done }); }
}
function canvasCursor(e) {
  if (ROLE !== 'span' && !MASTER) return 'default';
  if (activeCube()) return 'default';
  const cp = canvasPoint(e.clientX, e.clientY);
  if (!cp) return 'default';
  if (!arranging() && SHELL && webHit(e.clientX, e.clientY)) return 'default';
  const f = flatUnder(cp);
  if (f) { if (arranging()) return cvDrag ? 'grabbing' : 'move'; const r = rt.get(f.id); return r && (r.slides || (r.video && !r.live)) ? 'pointer' : 'default'; }
  if (cvDrag && cvDrag.text) return 'grabbing';
  return turnTarget(e.clientX, e.clientY) ? (cvDrag ? 'grabbing' : 'grab') : 'default';
}
// ============================================================ FPS look
// On 360 content (360 video, images, pages and games, 3D models) a click captures the mouse: moving it turns the view,
// like a first-person game, and clicks go to the content at the crosshair in the middle of the main screen. Esc lets
// go. The turning is done here, on the picture, so games and pages carry on exactly as they were made.
const look = { el: null, last: 0 };
// a layer can turn capture off (visuals start with it off): then a click there drags the view instead
const isVisBox = (id) => { const d = defs.find((x) => x.id === id); return !!(d && d.type === 'visual'); };
const captures = (d) => (d.type === 'visual' ? d.capture === true : d.capture !== false);
function lookTarget() { if (arranging() || cfg.lookMode === 'drag' || fromAfar) return null; const t = turnTarget(); return t && captures(t) ? t : null; }
function crosshair() { const R = wallRect(); return [R.x + R.w / 2, R.y + R.h / 2]; }
// a hint shown on the canvas the first few times something happens, then not again
function hintOnce(key, msg) {
  if (!LEAD) return;
  let n = 0; try { n = +localStorage.getItem('hint.' + key) || 0; localStorage.setItem('hint.' + key, String(n + 1)); } catch (e) { /* no storage */ }
  if (n < 3) toast(msg, 4000);
}
document.addEventListener('pointerlockchange', () => { if (document.pointerLockElement) hintOnce('lock', 'The mouse is locked to the canvas. Esc unlocks it'); });
function lockLook() { try { const p = document.body.requestPointerLock({ unadjustedMovement: true }); if (p && p.catch) p.catch(() => document.body.requestPointerLock()); } catch (e) { document.body.requestPointerLock(); } }
if (MASTER) {
  document.addEventListener('pointerlockchange', () => {
    const on = document.pointerLockElement === document.body;
    if (on && !look.el) { look.el = document.createElement('div'); look.el.id = 'crosshair'; document.body.append(look.el); }
    if (look.el) { const t = turnTarget(); look.el.style.display = on && !(t && t.dot === false) ? 'block' : 'none'; const [x, y] = crosshair(); Object.assign(look.el.style, { left: x + 'px', top: y + 'px' }); }
    if (!on) { const t = turnTarget(); if (t) { const d = defs.find((z) => z.id === t.id); if (d && rt.get(d.id) && rt.get(d.id).kind === 'pano') sendEdit(d.id, { yaw: d.yaw, pitch: d.pitch }, true); } }
  });
  const atCross = () => { const pg = frontPage(); if (!pg) return null; const [x, y] = crosshair(); const q = pagePointAt(x, y, pg.d, pg.r); return q ? { pg, q } : null; };
  addEventListener('pointerdown', (e) => {
    const locked = document.pointerLockElement === document.body;
    if (locked) {
      e.stopImmediatePropagation(); e.preventDefault();
      const a = atCross(); if (a) forwardToFrame(a.pg.r.page.frame, { type: 'down', ...a.q, button: e.button, buttons: 1 });
      return;
    }
    if (!e.isTrusted || e.button !== 0 || activeCube() || mapping.on) return;   // clicks passed on from the control panel go straight through
    const cp = canvasPoint(e.clientX, e.clientY);
    if (!cp || flatUnder(cp) || (SHELL && webHit(e.clientX, e.clientY)) || !lookTarget()) return;
    e.stopImmediatePropagation(); e.preventDefault();
    lockLook();
  }, true);
  addEventListener('pointerup', (e) => {
    if (document.pointerLockElement !== document.body) return;
    e.stopImmediatePropagation();
    const a = atCross(); if (a) forwardToFrame(a.pg.r.page.frame, { type: 'up', ...a.q, button: e.button });
  }, true);
  addEventListener('pointermove', (e) => {
    if (document.pointerLockElement !== document.body) return;
    e.stopImmediatePropagation();
    const t = turnTarget(); if (!t) return;
    const d = defs.find((z) => z.id === t.id), r = rt.get(t.id); if (!d || !r) return;
    const dx = e.movementX || 0, dy = e.movementY || 0;
    // like a first-person game: mouse right looks right, mouse up looks up (the opposite of dragging the picture)
    if (r.kind === 'pano') sendEdit(d.id, { yaw: (((d.yaw || 0) + dx * 0.1 + 540) % 360) - 180, pitch: clamp((d.pitch || 0) - dy * 0.07, -60, 60) });
    else share('spin', { id: d.id, dyaw: -dx * 0.004, dpitch: -dy * 0.003 });
    // hovering: the page sees the pointer at the crosshair
    const now = performance.now();
    if (now - look.last > 33) { look.last = now; const a = atCross(); if (a) forwardToFrame(a.pg.r.page.frame, { type: 'move', ...a.q, buttons: e.buttons }); }
  }, true);
}
// ---- right-click menu on the canvas window: in Arrange for anything, in Interact for anything that is not a page or
// game (those keep their own right-click). Right-drag still turns the view.
let cmenu = null, cmenuDown = null;
function closeCmenu() { if (cmenu) { cmenu.remove(); cmenu = null; } }
function itemUnder(x, y) {
  const cp = canvasPoint(x, y); if (!cp) return null;
  if (!arranging() && SHELL && webHit(x, y)) return null;
  const f = flatUnder(cp); if (f) return f;
  const t = turnTarget(x, y); if (!t) return null;
  const r = rt.get(t.id);
  return !arranging() && r && (r.page || r.direct) ? null : t;
}
function openCmenu(x, y, d) {
  closeCmenu();
  chan.postMessage({ t: 'layerAction', id: d.id, action: 'select' });
  const items = [['front', 'Bring to front'], ['back', 'Send to back'], ['hide', 'Hide'], ['dup', 'Duplicate']];
  if (d.type === 'web') items.push(['reload', 'Reload page']);
  items.push(null, ['delete', 'Delete']);
  cmenu = document.createElement('div'); cmenu.className = 'ctx';
  const head = document.createElement('div'); head.className = 'ctxhead'; head.textContent = d.name || d.type; cmenu.append(head);
  for (const it of items) {
    if (!it) { const sp = document.createElement('div'); sp.className = 'ctxsep'; cmenu.append(sp); continue; }
    const b = document.createElement('button'); b.className = 'ctxitem' + (it[0] === 'delete' ? ' danger' : ''); b.textContent = it[1];
    b.addEventListener('click', () => { closeCmenu(); chan.postMessage({ t: 'layerAction', id: d.id, action: it[0] }); });
    cmenu.append(b);
  }
  document.body.append(cmenu);
  const rc = cmenu.getBoundingClientRect();
  cmenu.style.left = Math.min(x, innerWidth - rc.width - 4) + 'px'; cmenu.style.top = Math.min(y, innerHeight - rc.height - 4) + 'px';
}
if (MASTER) {
  addEventListener('pointerdown', (e) => {
    if (cmenu && !cmenu.contains(e.target)) { closeCmenu(); if (e.button !== 2) { e.stopImmediatePropagation(); e.preventDefault(); } }
    cmenuDown = e.button === 2 ? { x: e.clientX, y: e.clientY } : null;
  }, true);
  addEventListener('contextmenu', (e) => {
    const d0 = cmenuDown; cmenuDown = null;
    if (!d0 || document.pointerLockElement || activeCube() || Math.hypot(e.clientX - d0.x, e.clientY - d0.y) > 5) return;
    const d = itemUnder(e.clientX, e.clientY);
    if (d) openCmenu(e.clientX, e.clientY, d);
  });
  addEventListener('keydown', (e) => { if (cmenu && e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); closeCmenu(); } }, true);
}
{
  addEventListener('contextmenu', (e) => e.preventDefault());
  addEventListener('pointerdown', (e) => {
    if (activeCube()) return;
    if (e.button === 2) {
      // right-drag: turn the view. The game or page is never told, so it carries on as it was made.
      const t = canvasPoint(e.clientX, e.clientY) && turnTarget();
      if (t) { cvDrag = { mode: 'turn', id: t.id, x: e.clientX, y: e.clientY, moved: true, look: true }; try { document.body.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ } return; }
    }
    if (!arranging() && SHELL && webHit(e.clientX, e.clientY)) return;
    const cp = canvasPoint(e.clientX, e.clientY);
    if (!cp) return;
    const f = flatUnder(cp);
    const pg = !f && !arranging() && frontPage();
    // a 360 page: a click goes to the page, a drag turns the view. The press is held back until it is clear which.
    if (pg) { const q = pagePointAt(e.clientX, e.clientY, pg.d, pg.r); if (q) cvDrag = { mode: 'page', id: pg.d.id, q, x: e.clientX, y: e.clientY, button: e.button, moved: false }; return; }
    if (f) cvDrag = { mode: 'move', id: f.id, cp, rect: f.rect.slice(), x: e.clientX, y: e.clientY, moved: false, button: e.button };
    else { const t = turnTarget(e.clientX, e.clientY); if (t) cvDrag = { mode: 'turn', id: t.id, x: e.clientX, y: e.clientY, moved: false, text: roomText(t) }; }
    if (cvDrag) { try { document.body.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ } }
  });
  addEventListener('pointermove', (e) => {
    const pg = !cvDrag && !arranging() && frontPage();
    if (pg && !activeCube() && !(SHELL && webHit(e.clientX, e.clientY))) {
      const cp = canvasPoint(e.clientX, e.clientY);
      if (cvDrag || (cp && !flatUnder(cp))) { const q = pagePointAt(e.clientX, e.clientY, pg.d, pg.r); if (q) forwardToFrame(pg.r.page.frame, { type: 'move', ...q, buttons: e.buttons }); if (!cvDrag) { document.body.style.cursor = 'default'; return; } }
    }
    if (cvDrag && cvDrag.mode === 'page') {
      if (Math.hypot(e.clientX - cvDrag.x, e.clientY - cvDrag.y) > 6) cvDrag = { mode: 'turn', id: cvDrag.id, x: e.clientX, y: e.clientY, moved: true };
      return;
    }
    if (!cvDrag) { if (ROLE === 'span' || document.body.style.cursor !== 'none') document.body.style.cursor = canvasCursor(e); return; }
    const dist = Math.hypot(e.clientX - cvDrag.x, e.clientY - cvDrag.y);
    if (dist > 4) cvDrag.moved = true;
    if (!cvDrag.moved || (canvasLocked() && cvDrag.mode === 'move' && !isVisBox(cvDrag.id))) return;
    if (cvDrag.mode === 'move') {
      const cp = canvasPoint(e.clientX, e.clientY); if (!cp) return;
      const [x, y, w, h] = cvDrag.rect;
      const nx = clamp(x + cp[0] - cvDrag.cp[0], -w * 0.9, 1 - w * 0.1), ny = clamp(y + cp[1] - cvDrag.cp[1], -h * 0.9, 1 - h * 0.1);
      sendEdit(cvDrag.id, { rect: [nx, ny, w, h] });
    } else {
      const dx = e.clientX - cvDrag.x, dy = e.clientY - cvDrag.y;
      cvDrag.x = e.clientX; cvDrag.y = e.clientY;
      const d = defs.find((z) => z.id === cvDrag.id), r = rt.get(cvDrag.id);
      if (!d || !r) return;
      if (cvDrag.text) {
        // text in the room follows the pointer round the walls, floor and ceiling
        const a = lookDirAt(e.clientX, e.clientY), b = lookDirAt(e.clientX - dx, e.clientY - dy);
        if (a && b) sendEdit(d.id, roomTextMoved(d, b.toArray(), a.toArray()));
      } else if (r.kind === 'pano') sendEdit(d.id, { yaw: (((d.yaw || 0) - dx * 0.12 + 540) % 360) - 180, pitch: clamp((d.pitch || 0) + dy * 0.08, -45, 45) });
      else share('spin', { id: d.id, dyaw: dx * 0.004, dpitch: dy * 0.003 });
    }
    document.body.style.cursor = 'grabbing';
  });
  addEventListener('pointerup', (e) => {
    const g = cvDrag; cvDrag = null;
    if (!g) return;
    if (g.mode === 'page') {
      const pg = frontPage();
      if (pg) { forwardToFrame(pg.r.page.frame, { type: 'down', ...g.q, button: g.button, buttons: 1 }); forwardToFrame(pg.r.page.frame, { type: 'up', ...g.q, button: g.button }); }
      return;
    }
    const d = defs.find((z) => z.id === g.id);
    if (g.moved) { if (d && !(canvasLocked() && g.mode === 'move')) sendEdit(g.id, g.mode === 'move' ? { rect: d.rect } : { yaw: d.yaw, pitch: d.pitch }, true); return; }
    // a click, not a drag
    if (g.mode === 'move' && d) {
      const r = rt.get(d.id);
      if (arranging()) { /* only selects */ }
      else if (r && r.slides) layerCmd({ id: d.id, cmd: 'slide', delta: e.button === 2 ? -1 : 1 });
      else if (r && r.video && !r.live) layerCmd({ id: d.id, cmd: 'toggle' });
      chan.postMessage({ t: 'canvasEdit', id: d.id, patch: {}, done: true });   // selects it in the control panel
    }
  });
  addEventListener('wheel', (e) => {
    if (activeCube()) return;
    if (!arranging() && SHELL && webHit(e.clientX, e.clientY)) return;
    const cp = canvasPoint(e.clientX, e.clientY); if (!cp) return;
    const f = flatUnder(cp);
    const pg = !f && !arranging() && frontPage();
    if (pg) { const q = pagePointAt(e.clientX, e.clientY, pg.d, pg.r); if (q) forwardToFrame(pg.r.page.frame, { type: 'wheel', ...q, deltaY: e.deltaY }); return; }
    if (f && canvasLocked() && f.type !== 'visual') return;   // a visual box has nothing to click, so it moves and resizes in either mode
    if (f) {
      // resize around the pointer
      const k = Math.exp(-e.deltaY * 0.0012);
      const [x, y, w, h] = f.rect;
      const nw = clamp(w * k, 0.02, 3), nh = nw * h / w;
      const nx = cp[0] - (cp[0] - x) * nw / w, ny = cp[1] - (cp[1] - y) * nh / h;
      sendEdit(f.id, { rect: [nx, ny, nw, nh] });
      clearTimeout(wheelT); wheelT = setTimeout(() => sendEdit(f.id, { rect: f.rect }, true), 250);
      return;
    }
    const t = turnTarget();
    if (t && rt.get(t.id).kind === 'model') share('spin', { id: t.id, dzoom: e.deltaY * 0.002 });
  }, { passive: true });
}

// Performance > Readout: how fast it draws, and for each video how YouTube or the file is keeping up
let statsT = null;
function setStats(on) {
  let el = document.getElementById('stats');
  if (!on || !(MASTER || PREVIEW)) { if (statsT) { clearInterval(statsT); statsT = null; } if (el) el.remove(); return; }
  if (statsT) return;
  el = document.createElement('div'); el.id = 'stats'; document.body.append(el);
  const show = () => {
    const v0 = visible.find((x) => x.name === rigMaster(cfg)) || visible[0];
    if (PREVIEW) { el.style.left = '8px'; el.style.top = '8px'; } else if (v0) { el.style.left = (v0.rect.x + 12) + 'px'; el.style.top = (v0.rect.y + 12) + 'px'; }
    const lines = [`${PREVIEW ? 'PREVIEW' : 'CANVAS'}  ${fpsNow.toFixed(0)} fps  ${renderer.getSize(new THREE.Vector2()).toArray().join('x')}`];
    for (const d of defs) {
      const r = rt.get(d.id); if (!r || !r.video) continue;
      const v = r.video, q = v.getVideoPlaybackQuality ? v.getVideoPlaybackQuality() : null;
      let ahead = 0; try { for (let i = 0; i < v.buffered.length; i++) if (v.buffered.start(i) <= v.currentTime + 0.1) ahead = Math.max(ahead, v.buffered.end(i) - v.currentTime); } catch (e) { /* none */ }
      let ytq = ''; try { const p = r.yt && ytPlayer(r); if (p && p.getPlaybackQuality) ytq = '  youtube ' + p.getPlaybackQuality(); } catch (e) { /* none */ }
      lines.push(`${(d.name || d.type).slice(0, 28).toUpperCase()}  ${v.videoWidth}x${v.videoHeight}${ytq}`,
        `   ${v.paused ? 'paused' : 'playing'}  buffered ${ahead.toFixed(1)} s  dropped ${q ? q.droppedVideoFrames : '?'} of ${q ? q.totalVideoFrames : '?'} frames${v.readyState < 3 ? '  WAITING FOR DATA' : ''}`);
    }
    for (const d of defs) {
      const r = rt.get(d.id), c = r && r.page && r.page.cull; if (!c) continue;
      const now = performance.now(), fps = c.lastT ? ((c.frames || 0) - c.lastF) * 1000 / (now - c.lastT) : 0;
      c.lastT = now; c.lastF = c.frames || 0;
      lines.push(`${(d.name || 'page').slice(0, 28).toUpperCase()}  game ${fps.toFixed(0)} fps  ${r.page.W}x${r.page.H}`,
        `   picture drawn: ${c.on && c.rect ? Math.round((c.rect[2] - c.rect[0]) * (c.rect[3] - c.rect[1]) * 100) + '%' : '100%'}`);
    }
    if (lines.length === 1) lines.push('No video playing');
    el.textContent = lines.join('\n');
  };
  show(); statsT = setInterval(show, 500);
}
// hide the mouse pointer on the cube when it has not moved for a few seconds
let cursorT = null;
function showCursor() {
  if (ROLE !== 'span') return;
  if (document.body.style.cursor === 'none') document.body.style.cursor = 'default';
  clearTimeout(cursorT);
  cursorT = setTimeout(() => { if (!mapping.on) document.body.style.cursor = 'none'; }, 3000);
}
if (ROLE === 'span') { addEventListener('pointermove', showCursor); showCursor(); }
document.addEventListener('visibilitychange', () => { if (MASTER) postStatus(); });

// ============================================================ models: placement + navigation
function modelOpts(d) { return { ...MODEL_DEFAULTS, ...(d.model || {}) }; }
function resetWalk(d, r) {
  const m = modelOpts(d);
  const s = m.scale;
  const c = r.center0.clone().multiplyScalar(s), min = r.box.min.clone().multiplyScalar(s), max = r.box.max.clone().multiplyScalar(s);
  const eyeModel = new THREE.Vector3(c.x, min.y + EYE.y, max.z + 2.0);
  nav.pos.set(eyeModel.x - EYE.x, min.y, eyeModel.z - EYE.z);
  nav.yaw = 0;
  nav.owner = d.id;
  dirty = true;
}
function applyModel(d, r) {
  const m = modelOpts(d);
  if (!r.pivot) return;
  if (m.mode === 'walk') {
    if (r.pivot.parent !== world) world.add(r.pivot);
    r.pivot.position.set(0, 0, 0); r.pivot.rotation.set(0, 0, 0);
    r.inner.position.set(0, 0, 0); r.inner.rotation.set(0, 0, 0);
    r.inner.scale.setScalar(m.scale);
  } else {
    if (r.pivot.parent !== roomGroup) roomGroup.add(r.pivot);
    const maxDim = Math.max(r.size0.x, r.size0.y, r.size0.z) || 1;
    const k = m.size / maxDim;
    r.inner.scale.setScalar(k);
    r.inner.position.copy(r.center0).multiplyScalar(-k);
    const dist = clamp(m.distance + r.spin.zoom, 0.6, 60);
    r.pivot.position.set(EYE.x, m.height, EYE.z - dist);
    r.pivot.rotation.set(r.spin.pitch, r.spin.yaw + r.spin.auto, 0, 'YXZ');
  }
  r.pivot.visible = d.visible !== false;
}
// master only: move things on (auto-rotate, animations, walking)
function stepMaster(dt) {
  let moving = false;
  for (const d of defs) {
    const r = rt.get(d.id);
    if (!r || r.kind !== 'model' || !r.loaded || d.visible === false) continue;
    const m = modelOpts(d);
    if (m.mode !== 'walk' && m.autoRotate) { r.spin.auto += dt * 0.35; moving = true; }
    if (r.mixer) { r.mixer.update(dt); moving = true; }
  }
  if (performance.now() - nav.vt > 450) nav.v = { fwd: 0, strafe: 0, turn: 0, rise: 0 };
  const owner = walkOwner();
  if (owner) {
    const m = modelOpts(owner);
    const gp = readGamepad();
    const v = { fwd: nav.v.fwd + gp.fwd, strafe: nav.v.strafe + gp.strafe, turn: nav.v.turn + gp.turn, rise: nav.v.rise + gp.rise };
    if (v.fwd || v.strafe || v.turn || v.rise) {
      nav.yaw += v.turn * 1.4 * dt;
      const sp = m.speed * dt;
      nav.pos.add(new THREE.Vector3(v.strafe, 0, -v.fwd).applyAxisAngle(new THREE.Vector3(0, 1, 0), nav.yaw).multiplyScalar(sp));
      nav.pos.y += v.rise * sp;
      moving = true;
    }
  } else {
    const gp = readGamepad();
    const t = topModel();
    if (t && (gp.spinX || gp.spinY || gp.fwd)) {
      const r = rt.get(t.id);
      if (r) { r.spin.yaw -= gp.spinX * dt * 1.5; r.spin.pitch = clamp(r.spin.pitch + gp.spinY * dt, -1.3, 1.3); r.spin.zoom -= gp.fwd * dt * 2; moving = true; }
    }
  }
  return moving;
}
function walkOwner() { return defs.find((d) => d.id === nav.owner && d.type === 'model' && d.visible !== false && modelOpts(d).mode === 'walk') || null; }
function applyNav() {
  if (!walkOwner()) { world.matrix.identity(); skyTurn = 0; }
  else { world.matrix.copy(new THREE.Matrix4().makeRotationY(nav.yaw).setPosition(nav.pos)).invert(); skyTurn = -nav.yaw; }
  world.matrixWorldNeedsUpdate = true;
}
// run a command here and, when the canvas is several windows, in the others too
function share(name, m) { commands[name](m); if (SPLIT) chan.postMessage({ t: name, ...m }); }
let gpButtons = [];
function readGamepad() {
  const out = { fwd: 0, strafe: 0, turn: 0, rise: 0, spinX: 0, spinY: 0 };
  if (!LEAD) return out;   // the others follow the lead's position
  const pads = navigator.getGamepads ? navigator.getGamepads() : [];
  const p = [...pads].find((x) => x && x.connected);
  if (!p) return out;
  const dz = (v) => (Math.abs(v) < 0.15 ? 0 : v);
  out.strafe = dz(p.axes[0] || 0); out.fwd = -dz(p.axes[1] || 0);
  out.turn = -dz(p.axes[2] || 0); out.spinY = dz(p.axes[3] || 0); out.spinX = out.turn;
  const lt = p.buttons[6] ? p.buttons[6].value : 0, rt2 = p.buttons[7] ? p.buttons[7].value : 0;
  out.rise = rt2 - lt;
  const pressed = p.buttons.map((b) => b.pressed);
  if (pressed[0] && !gpButtons[0]) { const t = topModel(); if (t) share('resetView', { id: t.id }); }
  gpButtons = pressed;
  return out;
}
function topModel() { for (let i = defs.length - 1; i >= 0; i--) if (defs[i].type === 'model' && defs[i].visible !== false) return defs[i]; return null; }

// ============================================================ frames (web pages and cube builds, master only)
let buildStream = null, feedId = 1, lastSource = null;
function cubeSrc(d) { const base = d.url || contentUrl(d.src); return base + (base.includes('?') ? '&' : '?') + buildParams(cfg, BL, ROLE === 'span' ? devicePixelRatio : 1); }
function makeFrame(src, kind) {
  const f = document.createElement('iframe');
  f.src = src;
  f.allow = 'autoplay; fullscreen; clipboard-read; clipboard-write; gamepad';
  f.className = kind === 'cube' ? 'frame cube' : 'frame web';
  f.style.opacity = '0';
  (kind === 'cube' ? $('world') : $('frames')).appendChild(f);
  f.addEventListener('load', () => { f.style.opacity = '1'; if (kind === 'cube') buildStream = null; });
  return f;
}
function activeCube() { for (let i = defs.length - 1; i >= 0; i--) if (defs[i].type === 'cube' && defs[i].visible !== false) return defs[i]; return null; }
function placeFrames() {
  const cube = activeCube();
  defs.forEach((d, i) => {
    const r = rt.get(d.id);
    if (!r || !r.iframe) return;
    if (r.direct) { placeDirect(d, r, i); return; }
    // a cube build: one frame covering every surface, shown in the canvas window (the preview shows a feed of it)
    if (d.type === 'cube' && MASTER) {
      r.iframe.style.zIndex = String(2 + i);
      Object.assign(r.iframe.style, { left: '0px', top: '0px', width: BL.Wc + 'px', height: BL.Hc + 'px', display: cube && cube.id === d.id && !testOn ? 'block' : 'none' });
    }
  });
}
function placeDirect(d, r, i) {
  const b = directBox(d);
  Object.assign(r.iframe.style, b ? { left: b.x + 'px', top: b.y + 'px', width: b.w + 'px', height: b.h + 'px', transform: 'none' } : {});
  r.iframe.style.zIndex = String(4 + i);   // above the canvas picture and its overlay
  r.iframe.style.pointerEvents = arranging() ? 'none' : 'auto';
  r.iframe.style.display = !b || d.visible === false || testOn ? 'none' : 'block';
}
function buildCanvas() {
  const cube = activeCube();
  const r = cube && rt.get(cube.id);
  if (!r || !r.iframe) return null;
  let doc; try { doc = r.iframe.contentDocument; } catch (e) { return null; }
  if (!doc) return null;
  const marked = doc.querySelector('canvas[data-cube-output]');
  if (marked) return marked;
  let best = null, area = 0;
  for (const c of doc.querySelectorAll('canvas')) {
    let gl = null; try { gl = c.getContext('webgl2') || c.getContext('webgl'); } catch (e) { gl = null; }
    if (gl && c.width * c.height > area) { area = c.width * c.height; best = c; }
  }
  return best;
}
// the preview's view of a cube build it runs itself: a live feed of the build's canvas, cut into its surfaces
function getFeed() {
  const bc = testOn ? null : buildCanvas();
  if (!bc) return { id: 'none', stream: null };
  if (!buildStream || buildStream._canvas !== bc) { buildStream = bc.captureStream(); buildStream._canvas = bc; }
  if (buildStream !== lastSource) { lastSource = buildStream; feedId++; }
  return { id: feedId + ':' + JSON.stringify([BL.Wc, BL.Hc, BL.regions]), stream: buildStream, Wc: BL.Wc, Hc: BL.Hc, regions: BL.regions };
}
// a click or drag into an embedded page, at a point in its own coordinates
function framePointer(frame, m) {
  let doc; try { doc = frame.contentDocument; } catch (e) { return; }
  if (!doc) return;
  const target = doc.elementFromPoint(m.x, m.y) || doc.body;
  const win = frame.contentWindow;
  const base = { bubbles: true, cancelable: true, composed: true, clientX: m.x, clientY: m.y, screenX: m.x, screenY: m.y, button: 0, buttons: m.buttons || 0, view: win };
  const P = win.PointerEvent || PointerEvent, M = win.MouseEvent || MouseEvent;
  const pe = (type) => new P(type, { ...base, pointerId: 1, pointerType: 'mouse', isPrimary: true });
  if (m.type === 'down') { target.dispatchEvent(pe('pointerdown')); target.dispatchEvent(new M('mousedown', base)); }
  else if (m.type === 'move') { target.dispatchEvent(pe('pointermove')); target.dispatchEvent(new M('mousemove', base)); }
  else if (m.type === 'up') { target.dispatchEvent(pe('pointerup')); target.dispatchEvent(new M('mouseup', base)); target.dispatchEvent(new M('click', base)); }
  else if (m.type === 'wheel') target.dispatchEvent(new (win.WheelEvent || WheelEvent)('wheel', { ...base, deltaY: m.deltaY || 0 }));
}

const feedVideos = [];
function cubeFeedFor(names) {
  const f = getFeed();
  if (!f.stream) { feedVideos.forEach((v) => { v.style.display = 'none'; }); return false; }
  names.forEach((n, i) => {
    let v = feedVideos[i];
    if (!v) { v = document.createElement('video'); v.muted = true; v.autoplay = true; v.playsInline = true; v.className = 'feed'; $('feeds').appendChild(v); feedVideos[i] = v; }
    if (v.srcObject !== f.stream) { v.srcObject = f.stream; v.play().catch(() => {}); }
    const src = f.regions[n];
    const c = rigOf(cfg).geo[n].canvas, dst = { x: c[0] * innerWidth, y: c[1] * innerHeight, w: c[2] * innerWidth, h: c[3] * innerHeight };
    const sx = dst.w / src.w, sy = dst.h / src.h;
    Object.assign(v.style, { display: 'block', width: f.Wc * sx + 'px', height: f.Hc * sy + 'px', left: dst.x - src.x * sx + 'px', top: dst.y - src.y * sy + 'px',
      clipPath: `inset(${src.y * sy}px ${(f.Wc - src.x - src.w) * sx}px ${(f.Hc - src.y - src.h) * sy}px ${src.x * sx}px)` });
  });
  return true;
}
// ============================================================ status + commands
let fpsNow = 0;
function ytDuration(r) { if (!r.yt) return 0; try { const p = ytPlayer(r); const t = p && p.getDuration && p.getDuration(); return isFinite(t) && t > 0 && !r.yt.ad ? t : 0; } catch (e) { return 0; } }
// Space: pause or play every video that is showing
function togglePlay() {
  for (const r of rt.values()) if (r.video) { if (r.video.paused) r.video.play().catch(() => {}); else r.video.pause(); }
  if (MASTER) postStatus();
}
let statusAt = 0;
function postStatus() {
  if (!MASTER) return;
  statusAt = performance.now();
  // every canvas window says where its screens are, so the preview can mirror each one from its own capture
  const geo = rigOf(cfg).geo, map = {};
  for (const v of visible) { const c = geo[v.name] && geo[v.name].canvas; if (c) map[v.name] = [surfPoint(v, c[0], c[1]), surfPoint(v, c[0] + c[2], c[1]), surfPoint(v, c[0], c[1] + c[3])]; }
  chan.postMessage({ t: 'cvlayout', group: GROUP, win: [innerWidth, innerHeight], vis: visible.map((v) => [v.name, v.rect.x, v.rect.y, v.rect.w, v.rect.h]), map });
  if (!LEAD) return;
  const layers = {};
  for (const d of defs) {
    const r = rt.get(d.id);
    if (!r) continue;
    const v = r.video;
    layers[d.id] = {
      loaded: r.loaded, error: r.error, kind: r.kind, aspect: r.aspect, direct: !!r.direct,
      playing: v ? !v.paused : false, time: v ? v.currentTime : 0, duration: ytDuration(r) || (v && isFinite(v.duration) ? v.duration : 0), muted: v ? v.muted : false,
      ad: !!(r.yt && r.yt.ad), title: r.yt ? r.yt.title : undefined, proj: r.yt ? r.yt.proj : undefined, vsize: v ? [v.videoWidth, v.videoHeight] : null,
      slide: r.slides ? r.slides.index : null, slides: r.slides ? r.slides.files.length : null,
      size: r.size0 ? r.size0.toArray().map((x) => +x.toFixed(3)) : null, anim: !!r.mixer,
    };
  }
  chan.postMessage({
    t: 'status', role: ROLE, layers, test: testOn, windows: +Q.get('windows') || 1,
    outRes: [Math.round(innerWidth * devicePixelRatio), Math.round(innerHeight * devicePixelRatio)],
    hidden: document.visibilityState === 'hidden',
    render: renderer.getSize(new THREE.Vector2()).toArray(), fps: Math.round(fpsNow), perf: cfg.perf, gpu: GPU_NAME, stats: perfSample, pageOnTop: pageOnTop(),
    gamepad: !!([...(navigator.getGamepads ? navigator.getGamepads() : [])].find((p) => p && p.connected)),
  });
}
function setConfig(c) {
  const geo = () => JSON.stringify({ r: cfg.room, g: cfg.rig, u: cfg.sub, e: cfg.eye, l: cfg.layout, ro: cfg.rot, f: cfg.flip, s: cfg.screens, p: cfg.perf });
  const before = geo();
  cfg = mergeConfig(c); settingsVersion++;
  computeLayout();
  for (const r of rt.values()) if (r.video && MASTER) r.video.volume = cfg.volume;
  if (MASTER && before !== geo()) for (const d of defs) { const r = rt.get(d.id); if (d.type === 'cube' && r && r.iframe) r.iframe.src = cubeSrc(d); }
  for (const d of defs) { const r = rt.get(d.id); if (r && d.type === 'web' && r.key !== srcKey(d)) { disposeRt(r); rt.delete(d.id); createRt(d); } }
  placeFrames();
  setStats(cfg.showStats);
  dirty = true;
}
// the window playing the content: the canvas, or the preview while the canvas is closed
// does this window play the content right now? The canvas window always, the preview only while the canvas is closed
function hosting() { return MASTER || !canvasOpen(); }
function layerCmd(m) {
  const r = rt.get(m.id);
  if (!r) return;
  const v = r.video;
  const yp = r.yt && ytPlayer(r);
  if (yp && yp.seekTo) {
    try {
      if (m.cmd === 'seek' && isFinite(m.time)) { yp.seekTo(Math.max(0, m.time), true); postStatus(); return; }
      if (m.cmd === 'restart') { yp.seekTo(0, true); yp.playVideo(); postStatus(); return; }
    } catch (e) { /* fall back to the video element */ }
  }
  switch (m.cmd) {
    case 'toggle': if (v) { if (v.paused) v.play().catch(() => {}); else v.pause(); } break;
    case 'play': if (v) v.play().catch(() => {}); break;
    case 'pause': if (v) v.pause(); break;
    case 'seek': if (v && isFinite(m.time)) v.currentTime = Math.max(0, m.time); break;
    case 'restart': if (v) { v.currentTime = 0; v.play().catch(() => {}); } break;
    case 'mute': r.userMuted = !!m.on; if (v) v.muted = !!m.on; break;
    case 'nav': if (r.web && (!SPLIT || LEAD)) window.cubeShell.webNav(r.id, m.action, m.url); break;
    case 'reload': if (r.web) { if (!SPLIT || LEAD) window.cubeShell.webNav(r.id, 'reload'); } else if (r.direct && r.iframe) { try { r.iframe.contentWindow.location.reload(); } catch (e) { r.iframe.src = r.iframe.src; } } else if (r.page && r.page.frame) { try { r.page.frame.contentWindow.location.reload(); } catch (e) { r.page.frame.src = r.page.frame.src; } } break;
    case 'slide': if (r.slides) gotoSlide(r, m.index !== undefined ? m.index : r.slides.index + (m.delta || 0)); break;
    default: break;
  }
  dirty = true;
  postStatus();
}
// a press, move, release or scroll at a point in this window, given to whatever is under it.
// While it runs, fromAfar is set: the mouse can't be locked from another window, so looking around works by dragging.
let fromAfar = false;
function pointAt(m, p) { fromAfar = true; try { pointAt1(m, p); } finally { fromAfar = false; } }
function pointAt1(m, p) {
  const btns = m.buttons !== undefined ? m.buttons : m.type === 'up' ? 0 : 1;
  // a page shown directly in a frame takes the point itself
  for (let i = defs.length - 1; i >= 0; i--) {
    const d = defs[i], r = rt.get(d.id);
    if (!r || !r.direct || !r.iframe || d.visible === false) continue;
    const b = r.iframe.getBoundingClientRect();
    if (p[0] < b.left || p[0] > b.right || p[1] < b.top || p[1] > b.bottom) continue;
    framePointer(r.iframe, { type: m.type, x: p[0] - b.left, y: p[1] - b.top, buttons: btns, deltaY: m.deltaY });
    return;
  }
  // everything else (web pages drawn on the canvas included) hears it as a pointer event on this window
  const target = document.elementFromPoint(p[0], p[1]) || document.body;
  const base = { bubbles: true, cancelable: true, clientX: p[0], clientY: p[1], screenX: p[0], screenY: p[1], button: m.button || 0, buttons: btns, movementX: +m.mx || 0, movementY: +m.my || 0 };
  const pe = (type) => new PointerEvent(type, { ...base, pointerId: 77, pointerType: 'mouse', isPrimary: true });
  if (m.type === 'down') target.dispatchEvent(pe('pointerdown'));
  else if (m.type === 'move') target.dispatchEvent(pe('pointermove'));
  else if (m.type === 'up') { target.dispatchEvent(pe('pointerup')); target.dispatchEvent(new MouseEvent((m.button | 0) === 2 ? 'contextmenu' : 'click', base)); }
  else if (m.type === 'wheel') target.dispatchEvent(new WheelEvent('wheel', { ...base, deltaY: m.deltaY || 0 }));
}
// where the network remote's pointer is, shown as a ring so people can follow it
let rcurEl = null, rcurT = null;
function remoteCursor(p) {
  if (!rcurEl) { rcurEl = document.createElement('div'); rcurEl.id = 'rcursor'; rcurEl.style.cssText = 'position:fixed;z-index:60;width:22px;height:22px;margin:-11px 0 0 -11px;border:2px solid #fff;border-radius:50%;box-shadow:0 0 0 2px rgba(0,0,0,.6);pointer-events:none;transition:opacity .3s'; document.body.append(rcurEl); }
  rcurEl.style.left = p[0] + 'px'; rcurEl.style.top = p[1] + 'px'; rcurEl.style.opacity = '1';
  clearTimeout(rcurT); rcurT = setTimeout(() => { if (rcurEl) rcurEl.style.opacity = '0'; }, 3000);
}
const commands = {
  cue: (m) => startCue(m),
  // a press, drag or release from the control panel's 3D view, at a canvas point: played here as if on the screens
  vpointer: (m) => {
    // to the canvas window when it is open, else to the preview, which is then playing everything itself
    if (m.to === 'preview' ? !PREVIEW : !MASTER) return;
    const p = clientOfCanvas(m.cu, m.cv, m.type === 'down' ? true : m.type === 'move' || m.type === 'up' ? false : undefined);
    if (m.type === 'up') vpSurf = null;
    if (!p) return;
    if (m.remote) remoteCursor(p);
    pointAt(m, p);
  },
  gsync: (m) => takeSync(m),
  nodeFocus: (m) => { if (PREVIEW) { nodeFocus = m.id || null; recheckPreview(); } },
  // keys from the network remote, played here as if typed on this PC
  rkey: (m) => {
    if (m.to === 'preview' ? !PREVIEW : !LEAD) return;
    const type = m.type === 'up' ? 'keyup' : 'keydown';
    const kc = { ' ': 32, Enter: 13, Backspace: 8, Escape: 27, Tab: 9, ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40 }[m.key] || (m.key.length === 1 ? m.key.toUpperCase().charCodeAt(0) : 0);
    const ev = { key: m.key, code: m.code || '', keyCode: kc, location: 0, repeat: false };
    // a game or page in front takes the key, as it would from this keyboard
    const fp = !arranging() && frontPage();
    if (PREVIEW || m.key === 'Escape') {   // the preview ignores the keyboard, and Esc from a remote must not close the canvas
      if (fp) { forwardKey(fp.r.page.frame, ev, type); return; }
      if (type === 'keyup') return;
      if (m.key === ' ') { togglePlay(); return; }
      if (['ArrowRight', 'ArrowLeft', 'PageDown', 'PageUp'].includes(m.key)) chan.postMessage({ t: 'canvasKey', dir: m.key === 'ArrowRight' || m.key === 'PageDown' ? 1 : -1 });
      return;
    }
    const k = new KeyboardEvent(type, { key: m.key, code: m.code || '', bubbles: true, cancelable: true });
    try { Object.defineProperty(k, 'keyCode', { get: () => kc }); } catch (e) { /* fine */ }
    dispatchEvent(k);
  },
  mapMode: (m) => { mapping.on = !!m.on; mapping.tool = m.tool === 'mask' ? 'mask' : 'pins'; mapping.focus = Array.isArray(m.focus) ? m.focus : m.focus ? [m.focus] : null; mapping.key = m.key || (mapping.focus && mapping.focus[0]); mapping.label = m.label || ''; mapping.wizard = !!m.wizard; if (mapping.on) { clearTimeout(cursorT); document.body.style.cursor = mapping.wizard ? 'default' : 'crosshair'; } testOn = mapping.on ? true : !!m.test; overlayKey = ''; dirty = true; if (MASTER) postStatus(); },
  canvasBye: () => { if (PREVIEW) { canvasSeen = 0; canvasLayouts.clear(); } },
  status: (m) => { if (PREVIEW && (m.role === 'span' || m.role === 'main')) canvasSeen = performance.now(); },
  cvlayout: (m) => { if (PREVIEW) canvasLayouts.set(m.group || 0, { win: m.win, vis: new Map(m.vis.map(([n, x, y, w, h]) => [n, [x, y, w, h]])) }); },
  cfg: (m) => { const wasLook = cfg.lookMode; const was = cfg.canvasMouse; setConfig(m.cfg);
    if (MASTER && wasLook && wasLook !== cfg.lookMode) { if (cfg.lookMode === 'drag' && document.pointerLockElement) document.exitPointerLock(); toast(cfg.lookMode === 'drag' ? 'Drag to look around' : 'Click to lock the mouse, Esc to unlock it'); } if (MASTER && was && was !== cfg.canvasMouse) toast(cfg.canvasMouse === 'arrange' ? 'Arrange: drag to move, scroll to resize' : 'Interact: clicks go to the content'); },
  state: (m) => setLayers(m.layers || []),
  layerCmd: (m) => { if (hosting()) layerCmd(m); },
  nav: (m) => { if (!hosting()) return; nav.v = { fwd: 0, strafe: 0, turn: 0, rise: 0, ...(m.v || {}) }; nav.vt = performance.now(); if (m.id) nav.owner = m.id; },
  spin: (m) => {
    if (!hosting()) return;
    const r = rt.get(m.id); if (!r) return;
    const d = defs.find((x) => x.id === m.id);
    if (d && modelOpts(d).mode === 'walk') { nav.yaw += (m.dyaw || 0); nav.owner = m.id; dirty = true; return; }
    r.spin.yaw += m.dyaw || 0; r.spin.pitch = clamp(r.spin.pitch + (m.dpitch || 0), -1.3, 1.3); r.spin.zoom += m.dzoom || 0;
    dirty = true;
  },
  resetView: (m) => {
    if (!hosting()) return;
    const r = rt.get(m.id); const d = defs.find((x) => x.id === m.id);
    if (!r || !d) return;
    r.spin = { yaw: 0, pitch: 0, zoom: 0, auto: 0 };
    if (r.loaded && modelOpts(d).mode === 'walk') resetWalk(d, r);
    dirty = true;
  },
  walkStart: (m) => { if (!hosting()) return; const r = rt.get(m.id); const d = defs.find((x) => x.id === m.id); if (r && d && r.loaded) resetWalk(d, r); },
  volume: (m) => { cfg.volume = m.v; if (hosting()) for (const r of rt.values()) if (r.video) r.video.volume = m.v; },
  test: (m) => { testOn = !!m.on; placeFrames(); if (MASTER) postStatus(); dirty = true; },
  hello: () => { postStatus(); if (MASTER) dirty = true; },   // a control panel that has just opened needs a fresh copy of the picture
};
chan.onmessage = (e) => { const m = e.data; if (m && commands[m.t]) commands[m.t](m); };

// ============================================================ keyboard (on the canvas window)
const keys = new Set();
const KEYMAP = { ArrowLeft: 'Left', ArrowRight: 'Right', ArrowUp: 'Up', ArrowDown: 'Down', ' ': 'Space', Enter: 'Enter', Backspace: 'Backspace', Tab: 'Tab', Escape: 'Escape', Delete: 'Delete', Home: 'Home', End: 'End', PageUp: 'PageUp', PageDown: 'PageDown' };
// the web page with the keyboard: the one clicked last, or the front layer if that is a web page
function keyWeb() {
  if (webFocus && rt.get(webFocus) && rt.get(webFocus).web) return webFocus;
  for (let i = defs.length - 1; i >= 0; i--) { const d = defs[i], r = rt.get(d.id); if (!r || !r.loaded || d.visible === false) continue; return r.web ? d.id : null; }
  return null;
}
function webKey(e, type) {
  const webFocus = keyWeb();
  if (!(WEB && webFocus) || arranging()) return false;
  const code = KEYMAP[e.key] || (e.key.length === 1 ? e.key : null);
  if (!code) return true;
  const mods = []; if (e.shiftKey) mods.push('shift'); if (e.ctrlKey) mods.push('control'); if (e.altKey) mods.push('alt');
  window.cubeShell.webInput(webFocus, { type, keyCode: code, modifiers: mods });
  if (type === 'keyDown' && e.key.length === 1 && !e.ctrlKey && !e.altKey) window.cubeShell.webInput(webFocus, { type: 'char', keyCode: e.key, modifiers: mods });
  e.preventDefault();
  return true;
}
addEventListener('keyup', (e) => { webKey(e, 'keyUp'); });
addEventListener('keydown', (e) => {
  if (PREVIEW) return;
  // Escape leaves mapping, or else gets out of the canvas back to the control panel. Shift+Esc goes to the page.
  if (e.key === 'Escape' && !e.shiftKey) {
    e.preventDefault(); e.stopImmediatePropagation();
    if (document.pointerLockElement) { document.exitPointerLock(); return; }
    if (mapping.on) { chan.postMessage({ t: 'mapEsc' }); return; }
    if (SHELL) window.cubeShell.hideCanvas();
    return;
  }
  // Ctrl+L: capture the mouse on 360 content (FPS style), or drag to look. Never sent to games.
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'l' && MASTER) {
    e.preventDefault();
    const next = cfg.lookMode === 'drag' ? 'capture' : 'drag';
    if (next === 'drag' && document.pointerLockElement) document.exitPointerLock();
    chan.postMessage({ t: 'lookMode', mode: next });
    return;
  }
  // Ctrl+Z / Ctrl+Y undo and redo in the control panel, unless a web page has the keyboard
  if ((e.ctrlKey || e.metaKey) && ['z', 'y'].includes(e.key.toLowerCase()) && MASTER && !(SHELL && webFocus && !arranging())) {
    e.preventDefault(); chan.postMessage({ t: 'undo', dir: e.key.toLowerCase() === 'y' || e.shiftKey ? 1 : -1 }); return;
  }
  const dp = MASTER && !arranging() && frontDirect();
  if (dp) { forwardKey(dp, e, 'keydown'); try { dp.contentWindow.focus(); } catch (err) { /* ignore */ } if (!['F11', 'F5'].includes(e.key)) e.preventDefault(); return; }
  if (webKey(e, 'keyDown')) return;
  const fp = MASTER && !arranging() && frontPage();
  if (fp) { forwardKey(fp.r.page.frame, e, 'keydown'); if (!['F11', 'F5'].includes(e.key)) e.preventDefault(); return; }
  const k = e.key.toLowerCase();
  if (!MASTER) return;
  if (!LEAD) { e.preventDefault(); chan.postMessage({ t: 'rkey', to: 'canvas', type: 'down', key: e.key, code: e.code }); return; }
  if (k === 'm') { chan.postMessage({ t: 'mouseMode', mode: arranging() ? 'interact' : 'arrange' }); return; }
  if (k === 't') { commands.test({ on: !testOn }); if (SPLIT) chan.postMessage({ t: 'test', on: testOn }); return; }
  if (k === ' ') { e.preventDefault(); togglePlay(); return; }
  if (['pagedown', 'pageup', 'arrowright', 'arrowleft'].includes(k) && !(topModel() && modelOpts(topModel()).mode === 'walk')) {
    e.preventDefault(); chan.postMessage({ t: 'canvasKey', dir: k === 'pagedown' || k === 'arrowright' ? 1 : -1 }); return;
  }
  keys.add(k); keyNav();
});
addEventListener('keyup', (e) => {
  if (!MASTER) return;
  { const dp = !arranging() && frontDirect(); if (dp) { forwardKey(dp, e, 'keyup'); return; } }
  { const fp = frontPage(); if (fp) { forwardKey(fp.r.page.frame, e, 'keyup'); return; } }
  if (!LEAD) { chan.postMessage({ t: 'rkey', to: 'canvas', type: 'up', key: e.key, code: e.code }); return; }
  keys.delete(e.key.toLowerCase()); keyNav();
});
function keyNav() {
  const t = topModel(); if (!t || modelOpts(t).mode !== 'walk') return;
  const has = (...a) => a.some((x) => keys.has(x));
  nav.owner = t.id; nav.vt = performance.now() + 1e9;
  nav.v = { fwd: (has('w', 'arrowup') ? 1 : 0) - (has('s', 'arrowdown') ? 1 : 0), strafe: (has('d') ? 1 : 0) - (has('a') ? 1 : 0),
    turn: (has('arrowleft', 'q') ? 1 : 0) - (has('arrowright', 'e') ? 1 : 0), rise: (has('r') ? 1 : 0) - (has('c') ? 1 : 0) };
  if (!Object.values(nav.v).some((x) => x)) nav.vt = 0;
}
if (MASTER) document.addEventListener('pointerdown', unlockAudio);
// the first click lets the browser play sound: unmute what was muted only for autoplay, never what the user muted
function unlockAudio() {
  if (!MASTER || muted) return;
  for (const [id, r] of rt) {
    const d = defs.find((x) => x.id === id);
    if (r.video && r.video.muted && !r.userMuted && !(d && d.muted)) r.video.muted = false;
  }
}

// ============================================================ overlay (idle text, calibration labels)
function drawOverlay() {
  const dpr = devicePixelRatio;
  const W = Math.round(innerWidth * dpr), H = Math.round(innerHeight * dpr);
  if (overlay.width !== W || overlay.height !== H) { overlay.width = W; overlay.height = H; }
  octx.setTransform(1, 0, 0, 1, 0, 0); octx.clearRect(0, 0, W, H); octx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const empty = !defs.some((d) => d.visible !== false);
  const wallV = visible.find((v) => v.name === rigMaster(cfg));
  if (empty && !testOn && wallV) {
    const wall = wallV.rect;
    octx.textAlign = 'center'; octx.textBaseline = 'middle';
    const big = Math.min(wall.h * 0.16, wall.w * 0.06);
    octx.fillStyle = '#e6ecfa'; octx.font = `700 ${big}px "Segoe UI", system-ui, sans-serif`;
    octx.fillText('Engine³', wall.x + wall.w / 2, wall.y + wall.h * 0.4);
    octx.fillStyle = '#8fa3cc'; octx.font = `500 ${big * 0.36}px "Segoe UI", system-ui, sans-serif`;
    octx.fillText('Ready. Add something to the canvas in the control panel.', wall.x + wall.w / 2, wall.y + wall.h * 0.58);
  }
  if (testOn && !mapping.on) for (const v of visible) drawSurfaceLabels(octx, v.name, v.rect, cfg);
  if (PREVIEW) return;
  // outlines: everything outside a screen's outline is black
  for (const v of visible) {
    const m = cfg.map && cfg.map[v.name], R = v.rect;
    if (!m || !m.mask || m.mask.length < 3 || mapping.on) continue;
    // kept inside this screen: a shape drawn across a whole shared display must not spill onto its neighbour
    octx.save(); octx.beginPath(); octx.rect(R.x, R.y, R.w, R.h); octx.clip();
    octx.beginPath(); octx.rect(R.x, R.y, R.w, R.h);
    m.mask.forEach((p, i) => (i ? octx.lineTo : octx.moveTo).call(octx, R.x + p[0] * R.w, R.y + p[1] * R.h));
    octx.closePath(); octx.fillStyle = '#000'; octx.fill('evenodd'); octx.restore();
  }
  if (mapping.on) drawMapping();
}

// ============================================================ mapping: fit each screen's picture to its real edges
// Corners: drag the four corners to where the picture should meet the screen's edges (the picture warps to fit).
// Outline: click to add points round the part of the screen that is really there, drag to move, right-click to remove.
// Points are kept per screen in its display area, 0..1 with y down. The control panel saves them.
const mapping = { on: false, tool: 'pins', drag: null, focus: null, wizard: false };
function mapOf(n) { cfg.map = cfg.map || {}; return cfg.map[n] || (cfg.map[n] = {}); }
function drawMapping() {
  if (mapping.wizard) {
    // the guided wizard: the display being mapped shows its border (one border for a display shared by several
    // screens, like the half-cube's wrapped wall), the rest go dark
    const focus = mapping.focus || [];
    const fv = visible.filter((v) => focus.includes(v.name));
    for (const v of visible) if (!focus.includes(v.name)) { const R = v.rect; octx.fillStyle = 'rgba(0,0,0,0.85)'; octx.fillRect(R.x, R.y, R.w, R.h); }
    if (!fv.length) return;
    const x0 = Math.min(...fv.map((v) => v.rect.x)), y0 = Math.min(...fv.map((v) => v.rect.y));
    const R = { x: x0, y: y0, w: Math.max(...fv.map((v) => v.rect.x + v.rect.w)) - x0, h: Math.max(...fv.map((v) => v.rect.y + v.rect.h)) - y0 };
    const m = (cfg.map && cfg.map[mapping.key]) || {};
    const P = (p) => [R.x + p[0] * R.w, R.y + p[1] * R.h];
    octx.lineWidth = Math.max(4, Math.min(R.w, R.h) * 0.012); octx.strokeStyle = '#e0b84a'; octx.setLineDash([]);
    octx.beginPath(); patchOutline(m).forEach((p, i) => (i ? octx.lineTo : octx.moveTo).apply(octx, P(p))); octx.closePath(); octx.stroke();
    if (m.mask && m.mask.length) {
      octx.strokeStyle = '#4fd1ff'; octx.lineWidth = Math.max(3, Math.min(R.w, R.h) * 0.008);
      octx.beginPath(); m.mask.forEach((p, i) => (i ? octx.lineTo : octx.moveTo).apply(octx, P(p))); if (m.mask.length > 2) octx.closePath(); octx.stroke();
    }
    const big = Math.max(16, Math.min(R.h * 0.08, R.w * 0.05));
    octx.fillStyle = 'rgba(0,0,0,0.7)'; octx.fillRect(R.x + R.w / 2 - big * 6, R.y + R.h / 2 - big * 1.1, big * 12, big * 2.2);
    octx.fillStyle = '#fff'; octx.font = `700 ${big}px "Segoe UI", system-ui, sans-serif`; octx.textAlign = 'center'; octx.textBaseline = 'middle';
    octx.fillText('MAPPING ' + String(mapping.label || '').toUpperCase(), R.x + R.w / 2, R.y + R.h / 2 - big * 0.35);
    octx.font = `500 ${big * 0.45}px "Segoe UI", system-ui, sans-serif`; octx.fillStyle = '#e0b84a';
    octx.fillText('Follow the steps on the control panel', R.x + R.w / 2, R.y + R.h / 2 + big * 0.55);
    return;
  }
  for (const v of visible) {
    const R = v.rect, m = (cfg.map && cfg.map[v.name]) || {};
    const P = (p) => [R.x + p[0] * R.w, R.y + p[1] * R.h];
    octx.lineWidth = 2; octx.strokeStyle = '#e0b84a'; octx.setLineDash([]);
    octx.beginPath(); patchOutline(m).forEach((p, i) => (i ? octx.lineTo : octx.moveTo).apply(octx, P(p))); octx.closePath(); octx.stroke();
    // square handles on the corners, round ones on the middle of each edge (drag those to bow the edge)
    if (mapping.tool === 'pins') mapHandles(m).forEach((p, i) => {
      const [x, y] = P(p);
      octx.fillStyle = '#e0b84a'; octx.strokeStyle = '#000';
      octx.beginPath(); if (i < 4) octx.rect(x - 9, y - 9, 18, 18); else octx.arc(x, y, 8, 0, Math.PI * 2);
      octx.fill(); octx.stroke();
    });
    if (m.mask && m.mask.length) {
      octx.strokeStyle = '#4fd1ff'; octx.setLineDash([8, 6]);
      octx.beginPath(); m.mask.forEach((p, i) => (i ? octx.lineTo : octx.moveTo).apply(octx, P(p))); if (m.mask.length > 2) octx.closePath(); octx.stroke(); octx.setLineDash([]);
      if (mapping.tool === 'mask') for (const p of m.mask) { const [x, y] = P(p); octx.beginPath(); octx.arc(x, y, 8, 0, 7); octx.fillStyle = '#4fd1ff'; octx.fill(); octx.strokeStyle = '#000'; octx.stroke(); }
    }
    octx.fillStyle = 'rgba(0,0,0,0.6)'; octx.fillRect(R.x + R.w / 2 - 170, R.y + R.h / 2 - 34, 340, 68);
    octx.fillStyle = '#fff'; octx.font = '700 20px "Segoe UI", system-ui, sans-serif'; octx.textAlign = 'center'; octx.textBaseline = 'middle';
    octx.fillText(surfLabel(cfg, v.name).toUpperCase(), R.x + R.w / 2, R.y + R.h / 2 - 12);
    octx.font = '500 13px "Segoe UI", system-ui, sans-serif'; octx.fillStyle = '#e0b84a';
    octx.fillText(mapping.tool === 'pins' ? 'Drag the corners to the edges of the picture. Drag the round handles to curve an edge' : 'Click round the edge. Right-click a point to remove it', R.x + R.w / 2, R.y + R.h / 2 + 14);
  }
}
// the nearest point of any screen within reach, else the screen under the pointer (to add an outline point)
function mapHit(x, y) {
  let hit = null, bd = 16;
  for (const v of visible) {
    const R = v.rect, m = (cfg.map && cfg.map[v.name]) || {};
    const list = mapping.tool === 'pins' ? mapHandles(m) : (m.mask || []);
    const inside = x >= R.x && x <= R.x + R.w && y >= R.y && y <= R.y + R.h;   // where corners meet, the screen under the pointer wins
    list.forEach((p, i) => { const d = Math.hypot(R.x + p[0] * R.w - x, R.y + p[1] * R.h - y) - (inside ? 4 : 0); if (d < bd) { bd = d; hit = { v, i, p: [(x - R.x) / R.w, (y - R.y) / R.h] }; } });
  }
  if (hit) return hit;
  for (const v of visible) {
    const R = v.rect;
    if (x >= R.x && x <= R.x + R.w && y >= R.y && y <= R.y + R.h) return { v, i: -1, p: [(x - R.x) / R.w, (y - R.y) / R.h] };
  }
  return null;
}
function mapSave(n) { settingsVersion++; chan.postMessage({ t: 'mapEdit', name: n, map: JSON.parse(JSON.stringify(cfg.map[n] || {})) }); }
if (MASTER) {
  const cap = { capture: true };
  addEventListener('pointerdown', (e) => {
    if (!mapping.on) return;
    e.stopImmediatePropagation(); e.preventDefault();
    if (mapping.wizard) return;
    const h = mapHit(e.clientX, e.clientY); if (!h) return;
    const m = mapOf(h.v.name);
    if (mapping.tool === 'pins') {
      if (h.i < 0) return;
      mapping.drag = { n: h.v.name, i: h.i };
    } else {
      m.mask = m.mask || [];
      if (e.button === 2) { if (h.i >= 0) { m.mask.splice(h.i, 1); if (!m.mask.length) delete m.mask; mapSave(h.v.name); } }
      else if (h.i >= 0) mapping.drag = { n: h.v.name, i: h.i, mask: true };
      else {
        // add the point where it fits best: between the two neighbours it is closest to
        const L = m.mask;
        let at = L.length;
        if (L.length >= 3) {
          let bd = Infinity;
          for (let i = 0; i < L.length; i++) {
            const a = L[i], b = L[(i + 1) % L.length];
            const d = Math.hypot(h.p[0] - a[0], h.p[1] - a[1]) + Math.hypot(h.p[0] - b[0], h.p[1] - b[1]) - Math.hypot(a[0] - b[0], a[1] - b[1]);
            if (d < bd) { bd = d; at = i + 1; }
          }
        }
        L.splice(at, 0, [clamp(h.p[0], 0, 1), clamp(h.p[1], 0, 1)]);
        mapping.drag = { n: h.v.name, i: at, mask: true };
      }
    }
    drawOverlay(); dirty = true;
  }, cap);
  addEventListener('pointermove', (e) => {
    if (!mapping.on) return;
    e.stopImmediatePropagation();
    const g = mapping.drag; if (!g) return;
    const v = visible.find((x) => x.name === g.n); if (!v) return;
    const R = v.rect, p = [clamp((e.clientX - R.x) / R.w, -0.25, 1.25), clamp((e.clientY - R.y) / R.h, -0.25, 1.25)];
    const m = mapOf(g.n);
    if (g.mask) m.mask[g.i] = [clamp(p[0], 0, 1), clamp(p[1], 0, 1)]; else moveMapHandle(m, g.i, p);
    settingsVersion++;
    drawOverlay(); dirty = true;
  }, cap);
  addEventListener('pointerup', (e) => {
    if (!mapping.on) return;
    e.stopImmediatePropagation();
    if (mapping.drag) { mapSave(mapping.drag.n); mapping.drag = null; }
  }, cap);
  addEventListener('wheel', (e) => { if (mapping.on) e.stopImmediatePropagation(); }, { capture: true, passive: true });
}

// ============================================================ render loop (only draws when something changed)
let shadowDrawnFor = '';   // what the shadow was last worked out for (see the frame loop)
let fpsFrame = 0, fpsAcc = 0, fpsN = 0, last = performance.now(), statusAcc = 0, beat = 0, overlayKey = '';
function setSurfaceUniforms(u, n, i, c) {
  if (u.uPa) { u.uPa.value.fromArray(c.pa); u.uPb.value.fromArray(c.pb); u.uPc.value.fromArray(c.pc); }
  u.uSurf.value = i;
  const rg = rigOf(cfg), g = rg.geo[n];
  u.uShape.value = g.shape === 'cyl' ? 1 : 0;
  if (g.shape === 'cyl') { const k = g.cyl; u.uCyl.value.set(k.cx, k.cz, k.R, k.a0); u.uCyl2.value.set(k.a1, k.y0, k.h); }
  else { u.uO.value.fromArray(g.O); u.uU.value.fromArray(g.U); u.uV.value.fromArray(g.V); }
  u.uCR.value.fromArray(g.canvas); u.uCM.value.set(rg.W, rg.T); u.uTop.value = rg.top;
  u.uCut.value.set(g.cut ? 1 : 0, g.cut ? g.cut.cx : 0, g.cut ? g.cut.cz : 0, g.cut ? g.cut.R : 0);
  const sc = PREVIEW ? NOROT() : cfg;
  const ax = stAxes(sc, n);
  u.uSTA.value.fromArray(ax.A); u.uSTB.value.fromArray(ax.B); u.uSTC.value.fromArray(ax.C);
}
// ---- mapped screens
// A screen whose corners or edges have been moved in mapping is first drawn flat into a picture of its own, exactly
// as an unmapped screen is drawn onto the canvas. The finished picture is then stretched over a grid of triangles
// in the shape of the mapping. The graphics card stretches a picture over triangles for almost nothing, so mapping
// costs the same however many layers the screen has and however many points shape its edges.
const WARP_STEPS = 48;   // triangles along each side of the grid: enough for a curved edge to look smooth
const warpMat = new THREE.ShaderMaterial({
  uniforms: { uPicture: { value: null } },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
  fragmentShader: `precision highp float; uniform sampler2D uPicture; varying vec2 vUv; void main(){ gl_FragColor = vec4(texture2D(uPicture, vUv).rgb, 1.0); }`,
  depthTest: false, depthWrite: false,
});
const warpCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);   // not used by the material, which places the grid itself
const flatPictures = new Map();   // screen name -> { target, mesh, shapedAt: the settings version its grid was shaped at }
function warpGrid() {
  const points = WARP_STEPS + 1, uv = new Float32Array(points * points * 2), index = [];
  for (let row = 0; row < points; row++) for (let col = 0; col < points; col++) uv.set([col / WARP_STEPS, row / WARP_STEPS], (row * points + col) * 2);
  for (let row = 0; row < WARP_STEPS; row++) for (let col = 0; col < WARP_STEPS; col++) {
    const at = row * points + col;
    index.push(at, at + 1, at + points, at + 1, at + points + 1, at + points);
  }
  const grid = new THREE.BufferGeometry();
  grid.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  grid.setAttribute('position', new THREE.BufferAttribute(new Float32Array(points * points * 3), 3));
  grid.setIndex(index);
  return grid;
}
// moves the grid's points to where the mapping puts them on the display
function shapeWarpGrid(grid, pins, bows) {
  const position = grid.getAttribute('position'), points = WARP_STEPS + 1;
  for (let row = 0; row < points; row++) for (let col = 0; col < points; col++) {
    const q = patchPoint(pins, bows, col / WARP_STEPS, row / WARP_STEPS);
    position.setXYZ(row * points + col, q[0] * 2 - 1, q[1] * 2 - 1, 0);
  }
  position.needsUpdate = true;
}
// The flat picture and shaped grid for a mapped screen, made or resized as needed.
function flatPictureFor(name, width, height, pins, bows) {
  let picture = flatPictures.get(name);
  if (!picture) {
    const mesh = new THREE.Mesh(warpGrid(), warpMat);
    mesh.frustumCulled = false;
    picture = { target: new THREE.WebGLRenderTarget(width, height, { depthBuffer: false }), mesh, shapedAt: -1 };
    flatPictures.set(name, picture);
  }
  if (picture.target.width !== width || picture.target.height !== height) picture.target.setSize(width, height);
  if (picture.shapedAt !== settingsVersion) { shapeWarpGrid(picture.mesh.geometry, pins, bows); picture.shapedAt = settingsVersion; }
  return picture;
}
function freeFlatPicturesExcept(namesInUse) {
  for (const [name, picture] of flatPictures) {
    if (namesInUse.has(name)) continue;
    picture.target.dispose(); picture.mesh.geometry.dispose(); flatPictures.delete(name);
  }
}
// a curved screen (part of a cylinder), as against a flat one
function curvedSurface(n) { return rigOf(cfg).geo[n].shape === 'cyl'; }
// new video frames, as each playing video gets them
let videoFresh = false, lastVideoDraw = 0, lastPvDraw = 0, dirtyLater = false;
function hookVideo(v) {
  if (v.__cubeHooked || !v.requestVideoFrameCallback) { if (!v.requestVideoFrameCallback) videoFresh = true; return; }
  v.__cubeHooked = true;
  const cb = () => { videoFresh = true; v.requestVideoFrameCallback(cb); };
  v.requestVideoFrameCallback(cb);
}
function frame(now) {
  // the app can move the window after it opens (or after the displays change) without resizing it: place the surfaces again
  if (ROLE === 'span' && layoutAt && (window.screenX !== layoutAt[0] || window.screenY !== layoutAt[1])) resize();
  requestAnimationFrame(frame);
  if (perfSampler) perfSampler.tick(now);
  const dt = Math.min(0.1, (now - last) / 1000); last = now;

  // ---- what is showing
  let pano = null, model = null, videoPlaying = false, visNew = false;
  const panos = [];
  for (const d of defs) {
    const r = rt.get(d.id);
    if (!r || d.visible === false || !r.loaded) continue;
    if (r.vis && !testOn) {
      const [w, h] = visualSize(d);
      const o = d.visual || {}, room = o.fill !== 'box';
      if (r.vis.update(renderer, o, w, h, now, visualFps(), room ? panoBand(d) : null, (o.graph && o.graph.nodes && o.graph.nodes.some((n) => n.type === 'audioin' || (n.params && n.params.sound > 0))) ? soundLevel() : 0)) {
        r.tex = r.vis.tex(); r.aspect = w / h; visNew = true;
        const err = r.vis.error ? 'Custom code: ' + r.vis.error : '';
        if (err !== (r.visErr || '')) { r.visErr = err; r.error = err; if (MASTER) postStatus(); }
      }
    }
    if (r.kind === 'pano' && texOf(r)) { panos.push({ d, r }); pano = { d, r }; }
    if (r.kind === 'model') model = { d, r };
    if (r.video && !r.video.paused) { videoPlaying = true; hookVideo(r.video); }
  }
  for (const d of defs) { const r = rt.get(d.id); if (r && r.page && r.page.cull) updateCull(d, r, !!pano && pano.r === r && !testOn); }
  // see-through 360 layers on top are drawn over the first solid one below them
  let overs = [];
  if (panos.length > 1) {
    let b = panos.length - 1;
    while (b > 0 && seeThrough(panos[b].d)) b--;
    overs = panos.slice(b + 1); pano = panos[b];
  } else if (panos.length === 1 && seeThrough(panos[0].d)) { overs = panos.slice(); pano = null; }
  if (pano && roomText(pano.d)) { overs.unshift(pano); pano = null; }   // text in the room never acts as the backdrop
  const cube = activeCube();
  const cubeShowing = cube && !testOn;
  let animating = visNew;
  if (MASTER) {
    if (fade < 0.999) animating = true;   // keep drawing while a cue fades (the fade itself is timed in startCue)
    if (stepMaster(dt)) animating = true;
  }
  // a playing video needs a new picture only when it has a new frame (usually 30 a second), not on every refresh
  if (videoPlaying && (videoFresh || now - lastVideoDraw > 100)) animating = true;
  // the mirror of the canvas window changes every frame of the capture
  const mirroring = PREVIEW && !mapping.on && !!mirrorVideo();
  if (mirroring) animating = true;
  // while the canvas window is open the preview is only a guide: 15 pictures a second is plenty (30 when mirroring)
  if (PREVIEW && canvasOpen() && now - lastPvDraw < (mirroring ? 33 : 66)) { animating = false; if (dirty) dirtyLater = true; dirty = false; }
  else if (dirtyLater) { dirty = true; dirtyLater = false; }

  // ---- a cube build: the canvas window shows the build's frame, the preview (playing it itself) a live feed of it
  const showFeed = cubeShowing && !mirroring && PREVIEW && cubeFeedFor(rigNames(cfg));
  if (!showFeed) feedVideos.forEach((v) => { v.style.display = 'none'; });
  if (MASTER) { $('stage').style.visibility = cubeShowing ? 'hidden' : 'visible'; $('world').style.visibility = cubeShowing ? 'visible' : 'hidden'; }
  else $('stage').style.visibility = showFeed ? 'hidden' : 'visible';

  const okey = [testOn, defs.some((d) => d.visible !== false), innerWidth, innerHeight, settingsVersion, mapping.on, mapping.tool, (mapping.focus || []).join('+'), mapping.key, mapping.wizard].join('|');
  if (okey !== overlayKey) { overlayKey = okey; drawOverlay(); }

  if ((cubeShowing && !mirroring) || (!animating && !dirty)) { tick(dt); return; }
  dirty = false; videoFresh = false; lastVideoDraw = now; lastPvDraw = now;
  if (perfSampler) perfSampler.drawStart();

  // ---- prepare the 3D scene
  applyNav();
  for (const d of defs) { const r = rt.get(d.id); if (r && r.kind === 'model' && r.loaded) applyModel(d, r); }
  const mo = model ? modelOpts(model.d) : null;
  if (pano) {
    setSkyUniforms(skyUniforms, pano);
  } else skyUniforms.uMode.value = mo && mo.light === 'outdoor' ? 3 : 2;
  if (mo) {
    renderer.toneMappingExposure = mo.exposure; sceneExposure.value = mo.exposure;
    const usePano = mo.light === 'pano' && pano && !pano.r.video;
    if (usePano && panoEnvSrc !== pano.r.tex) {
      if (panoEnv) panoEnv.dispose();
      const t = pano.r.tex.clone(); t.colorSpace = THREE.SRGBColorSpace; t.mapping = THREE.EquirectangularReflectionMapping; t.needsUpdate = true;
      panoEnv = pmrem.fromEquirectangular(t).texture; panoEnvSrc = pano.r.tex;
    }
    scene.environment = usePano ? panoEnv : studioEnv;
    scene.environmentIntensity = mo.light === 'outdoor' ? 0.6 : 1.0;
    hemi.intensity = mo.light === 'outdoor' ? 1.1 : 0.4;
    sun.intensity = mo.light === 'outdoor' ? 3.2 : mo.light === 'pano' ? 1.2 : 2.0;
    const showcase = mo.mode !== 'walk';
    const focus = showcase ? model.r.pivot.position : new THREE.Vector3(EYE.x, 0, EYE.z - 4);
    sun.position.set(focus.x + 6, 12, focus.z + 8); sun.target.position.copy(focus);
    const span = showcase ? Math.max(mo.size * 1.5, 4) : 30;
    Object.assign(sun.shadow.camera, { left: -span, right: span, top: span, bottom: -span, near: 0.5, far: 60 });
    sun.shadow.camera.updateProjectionMatrix();
    groundShadow.visible = mo.ground && showcase && sun.castShadow; stage.visible = mo.ground && showcase && !pano;
    if (showcase) { stage.scale.setScalar(mo.size * 1.6); stage.position.set(model.r.pivot.position.x, 0.002, model.r.pivot.position.z); }
    grid.visible = mo.ground && !showcase;
  } else { groundShadow.visible = false; stage.visible = false; grid.visible = false; scene.environment = null; }
  // The shadow is worked out again only when something that casts or shapes it has changed: the model's position
  // and turn, a moving part of an animated model, the light, or the shadow settings.
  if (model) scene.updateMatrixWorld();   // so the model's place this frame can be compared with the last
  const shadowNow = model && sun.castShadow ? [model.d.id, model.r.mixer ? fpsFrame : 0, ...model.r.obj.matrixWorld.elements, ...sun.position.toArray(), sun.shadow.camera.right, sun.shadow.mapSize.x].join(',') : '';
  renderer.shadowMap.needsUpdate = shadowNow !== '' && shadowNow !== shadowDrawnFor;
  shadowDrawnFor = shadowNow;
  if (!model && sceneTargets.size) freeSceneTargets();

  // ---- draw in layer order: flat layers below the 3D content, then the 3D scene, then flat layers above it
  const vis = defs.filter((d) => { const r = rt.get(d.id); return d.visible !== false && r && r.loaded; });
  const i3d = vis.findIndex((d) => { const k = rt.get(d.id).kind; return (k === 'pano' && !roomText(d)) || k === 'model'; });
  const isFlat = (d) => { const r = rt.get(d.id); return r.kind === 'flat' && texOf(r); };
  const isAd = (d) => { const r = rt.get(d.id); return !!(r.yt && r.yt.ad); };   // YouTube adverts always show on top
  const flatsBelow = (i3d < 0 ? vis.filter(isFlat) : vis.slice(0, i3d).filter(isFlat)).filter((d) => !isAd(d));
  const flatsAbove = (i3d < 0 ? [] : vis.slice(i3d + 1).filter(isFlat)).concat(i3d < 0 ? [] : vis.filter((d) => isFlat(d) && isAd(d) && vis.indexOf(d) < i3d));
  const skyShows = !!pano || flatsBelow.length === 0;   // behind a 3D model: the 360 layer, or a plain sky when nothing else is behind it
  glassSky.visible = !!model && skyShows; glassSky.position.copy(EYE); glassSky.rotation.y = skyTurn;
  const empty = !defs.some((d) => d.visible !== false);
  const size = renderer.getSize(new THREE.Vector2());
  renderer.setRenderTarget(null);
  renderer.setScissorTest(false);
  renderer.setViewport(0, 0, size.x, size.y);
  renderer.clear();
  renderer.setScissorTest(true);
  const mappedNames = new Set(), layerArea = new THREE.Vector4(), wholeArea = new THREE.Vector4();
  rigNames(cfg).forEach((n, i) => {
    const r = regions[n];
    if (!r) return;
    const c = cornersOf(n);
    const glY = size.y - (r.y + r.h);
    // A mapped screen is drawn into its own flat picture, and that picture is bent onto the canvas at the end.
    // Any other screen is drawn straight onto its area of the canvas. "box" is where this screen is being drawn.
    const pins = !PREVIEW && pinsOf(cfg, n);
    const picture = pins ? flatPictureFor(n, r.w, r.h, pins, bowsOf(cfg, n)) : null;
    const box = picture ? { x: 0, y: 0, w: r.w, h: r.h } : r, boxHeight = picture ? r.h : size.y;
    if (picture) { mappedNames.add(n); renderer.setRenderTarget(picture.target); }
    else { renderer.setViewport(r.x, glY, r.w, r.h); renderer.setScissor(r.x, glY, r.w, r.h); }
    wholeArea.set(box.x, boxHeight - (box.y + box.h), box.w, box.h);
    renderer.clear();
    const drawScreen = () => {
    const cutIt = () => { if (curvedSurface(n) || rigOf(cfg).geo[n].cut) { setSurfaceUniforms(cutMat.uniforms, n, i, c); cutQuad.render(renderer); } };
    if (PREVIEW && !mapping.on && mirrorVideo() && drawMirror(n)) { cutIt(); return; }
    if (testOn || empty) {
      setSurfaceUniforms(baseMat.uniforms, n, i, c);
      baseMat.uniforms.uMode.value = testOn ? 4 : 0; baseMat.uniforms.uEye.value.copy(EYE);
      baseMat.uniforms.uFade.value = 1; baseMat.uniforms.uTime.value = 0;
      baseQuad.render(renderer);
      cutIt();
      return;
    }
    const drawFlat = (d) => {
      const lr = rt.get(d.id);
      // only on the screens it touches, and only the part of each screen its box covers. A glow spreads past the
      // box, so a glowing layer keeps the whole screen.
      const fr = lr.yt && lr.yt.ad ? presets(cfg).main.rect : d.rect || [0, 0, 1, 1];
      const area = d.glow ? [box.x, box.y, box.w, box.h] : layerAreaOn(n, box, fr);
      if (!area) return;
      const u = flatMat.uniforms;
      setSurfaceUniforms(u, n, i, c);
      const cr = cropOf(d);
      u.uTex.value = texOf(lr); u.uAspect.value = (lr.aspect || 16 / 9) * (1 - cr[0] - cr[2]) / Math.max(0.05, 1 - cr[1] - cr[3]);
      u.uCrop.value.fromArray(cr); u.uAdj.value.fromArray(adjOf(d));
      const ky = d.key || {};
      u.uKey.value.set(...hexRgb(ky.color), ky.on ? 1 : 0); u.uKeyT.value.set((ky.sim ?? 12) / 100, (ky.smooth ?? 8) / 100);
      u.uRect.value.fromArray(fr);
      u.uFit.value = { fit: 0, fill: 1, stretch: 2 }[d.fit] || 0;
      u.uGlow.value = d.glow ? 1 : 0; u.uOpacity.value = (d.opacity ?? 1); u.uSwap.value = lr.swap ? 1 : 0;
      const bl = blendOf(d);
      if (bl !== 'normal') setBlend(flatMat, bl);
      renderer.state.setScissorTest(true);
      renderer.state.scissor(layerArea.set(area[0], boxHeight - (area[1] + area[3]), area[2], area[3]));
      flatQuad.render(renderer);
      renderer.state.scissor(wholeArea);
      if (bl !== 'normal') setBlend(flatMat, 'normal');
    };
    flatsBelow.forEach(drawFlat);
    const drawSky = () => { const u = skyDirectMat.uniforms; setSurfaceUniforms(u, n, i, c); u.uEye.value.copy(EYE); u.uTurn.value = skyTurn; skyDirectQuad.render(renderer); };
    const drawOver = (o) => {
        const u = skyOverMat.uniforms;
        setSkyUniforms(u, o); setSurfaceUniforms(u, n, i, c); u.uEye.value.copy(EYE);
        const ky = o.d.key || {};
        u.uKey.value.set(...hexRgb(ky.color), ky.on ? 1 : 0); u.uKeyT.value.set((ky.sim ?? 12) / 100, (ky.smooth ?? 8) / 100);
        u.uAlpha.value = o.d.opacity ?? 1;
        setBlend(skyOverMat, blendOf(o.d));
        skyOverQuad.render(renderer);
    };
    if (!model) {
      if (pano) drawSky();
      overs.forEach(drawOver);
    } else {
      if (skyShows) drawSky();
      if (curvedSurface(n)) drawSceneCurved(n, i, box, c);
      else drawSceneFlat(n, box, c);
      renderer.shadowMap.needsUpdate = false;
      overs.filter((o) => roomText(o.d)).forEach(drawOver);
    }
    flatsAbove.forEach(drawFlat);
    cutIt();
    };
    drawScreen();
    if (fade < 0.999) { dimMat.opacity = 1 - fade; dimQuad.render(renderer); }   // dip to black for cue changes
    if (!picture) return;
    renderer.setRenderTarget(null);
    renderer.setViewport(r.x, glY, r.w, r.h); renderer.setScissor(r.x, glY, r.w, r.h);
    warpMat.uniforms.uPicture.value = picture.target.texture;
    renderer.render(picture.mesh, warpCamera);
  });
  freeFlatPicturesExcept(mappedNames);
  renderer.setScissorTest(false);
  if (canvasCopier && canvasCopier.due(now)) canvasCopier.capture(size.x, size.y, now);
  if (perfSampler) perfSampler.drawEnd();
  fpsN++; fpsFrame++;
  tick(dt);
}
// With several canvas windows the lead sends what moves on its own (the walking position, turned models, video
// times) twenty times a second, and the others match it. Videos are nudged faster or slower to stay together,
// and only jump when they are far apart.
let syncAcc = 0;
function sendSync(dt) {
  if (!SPLIT || !LEAD || (syncAcc += dt) < 0.05) return;
  syncAcc = 0;
  const spins = {}, vids = {};
  for (const [id, r] of rt) {
    if (r.kind === 'model') spins[id] = [r.spin.yaw, r.spin.pitch, r.spin.zoom, r.spin.auto];
    if (r.video) vids[id] = [r.video.currentTime, r.video.paused];
  }
  chan.postMessage({ t: 'gsync', at: Date.now(), nav: [nav.pos.toArray(), nav.yaw, nav.owner], spins, vids });
}
function takeSync(m) {
  if (!SPLIT || LEAD) return;
  nav.pos.fromArray(m.nav[0]); nav.yaw = m.nav[1]; nav.owner = m.nav[2]; nav.v = { fwd: 0, strafe: 0, turn: 0, rise: 0 };
  for (const [id, a] of Object.entries(m.spins || {})) { const r = rt.get(id); if (r && r.spin) { [r.spin.yaw, r.spin.pitch, r.spin.zoom, r.spin.auto] = a; } }
  for (const [id, [t, paused]] of Object.entries(m.vids || {})) {
    const r = rt.get(id), v = r && r.video; if (!v || v.readyState < 2) continue;
    if (paused !== v.paused) { if (paused) v.pause(); else v.play().catch(() => {}); }
    const dur = isFinite(v.duration) ? v.duration : 0;
    let diff = t + (paused ? 0 : (Date.now() - m.at) / 1000) - v.currentTime;
    if (dur && Math.abs(diff) > dur / 2) diff -= Math.sign(diff) * dur;   // one of them just looped
    if (Math.abs(diff) > (paused ? 0.04 : 0.5)) { v.currentTime = (v.currentTime + diff + dur) % (dur || Infinity); v.playbackRate = 1; }
    else v.playbackRate = Math.abs(diff) > 0.03 ? 1 + clamp(diff * 0.5, -0.08, 0.08) : 1;
  }
  dirty = true;
}
// What is on the canvas, in a few words, for the performance log: "video 3840×2160, 2 × visual 2048×1024".
function showingSummary() {
  const counts = new Map();
  for (const d of defs) {
    const r = rt.get(d.id);
    if (!r || !r.loaded || d.visible === false) continue;
    let what = d.type;
    if (r.video) what = `${r.kind === 'pano' ? '360 video' : 'video'} ${r.video.videoWidth}×${r.video.videoHeight}`;
    else if (r.vis) what = `visual ${visualSize(d).map(Math.round).join('×')}`;
    else if (r.web) what = r.web.stream ? 'web page as a stream' : 'web page as raw frames';
    else if (r.kind === 'model') what = '3D model';
    else if (r.kind === 'pano') what = '360 picture';
    counts.set(what, (counts.get(what) || 0) + 1);
  }
  return [...counts].map(([what, n]) => (n > 1 ? `${n} × ${what}` : what)).join(', ') || 'nothing';
}
// Video frames the player had to skip since the last sample, across every playing video.
function videoDropsSinceLast() {
  let frames = 0, drops = 0;
  for (const r of rt.values()) {
    const q = r.video && r.video.getVideoPlaybackQuality ? r.video.getVideoPlaybackQuality() : null;
    if (q) { frames += q.totalVideoFrames; drops += q.droppedVideoFrames; }
  }
  const since = { frames: Math.max(0, frames - videoFramesSeen), drops: Math.max(0, drops - videoDropsSeen) };
  videoFramesSeen = frames; videoDropsSeen = drops;
  return since;
}
function takePerfSample() {
  const sample = perfSampler && perfSampler.take(performance.now());
  if (!sample) return;
  const video = videoDropsSinceLast();
  perfSample = { ...sample, showing: showingSummary(), lost: contextLosses,
    videoFrames: video.frames, videoDrops: video.drops, memory: performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : null };
}
// True while a web page or a game is shown as its own page on top of the canvas. That part is not in the canvas
// picture, so the small copy does not have it and the control panel captures the window to show it.
function pageOnTop() {
  if (activeCube() && !testOn) return true;
  return defs.some((d) => { const r = rt.get(d.id); return !!(r && r.direct && r.loaded && d.visible !== false); });
}
function sendCanvasCopy() {
  const copy = canvasCopier && canvasCopier.collect();
  if (copy) copyChan.postMessage({ group: GROUP, width: copy.width, height: copy.height, pixels: copy.pixels.buffer });
}
function tick(dt) {
  sendSync(dt);
  takePerfSample();
  sendCanvasCopy();
  fpsAcc += dt;
  if (fpsAcc >= 1) { fpsNow = fpsN / fpsAcc; fpsAcc = 0; fpsN = 0; }
  statusAcc += dt;
  if (statusAcc > 0.25) {
    statusAcc = 0;
    if (MASTER) postStatus();
    if (PREVIEW && ++beat % 2 === 0) {
      const layers = {};
      // while the canvas is closed the preview plays everything, so it also reports playback
      for (const d of defs) {
        const r = rt.get(d.id); if (!r) continue;
        const v = r.video;
        layers[d.id] = { loaded: r.loaded, error: r.error, kind: r.kind, aspect: r.aspect, direct: !!r.direct, size: r.size0 ? r.size0.toArray().map((x) => +x.toFixed(3)) : null, anim: !!r.mixer,
          playing: v ? !v.paused : false, time: v ? v.currentTime : 0, duration: ytDuration(r) || (v && isFinite(v.duration) ? v.duration : 0), muted: v ? v.muted : false,
          ad: !!(r.yt && r.yt.ad), title: r.yt ? r.yt.title : undefined, proj: r.yt ? r.yt.proj : undefined, vsize: v ? [v.videoWidth, v.videoHeight] : null,
          slide: r.slides ? r.slides.index : null, slides: r.slides ? r.slides.files.length : null };
      }
      chan.postMessage({ t: 'pstatus', layers });
    }
  }
}

function resize() { computeLayout(); placeFrames(); overlayKey = ''; dirty = true; }
addEventListener('resize', resize);

(async () => {
  try { const r = await fetch('/api/config', { cache: 'no-store' }); setConfig(await r.json()); } catch (e) { /* defaults */ }
  if (!MASTER) {   // start from the canvas saved by the control panel, then follow live updates
    try { const r = await fetch('/api/config', { cache: 'no-store' }); const c = await r.json(); if (c.canvas && Array.isArray(c.canvas.layers)) setLayers(c.canvas.layers); } catch (e) { /* ignore */ }
  }
  resize();
  fade = MASTER ? 0 : 1;
  if (MASTER) fadeTo(1, 600, cueGen);   // the canvas fades in when it opens
  requestAnimationFrame(frame);
  chan.postMessage({ t: 'hello', from: MASTER ? 'output' : ROLE });
  if (MASTER) postStatus();
  // a hidden canvas window stops drawing, but keeps saying it is there, so the preview does not start a second copy
  if (MASTER) setInterval(() => { if (performance.now() - statusAt > 900) postStatus(); }, 1000);
  if (LEAD) addEventListener('pagehide', () => chan.postMessage({ t: 'canvasBye' }));
  if (MASTER) setTimeout(() => hintOnce('open', 'Esc hides the canvas. Ctrl+Alt+C shows it again'), 2500);
})();

window.__visThumbs = (id, tw = 128, th = 64, bw = 0, bh = 0, only = null) => { const r = rt.get(id); if (!(r && r.vis && r.vis.graph)) return null; const x = r.vis.graph.thumbs(renderer, tw, th, bw, bh, only); return { thumbs: x.thumbs, chops: x.chops, big: x.big, errors: r.vis.graph.errors }; };
// the mouse over the canvas, for Mouse In CHOPs
addEventListener('pointermove', (e) => setVisualMouse(e.clientX / innerWidth, 1 - e.clientY / innerHeight), { passive: true });
window.__out = {

  get state() {
    return { role: ROLE, test: testOn, fade, fps: fpsNow, cfg, regions, render: renderer.getSize(new THREE.Vector2()).toArray(),
      nav: { pos: nav.pos.toArray(), yaw: nav.yaw, owner: nav.owner },
      layers: defs.map((d) => { const r = rt.get(d.id) || {}; return { id: d.id, type: d.type, kind: r.kind, loaded: !!r.loaded, error: r.error, spin: r.spin, slide: r.slides ? r.slides.index : null, stream: !!(r.video && r.video.srcObject), web: r.web ? [r.web.w, r.web.h] : undefined, rect: d.rect, yaw: d.yaw, muted: r.video ? r.video.muted : null, time: r.video ? r.video.currentTime : null, paused: r.video ? r.video.paused : null }; }) };
  },
  get frames() { return fpsN; },
  probe(cu, cv) { return { master: MASTER, preview: PREVIEW, at: clientOfCanvas(cu, cv), visible: visible.map((v) => v.name) }; },
};
