// The preview on the Canvas tab, and moving layers in it with the mouse.
import { clamp } from '../maths.js';
import { canvasDims, rigOf, screenLabel, canvasDir, roomTextCovers, roomTextMoved } from '../shared.js';
import { $, settings, channel, kindOf, layers, layerStatus, outputOpen, selectedId, selectedLayer, setSelectedId } from './state.js';
import { pushLayers, updateLayer } from './pushing.js';
import { layerAtUV, removeLayer, renderLayers } from './layerslist.js';
import { openCtx } from './menus.js';
import { renderProps } from './props.js';
import { shown } from './cues.js';
import { vpointer } from './roomview.js';

export const pv = $('preview');
const pctx = pv.getContext('2d');
const pvframe = $('pvframe');
// testing only: a stand-in YouTube for the preview too
{ const yb = new URLSearchParams(location.search).get('ytbase'); if (yb) $('pvframe').src = '/output?role=preview&aa=1&ytbase=' + encodeURIComponent(yb); }
// the preview is a tiny copy of the renderer (role=preview) drawing ceiling, wall and floor unfolded
export function sizePreview() {
  const { W, T } = canvasDims(settings);
  const box = $('pvwrap');
  const maxW = box.clientWidth - 24, maxH = Math.max(200, box.clientHeight - 24);
  let w = maxW, hh = w * T / W;
  if (hh > maxH) { hh = maxH; w = hh * W / T; }
  w = Math.round(w); hh = Math.round(hh);
  const dpr = devicePixelRatio;
  for (const el of [pv, pvframe]) { el.style.width = w + 'px'; el.style.height = hh + 'px'; }
  $('pvbox').style.width = w + 'px'; $('pvbox').style.height = hh + 'px';
  if (pv.width !== Math.round(w * dpr) || pv.height !== Math.round(hh * dpr)) { pv.width = Math.round(w * dpr); pv.height = Math.round(hh * dpr); }
}
export function drawPreview() {
  sizePreview();
  const Wp = pv.width, Hp = pv.height, dpr = devicePixelRatio;
  pctx.setTransform(1, 0, 0, 1, 0, 0);
  pctx.clearRect(0, 0, Wp, Hp);
  const rg = rigOf(settings);
  pctx.strokeStyle = 'rgba(255,255,255,0.35)'; pctx.lineWidth = dpr; pctx.setLineDash([6 * dpr, 4 * dpr]);
  for (const n of rg.names) { const c = rg.geo[n].canvas; pctx.strokeRect(c[0] * Wp + 0.5, c[1] * Hp + 0.5, c[2] * Wp - 1, c[3] * Hp - 1); }
  pctx.setLineDash([]);
  pctx.font = `600 ${11 * dpr}px system-ui`; pctx.textAlign = 'left'; pctx.textBaseline = 'top';
  for (const n of rg.names) {
    const c = rg.geo[n].canvas;
    const t = screenLabel(settings, n).toUpperCase(), x = c[0] * Wp + 4 * dpr, y = c[1] * Hp + 5 * dpr;
    pctx.fillStyle = 'rgba(0,0,0,0.45)'; pctx.fillRect(x, y - 2 * dpr, pctx.measureText(t).width + 6 * dpr, 15 * dpr);
    pctx.fillStyle = 'rgba(255,255,255,0.8)'; pctx.fillText(t, x + 3 * dpr, y);
  }
  for (const l of shown()) {
    const k = kindOf(l);
    if (!(k === 'flat' || k === 'web') || !l.rect) continue;
    const [u, v, w, hh] = l.rect;
    const on = l.id === selectedId;
    pctx.strokeStyle = on ? '#c9a866' : 'rgba(170,175,185,0.5)'; pctx.lineWidth = (on ? 2 : 1) * dpr;
    pctx.setLineDash(l.visible === false ? [4 * dpr, 4 * dpr] : []);
    pctx.strokeRect(u * Wp, v * Hp, w * Wp, hh * Hp);
    pctx.setLineDash([]);
    if (on) {
      pctx.fillStyle = '#c9a866';
      for (const [cx, cy] of corners(l.rect)) pctx.fillRect(cx * Wp - 4 * dpr, cy * Hp - 4 * dpr, 8 * dpr, 8 * dpr);
      pctx.font = `600 ${11 * dpr}px system-ui`; pctx.textAlign = 'left'; pctx.textBaseline = 'bottom';
      pctx.fillText(l.name, u * Wp + 4 * dpr, Math.max(13 * dpr, v * Hp - 3 * dpr));
    }
  }
  // content still starting up says so where it will appear
  pctx.font = `600 ${12 * dpr}px system-ui`; pctx.textAlign = 'center'; pctx.textBaseline = 'middle';
  for (const l of shown()) {
    if (l.visible === false || layerStatus(l.id).loaded !== false) continue;
    const r = (kindOf(l) === 'flat' || kindOf(l) === 'web') && l.rect ? l.rect : [0, 0, 1, 1];
    const t = `Loading ${l.name || ''}…`, tx = (r[0] + r[2] / 2) * Wp, ty = (r[1] + r[3] / 2) * Hp, tw = pctx.measureText(t).width + 16 * dpr;
    pctx.fillStyle = 'rgba(10,10,12,0.75)'; pctx.fillRect(tx - tw / 2, ty - 11 * dpr, tw, 22 * dpr);
    pctx.fillStyle = 'rgba(230,230,226,0.9)'; pctx.fillText(t, tx, ty);
  }
  const s = selectedLayer();
  if (s && (kindOf(s) === 'model' || kindOf(s) === 'pano') && s.type !== 'text') {
    pctx.font = `600 ${11 * dpr}px system-ui`; pctx.fillStyle = '#c9a866'; pctx.textAlign = 'center'; pctx.textBaseline = 'bottom';
    const walk = kindOf(s) === 'model' && (s.model || {}).mode === 'walk';
    pctx.fillText(kindOf(s) === 'pano' ? 'Drag to turn the 360° picture' : walk ? 'Click here, then W A S D to walk, Q E to turn' : 'Drag to turn the model, scroll to zoom', Wp / 2, Hp - 6 * dpr);
  }
}
function corners(r) { const [u, v, w, hh] = r; return [[u, v], [u + w, v], [u, v + hh], [u + w, v + hh]]; }
let lastDraw = 0;
export function previewLoop(t) { if (t - lastDraw > 60) { lastDraw = t; drawPreview(); } requestAnimationFrame(previewLoop); }

// dragging on the preview
export let drag = null;
// e.cuv: a canvas point given directly (from the 3D view)
function pvUV(e) { if (e.cuv) return e.cuv; const r = pv.getBoundingClientRect(); return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height]; }
function snapLines() {
  const rg = rigOf(settings), u = new Set([0, 0.5, 1]), v = new Set([0, 1]);
  for (const n of rg.names) { const c = rg.geo[n].canvas; u.add(c[0]); u.add(c[0] + c[2]); v.add(c[1]); v.add(c[1] + c[3]); }
  return { u: [...u], v: [...v] };
}
function snap(val, lines, tolPx, sizePx) { for (const L of lines) if (Math.abs(val - L) * sizePx < tolPx) return L; return val; }
function pvCapture(e) { if (!e.cuv) pv.setPointerCapture(e.pointerId); }
function pvRect(e) { if (!e.cuv) return pv.getBoundingClientRect(); const { W, T } = canvasDims(settings); return { width: 1400, height: 1400 * T / W }; }
let pvClick = null, pvRight = null;   // Interact: a press on the flat preview that turns out to be a click goes to the content
export function previewDown(e) {
  if (!e.cuv) pv.focus();
  if (e.button === 2 && !e.cuv) { pvRight = { x: e.clientX, y: e.clientY }; return; }
  const [u, v] = pvUV(e);
  pvClick = !e.cuv && settings.canvasMouse !== 'arrange' && e.button !== 1 ? { cuv: [u, v], x: e.clientX, y: e.clientY, button: e.button } : null;
  const rect = pvRect(e);
  const tolU = 9 / rect.width, tolV = 9 / rect.height;
  const s = selectedLayer();
  const boxy = (l) => l && (kindOf(l) === 'flat' || kindOf(l) === 'web') && l.rect;
  if (boxy(s)) {
    const ci = corners(s.rect).findIndex(([cu, cv]) => Math.abs(cu - u) < tolU && Math.abs(cv - v) < tolV);
    if (ci >= 0) { drag = { mode: 'resize', id: s.id, corner: ci, start: s.rect.slice() }; pvCapture(e); return; }
  }
  const inside = (l) => boxy(l) && u >= l.rect[0] && u <= l.rect[0] + l.rect[2] && v >= l.rect[1] && v <= l.rect[1] + l.rect[3];
  const hit = boxy(s) && inside(s) ? s : [...layers].reverse().find((l) => l.visible !== false && inside(l));
  // Interact: pressing on a web page or game uses it (drag a map, scroll a page), like on the canvas window.
  // Arrange is for moving it.
  if (hit && kindOf(hit) === 'web' && settings.canvasMouse !== 'arrange') {
    if (hit.id !== selectedId) { setSelectedId(hit.id); renderLayers(); renderProps(); }
    pvClick = null;
    drag = { mode: 'page', id: hit.id, button: e.button };
    vpointer('down', { cuv: [u, v], button: e.button });
    pvCapture(e); return;
  }
  if (hit) {
    if (hit.id !== selectedId) { setSelectedId(hit.id); renderLayers(); renderProps(); }
    drag = { mode: 'move', id: hit.id, u0: u, v0: v, start: hit.rect.slice() };
    pvCapture(e); return;
  }
  // text placed in the room moves when the press lands on it
  const dir = canvasDir(settings, u, v);
  const onText = (l) => l && l.type === 'text' && l.place === 'room' && l.visible !== false && dir && roomTextCovers(l, dir, layerStatus(l.id).aspect);
  const txt = onText(s) ? s : [...layers].reverse().find(onText);
  if (txt) {
    if (txt.id !== selectedId) { setSelectedId(txt.id); renderLayers(); renderProps(); }
    pvClick = null;
    drag = { mode: 'text', id: txt.id, dir };
    pvCapture(e); return;
  }
  const turns = (l) => l && l.visible !== false && (kindOf(l) === 'model' || kindOf(l) === 'pano') && l.type !== 'text';
  const target = turns(s) ? s : [...layers].reverse().find(turns);
  if (target) {
    if (target.id !== selectedId) { setSelectedId(target.id); renderLayers(); renderProps(); }
    drag = { mode: 'spin', id: target.id, x: e.clientX, y: e.clientY };
    pvCapture(e);
  }
}
pv.addEventListener('pointerdown', previewDown);
pv.addEventListener('contextmenu', (e) => {
  e.preventDefault();
  if (!pvRight || Math.hypot(e.clientX - pvRight.x, e.clientY - pvRight.y) > 5) { pvRight = null; return; }
  pvRight = null;
  const r = pv.getBoundingClientRect(), l = layerAtUV((e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height);
  if (l) openCtx(e.clientX, e.clientY, l);
});
export function previewMove(e) {
  if (pvClick && Math.hypot(e.clientX - pvClick.x, e.clientY - pvClick.y) > 4) pvClick = null;
  if (!drag) return;
  if (drag.mode === 'page') { vpointer('move', { cuv: pvUV(e), button: drag.button }); return; }
  const l = layers.find((x) => x.id === drag.id);
  if (!l) return;
  const rect = pvRect(e);
  const SL = snapLines();
  if (drag.mode === 'move') {
    const [u, v] = pvUV(e);
    let nu = drag.start[0] + (u - drag.u0), nv = drag.start[1] + (v - drag.v0);
    const w = drag.start[2], hh = drag.start[3];
    const su = snap(nu, SL.u, 8, rect.width), su2 = snap(nu + w, SL.u, 8, rect.width);
    nu = su !== nu ? su : su2 !== nu + w ? su2 - w : nu;
    const sv = snap(nv, SL.v, 8, rect.height), sv2 = snap(nv + hh, SL.v, 8, rect.height);
    nv = sv !== nv ? sv : sv2 !== nv + hh ? sv2 - hh : nv;
    l.rect = [nu, nv, w, hh];
    pushLayers(false);
  } else if (drag.mode === 'resize') {
    let [u, v] = pvUV(e);
    u = snap(u, SL.u, 8, rect.width); v = snap(v, SL.v, 8, rect.height);
    let [x0, y0, w, hh] = drag.start;
    let x1 = x0 + w, y1 = y0 + hh;
    if (drag.corner === 0 || drag.corner === 2) x0 = u; else x1 = u;
    if (drag.corner === 0 || drag.corner === 1) y0 = v; else y1 = v;
    const nx0 = Math.min(x0, x1), nx1 = Math.max(x0, x1), ny0 = Math.min(y0, y1), ny1 = Math.max(y0, y1);
    l.rect = [nx0, ny0, Math.max(0.01, nx1 - nx0), Math.max(0.005, ny1 - ny0)];
    pushLayers(false);
  } else if (drag.mode === 'text') {
    const [u, v] = pvUV(e), dir = canvasDir(settings, u, v);
    if (!dir) return;
    Object.assign(l, roomTextMoved(l, drag.dir, dir));
    drag.dir = dir;
    pushLayers(false);
  } else if (drag.mode === 'spin') {
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    drag.x = e.clientX; drag.y = e.clientY;
    if (kindOf(l) === 'pano') {
      l.yaw = (((l.yaw || 0) - dx * 0.4 + 540) % 360) - 180;
      l.pitch = clamp((l.pitch || 0) + dy * 0.2, -45, 45);
      pushLayers(false);
    } else channel.postMessage({ t: 'spin', id: l.id, dyaw: dx * 0.01, dpitch: dy * 0.006 });
  }
}
pv.addEventListener('pointermove', previewMove);
export function previewUp() { if (drag) renderProps(); drag = null; }
pv.addEventListener('pointerup', (e) => {
  if (drag && drag.mode === 'page') { vpointer('up', { cuv: pvUV(e), button: drag.button }); drag = null; return; }
  previewUp();
  if (pvClick) { const c = pvClick; pvClick = null; vpointer('down', c); vpointer('up', c); }
});
pv.addEventListener('wheel', (e) => {
  // scrolling over a web page or game scrolls or zooms it, as on the canvas window
  if (settings.canvasMouse !== 'arrange') {
    const [u, v] = pvUV(e), l = layerAtUV(u, v);
    if (l && kindOf(l) === 'web') { e.preventDefault(); channel.postMessage({ t: 'vpointer', to: outputOpen() ? 'canvas' : 'preview', type: 'wheel', cu: u, cv: v, deltaY: e.deltaY }); return; }
    if (l && l.type === 'visual' && kindOf(l) === 'flat') {   // a visual box grows and shrinks around its middle
      e.preventDefault();
      const [x, y, w, hh] = l.rect, k = Math.exp(-e.deltaY * 0.0012), nw = clamp(w * k, 0.02, 3), nh = nw * hh / w;
      updateLayer(l.id, { rect: [x + (w - nw) / 2, y + (hh - nh) / 2, nw, nh] }); return;
    }
  }
  const s = selectedLayer() || [...layers].reverse().find((l) => kindOf(l) === 'model');
  if (!s || kindOf(s) !== 'model') return;
  e.preventDefault();
  if ((s.model || {}).mode === 'walk') channel.postMessage({ t: 'nav', id: s.id, v: { fwd: e.deltaY < 0 ? 1 : -1 } });
  else channel.postMessage({ t: 'spin', id: s.id, dzoom: e.deltaY * 0.004 });
}, { passive: false });

// walking with the keyboard while the preview has focus
const held = new Set();
function walkTarget() {
  const s = selectedLayer();
  if (s && kindOf(s) === 'model') return s;
  return [...layers].reverse().find((l) => kindOf(l) === 'model' && l.visible !== false);
}
function navVector() {
  const k = (...a) => a.some((x) => held.has(x));
  return { fwd: (k('w', 'arrowup') ? 1 : 0) - (k('s', 'arrowdown') ? 1 : 0), strafe: (k('d') ? 1 : 0) - (k('a') ? 1 : 0),
    turn: (k('q', 'arrowleft') ? 1 : 0) - (k('e', 'arrowright') ? 1 : 0), rise: (k('r') ? 1 : 0) - (k('c') ? 1 : 0) };
}
function sendNav() {
  const t = walkTarget();
  if (!t) return;
  const v = navVector();
  if ((t.model || {}).mode === 'walk') channel.postMessage({ t: 'nav', id: t.id, v });
  else if (v.turn || v.fwd) channel.postMessage({ t: 'spin', id: t.id, dyaw: -v.turn * 0.05, dzoom: -v.fwd * 0.08 });
}
const NAVKEYS = ['w', 'a', 's', 'd', 'q', 'e', 'r', 'c', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'];
pv.addEventListener('keydown', (e) => {
  const k = e.key.toLowerCase();
  if (NAVKEYS.includes(k)) { e.preventDefault(); e.stopPropagation(); if (!held.has(k)) { held.add(k); sendNav(); } return; }
  if (k === 'delete' && selectedId) { removeLayer(selectedId); e.preventDefault(); }
});
pv.addEventListener('keyup', (e) => { const k = e.key.toLowerCase(); if (held.delete(k)) sendNav(); });
pv.addEventListener('blur', () => { held.clear(); sendNav(); });
setInterval(() => { if (held.size) sendNav(); }, 200);
