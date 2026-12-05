// Web page layers (desktop app only).
import { clamp } from '../maths.js';
import { canvasDims, rigOf, surfacePx } from '../shared.js';
import { settings } from './state.js';

// The page is drawn at the real number of display pixels it covers, so text stays sharp even across every screen.
// Zoom makes everything on the page bigger (the page is laid out narrower, then stretched to fill its box).
export function webPageSize(d) {
  const { W, T } = canvasDims(settings);
  const rect = d.rect || [0, 0.4, 1, 0.2];
  const aspect = clamp((rect[2] * W) / Math.max(1e-3, rect[3] * T), 0.1, 40);
  const rg = rigOf(settings);
  let k = 0;      // display pixels per canvas unit across, from the sharpest screen the page touches
  for (const n of rg.names) {
    const c = rg.geo[n].canvas;
    if (rect[0] > c[0] + c[2] || rect[0] + rect[2] < c[0] || rect[1] > c[1] + c[3] || rect[1] + rect[3] < c[1]) continue;
    k = Math.max(k, surfacePx(settings, n)[0] / c[2]);
  }
  if (!k) k = 1920 / Math.max(0.05, rect[2]);
  const zoom = clamp((d.zoom || 100) / 100, 0.25, 5);
  let w = rect[2] * k / zoom, h = w / aspect;
  // keep within what the graphics card and the off-screen browser can take
  const f = Math.min(1, 10240 / w, 5120 / h, Math.sqrt(2.0e7 / (w * h)));
  w *= f; h *= f;
  return [Math.round(clamp(w, 160, 10240)), Math.round(clamp(h, 120, 5120))];
}
