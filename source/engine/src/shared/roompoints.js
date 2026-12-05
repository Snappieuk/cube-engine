// Points and directions: from a place on a screen to a place in the room and on the canvas, and back.
import { viewerOf, rigOf } from './room.js';

// a point on a screen, from its own coordinates (s across, t up, both 0..1)
export function surfacePos(g, s, t) {
  if (g.shape === 'cyl') {
    const c = g.cyl, a = c.a0 + s * (c.a1 - c.a0);
    return [c.cx + c.R * Math.sin(a), c.y0 + t * c.h, c.cz - c.R * Math.cos(a)];
  }
  return [0, 1, 2].map((k) => g.O[k] + s * g.U[k] + t * g.V[k]);
}
export function surfaceCanvas(g, s, t) { return [g.canvas[0] + s * g.canvas[2], g.canvas[1] + (1 - t) * g.canvas[3]]; }
// Text placed in the room (a text layer with place 'room') is drawn as seen from the viewer, like a camera picture
// covering d.across degrees, aimed by d.yaw and d.pitch. These follow the same sums as the canvas window's shader.
// which way the viewer looks to see a point (u, v) of the flat canvas, or null where no screen is
export function canvasDir(settings, u, v) {
  const rg = rigOf(settings), e = viewerOf(settings);
  for (const n of rg.names) {
    const g = rg.geo[n], c = g.canvas;
    if (u < c[0] || u > c[0] + c[2] || v < c[1] || v > c[1] + c[3]) continue;
    const p = surfacePos(g, (u - c[0]) / c[2], 1 - (v - c[1]) / c[3]);
    const d = [p[0] - e[0], p[1] - e[1], p[2] - e[2]], l = Math.hypot(...d) || 1;
    return d.map((x) => x / l);
  }
  return null;
}
export const lonLatOf = (v) => [Math.atan2(v[0], -v[2]), Math.asin(Math.max(-1, Math.min(1, v[1])))];
// does the room text cover this direction? aspect is its picture's width over height
export function roomTextCovers(d, v, aspect) {
  const yw = (d.yaw || 0) * Math.PI / 180, pt = (d.pitch || 0) * Math.PI / 180;
  const cy = Math.cos(yw), sy = Math.sin(yw), cp = Math.cos(pt), sp = Math.sin(pt);
  const ax = v[0] * cy + v[2] * sy, az = v[2] * cy - v[0] * sy;
  const ey = v[1] * cp + az * sp, ez = -v[1] * sp + az * cp;
  if (ez > -1e-4) return false;
  const tf = Math.tan(Math.max(5, Math.min(170, +d.across || 90)) * Math.PI / 360);
  return Math.abs(ax / -ez) <= tf && Math.abs(ey / -ez) <= tf / (aspect || 4);
}
// the aim that moves the text by the turn from one direction to another, as it follows a drag
export function roomTextMoved(d, from, to) {
  const [la, pa] = lonLatOf(to), [lb, pb] = lonLatOf(from);
  let dl = la - lb; if (dl > Math.PI) dl -= 2 * Math.PI; if (dl < -Math.PI) dl += 2 * Math.PI;
  return { yaw: (((d.yaw || 0) + dl * 180 / Math.PI + 540) % 360) - 180, pitch: Math.max(-85, Math.min(85, (d.pitch || 0) + (pa - pb) * 180 / Math.PI)) };
}
// how a screen's picture is turned on its display: maps the display area (x right, y up, 0..1) to the screen's own
// coordinates. Returned as origin + two axes, so st = A + x * B + y * C.
export function screenCoordAxes(settings, n) {
  const P = [[0, 0], [1, 0], [1, 1], [0, 1]];       // intrinsic corners: lower-left, lower-right, upper-right, upper-left
  let c = [0, 1, 2, 3];
  if (settings.flip && settings.flip[n]) c = [c[1], c[0], c[3], c[2]];
  const k = ((Math.round(((settings.rot && settings.rot[n]) || 0) / 90) % 4) + 4) % 4;
  c = [0, 1, 2, 3].map((i) => c[(i + k) % 4]);
  const A = P[c[0]], B = P[c[1]], D = P[c[3]];
  return { A, B: [B[0] - A[0], B[1] - A[1]], C: [D[0] - A[0], D[1] - A[1]] };
}
