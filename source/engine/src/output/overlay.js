// Drawn over everything: the idle text and the screen labels.
import { drawSurfaceLabels, rigMaster } from '../shared.js';
import { PREVIEW, settings } from './state.js';
import { overlayContext, overlay } from './renderer.js';
import { visible } from './surfaces.js';
import { layerList, testOn } from './layerbasics.js';
import { drawMapping, mapping } from './mapping.js';

export function drawOverlay() {
  const dpr = devicePixelRatio;
  const W = Math.round(innerWidth * dpr), H = Math.round(innerHeight * dpr);
  if (overlay.width !== W || overlay.height !== H) { overlay.width = W; overlay.height = H; }
  overlayContext.setTransform(1, 0, 0, 1, 0, 0); overlayContext.clearRect(0, 0, W, H); overlayContext.setTransform(dpr, 0, 0, dpr, 0, 0);
  const empty = !layerList.some((layer) => layer.visible !== false);
  const wallV = visible.find((v) => v.name === rigMaster(settings));
  if (empty && !testOn && wallV) {
    const wall = wallV.rect;
    overlayContext.textAlign = 'center'; overlayContext.textBaseline = 'middle';
    const big = Math.min(wall.h * 0.16, wall.w * 0.06);
    overlayContext.fillStyle = '#e6ecfa'; overlayContext.font = `700 ${big}px "Segoe UI", system-ui, sans-serif`;
    overlayContext.fillText('Engine³', wall.x + wall.w / 2, wall.y + wall.h * 0.4);
    overlayContext.fillStyle = '#8fa3cc'; overlayContext.font = `500 ${big * 0.36}px "Segoe UI", system-ui, sans-serif`;
    overlayContext.fillText('Ready. Add something to the canvas in the control panel.', wall.x + wall.w / 2, wall.y + wall.h * 0.58);
  }
  if (testOn && !mapping.on) for (const v of visible) drawSurfaceLabels(overlayContext, v.name, v.rect, settings);
  if (PREVIEW) return;
  // outlines: everything outside a screen's outline is black
  for (const v of visible) {
    const m = settings.map && settings.map[v.name], R = v.rect;
    if (!m || !m.mask || m.mask.length < 3 || mapping.on) continue;
    // kept inside this screen: a shape drawn across a whole shared display must not spill onto its neighbour
    overlayContext.save(); overlayContext.beginPath(); overlayContext.rect(R.x, R.y, R.w, R.h); overlayContext.clip();
    overlayContext.beginPath(); overlayContext.rect(R.x, R.y, R.w, R.h);
    m.mask.forEach((p, i) => (i ? overlayContext.lineTo : overlayContext.moveTo).call(overlayContext, R.x + p[0] * R.w, R.y + p[1] * R.h));
    overlayContext.closePath(); overlayContext.fillStyle = '#000'; overlayContext.fill('evenodd'); overlayContext.restore();
  }
  if (mapping.on) drawMapping();
}
