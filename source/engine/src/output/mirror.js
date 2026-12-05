// While the canvas window is open, the preview shows a copy of it and plays nothing itself.
import * as THREE from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { PREVIEW, settings } from './state.js';
import { renderer } from './renderer.js';
import { layerList, layerParts } from './layerbasics.js';
import { createLayerParts, disposeLayerParts } from './layerruntime.js';

// ---- is the canvas window open? The preview hears its status messages, and a goodbye when it closes.
export let canvasSeen = 0;
const previewBorn = performance.now();
// The canvas says when it closes. Until then a busy canvas that is slow to report still counts as open, so the
// preview never starts a second copy of a game or video alongside it.
export const canvasOpen = () => canvasSeen > 0 && performance.now() - canvasSeen < 10000;
// ---- the mirror: while the canvas window is open, the preview shows the canvas window itself (captured by the control
// panel), cut back into its surfaces and turned the right way up. Then every kind of content looks the same here as on the screens.
export const canvasLayouts = new Map();   // canvas window group -> { win, vis }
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
function mirrorEl(group) {
  let picture = null; try { picture = window.parent.__canvasPicture && window.parent.__canvasPicture(group); } catch (error) { return null; }
  if (!picture) return null;
  if (picture.tagName === 'CANVAS') return picture;
  let el = mirrorVideos.get(group);
  if (!el) { el = Object.assign(document.createElement('video'), { muted: true, autoplay: true, playsInline: true }); mirrorVideos.set(group, el); }
  if (el.srcObject !== picture.srcObject) { el.srcObject = picture.srcObject; el.play().catch(() => {}); }
  return el.readyState >= 2 && el.videoWidth ? el : null;
}
export function mirrorVideo() {
  if (!PREVIEW || !canvasOpen() || !canvasLayouts.size) return false;
  let any = false;
  for (const group of canvasLayouts.keys()) if (mirrorEl(group)) any = true;
  return any;
}
// where each corner of the upright surface ended up inside its region on the canvas, after the screen's turn and flip
function mirrorCorners(screenName) {
  const unitCorners = [[0, 0], [1, 0], [1, 1], [0, 1]];
  let order = [0, 1, 2, 3];
  if (settings.flip && settings.flip[screenName]) order = [order[1], order[0], order[3], order[2]];
  const k = ((Math.round(((settings.rot && settings.rot[screenName]) || 0) / 90) % 4) + 4) % 4;
  order = [0, 1, 2, 3].map((i) => order[(i + k) % 4]);
  const QUERY = [];
  order.forEach((cornerIndex, i) => { QUERY[cornerIndex] = unitCorners[i]; });
  return QUERY;
}
export function drawMirror(screenName) {
  let group = null, layout = null;
  for (const [k, lay] of canvasLayouts) if (lay.vis.has(screenName)) { group = k; layout = lay; break; }
  const v = group === null ? null : mirrorEl(group); if (!v) return false;
  let tex = mirrorTex.get(group);
  if (!tex || tex.image !== v) {
    if (tex) tex.dispose();
    tex = v.tagName === 'CANVAS' ? new THREE.CanvasTexture(v) : new THREE.VideoTexture(v);
    tex.minFilter = THREE.LinearFilter; tex.generateMipmaps = false; tex.colorSpace = THREE.NoColorSpace; mirrorTex.set(group, tex);
  }
  if (v.tagName === 'CANVAS' && tex.userData.copyNo !== v.dataset.copyNo) { tex.userData.copyNo = v.dataset.copyNo; tex.needsUpdate = true; }
  const area = layout.vis.get(screenName), [windowWidth, windowHeight] = layout.win, u = mirrorMat.uniforms, QUERY = mirrorCorners(screenName);
  u.uTex.value = tex; u.uRect.value.set(area[0] / windowWidth, area[1] / windowHeight, area[2] / windowWidth, area[3] / windowHeight);
  u.uQ0.value.fromArray(QUERY[0]); u.uQ1.value.fromArray(QUERY[1]); u.uQ2.value.fromArray(QUERY[2]); u.uQ3.value.fromArray(QUERY[3]);
  mirrorQuad.render(renderer);
  return true;
}
// The preview plays content only while the canvas window is closed. Just after it starts it waits a moment to hear
// from an open canvas, so it never starts a second copy of a game or video alongside it.
// The one exception is the visual open in the node editor: its boxes' pictures are drawn from it, so the preview keeps
// running it (without showing it) while the canvas is open.
export let nodeFocus = null;
const previewWants = (layer) => !canvasOpen() || (layer.type === 'visual' && layer.id === nodeFocus);
export async function previewPlays(parts) {
  while (performance.now() - previewBorn < 1500 && !canvasOpen()) await new Promise((res) => setTimeout(res, 100));
  const layer = layerList.find((x) => x.id === parts.id);
  parts.previewPlays = layer ? previewWants(layer) : !canvasOpen();
  return parts.previewPlays;
}
// when the canvas opens or closes, or another visual is opened in the node editor, the preview drops or loads its copies
export function recheckPreview() {
  for (const layer of layerList) {
    const parts = layerParts.get(layer.id);
    if (!parts || parts.previewPlays === undefined || parts.dead) continue;
    if (parts.previewPlays !== previewWants(layer)) { disposeLayerParts(parts); layerParts.delete(layer.id); createLayerParts(layer); }
  }
}
if (PREVIEW) setInterval(recheckPreview, 1000);

// other parts change these through here
export function setCanvasSeen(value) { canvasSeen = value; return value; }
export function setNodeFocus(value) { nodeFocus = value; return value; }
