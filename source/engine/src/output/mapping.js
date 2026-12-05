// Mapping handles: fitting each screen's picture to its real edges.
import { clamp } from '../maths.js';
import { mapHandles, moveMapHandle, patchOutline, screenLabel } from '../shared.js';
import { MASTER, settings, channel, setSettingsVersion, settingsVersion } from './state.js';
import { overlayContext } from './renderer.js';
import { visible } from './surfaces.js';
import { setDirty } from './layerbasics.js';
import { drawOverlay } from './overlay.js';

// Corners: drag the four corners to where the picture should meet the screen's edges (the picture warps to fit).
// Outline: click to add points round the part of the screen that is really there, drag to move, right-click to remove.
// Points are kept per screen in its display area, 0..1 with y down. The control panel saves them.
export const mapping = { on: false, tool: 'pins', drag: null, focus: null, wizard: false };
function mapOf(screenName) { settings.map = settings.map || {}; return settings.map[screenName] || (settings.map[screenName] = {}); }
export function drawMapping() {
  if (mapping.wizard) {
    // the guided wizard: the display being mapped shows its border (one border for a display shared by several
    // screens, like the half-cube's wrapped wall), the rest go dark
    const focus = mapping.focus || [];
    const fv = visible.filter((v) => focus.includes(v.name));
    for (const v of visible) if (!focus.includes(v.name)) { const R = v.rect; overlayContext.fillStyle = 'rgba(0,0,0,0.85)'; overlayContext.fillRect(R.x, R.y, R.w, R.h); }
    if (!fv.length) return;
    const x0 = Math.min(...fv.map((v) => v.rect.x)), y0 = Math.min(...fv.map((v) => v.rect.y));
    const R = { x: x0, y: y0, w: Math.max(...fv.map((v) => v.rect.x + v.rect.w)) - x0, h: Math.max(...fv.map((v) => v.rect.y + v.rect.h)) - y0 };
    const m = (settings.map && settings.map[mapping.key]) || {};
    const P = (p) => [R.x + p[0] * R.w, R.y + p[1] * R.h];
    overlayContext.lineWidth = Math.max(4, Math.min(R.w, R.h) * 0.012); overlayContext.strokeStyle = '#e0b84a'; overlayContext.setLineDash([]);
    overlayContext.beginPath(); patchOutline(m).forEach((p, i) => (i ? overlayContext.lineTo : overlayContext.moveTo).apply(overlayContext, P(p))); overlayContext.closePath(); overlayContext.stroke();
    if (m.mask && m.mask.length) {
      overlayContext.strokeStyle = '#4fd1ff'; overlayContext.lineWidth = Math.max(3, Math.min(R.w, R.h) * 0.008);
      overlayContext.beginPath(); m.mask.forEach((p, i) => (i ? overlayContext.lineTo : overlayContext.moveTo).apply(overlayContext, P(p))); if (m.mask.length > 2) overlayContext.closePath(); overlayContext.stroke();
    }
    const big = Math.max(16, Math.min(R.h * 0.08, R.w * 0.05));
    overlayContext.fillStyle = 'rgba(0,0,0,0.7)'; overlayContext.fillRect(R.x + R.w / 2 - big * 6, R.y + R.h / 2 - big * 1.1, big * 12, big * 2.2);
    overlayContext.fillStyle = '#fff'; overlayContext.font = `700 ${big}px "Segoe UI", system-ui, sans-serif`; overlayContext.textAlign = 'center'; overlayContext.textBaseline = 'middle';
    overlayContext.fillText('MAPPING ' + String(mapping.label || '').toUpperCase(), R.x + R.w / 2, R.y + R.h / 2 - big * 0.35);
    overlayContext.font = `500 ${big * 0.45}px "Segoe UI", system-ui, sans-serif`; overlayContext.fillStyle = '#e0b84a';
    overlayContext.fillText('Follow the steps on the control panel', R.x + R.w / 2, R.y + R.h / 2 + big * 0.55);
    return;
  }
  for (const v of visible) {
    const R = v.rect, m = (settings.map && settings.map[v.name]) || {};
    const P = (p) => [R.x + p[0] * R.w, R.y + p[1] * R.h];
    overlayContext.lineWidth = 2; overlayContext.strokeStyle = '#e0b84a'; overlayContext.setLineDash([]);
    overlayContext.beginPath(); patchOutline(m).forEach((p, i) => (i ? overlayContext.lineTo : overlayContext.moveTo).apply(overlayContext, P(p))); overlayContext.closePath(); overlayContext.stroke();
    // square handles on the corners, round ones on the middle of each edge (drag those to bow the edge)
    if (mapping.tool === 'pins') mapHandles(m).forEach((p, i) => {
      const [x, y] = P(p);
      overlayContext.fillStyle = '#e0b84a'; overlayContext.strokeStyle = '#000';
      overlayContext.beginPath(); if (i < 4) overlayContext.rect(x - 9, y - 9, 18, 18); else overlayContext.arc(x, y, 8, 0, Math.PI * 2);
      overlayContext.fill(); overlayContext.stroke();
    });
    if (m.mask && m.mask.length) {
      overlayContext.strokeStyle = '#4fd1ff'; overlayContext.setLineDash([8, 6]);
      overlayContext.beginPath(); m.mask.forEach((p, i) => (i ? overlayContext.lineTo : overlayContext.moveTo).apply(overlayContext, P(p))); if (m.mask.length > 2) overlayContext.closePath(); overlayContext.stroke(); overlayContext.setLineDash([]);
      if (mapping.tool === 'mask') for (const p of m.mask) { const [x, y] = P(p); overlayContext.beginPath(); overlayContext.arc(x, y, 8, 0, 7); overlayContext.fillStyle = '#4fd1ff'; overlayContext.fill(); overlayContext.strokeStyle = '#000'; overlayContext.stroke(); }
    }
    overlayContext.fillStyle = 'rgba(0,0,0,0.6)'; overlayContext.fillRect(R.x + R.w / 2 - 170, R.y + R.h / 2 - 34, 340, 68);
    overlayContext.fillStyle = '#fff'; overlayContext.font = '700 20px "Segoe UI", system-ui, sans-serif'; overlayContext.textAlign = 'center'; overlayContext.textBaseline = 'middle';
    overlayContext.fillText(screenLabel(settings, v.name).toUpperCase(), R.x + R.w / 2, R.y + R.h / 2 - 12);
    overlayContext.font = '500 13px "Segoe UI", system-ui, sans-serif'; overlayContext.fillStyle = '#e0b84a';
    overlayContext.fillText(mapping.tool === 'pins' ? 'Drag the corners to the edges of the picture. Drag the round handles to curve an edge' : 'Click round the edge. Right-click a point to remove it', R.x + R.w / 2, R.y + R.h / 2 + 14);
  }
}
// the nearest point of any screen within reach, else the screen under the pointer (to add an outline point)
function mapHit(x, y) {
  let hit = null, bd = 16;
  for (const v of visible) {
    const R = v.rect, m = (settings.map && settings.map[v.name]) || {};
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
function mapSave(screenName) { setSettingsVersion(settingsVersion + 1); channel.postMessage({ t: 'mapEdit', name: screenName, map: JSON.parse(JSON.stringify(settings.map[screenName] || {})) }); }
if (MASTER) {
  const cap = { capture: true };
  addEventListener('pointerdown', (event) => {
    if (!mapping.on) return;
    event.stopImmediatePropagation(); event.preventDefault();
    if (mapping.wizard) return;
    const h = mapHit(event.clientX, event.clientY); if (!h) return;
    const m = mapOf(h.v.name);
    if (mapping.tool === 'pins') {
      if (h.i < 0) return;
      mapping.drag = { n: h.v.name, i: h.i };
    } else {
      m.mask = m.mask || [];
      if (event.button === 2) { if (h.i >= 0) { m.mask.splice(h.i, 1); if (!m.mask.length) delete m.mask; mapSave(h.v.name); } }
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
    drawOverlay(); setDirty(true);
  }, cap);
  addEventListener('pointermove', (event) => {
    if (!mapping.on) return;
    event.stopImmediatePropagation();
    const g = mapping.drag; if (!g) return;
    const v = visible.find((x) => x.name === g.n); if (!v) return;
    const R = v.rect, p = [clamp((event.clientX - R.x) / R.w, -0.25, 1.25), clamp((event.clientY - R.y) / R.h, -0.25, 1.25)];
    const m = mapOf(g.n);
    if (g.mask) m.mask[g.i] = [clamp(p[0], 0, 1), clamp(p[1], 0, 1)]; else moveMapHandle(m, g.i, p);
    setSettingsVersion(settingsVersion + 1);
    drawOverlay(); setDirty(true);
  }, cap);
  addEventListener('pointerup', (e) => {
    if (!mapping.on) return;
    e.stopImmediatePropagation();
    if (mapping.drag) { mapSave(mapping.drag.n); mapping.drag = null; }
  }, cap);
  addEventListener('wheel', (e) => { if (mapping.on) e.stopImmediatePropagation(); }, { capture: true, passive: true });
}
