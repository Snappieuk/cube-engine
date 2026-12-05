// 360 pages draw only the part the screens show. Also passes the mouse and keys to the page.
import { clamp } from '../maths.js';
import * as THREE from 'three';
import { viewerOf, rigOf, surfacePx, surfacePos, screenCoordsAt } from '../shared.js';
import { EYE, settings, settingsVersion } from './state.js';
import { renderer } from './renderer.js';
import { prepareTexture } from './loaders.js';
import { ptrRegions } from './surfaces.js';
import { layerList, fovK, layerParts, setDirty } from './layerbasics.js';

// ---- only draw what the screens show
// A 360 game draws a whole 360 picture (and its bloom) even where no screen is looking. The page is on our own
// address, so the engine can listen in on its drawing calls without changing the game: the 360 picture is only
// drawn over the part the screens show, and a hidden game draws nothing at all. The six cube views are always
// drawn in full, because a game may turn its own camera and the engine cannot tell which of them it needs.
export function hookGL(win, cull) {
  win.__e3Cull = cull;
  if (!win.__e3Raf) {   // counts the game's own frames, for the performance stats
    win.__e3Raf = true;
    const raf = win.requestAnimationFrame.bind(win);
    win.requestAnimationFrame = (cb) => raf((time) => {
      const counts = win.__e3Cull; if (counts) counts.frames = (counts.frames || 0) + 1;
      cb(time);
      if (counts && counts.onFrame) counts.onFrame();   // the frame is complete and still in the canvas: the engine takes it now
    });
  }
  for (const ContextClass of [win.WebGL2RenderingContext, win.WebGLRenderingContext]) hookContextClass(ContextClass, win);
}

// Wraps the drawing calls of one kind of WebGL context, so the page only draws what the screens show.
function hookContextClass(ContextClass, win) {
  // what the functions below share
  const gate = { win };
  if (!ContextClass || ContextClass.prototype.__e3Hooked) return;
  const prototype = ContextClass.prototype; prototype.__e3Hooked = true;
  gate.original = {};
  for (const k of ['bindFramebuffer', 'framebufferTexture2D', 'drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced', 'drawRangeElements', 'clear', 'viewport', 'enable', 'disable', 'scissor']) gate.original[k] = prototype[k];
  gate.FB = 0x8D40; gate.SC = 0x0C11; gate.CUBE0 = 0x8515;
  gate.faces = new WeakMap();
  prototype.bindFramebuffer = function (target, fb) { gate.original.bindFramebuffer.call(this, target, fb); if (target === gate.FB || target === 0x8CA9) { const state = cullState(gate, this); state.fbo = fb; state.face = faceOf(gate, this, fb); state.key = ''; } };
  // three.js attaches the cube side it is about to draw to each time it switches to it
  prototype.framebufferTexture2D = function (target, att, tt, tex, lvl) {
    gate.original.framebufferTexture2D.call(this, target, att, tt, tex, lvl);
    if (att !== 0x8CE0) return;
    const state = cullState(gate, this), face = tt >= gate.CUBE0 && tt < gate.CUBE0 + 6 ? tt - gate.CUBE0 : -1;
    if (state.fbo) gate.faces.set(state.fbo, face);
    state.face = face; state.key = '';
  };
  prototype.viewport = function (x, y, width, height) { gate.original.viewport.call(this, x, y, width, height); const state = cullState(gate, this); state.vp = [x, y, width, height]; state.key = ''; };
  prototype.enable = function (capability) { if (capability === gate.SC) { const state = cullState(gate, this); state.sc = true; state.key = ''; } return gate.original.enable.call(this, capability); };
  prototype.disable = function (capability) { if (capability === gate.SC) { const state = cullState(gate, this); state.sc = false; state.key = ''; } return gate.original.disable.call(this, capability); };
  prototype.scissor = function (x, y, width, height) { const state = cullState(gate, this); state.sr = [x, y, width, height]; state.key = ''; return gate.original.scissor.call(this, x, y, width, height); };
  for (const k of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced', 'drawRangeElements', 'clear']) {
    if (!gate.original[k]) continue;
    const kept = gate.original[k];
    prototype[k] = function () { if (!prep(gate, this)) return; const faceCull = gate.win.__e3Cull; if (faceCull && faceCull.count) faceCull.count[cullState(gate, this).face + 1]++; return kept.apply(this, arguments); };
  }
}

function faceOf(gate, gl, fb) {
  if (!fb) return -1;
  let face = gate.faces.get(fb);
  if (face === undefined) {
    face = -1;
    try {
      if (gl.getFramebufferAttachmentParameter(gate.FB, 0x8CE0, 0x8CD0) === 0x1702) {   // colour attachment is a texture
        const cf = gl.getFramebufferAttachmentParameter(gate.FB, 0x8CE0, 0x8CD3);       // which cube side, 0 if none
        if (cf >= gate.CUBE0 && cf < gate.CUBE0 + 6) face = cf - gate.CUBE0;
      }
    } catch (error) { face = -1; }
    gate.faces.set(fb, face);
  }
  return face;
}

function cullState(gate, gl) { return gl.__cs || (gl.__cs = { face: -1, vp: [0, 0, 1, 1], sc: false, sr: [0, 0, 1, 1], key: '' }); }

// false: skip this draw. Otherwise clip it to the part of the 360 picture on show.
function prep(gate, gl) {
  const drawCull = gate.win.__e3Cull, state = cullState(gate, gl);
  if (!drawCull || !drawCull.on) { if (state.key !== 'off') { state.key = 'off'; state.sc ? gate.original.enable.call(gl, gate.SC) : gate.original.disable.call(gl, gate.SC); gate.original.scissor.apply(gl, state.sr); } return true; }
  if (drawCull.none) return false;
  if (state.face >= 0) {
    if (state.key !== 'cube') { state.key = 'cube'; state.sc ? gate.original.enable.call(gl, gate.SC) : gate.original.disable.call(gl, gate.SC); gate.original.scissor.apply(gl, state.sr); }
    return true;
  }
  const key = drawCull.gen + ':' + state.vp.join(',');
  if (state.key === key) return true;
  state.key = key;
  const [x, y, width, height] = state.vp, cw = gl.drawingBufferWidth, ch = gl.drawingBufferHeight;
  // the 360 picture and the bloom steps: the whole canvas, or the same shape at a half, a quarter...
  let full = false;
  for (let k = 0; k < 7 && !full; k++) full = Math.abs(width - (cw >> k)) <= 1 && Math.abs(height - (ch >> k)) <= 1;
  if (!full || !drawCull.rect || state.sc) { state.sc ? gate.original.enable.call(gl, gate.SC) : gate.original.disable.call(gl, gate.SC); gate.original.scissor.apply(gl, state.sr); return true; }
  const [u0, v0, u1, v1] = drawCull.rect;
  gate.original.enable.call(gl, gate.SC);
  gate.original.scissor.call(gl, Math.floor(x + u0 * width), Math.floor(y + v0 * height), Math.ceil((u1 - u0) * width) + 1, Math.ceil((v1 - v0) * height) + 1);
  return true;
}
// which part of the 360 picture the screens show, from the same sums the screens use
let cullGen = 1;
// The part of a 360 picture [u0, v0, u1, v1] the screens show, for a layer's turn, tilt and field of view.
const bandCache = new Map();
export function panoBand(layer) {
  const zoom = fovK(layer), yaw = (layer.yaw || 0) * Math.PI / 180, pitch = (layer.pitch || 0) * Math.PI / 180;
  const key = `${settingsVersion}:${zoom}:${yaw}:${pitch}`;
  if (bandCache.has(key)) return bandCache.get(key);
  const rg = rigOf(settings), lons = [];
  let la0 = 9, la1 = -9;
  const cp = Math.cos(pitch), sp = Math.sin(pitch);
  for (const screenName of rg.names) {
    const geometry = rg.geo[screenName];
    for (let i = 0; i <= 16; i++) for (let j = 0; j <= 10; j++) {
      const pos = surfacePos(geometry, i / 16, j / 10);
      let x = pos[0] - EYE.x, y = pos[1] - EYE.y, z = pos[2] - EYE.z;
      const length = Math.hypot(x, y, z) || 1; x /= length; y /= length; z /= length;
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
  const a = lons.map((x) => ((x % TAU) + TAU) % TAU).sort((first, second) => first - second);
  let gap = 0, at = 0;
  for (let i = 0; i < a.length; i++) { const nx = i + 1 < a.length ? a[i + 1] : a[0] + TAU, space = nx - a[i]; if (space > gap) { gap = space; at = i; } }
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
export function updateCull(layer, parts, showing) {
  const cull = parts.page && parts.page.cull; if (!cull) return;
  if (!showing) { if (!cull.none) { cull.none = true; cull.gen = ++cullGen; } return; }
  const rect = panoBand(layer);
  if (rect === cull.rect && !cull.none) return;
  cull.none = false; cull.gen = ++cullGen; cull.on = true; cull.rect = rect;
}
// pixels per degree the screens need from a 360 picture: the sharpest screen, allowing for the field of view
export function panoPpd(layer) {
  const rg = rigOf(settings), eye = viewerOf(settings);
  let ppd = 4;
  for (const screenName of rg.names) {
    const geometry = rg.geo[screenName], px = surfacePx(settings, screenName), sub = (settings.sub && settings.sub[screenName]) || [0, 0, 1, 1];
    const dir = (point) => { const v = [point[0] - eye[0], point[1] - eye[1], point[2] - eye[2]], length = Math.hypot(...v) || 1; return v.map((part) => part / length); };
    const a = dir(surfacePos(geometry, 0, 0.5)), middle = dir(surfacePos(geometry, 0.5, 0.5)), b = dir(surfacePos(geometry, 1, 0.5));
    const ang = (first, second) => Math.acos(Math.max(-1, Math.min(1, first[0] * second[0] + first[1] * second[1] + first[2] * second[2])));
    const deg = (ang(a, middle) + ang(middle, b)) * 180 / Math.PI;
    if (deg > 1) ppd = Math.max(ppd, px[0] * sub[2] / deg);
  }
  return ppd / fovK(layer);
}
// WebGL games clear their picture once it is on screen, so copying the canvas from outside gets nothing.
// A capture stream takes each frame as it is shown, so the picture comes through a video element instead.
export function usePageCanvas(parts, pageCanvas) {
  parts.page.canvas = pageCanvas;
  parts.aspect = pageCanvas.width / pageCanvas.height;
  if (parts.pageStream) parts.pageStream.getTracks().forEach((track) => track.stop());
  parts.pageStream = null;
  // A page on our own address: copy each finished frame straight from its canvas into the engine's texture, on the
  // graphics card, the moment the game has drawn it (before the browser clears it). No video capture is involved.
  let hooked = false; try { hooked = parts.page.frame.contentWindow.__e3Cull === parts.page.cull; } catch (error) { hooked = false; }
  if (hooked) {
    if (parts.video) { parts.video.srcObject = null; parts.video = null; }
    if (parts.tex) parts.tex.dispose();
    parts.tex = prepareTexture(new THREE.Texture(pageCanvas)); parts.tex.generateMipmaps = false; parts.tex.minFilter = THREE.LinearFilter;
    parts.page.cull.onFrame = () => {
      if (parts.dead || !parts.tex || parts.tex.image !== pageCanvas || !pageCanvas.width) return;
      parts.tex.needsUpdate = true;
      try { renderer.initTexture(parts.tex); } catch (error) { /* drawn on the next picture instead */ }
      setDirty(true);
    };
    return;
  }
  // another address: the picture comes through a capture stream instead
  if (parts.page.cull) parts.page.cull.onFrame = null;
  try { parts.pageStream = pageCanvas.captureStream(); } catch (error) { parts.pageStream = null; }
  if (!parts.pageStream) return;
  const v = parts.video || document.createElement('video');
  v.muted = true; v.playsInline = true; v.autoplay = true;
  v.srcObject = parts.pageStream; v.play().catch(() => {});
  if (parts.video !== v) {
    parts.video = v;
    if (parts.tex) parts.tex.dispose();
    parts.tex = prepareTexture(new THREE.VideoTexture(v)); parts.tex.generateMipmaps = false; parts.tex.minFilter = THREE.LinearFilter;
  }
}
// the 360 page in front, if it is the 3D item showing
export function frontPage() {
  for (let i = layerList.length - 1; i >= 0; i--) {
    const layer = layerList[i], parts = layerParts.get(layer.id);
    if (!parts || !parts.loaded || layer.visible === false) continue;
    if (parts.kind === 'model') return null;
    if (parts.kind === 'pano') return parts.page ? { d: layer, r: parts } : null;
  }
  return null;
}
// a point in this window -> where that direction lands in the page's picture (page CSS pixels)
export function pagePointAt(x, y, layer, parts) {
  for (const v of ptrRegions()) {
    const rect = v.rect;
    if (x < rect.x || x > rect.x + rect.w || y < rect.y || y > rect.y + rect.h) continue;
    const st = screenCoordsAt(settings, v.name, (x - rect.x) / rect.w, 1 - (y - rect.y) / rect.h);
    const geometry = new THREE.Vector3(...surfacePos(rigOf(settings).geo[v.name], st[0], st[1]));
    let dir = geometry.sub(EYE).normalize();
    const k = fovK(layer);
    if (k !== 1) {
      const lo = Math.atan2(dir.x, -dir.z) * k, la = clamp(Math.asin(clamp(dir.y, -1, 1)) * k, -Math.PI / 2, Math.PI / 2);
      dir = new THREE.Vector3(Math.cos(la) * Math.sin(lo), Math.sin(la), -Math.cos(la) * Math.cos(lo));
    }
    const pt = (layer.pitch || 0) * Math.PI / 180, cp = Math.cos(pt), sp = Math.sin(pt);
    const turned = [dir.x, dir.y * cp - dir.z * sp, dir.y * sp + dir.z * cp];
    const lon = Math.atan2(turned[0], -turned[2]) + (layer.yaw || 0) * Math.PI / 180;
    const lat = Math.asin(clamp(turned[1], -1, 1));
    let pu = lon / (2 * Math.PI) + 0.5; pu -= Math.floor(pu);
    const pv = 0.5 - lat / Math.PI;
    return { x: pu * parts.page.W, y: pv * parts.page.H };
  }
  return null;
}
export function forwardToFrame(frame, event) {
  let doc; try { doc = frame.contentDocument; } catch (error) { return; }
  if (!doc) return;
  const target = doc.elementFromPoint(event.x, event.y) || doc.body;
  const win = frame.contentWindow;
  const base = { bubbles: true, cancelable: true, composed: true, clientX: event.x, clientY: event.y, screenX: event.x, screenY: event.y, button: event.button || 0, buttons: event.buttons || 0, view: win };
  const PointerEventOf = win.PointerEvent || PointerEvent, MouseEventOf = win.MouseEvent || MouseEvent;
  const pe = (type) => new PointerEventOf(type, { ...base, pointerId: 1, pointerType: 'mouse', isPrimary: true });
  if (event.type === 'down') { target.dispatchEvent(pe('pointerdown')); target.dispatchEvent(new MouseEventOf('mousedown', base)); }
  else if (event.type === 'move') { target.dispatchEvent(pe('pointermove')); target.dispatchEvent(new MouseEventOf('mousemove', base)); }
  else if (event.type === 'up') { target.dispatchEvent(pe('pointerup')); target.dispatchEvent(new MouseEventOf('mouseup', base)); if (!event.button) target.dispatchEvent(new MouseEventOf('click', base)); }
  else if (event.type === 'wheel') target.dispatchEvent(new (win.WheelEvent || WheelEvent)('wheel', { ...base, deltaY: event.deltaY || 0 }));
}
export function forwardKey(frame, event, type) {
  let win; try { win = frame.contentWindow; if (!win.document) return; } catch (err) { return; }
  const KeyboardEventOf = win.KeyboardEvent || KeyboardEvent;
  const make = (kind) => {
    const ev = new KeyboardEventOf(kind, { key: event.key, code: event.code, location: event.location, repeat: event.repeat, shiftKey: event.shiftKey, ctrlKey: event.ctrlKey, altKey: event.altKey, metaKey: event.metaKey, bubbles: true, cancelable: true, view: win });
    // the browser leaves the old number codes at 0 on made-up key events, and many games still read them
    const kc = event.keyCode || 0, cc = charCodeFor(kind, event);
    Object.defineProperty(ev, 'keyCode', { get: () => (kind === 'keypress' ? cc : kc) });
    Object.defineProperty(ev, 'which', { get: () => (kind === 'keypress' ? cc : kc) });
    Object.defineProperty(ev, 'charCode', { get: () => cc });
    return ev;
  };
  const target = win.document.activeElement && win.document.activeElement !== win.document.body ? win.document.activeElement : (win.document.body || win.document.documentElement);
  target.dispatchEvent(make(type));
  // older games listen for keypress as well
  if (type === 'keydown' && (event.key.length === 1 || event.key === 'Enter') && !event.ctrlKey && !event.metaKey) target.dispatchEvent(make('keypress'));
}

function charCodeFor(kind, event) {
  if (kind !== 'keypress') return 0;
  return event.key.length === 1 ? event.key.charCodeAt(0) : 13;
}
