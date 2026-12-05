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
  const { W: canvasWidth, T: canvasHeight } = canvasDims(settings);
  const box = $('pvwrap');
  const maxW = box.clientWidth - 24, maxH = Math.max(200, box.clientHeight - 24);
  let width = maxW, hh = width * canvasHeight / canvasWidth;
  if (hh > maxH) { hh = maxH; width = hh * canvasWidth / canvasHeight; }
  width = Math.round(width); hh = Math.round(hh);
  const dpr = devicePixelRatio;
  for (const el of [pv, pvframe]) { el.style.width = width + 'px'; el.style.height = hh + 'px'; }
  $('pvbox').style.width = width + 'px'; $('pvbox').style.height = hh + 'px';
  if (pv.width !== Math.round(width * dpr) || pv.height !== Math.round(hh * dpr)) { pv.width = Math.round(width * dpr); pv.height = Math.round(hh * dpr); }
}
export function drawPreview() {
  sizePreview();
  const Wp = pv.width, Hp = pv.height, dpr = devicePixelRatio;
  pctx.setTransform(1, 0, 0, 1, 0, 0);
  pctx.clearRect(0, 0, Wp, Hp);
  const rg = rigOf(settings);
  pctx.strokeStyle = 'rgba(255,255,255,0.35)'; pctx.lineWidth = dpr; pctx.setLineDash([6 * dpr, 4 * dpr]);
  for (const screenName of rg.names) { const geometry = rg.geo[screenName].canvas; pctx.strokeRect(geometry[0] * Wp + 0.5, geometry[1] * Hp + 0.5, geometry[2] * Wp - 1, geometry[3] * Hp - 1); }
  pctx.setLineDash([]);
  pctx.font = `600 ${11 * dpr}px system-ui`; pctx.textAlign = 'left'; pctx.textBaseline = 'top';
  for (const screenName of rg.names) {
    const geometry = rg.geo[screenName].canvas;
    const labelText = screenLabel(settings, screenName).toUpperCase(), x = geometry[0] * Wp + 4 * dpr, y = geometry[1] * Hp + 5 * dpr;
    pctx.fillStyle = 'rgba(0,0,0,0.45)'; pctx.fillRect(x, y - 2 * dpr, pctx.measureText(labelText).width + 6 * dpr, 15 * dpr);
    pctx.fillStyle = 'rgba(255,255,255,0.8)'; pctx.fillText(labelText, x + 3 * dpr, y);
  }
  for (const layer of shown()) {
    const k = kindOf(layer);
    if (!(k === 'flat' || k === 'web') || !layer.rect) continue;
    const [u, v, width, hh] = layer.rect;
    const on = layer.id === selectedId;
    pctx.strokeStyle = on ? '#c9a866' : 'rgba(170,175,185,0.5)'; pctx.lineWidth = (on ? 2 : 1) * dpr;
    pctx.setLineDash(layer.visible === false ? [4 * dpr, 4 * dpr] : []);
    pctx.strokeRect(u * Wp, v * Hp, width * Wp, hh * Hp);
    pctx.setLineDash([]);
    if (on) {
      pctx.fillStyle = '#c9a866';
      for (const [cx, cy] of corners(layer.rect)) pctx.fillRect(cx * Wp - 4 * dpr, cy * Hp - 4 * dpr, 8 * dpr, 8 * dpr);
      pctx.font = `600 ${11 * dpr}px system-ui`; pctx.textAlign = 'left'; pctx.textBaseline = 'bottom';
      pctx.fillText(layer.name, u * Wp + 4 * dpr, Math.max(13 * dpr, v * Hp - 3 * dpr));
    }
  }
  // content still starting up says so where it will appear
  pctx.font = `600 ${12 * dpr}px system-ui`; pctx.textAlign = 'center'; pctx.textBaseline = 'middle';
  for (const layer of shown()) {
    if (layer.visible === false || layerStatus(layer.id).loaded !== false) continue;
    const rect = (kindOf(layer) === 'flat' || kindOf(layer) === 'web') && layer.rect ? layer.rect : [0, 0, 1, 1];
    const loadingText = `Loading ${layer.name || ''}…`, tx = (rect[0] + rect[2] / 2) * Wp, ty = (rect[1] + rect[3] / 2) * Hp, tw = pctx.measureText(loadingText).width + 16 * dpr;
    pctx.fillStyle = 'rgba(10,10,12,0.75)'; pctx.fillRect(tx - tw / 2, ty - 11 * dpr, tw, 22 * dpr);
    pctx.fillStyle = 'rgba(230,230,226,0.9)'; pctx.fillText(loadingText, tx, ty);
  }
  const selected = selectedLayer();
  if (selected && (kindOf(selected) === 'model' || kindOf(selected) === 'pano') && selected.type !== 'text') {
    pctx.font = `600 ${11 * dpr}px system-ui`; pctx.fillStyle = '#c9a866'; pctx.textAlign = 'center'; pctx.textBaseline = 'bottom';
    const walk = kindOf(selected) === 'model' && (selected.model || {}).mode === 'walk';
    const pickValue = () => { if (kindOf(selected) === 'pano') return 'Drag to turn the 360° picture'; if (walk) return 'Click here, then W A S D to walk, Q E to turn'; return 'Drag to turn the model, scroll to zoom'; };
    pctx.fillText(pickValue(), Wp / 2, Hp - 6 * dpr);
  }
}
function corners(rect) { const [u, v, width, hh] = rect; return [[u, v], [u + width, v], [u, v + hh], [u + width, v + hh]]; }
let lastDraw = 0;
export function previewLoop(time) { if (time - lastDraw > 60) { lastDraw = time; drawPreview(); } requestAnimationFrame(previewLoop); }

// dragging on the preview
export let drag = null;
// e.cuv: a canvas point given directly (from the 3D view)
function pvUV(event) { if (event.cuv) return event.cuv; const bounds = pv.getBoundingClientRect(); return [(event.clientX - bounds.left) / bounds.width, (event.clientY - bounds.top) / bounds.height]; }
function snapLines() {
  const rg = rigOf(settings), u = new Set([0, 0.5, 1]), v = new Set([0, 1]);
  for (const screenName of rg.names) { const geometry = rg.geo[screenName].canvas; u.add(geometry[0]); u.add(geometry[0] + geometry[2]); v.add(geometry[1]); v.add(geometry[1] + geometry[3]); }
  return { u: [...u], v: [...v] };
}
function snap(val, lines, tolPx, sizePx) { for (const line of lines) if (Math.abs(val - line) * sizePx < tolPx) return line; return val; }
function pvCapture(event) { if (!event.cuv) pv.setPointerCapture(event.pointerId); }
function pvRect(edit) { if (!edit.cuv) return pv.getBoundingClientRect(); const { W: canvasWidth, T: canvasHeight } = canvasDims(settings); return { width: 1400, height: 1400 * canvasHeight / canvasWidth }; }
let pvClick = null, pvRight = null;   // Interact: a press on the flat preview that turns out to be a click goes to the content
export function previewDown(event) {
  if (!event.cuv) pv.focus();
  if (event.button === 2 && !event.cuv) { pvRight = { x: event.clientX, y: event.clientY }; return; }
  const [u, v] = pvUV(event);
  pvClick = !event.cuv && settings.canvasMouse !== 'arrange' && event.button !== 1 ? { cuv: [u, v], x: event.clientX, y: event.clientY, button: event.button } : null;
  const rect = pvRect(event);
  const tolU = 9 / rect.width, tolV = 9 / rect.height;
  const selected = selectedLayer();
  const boxy = (layer) => layer && (kindOf(layer) === 'flat' || kindOf(layer) === 'web') && layer.rect;
  if (boxy(selected)) {
    const ci = corners(selected.rect).findIndex(([cu, cv]) => Math.abs(cu - u) < tolU && Math.abs(cv - v) < tolV);
    if (ci >= 0) { drag = { mode: 'resize', id: selected.id, corner: ci, start: selected.rect.slice() }; pvCapture(event); return; }
  }
  const inside = (layer) => boxy(layer) && u >= layer.rect[0] && u <= layer.rect[0] + layer.rect[2] && v >= layer.rect[1] && v <= layer.rect[1] + layer.rect[3];
  const hit = boxy(selected) && inside(selected) ? selected : [...layers].reverse().find((layer) => layer.visible !== false && inside(layer));
  // Interact: pressing on a web page or game uses it (drag a map, scroll a page), like on the canvas window.
  // Arrange is for moving it.
  if (hit && kindOf(hit) === 'web' && settings.canvasMouse !== 'arrange') {
    if (hit.id !== selectedId) { setSelectedId(hit.id); renderLayers(); renderProps(); }
    pvClick = null;
    drag = { mode: 'page', id: hit.id, button: event.button };
    vpointer('down', { cuv: [u, v], button: event.button });
    pvCapture(event); return;
  }
  if (hit) {
    if (hit.id !== selectedId) { setSelectedId(hit.id); renderLayers(); renderProps(); }
    drag = { mode: 'move', id: hit.id, u0: u, v0: v, start: hit.rect.slice() };
    pvCapture(event); return;
  }
  // text placed in the room moves when the press lands on it
  const dir = canvasDir(settings, u, v);
  const onText = (layer) => layer && layer.type === 'text' && layer.place === 'room' && layer.visible !== false && dir && roomTextCovers(layer, dir, layerStatus(layer.id).aspect);
  const txt = onText(selected) ? selected : [...layers].reverse().find(onText);
  if (txt) {
    if (txt.id !== selectedId) { setSelectedId(txt.id); renderLayers(); renderProps(); }
    pvClick = null;
    drag = { mode: 'text', id: txt.id, dir };
    pvCapture(event); return;
  }
  const turns = (layer) => layer && layer.visible !== false && (kindOf(layer) === 'model' || kindOf(layer) === 'pano') && layer.type !== 'text';
  const target = turns(selected) ? selected : [...layers].reverse().find(turns);
  if (target) {
    if (target.id !== selectedId) { setSelectedId(target.id); renderLayers(); renderProps(); }
    drag = { mode: 'spin', id: target.id, x: event.clientX, y: event.clientY };
    pvCapture(event);
  }
}
pv.addEventListener('pointerdown', previewDown);
pv.addEventListener('contextmenu', (event) => {
  event.preventDefault();
  if (!pvRight || Math.hypot(event.clientX - pvRight.x, event.clientY - pvRight.y) > 5) { pvRight = null; return; }
  pvRight = null;
  const bounds = pv.getBoundingClientRect(), layerUnder = layerAtUV((event.clientX - bounds.left) / bounds.width, (event.clientY - bounds.top) / bounds.height);
  if (layerUnder) openCtx(event.clientX, event.clientY, layerUnder);
});
export function previewMove(event) {
  if (pvClick && Math.hypot(event.clientX - pvClick.x, event.clientY - pvClick.y) > 4) pvClick = null;
  if (!drag) return;
  if (drag.mode === 'page') { vpointer('move', { cuv: pvUV(event), button: drag.button }); return; }
  const layer = layers.find((x) => x.id === drag.id);
  if (!layer) return;
  const rect = pvRect(event);
  const SL = snapLines();
  if (drag.mode === 'move') {
    const [u, v] = pvUV(event);
    let nu = drag.start[0] + (u - drag.u0), nv = drag.start[1] + (v - drag.v0);
    const width = drag.start[2], hh = drag.start[3];
    const su = snap(nu, SL.u, 8, rect.width), su2 = snap(nu + width, SL.u, 8, rect.width);
    if (su !== nu) nu = su;
    else if (su2 !== nu + width) nu = su2 - width;
    else nu = nu;
    const sv = snap(nv, SL.v, 8, rect.height), sv2 = snap(nv + hh, SL.v, 8, rect.height);
    if (sv !== nv) nv = sv;
    else if (sv2 !== nv + hh) nv = sv2 - hh;
    else nv = nv;
    layer.rect = [nu, nv, width, hh];
    pushLayers(false);
  } else if (drag.mode === 'resize') {
    let [u, v] = pvUV(event);
    u = snap(u, SL.u, 8, rect.width); v = snap(v, SL.v, 8, rect.height);
    let [x0, y0, width, hh] = drag.start;
    let x1 = x0 + width, y1 = y0 + hh;
    if (drag.corner === 0 || drag.corner === 2) x0 = u; else x1 = u;
    if (drag.corner === 0 || drag.corner === 1) y0 = v; else y1 = v;
    const nx0 = Math.min(x0, x1), nx1 = Math.max(x0, x1), ny0 = Math.min(y0, y1), ny1 = Math.max(y0, y1);
    layer.rect = [nx0, ny0, Math.max(0.01, nx1 - nx0), Math.max(0.005, ny1 - ny0)];
    pushLayers(false);
  } else if (drag.mode === 'text') {
    const [u, v] = pvUV(event), dir = canvasDir(settings, u, v);
    if (!dir) return;
    Object.assign(layer, roomTextMoved(layer, drag.dir, dir));
    drag.dir = dir;
    pushLayers(false);
  } else if (drag.mode === 'spin') {
    const dx = event.clientX - drag.x, dy = event.clientY - drag.y;
    drag.x = event.clientX; drag.y = event.clientY;
    if (kindOf(layer) === 'pano') {
      layer.yaw = (((layer.yaw || 0) - dx * 0.4 + 540) % 360) - 180;
      layer.pitch = clamp((layer.pitch || 0) + dy * 0.2, -45, 45);
      pushLayers(false);
    } else channel.postMessage({ t: 'spin', id: layer.id, dyaw: dx * 0.01, dpitch: dy * 0.006 });
  }
}
pv.addEventListener('pointermove', previewMove);
export function previewUp() { if (drag) renderProps(); drag = null; }
pv.addEventListener('pointerup', (event) => {
  if (drag && drag.mode === 'page') { vpointer('up', { cuv: pvUV(event), button: drag.button }); drag = null; return; }
  previewUp();
  if (pvClick) { const click = pvClick; pvClick = null; vpointer('down', click); vpointer('up', click); }
});
pv.addEventListener('wheel', (event) => {
  // scrolling over a web page or game scrolls or zooms it, as on the canvas window
  if (settings.canvasMouse !== 'arrange') {
    const [u, v] = pvUV(event), layer = layerAtUV(u, v);
    if (layer && kindOf(layer) === 'web') { event.preventDefault(); channel.postMessage({ t: 'vpointer', to: outputOpen() ? 'canvas' : 'preview', type: 'wheel', cu: u, cv: v, deltaY: event.deltaY }); return; }
    if (layer && layer.type === 'visual' && kindOf(layer) === 'flat') {   // a visual box grows and shrinks around its middle
      event.preventDefault();
      const [x, y, width, hh] = layer.rect, k = Math.exp(-event.deltaY * 0.0012), nw = clamp(width * k, 0.02, 3), nh = nw * hh / width;
      updateLayer(layer.id, { rect: [x + (width - nw) / 2, y + (hh - nh) / 2, nw, nh] }); return;
    }
  }
  const selected = selectedLayer() || [...layers].reverse().find((candidate) => kindOf(candidate) === 'model');
  if (!selected || kindOf(selected) !== 'model') return;
  event.preventDefault();
  if ((selected.model || {}).mode === 'walk') channel.postMessage({ t: 'nav', id: selected.id, v: { fwd: event.deltaY < 0 ? 1 : -1 } });
  else channel.postMessage({ t: 'spin', id: selected.id, dzoom: event.deltaY * 0.004 });
}, { passive: false });

// walking with the keyboard while the preview has focus
const held = new Set();
function walkTarget() {
  const layer = selectedLayer();
  if (layer && kindOf(layer) === 'model') return layer;
  return [...layers].reverse().find((candidate) => kindOf(candidate) === 'model' && candidate.visible !== false);
}
function navVector() {
  const k = (...a) => a.some((x) => held.has(x));
  return { fwd: (k('w', 'arrowup') ? 1 : 0) - (k('s', 'arrowdown') ? 1 : 0), strafe: (k('d') ? 1 : 0) - (k('a') ? 1 : 0),
    turn: (k('q', 'arrowleft') ? 1 : 0) - (k('e', 'arrowright') ? 1 : 0), rise: (k('r') ? 1 : 0) - (k('c') ? 1 : 0) };
}
function sendNav() {
  const target = walkTarget();
  if (!target) return;
  const v = navVector();
  if ((target.model || {}).mode === 'walk') channel.postMessage({ t: 'nav', id: target.id, v });
  else if (v.turn || v.fwd) channel.postMessage({ t: 'spin', id: target.id, dyaw: -v.turn * 0.05, dzoom: -v.fwd * 0.08 });
}
const NAVKEYS = ['w', 'a', 's', 'd', 'q', 'e', 'r', 'c', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'];
pv.addEventListener('keydown', (event) => {
  const k = event.key.toLowerCase();
  if (NAVKEYS.includes(k)) { event.preventDefault(); event.stopPropagation(); if (!held.has(k)) { held.add(k); sendNav(); } return; }
  if (k === 'delete' && selectedId) { removeLayer(selectedId); event.preventDefault(); }
});
pv.addEventListener('keyup', (event) => { const k = event.key.toLowerCase(); if (held.delete(k)) sendNav(); });
pv.addEventListener('blur', () => { held.clear(); sendNav(); });
setInterval(() => { if (held.size) sendNav(); }, 200);
