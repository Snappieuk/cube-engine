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
    for (const v of visible) if (!focus.includes(v.name)) { const rect = v.rect; overlayContext.fillStyle = 'rgba(0,0,0,0.85)'; overlayContext.fillRect(rect.x, rect.y, rect.w, rect.h); }
    if (!fv.length) return;
    const x0 = Math.min(...fv.map((v) => v.rect.x)), y0 = Math.min(...fv.map((v) => v.rect.y));
    const area = { x: x0, y: y0, w: Math.max(...fv.map((v) => v.rect.x + v.rect.w)) - x0, h: Math.max(...fv.map((v) => v.rect.y + v.rect.h)) - y0 };
    const screenMap = (settings.map && settings.map[mapping.key]) || {};
    const toPixels = (point) => [area.x + point[0] * area.w, area.y + point[1] * area.h];
    overlayContext.lineWidth = Math.max(4, Math.min(area.w, area.h) * 0.012); overlayContext.strokeStyle = '#e0b84a'; overlayContext.setLineDash([]);
    overlayContext.beginPath(); patchOutline(screenMap).forEach((point, i) => (i ? overlayContext.lineTo : overlayContext.moveTo).apply(overlayContext, toPixels(point))); overlayContext.closePath(); overlayContext.stroke();
    if (screenMap.mask && screenMap.mask.length) {
      overlayContext.strokeStyle = '#4fd1ff'; overlayContext.lineWidth = Math.max(3, Math.min(area.w, area.h) * 0.008);
      overlayContext.beginPath(); screenMap.mask.forEach((point, i) => (i ? overlayContext.lineTo : overlayContext.moveTo).apply(overlayContext, toPixels(point))); if (screenMap.mask.length > 2) overlayContext.closePath(); overlayContext.stroke();
    }
    const big = Math.max(16, Math.min(area.h * 0.08, area.w * 0.05));
    overlayContext.fillStyle = 'rgba(0,0,0,0.7)'; overlayContext.fillRect(area.x + area.w / 2 - big * 6, area.y + area.h / 2 - big * 1.1, big * 12, big * 2.2);
    overlayContext.fillStyle = '#fff'; overlayContext.font = `700 ${big}px "Segoe UI", system-ui, sans-serif`; overlayContext.textAlign = 'center'; overlayContext.textBaseline = 'middle';
    overlayContext.fillText('MAPPING ' + String(mapping.label || '').toUpperCase(), area.x + area.w / 2, area.y + area.h / 2 - big * 0.35);
    overlayContext.font = `500 ${big * 0.45}px "Segoe UI", system-ui, sans-serif`; overlayContext.fillStyle = '#e0b84a';
    overlayContext.fillText('Follow the steps on the control panel', area.x + area.w / 2, area.y + area.h / 2 + big * 0.55);
    return;
  }
  for (const v of visible) {
    const rect = v.rect, screenMap = (settings.map && settings.map[v.name]) || {};
    const toPixels = (point) => [rect.x + point[0] * rect.w, rect.y + point[1] * rect.h];
    overlayContext.lineWidth = 2; overlayContext.strokeStyle = '#e0b84a'; overlayContext.setLineDash([]);
    overlayContext.beginPath(); patchOutline(screenMap).forEach((point, i) => (i ? overlayContext.lineTo : overlayContext.moveTo).apply(overlayContext, toPixels(point))); overlayContext.closePath(); overlayContext.stroke();
    // square handles on the corners, round ones on the middle of each edge (drag those to bow the edge)
    if (mapping.tool === 'pins') mapHandles(screenMap).forEach((point, i) => {
      const [x, y] = toPixels(point);
      overlayContext.fillStyle = '#e0b84a'; overlayContext.strokeStyle = '#000';
      overlayContext.beginPath(); if (i < 4) overlayContext.rect(x - 9, y - 9, 18, 18); else overlayContext.arc(x, y, 8, 0, Math.PI * 2);
      overlayContext.fill(); overlayContext.stroke();
    });
    if (screenMap.mask && screenMap.mask.length) {
      overlayContext.strokeStyle = '#4fd1ff'; overlayContext.setLineDash([8, 6]);
      overlayContext.beginPath(); screenMap.mask.forEach((point, i) => (i ? overlayContext.lineTo : overlayContext.moveTo).apply(overlayContext, toPixels(point))); if (screenMap.mask.length > 2) overlayContext.closePath(); overlayContext.stroke(); overlayContext.setLineDash([]);
      if (mapping.tool === 'mask') for (const point of screenMap.mask) { const [x, y] = toPixels(point); overlayContext.beginPath(); overlayContext.arc(x, y, 8, 0, 7); overlayContext.fillStyle = '#4fd1ff'; overlayContext.fill(); overlayContext.strokeStyle = '#000'; overlayContext.stroke(); }
    }
    overlayContext.fillStyle = 'rgba(0,0,0,0.6)'; overlayContext.fillRect(rect.x + rect.w / 2 - 170, rect.y + rect.h / 2 - 34, 340, 68);
    overlayContext.fillStyle = '#fff'; overlayContext.font = '700 20px "Segoe UI", system-ui, sans-serif'; overlayContext.textAlign = 'center'; overlayContext.textBaseline = 'middle';
    overlayContext.fillText(screenLabel(settings, v.name).toUpperCase(), rect.x + rect.w / 2, rect.y + rect.h / 2 - 12);
    overlayContext.font = '500 13px "Segoe UI", system-ui, sans-serif'; overlayContext.fillStyle = '#e0b84a';
    overlayContext.fillText(mapping.tool === 'pins' ? 'Drag the corners to the edges of the picture. Drag the round handles to curve an edge' : 'Click round the edge. Right-click a point to remove it', rect.x + rect.w / 2, rect.y + rect.h / 2 + 14);
  }
}
// the nearest point of any screen within reach, else the screen under the pointer (to add an outline point)
function mapHit(x, y) {
  let hit = null, bd = 16;
  for (const v of visible) {
    const rect = v.rect, screenMap = (settings.map && settings.map[v.name]) || {};
    const list = mapping.tool === 'pins' ? mapHandles(screenMap) : (screenMap.mask || []);
    const inside = x >= rect.x && x <= rect.x + rect.w && y >= rect.y && y <= rect.y + rect.h;   // where corners meet, the screen under the pointer wins
    list.forEach((point, i) => { const distance = Math.hypot(rect.x + point[0] * rect.w - x, rect.y + point[1] * rect.h - y) - (inside ? 4 : 0); if (distance < bd) { bd = distance; hit = { v, i, p: [(x - rect.x) / rect.w, (y - rect.y) / rect.h] }; } });
  }
  if (hit) return hit;
  for (const v of visible) {
    const rect = v.rect;
    if (x >= rect.x && x <= rect.x + rect.w && y >= rect.y && y <= rect.y + rect.h) return { v, i: -1, p: [(x - rect.x) / rect.w, (y - rect.y) / rect.h] };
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
    const hit = mapHit(event.clientX, event.clientY); if (!hit) return;
    const screenMap = mapOf(hit.v.name);
    if (mapping.tool === 'pins') {
      if (hit.i < 0) return;
      mapping.drag = { n: hit.v.name, i: hit.i };
    } else {
      screenMap.mask = screenMap.mask || [];
      if (event.button === 2) { if (hit.i >= 0) { screenMap.mask.splice(hit.i, 1); if (!screenMap.mask.length) delete screenMap.mask; mapSave(hit.v.name); } }
      else if (hit.i >= 0) mapping.drag = { n: hit.v.name, i: hit.i, mask: true };
      else {
        // add the point where it fits best: between the two neighbours it is closest to
        const mask = screenMap.mask;
        let at = mask.length;
        if (mask.length >= 3) {
          let bd = Infinity;
          for (let i = 0; i < mask.length; i++) {
            const a = mask[i], b = mask[(i + 1) % mask.length];
            const distance = Math.hypot(hit.p[0] - a[0], hit.p[1] - a[1]) + Math.hypot(hit.p[0] - b[0], hit.p[1] - b[1]) - Math.hypot(a[0] - b[0], a[1] - b[1]);
            if (distance < bd) { bd = distance; at = i + 1; }
          }
        }
        mask.splice(at, 0, [clamp(hit.p[0], 0, 1), clamp(hit.p[1], 0, 1)]);
        mapping.drag = { n: hit.v.name, i: at, mask: true };
      }
    }
    drawOverlay(); setDirty(true);
  }, cap);
  addEventListener('pointermove', (event) => {
    if (!mapping.on) return;
    event.stopImmediatePropagation();
    const drag = mapping.drag; if (!drag) return;
    const v = visible.find((x) => x.name === drag.n); if (!v) return;
    const rect = v.rect, point = [clamp((event.clientX - rect.x) / rect.w, -0.25, 1.25), clamp((event.clientY - rect.y) / rect.h, -0.25, 1.25)];
    const screenMap = mapOf(drag.n);
    if (drag.mask) screenMap.mask[drag.i] = [clamp(point[0], 0, 1), clamp(point[1], 0, 1)]; else moveMapHandle(screenMap, drag.i, point);
    setSettingsVersion(settingsVersion + 1);
    drawOverlay(); setDirty(true);
  }, cap);
  addEventListener('pointerup', (event) => {
    if (!mapping.on) return;
    event.stopImmediatePropagation();
    if (mapping.drag) { mapSave(mapping.drag.n); mapping.drag = null; }
  }, cap);
  addEventListener('wheel', (event) => { if (mapping.on) event.stopImmediatePropagation(); }, { capture: true, passive: true });
}
