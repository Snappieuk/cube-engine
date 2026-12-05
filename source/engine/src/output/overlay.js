// Drawn over everything: the idle text and the screen labels.
import { drawSurfaceLabels, rigMaster } from '../shared.js';
import { PREVIEW, cfg } from './state.js';
import { octx, overlay } from './renderer.js';
import { visible } from './surfaces.js';
import { defs, testOn } from './layerbasics.js';
import { drawMapping, mapping } from './mapping.js';

export function drawOverlay() {
  const dpr = devicePixelRatio;
  const W = Math.round(innerWidth * dpr), H = Math.round(innerHeight * dpr);
  if (overlay.width !== W || overlay.height !== H) { overlay.width = W; overlay.height = H; }
  octx.setTransform(1, 0, 0, 1, 0, 0); octx.clearRect(0, 0, W, H); octx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const empty = !defs.some((d) => d.visible !== false);
  const wallV = visible.find((v) => v.name === rigMaster(cfg));
  if (empty && !testOn && wallV) {
    const wall = wallV.rect;
    octx.textAlign = 'center'; octx.textBaseline = 'middle';
    const big = Math.min(wall.h * 0.16, wall.w * 0.06);
    octx.fillStyle = '#e6ecfa'; octx.font = `700 ${big}px "Segoe UI", system-ui, sans-serif`;
    octx.fillText('Engine³', wall.x + wall.w / 2, wall.y + wall.h * 0.4);
    octx.fillStyle = '#8fa3cc'; octx.font = `500 ${big * 0.36}px "Segoe UI", system-ui, sans-serif`;
    octx.fillText('Ready. Add something to the canvas in the control panel.', wall.x + wall.w / 2, wall.y + wall.h * 0.58);
  }
  if (testOn && !mapping.on) for (const v of visible) drawSurfaceLabels(octx, v.name, v.rect, cfg);
  if (PREVIEW) return;
  // outlines: everything outside a screen's outline is black
  for (const v of visible) {
    const m = cfg.map && cfg.map[v.name], R = v.rect;
    if (!m || !m.mask || m.mask.length < 3 || mapping.on) continue;
    // kept inside this screen: a shape drawn across a whole shared display must not spill onto its neighbour
    octx.save(); octx.beginPath(); octx.rect(R.x, R.y, R.w, R.h); octx.clip();
    octx.beginPath(); octx.rect(R.x, R.y, R.w, R.h);
    m.mask.forEach((p, i) => (i ? octx.lineTo : octx.moveTo).call(octx, R.x + p[0] * R.w, R.y + p[1] * R.h));
    octx.closePath(); octx.fillStyle = '#000'; octx.fill('evenodd'); octx.restore();
  }
  if (mapping.on) drawMapping();
}
