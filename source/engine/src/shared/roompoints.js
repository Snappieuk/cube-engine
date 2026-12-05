// Points and directions: from a place on a screen to a place in the room and on the canvas, and back.
import { viewerOf, rigOf } from './room.js';

// a point on a screen, from its own coordinates (s across, t up, both 0..1)
export function surfacePos(geometry, across, up) {
  if (geometry.shape === 'cyl') {
    const cylinder = geometry.cyl, a = cylinder.a0 + across * (cylinder.a1 - cylinder.a0);
    return [cylinder.cx + cylinder.R * Math.sin(a), cylinder.y0 + up * cylinder.h, cylinder.cz - cylinder.R * Math.cos(a)];
  }
  return [0, 1, 2].map((k) => geometry.O[k] + across * geometry.U[k] + up * geometry.V[k]);
}
export function surfaceCanvas(geometry, across, up) { return [geometry.canvas[0] + across * geometry.canvas[2], geometry.canvas[1] + (1 - up) * geometry.canvas[3]]; }
// Text placed in the room (a text layer with place 'room') is drawn as seen from the viewer, like a camera picture
// covering d.across degrees, aimed by d.yaw and d.pitch. These follow the same sums as the canvas window's shader.
// which way the viewer looks to see a point (u, v) of the flat canvas, or null where no screen is
export function canvasDir(settings, u, v) {
  const rg = rigOf(settings), viewer = viewerOf(settings);
  for (const screenName of rg.names) {
    const geometry = rg.geo[screenName], canvas = geometry.canvas;
    if (u < canvas[0] || u > canvas[0] + canvas[2] || v < canvas[1] || v > canvas[1] + canvas[3]) continue;
    const pos = surfacePos(geometry, (u - canvas[0]) / canvas[2], 1 - (v - canvas[1]) / canvas[3]);
    const offset = [pos[0] - viewer[0], pos[1] - viewer[1], pos[2] - viewer[2]], distance = Math.hypot(...offset) || 1;
    return offset.map((x) => x / distance);
  }
  return null;
}
export const lonLatOf = (v) => [Math.atan2(v[0], -v[2]), Math.asin(Math.max(-1, Math.min(1, v[1])))];
// does the room text cover this direction? aspect is its picture's width over height
export function roomTextCovers(placing, v, aspect) {
  const yw = (placing.yaw || 0) * Math.PI / 180, pt = (placing.pitch || 0) * Math.PI / 180;
  const cy = Math.cos(yw), sy = Math.sin(yw), cp = Math.cos(pt), sp = Math.sin(pt);
  const ax = v[0] * cy + v[2] * sy, az = v[2] * cy - v[0] * sy;
  const ey = v[1] * cp + az * sp, ez = -v[1] * sp + az * cp;
  if (ez > -1e-4) return false;
  const tf = Math.tan(Math.max(5, Math.min(170, +placing.across || 90)) * Math.PI / 360);
  return Math.abs(ax / -ez) <= tf && Math.abs(ey / -ez) <= tf / (aspect || 4);
}
// the aim that moves the text by the turn from one direction to another, as it follows a drag
export function roomTextMoved(placing, from, to) {
  const [la, pa] = lonLatOf(to), [lb, pb] = lonLatOf(from);
  let dl = la - lb; if (dl > Math.PI) dl -= 2 * Math.PI; if (dl < -Math.PI) dl += 2 * Math.PI;
  return { yaw: (((placing.yaw || 0) + dl * 180 / Math.PI + 540) % 360) - 180, pitch: Math.max(-85, Math.min(85, (placing.pitch || 0) + (pa - pb) * 180 / Math.PI)) };
}
// how a screen's picture is turned on its display: maps the display area (x right, y up, 0..1) to the screen's own
// coordinates. Returned as origin + two axes, so st = A + x * B + y * C.
export function screenCoordAxes(settings, screenName) {
  const corners = [[0, 0], [1, 0], [1, 1], [0, 1]];       // intrinsic corners: lower-left, lower-right, upper-right, upper-left
  let order = [0, 1, 2, 3];
  if (settings.flip && settings.flip[screenName]) order = [order[1], order[0], order[3], order[2]];
  const k = ((Math.round(((settings.rot && settings.rot[screenName]) || 0) / 90) % 4) + 4) % 4;
  order = [0, 1, 2, 3].map((i) => order[(i + k) % 4]);
  const cornerA = corners[order[0]], cornerB = corners[order[1]], cornerD = corners[order[3]];
  return { A: cornerA, B: [cornerB[0] - cornerA[0], cornerB[1] - cornerA[1]], C: [cornerD[0] - cornerA[0], cornerD[1] - cornerA[1]] };
}
