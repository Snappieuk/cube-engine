// Drawing the 3D scene for one screen: flat screens in one go, curved screens in slices.
import * as THREE from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { PERF, rigOf, surfacePx, surfacePos, screenCoordAxes } from '../shared.js';
import { EYE, PREVIEW, settings } from './state.js';
import { MODEL_SAMPLES, renderer } from './renderer.js';
import { SCENE_TO_SCREEN, SCENE_TO_SCREEN_SETUP, UNFOLD, sceneExposure, screenUniforms } from './shaders.js';
import { toVector, scene, surfaceCamera } from './scene.js';
import { NOROT } from './surfaces.js';
import { fpsFrame, setSurfaceUniforms } from './loop.js';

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
export const sceneTargets = new Map();   // the 3D scene as drawn for each flat screen, and for each slice of a curved one
function sceneTargetFor(name, width, height) {
  let target = sceneTargets.get(name);
  if (target && (target.width !== width || target.height !== height)) { target.dispose(); target = null; }
  if (!target) { target = new THREE.WebGLRenderTarget(width, height, { type: THREE.HalfFloatType, samples: MODEL_SAMPLES }); sceneTargets.set(name, target); }
  return target;
}
export function freeSceneTargets() { for (const target of sceneTargets.values()) target.dispose(); sceneTargets.clear(); sceneDrawnOn.clear(); }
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
export function drawSceneFlat(name, region, corners) {
  const quality = PERF[settings.perf] || PERF.balanced, k = PREVIEW ? 1 : quality.detail / quality.canvas;   // the region is already at the canvas size
  sceneMat.uniforms.uScene.value = drawSceneThrough(name, Math.ceil(region.w * k), Math.ceil(region.h * k), toVector(corners.pa), toVector(corners.pb), toVector(corners.pc));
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
  uniforms: { ...screenUniforms(), uScene: { value: null }, uEye: { value: new THREE.Vector3() }, toneMappingExposure: sceneExposure,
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
  const start = toVector(surfacePos(geo, from, 0)), end = toVector(surfacePos(geo, to, 0));
  const up = new THREE.Vector3(0, 1, 0), along = end.clone().sub(start).setY(0).normalize();
  const facing = new THREE.Vector3().crossVectors(along, up);
  let left = Infinity, right = -Infinity, bottom = Infinity, top = -Infinity;
  for (let i = 0; i <= SLICE_OUTLINE_STEPS; i++) for (const side of [0, 1]) {
    const ray = toVector(surfacePos(geo, from + (to - from) * i / SLICE_OUTLINE_STEPS, side)).sub(EYE);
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
export function drawSceneCurved(name, index, region, corners) {
  const geo = rigOf(settings).geo[name], u = sliceMat.uniforms;
  const slices = Math.max(1, Math.ceil(Math.abs(geo.cyl.a1 - geo.cyl.a0) / SLICE_MAX_ANGLE));
  // each slice is drawn at the screen's own sharpness: its share of the screen's pixels across, and all of them up
  const quality = (PERF[settings.perf] || PERF.balanced).detail, pixels = surfacePx(settings, name);
  const width = PREVIEW ? Math.ceil(region.w / slices) : Math.ceil(pixels[0] * quality / slices), height = PREVIEW ? region.h : Math.ceil(pixels[1] * quality);
  // the part of the screen, across, that this display shows: slices outside it are not drawn
  const ax = screenCoordAxes(PREVIEW ? NOROT() : settings, name), ends = [ax.A[0], ax.A[0] + ax.B[0], ax.A[0] + ax.C[0], ax.A[0] + ax.B[0] + ax.C[0]];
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
export const cutMat = new THREE.ShaderMaterial({
  uniforms: screenUniforms(),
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
export const cutQuad = new FullScreenQuad(cutMat);
export const dimMat = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0, depthTest: false, depthWrite: false });
export const dimQuad = new FullScreenQuad(dimMat);
