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
    win.requestAnimationFrame = (cb) => raf((t) => {
      const c = win.__e3Cull; if (c) c.frames = (c.frames || 0) + 1;
      cb(t);
      if (c && c.onFrame) c.onFrame();   // the frame is complete and still in the canvas: the engine takes it now
    });
  }
  for (const C of [win.WebGL2RenderingContext, win.WebGLRenderingContext]) {
    if (!C || C.prototype.__e3Hooked) continue;
    const P = C.prototype; P.__e3Hooked = true;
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
        } catch (error) { f = -1; }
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
    P.viewport = function (x, y, width, height) { o.viewport.call(this, x, y, width, height); const s = st(this); s.vp = [x, y, width, height]; s.key = ''; };
    P.enable = function (c) { if (c === SC) { const s = st(this); s.sc = true; s.key = ''; } return o.enable.call(this, c); };
    P.disable = function (c) { if (c === SC) { const s = st(this); s.sc = false; s.key = ''; } return o.disable.call(this, c); };
    P.scissor = function (x, y, width, height) { const s = st(this); s.sr = [x, y, width, height]; s.key = ''; return o.scissor.call(this, x, y, width, height); };
    // false: skip this draw. Otherwise clip it to the part of the 360 picture on show.
    const prep = (gl) => {
      const c = win.__e3Cull, s = st(gl);
      if (!c || !c.on) { if (s.key !== 'off') { s.key = 'off'; s.sc ? o.enable.call(gl, SC) : o.disable.call(gl, SC); o.scissor.apply(gl, s.sr); } return true; }
      if (c.none) return false;
      if (s.face >= 0) {
        if (s.key !== 'cube') { s.key = 'cube'; s.sc ? o.enable.call(gl, SC) : o.disable.call(gl, SC); o.scissor.apply(gl, s.sr); }
        return true;
      }
      const key = c.gen + ':' + s.vp.join(',');
      if (s.key === key) return true;
      s.key = key;
      const [x, y, width, height] = s.vp, cw = gl.drawingBufferWidth, ch = gl.drawingBufferHeight;
      // the 360 picture and the bloom steps: the whole canvas, or the same shape at a half, a quarter...
      let full = false;
      for (let k = 0; k < 7 && !full; k++) full = Math.abs(width - (cw >> k)) <= 1 && Math.abs(height - (ch >> k)) <= 1;
      if (!full || !c.rect || s.sc) { s.sc ? o.enable.call(gl, SC) : o.disable.call(gl, SC); o.scissor.apply(gl, s.sr); return true; }
      const [u0, v0, u1, v1] = c.rect;
      o.enable.call(gl, SC);
      o.scissor.call(gl, Math.floor(x + u0 * width), Math.floor(y + v0 * height), Math.ceil((u1 - u0) * width) + 1, Math.ceil((v1 - v0) * height) + 1);
      return true;
    };
    for (const k of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced', 'drawRangeElements', 'clear']) {
      if (!o[k]) continue;
      const f = o[k];
      P[k] = function () { if (!prep(this)) return; const c = win.__e3Cull; if (c && c.count) c.count[st(this).face + 1]++; return f.apply(this, arguments); };
    }
  }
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
      const p = surfacePos(geometry, i / 16, j / 10);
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
export function updateCull(d, parts, showing) {
  const c = parts.page && parts.page.cull; if (!c) return;
  if (!showing) { if (!c.none) { c.none = true; c.gen = ++cullGen; } return; }
  const rect = panoBand(d);
  if (rect === c.rect && !c.none) return;
  c.none = false; c.gen = ++cullGen; c.on = true; c.rect = rect;
}
// pixels per degree the screens need from a 360 picture: the sharpest screen, allowing for the field of view
export function panoPpd(d) {
  const rg = rigOf(settings), eye = viewerOf(settings);
  let ppd = 4;
  for (const screenName of rg.names) {
    const geometry = rg.geo[screenName], px = surfacePx(settings, screenName), sub = (settings.sub && settings.sub[screenName]) || [0, 0, 1, 1];
    const dir = (p) => { const v = [p[0] - eye[0], p[1] - eye[1], p[2] - eye[2]], l = Math.hypot(...v) || 1; return v.map((c) => c / l); };
    const a = dir(surfacePos(geometry, 0, 0.5)), m = dir(surfacePos(geometry, 0.5, 0.5)), b = dir(surfacePos(geometry, 1, 0.5));
    const ang = (p, q) => Math.acos(Math.max(-1, Math.min(1, p[0] * q[0] + p[1] * q[1] + p[2] * q[2])));
    const deg = (ang(a, m) + ang(m, b)) * 180 / Math.PI;
    if (deg > 1) ppd = Math.max(ppd, px[0] * sub[2] / deg);
  }
  return ppd / fovK(d);
}
// WebGL games clear their picture once it is on screen, so copying the canvas from outside gets nothing.
// A capture stream takes each frame as it is shown, so the picture comes through a video element instead.
export function usePageCanvas(parts, c) {
  parts.page.canvas = c;
  parts.aspect = c.width / c.height;
  if (parts.pageStream) parts.pageStream.getTracks().forEach((t) => t.stop());
  parts.pageStream = null;
  // A page on our own address: copy each finished frame straight from its canvas into the engine's texture, on the
  // graphics card, the moment the game has drawn it (before the browser clears it). No video capture is involved.
  let hooked = false; try { hooked = parts.page.frame.contentWindow.__e3Cull === parts.page.cull; } catch (error) { hooked = false; }
  if (hooked) {
    if (parts.video) { parts.video.srcObject = null; parts.video = null; }
    if (parts.tex) parts.tex.dispose();
    parts.tex = prepareTexture(new THREE.Texture(c)); parts.tex.generateMipmaps = false; parts.tex.minFilter = THREE.LinearFilter;
    parts.page.cull.onFrame = () => {
      if (parts.dead || !parts.tex || parts.tex.image !== c || !c.width) return;
      parts.tex.needsUpdate = true;
      try { renderer.initTexture(parts.tex); } catch (error) { /* drawn on the next picture instead */ }
      setDirty(true);
    };
    return;
  }
  // another address: the picture comes through a capture stream instead
  if (parts.page.cull) parts.page.cull.onFrame = null;
  try { parts.pageStream = c.captureStream(); } catch (error) { parts.pageStream = null; }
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
    const R = v.rect;
    if (x < R.x || x > R.x + R.w || y < R.y || y > R.y + R.h) continue;
    const st = screenCoordsAt(settings, v.name, (x - R.x) / R.w, 1 - (y - R.y) / R.h);
    const geometry = new THREE.Vector3(...surfacePos(rigOf(settings).geo[v.name], st[0], st[1]));
    let dir = geometry.sub(EYE).normalize();
    const k = fovK(layer);
    if (k !== 1) {
      const lo = Math.atan2(dir.x, -dir.z) * k, la = clamp(Math.asin(clamp(dir.y, -1, 1)) * k, -Math.PI / 2, Math.PI / 2);
      dir = new THREE.Vector3(Math.cos(la) * Math.sin(lo), Math.sin(la), -Math.cos(la) * Math.cos(lo));
    }
    const pt = (layer.pitch || 0) * Math.PI / 180, cp = Math.cos(pt), sp = Math.sin(pt);
    const e = [dir.x, dir.y * cp - dir.z * sp, dir.y * sp + dir.z * cp];
    const lon = Math.atan2(e[0], -e[2]) + (layer.yaw || 0) * Math.PI / 180;
    const lat = Math.asin(clamp(e[1], -1, 1));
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
  const P = win.PointerEvent || PointerEvent, M = win.MouseEvent || MouseEvent;
  const pe = (type) => new P(type, { ...base, pointerId: 1, pointerType: 'mouse', isPrimary: true });
  if (event.type === 'down') { target.dispatchEvent(pe('pointerdown')); target.dispatchEvent(new M('mousedown', base)); }
  else if (event.type === 'move') { target.dispatchEvent(pe('pointermove')); target.dispatchEvent(new M('mousemove', base)); }
  else if (event.type === 'up') { target.dispatchEvent(pe('pointerup')); target.dispatchEvent(new M('mouseup', base)); if (!event.button) target.dispatchEvent(new M('click', base)); }
  else if (event.type === 'wheel') target.dispatchEvent(new (win.WheelEvent || WheelEvent)('wheel', { ...base, deltaY: event.deltaY || 0 }));
}
export function forwardKey(frame, event, type) {
  let win; try { win = frame.contentWindow; if (!win.document) return; } catch (err) { return; }
  const K = win.KeyboardEvent || KeyboardEvent;
  const make = (t) => {
    const ev = new K(t, { key: event.key, code: event.code, location: event.location, repeat: event.repeat, shiftKey: event.shiftKey, ctrlKey: event.ctrlKey, altKey: event.altKey, metaKey: event.metaKey, bubbles: true, cancelable: true, view: win });
    // the browser leaves the old number codes at 0 on made-up key events, and many games still read them
    const kc = event.keyCode || 0, cc = t === 'keypress' ? (event.key.length === 1 ? event.key.charCodeAt(0) : 13) : 0;
    Object.defineProperty(ev, 'keyCode', { get: () => (t === 'keypress' ? cc : kc) });
    Object.defineProperty(ev, 'which', { get: () => (t === 'keypress' ? cc : kc) });
    Object.defineProperty(ev, 'charCode', { get: () => cc });
    return ev;
  };
  const target = win.document.activeElement && win.document.activeElement !== win.document.body ? win.document.activeElement : (win.document.body || win.document.documentElement);
  target.dispatchEvent(make(type));
  // older games listen for keypress as well
  if (type === 'keydown' && (event.key.length === 1 || event.key === 'Enter') && !event.ctrlKey && !event.metaKey) target.dispatchEvent(make('keypress'));
}
