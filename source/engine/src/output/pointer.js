// Using the mouse on the canvas itself: finding what is under it, and moving layers.
import * as THREE from 'three';
import { rigOf, surfacePos, surfaceCanvas, screenCoordAxes, screenCoordsAt, pinsOf, bowsOf, patchPoint, roomTextCovers } from '../shared.js';
import { EYE, MASTER, PREVIEW, ROLE, SHELL, settings, channel } from './state.js';
import { roomText } from './scene.js';
import { NOROT, ptrRegions } from './surfaces.js';
import { layerList, layerParts, setDirty } from './layerbasics.js';
import { webHit } from './webstream.js';
import { activeVolume } from './frames.js';

// Drag a picture, video or text to move it, scroll over it to resize it. Click slides to go on (right-click goes back),
// click a video to play or pause it. Drag anywhere else to turn the 360 or the 3D model, scroll to zoom the model.
// The control panel owns the layers, so every change is sent there and comes back to every window.
export let canvasDrag = null, cvSendT = 0, wheelT = null;
// Interact: clicks go to the content (pages, games, slides, videos), dragging looks round a 360 or turns a model.
// Arrange: drag any item to move it, scroll over it to resize it. Nothing reaches the content.
export const canvasLocked = () => settings.canvasMouse !== 'arrange';
export const arranging = () => settings.canvasMouse === 'arrange';
// the other way: a canvas point -> where it is in this window (the control panel's 3D view clicks through this)
// A point in canvas units (the unfolded room) to this window's pixels, on the surface it falls on. A drag that started
// on one of this window's surfaces keeps following that surface when it leaves it.
export let vpSurf = null;
export function clientOfCanvas(cu, cv, keep) {
  const geo = rigOf(settings).geo;
  for (const v of ptrRegions()) {
    const c = geo[v.name] && geo[v.name].canvas;
    if (!c || cu < c[0] || cu > c[0] + c[2] || cv < c[1] || cv > c[1] + c[3]) continue;
    if (keep !== undefined) vpSurf = keep ? v.name : null;
    return screenPoint(v, cu, cv);
  }
  const v = keep === false && vpSurf && ptrRegions().find((x) => x.name === vpSurf);
  return v ? screenPoint(v, cu, cv) : null;
}
// Where a point of the canvas (cu, cv) lands in a screen's flat picture: x across and y UP, both 0 to 1, after
// the screen's turn and before its mapping.
function flatPointOf(name, cu, cv) {
  const c = rigOf(settings).geo[name].canvas;
  const st = [(cu - c[0]) / c[2], 1 - (cv - c[1]) / c[3]];
  const ax = screenCoordAxes(PREVIEW ? NOROT() : settings, name);
  // st = A + x B + y C: solve for the point (x, y)
  const det = ax.B[0] * ax.C[1] - ax.B[1] * ax.C[0], dx = st[0] - ax.A[0], dy = st[1] - ax.A[1];
  return [(dx * ax.C[1] - dy * ax.C[0]) / det, (ax.B[0] * dy - ax.B[1] * dx) / det];
}
// The same point on the display itself, after the screen's mapping.
function displayPointOf(name, cu, cv) {
  const q = flatPointOf(name, cu, cv), pins = !PREVIEW && pinsOf(settings, name);
  return pins ? patchPoint(pins, bowsOf(settings, name), q[0], q[1]) : q;
}
export function screenPoint(v, cu, cv) {
  const q = displayPointOf(v.name, cu, cv), R = v.rect;
  return [R.x + q[0] * R.w, R.y + (1 - q[1]) * R.h];
}
// The part of a screen's picture (region, in pixels from the top left) that a layer's box covers, as
// [x, y, width, height]. Null when the box misses the screen. Layers are drawn before mapping, where a box is
// still a straight-sided shape, so its four corners are enough.
const BOX_MARGIN_PX = 2;
export function layerAreaOn(name, region, box) {
  const c = rigOf(settings).geo[name].canvas;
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
export function canvasPoint(x, y) {
  for (const v of ptrRegions()) {
    const R = v.rect;
    if (x < R.x || x > R.x + R.w || y < R.y || y > R.y + R.h) continue;
    const st = screenCoordsAt(PREVIEW ? NOROT() : settings, v.name, (x - R.x) / R.w, 1 - (y - R.y) / R.h, PREVIEW);
    if (st[0] < 0 || st[0] > 1 || st[1] < 0 || st[1] > 1) return null;
    return surfaceCanvas(rigOf(settings).geo[v.name], st[0], st[1]);
  }
  return null;
}
export function flatUnder(cp) {
  for (let i = layerList.length - 1; i >= 0; i--) {
    const d = layerList[i], r = layerParts.get(d.id);
    if (!r || !r.loaded || d.visible === false || r.kind !== 'flat' || !d.rect || (!arranging() && (r.web || (r.yt && r.yt.ad)))) continue;
    const [x, y, w, h] = d.rect;
    if (cp[0] >= x && cp[0] <= x + w && cp[1] >= y && cp[1] <= y + h) return d;
  }
  return null;
}
// which way the viewer looks to see a point of the screens, or null off the screens
export function lookDirAt(x, y) {
  for (const v of ptrRegions()) {
    const R = v.rect;
    if (x < R.x || x > R.x + R.w || y < R.y || y > R.y + R.h) continue;
    const st = screenCoordsAt(PREVIEW ? NOROT() : settings, v.name, (x - R.x) / R.w, 1 - (y - R.y) / R.h, PREVIEW);
    if (st[0] < 0 || st[0] > 1 || st[1] < 0 || st[1] > 1) return null;
    return new THREE.Vector3(...surfacePos(rigOf(settings).geo[v.name], st[0], st[1])).sub(EYE).normalize();
  }
  return null;
}
// is the text placed in the room under this point?
function roomTextAt(x, y, d, r) { const v = lookDirAt(x, y); return !!v && roomTextCovers(d, v.toArray(), r.aspect); }
// what a drag turns: the top 360 layer or 3D model. Text in the room only moves when the drag starts on it.
export function turnTarget(x, y) {
  for (let i = layerList.length - 1; i >= 0; i--) {
    const d = layerList[i], r = layerParts.get(d.id);
    if (!r || !r.loaded || d.visible === false || (r.kind !== 'model' && r.kind !== 'pano')) continue;
    if (roomText(d)) { if (x !== undefined && roomTextAt(x, y, d, r)) return d; continue; }
    return d;
  }
  return null;
}
export function sendEdit(id, patch, done) {
  const d = layerList.find((x) => x.id === id); if (d) Object.assign(d, patch);
  setDirty(true);
  const now = performance.now();
  if (done || now - cvSendT > 50) { cvSendT = now; channel.postMessage({ t: 'canvasEdit', id, patch, done: !!done }); }
}
export function canvasCursor(e) {
  if (ROLE !== 'span' && !MASTER) return 'default';
  if (activeVolume()) return 'default';
  const cp = canvasPoint(e.clientX, e.clientY);
  if (!cp) return 'default';
  if (!arranging() && SHELL && webHit(e.clientX, e.clientY)) return 'default';
  const f = flatUnder(cp);
  if (f) { if (arranging()) return canvasDrag ? 'grabbing' : 'move'; const r = layerParts.get(f.id); return r && (r.slides || (r.video && !r.live)) ? 'pointer' : 'default'; }
  if (canvasDrag && canvasDrag.text) return 'grabbing';
  return turnTarget(e.clientX, e.clientY) ? (canvasDrag ? 'grabbing' : 'grab') : 'default';
}

// other parts change these through here
export function setCanvasDrag(value) { canvasDrag = value; return value; }
export function setVpSurf(value) { vpSurf = value; return value; }
export function setWheelT(value) { wheelT = value; return value; }
