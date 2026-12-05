// Web page layers (desktop app only).
import { clamp } from '../maths.js';
import { canvasDims, rigOf, surfacePx } from '../shared.js';
import { settings } from './state.js';

// The page is drawn at the real number of display pixels it covers, so text stays sharp even across every screen.
// Zoom makes everything on the page bigger (the page is laid out narrower, then stretched to fill its box).
export function webPageSize(layer) {
  const { W: canvasWidth, T: canvasHeight } = canvasDims(settings);
  const rect = layer.rect || [0, 0.4, 1, 0.2];
  const aspect = clamp((rect[2] * canvasWidth) / Math.max(1e-3, rect[3] * canvasHeight), 0.1, 40);
  const rg = rigOf(settings);
  let k = 0;      // display pixels per canvas unit across, from the sharpest screen the page touches
  for (const screenName of rg.names) {
    const geometry = rg.geo[screenName].canvas;
    if (rect[0] > geometry[0] + geometry[2] || rect[0] + rect[2] < geometry[0] || rect[1] > geometry[1] + geometry[3] || rect[1] + rect[3] < geometry[1]) continue;
    k = Math.max(k, surfacePx(settings, screenName)[0] / geometry[2]);
  }
  if (!k) k = 1920 / Math.max(0.05, rect[2]);
  const zoom = clamp((layer.zoom || 100) / 100, 0.25, 5);
  let width = rect[2] * k / zoom, height = width / aspect;
  // keep within what the graphics card and the off-screen browser can take
  const shrink = Math.min(1, 10240 / width, 5120 / height, Math.sqrt(2.0e7 / (width * height)));
  width *= shrink; height *= shrink;
  return [Math.round(clamp(width, 160, 10240)), Math.round(clamp(height, 120, 5120))];
}
