// Mapping: the four corners and the curved edges that fit a screen's picture to the real screen.
import { screenCoordAxes } from './roompoints.js';

// inverse of a four-corner (bilinear) warp: the point p inside the quad a (lower-left), b, c, d -> its (u, v)
export function invBilinear(p, a, b, c, d) {
  const cr = (x, y) => x[0] * y[1] - x[1] * y[0];
  const e = [b[0] - a[0], b[1] - a[1]], f = [d[0] - a[0], d[1] - a[1]], g = [a[0] - b[0] + c[0] - d[0], a[1] - b[1] + c[1] - d[1]], h = [p[0] - a[0], p[1] - a[1]];
  const k2 = cr(g, f), k1 = cr(e, f) + cr(h, g), k0 = cr(h, e);
  const solveU = (v) => { const dx = e[0] + g[0] * v, dy = e[1] + g[1] * v; return Math.abs(dx) > Math.abs(dy) ? (h[0] - f[0] * v) / dx : (h[1] - f[1] * v) / dy; };
  if (Math.abs(k2) < 1e-9) { const v = -k0 / k1; return [solveU(v), v]; }
  let w = k1 * k1 - 4 * k0 * k2;
  if (w < 0) return [-1, -1];
  w = Math.sqrt(w);
  let v = (-k1 - w) / (2 * k2), u = solveU(v);
  if (u < 0 || u > 1 || v < 0 || v > 1) { v = (-k1 + w) / (2 * k2); u = solveU(v); }
  return [u, v];
}
// ---- mapping: the patch a screen's picture is fitted to ----
// A screen's picture is fitted to four corner pins. Each edge between two pins can also curve, for a screen with a
// curved edge such as a floor that meets a curved wall. An edge has five points spaced evenly along it,
// and each one's bow is how far it is pulled away from the straight line between the
// corners. Pins run lower-left, lower-right, upper-right, upper-left and edges run bottom, right, top, left.
// Everything is saved in the screen's display area with y DOWN.
export const DEFAULT_PINS = [[0, 1], [1, 1], [1, 0], [0, 0]];
export const BOW_POINTS = 5;
const noBows = () => Array.from({ length: 4 }, () => Array.from({ length: BOW_POINTS }, () => [0, 0]));
// How far an edge is pulled off straight at t along it (0 to 1): a smooth curve through its bows, which is zero
// at both corners. (A Catmull-Rom spline over evenly spaced points: corner, each bow, corner.)
function edgeOffset(bows, t, k) {
  const count = bows.length;
  const x = Math.max(0, Math.min(1, t)) * (count + 1), i = Math.min(Math.floor(x), count), f = x - i;
  const at = (j) => (j < 0 ? -bows[0][k] : j === 0 || j === count + 1 ? 0 : j > count + 1 ? -bows[count - 1][k] : bows[j - 1][k]);
  const p0 = at(i - 1), p1 = at(i), p2 = at(i + 1), p3 = at(i + 2);
  return 0.5 * (2 * p1 + (p2 - p0) * f + (2 * p0 - 5 * p1 + 4 * p2 - p3) * f * f + (3 * p1 - p0 - 3 * p2 + p3) * f * f * f);
}
// The point of the patch at (u, v): u runs across from the left edge, v runs from the bottom edge to the top.
// It works the same whichever way up the pins and bows are given, as long as both agree.
export function patchPoint(pins, bows, u, v) {
  return [0, 1].map((k) => {
    const straight = (1 - u) * (1 - v) * pins[0][k] + u * (1 - v) * pins[1][k] + u * v * pins[2][k] + (1 - u) * v * pins[3][k];
    if (!bows) return straight;
    return straight + (1 - v) * edgeOffset(bows[0], u, k) + v * edgeOffset(bows[2], u, k) + (1 - u) * edgeOffset(bows[3], v, k) + u * edgeOffset(bows[1], v, k);
  });
}
// The other way: which (u, v) of the patch lands on point p. With straight edges there is a formula. With bowed
// edges it starts from that answer and corrects it a few times (Newton's method), which settles within a pixel.
export function patchInverse(p, pins, bows) {
  let q = invBilinear(p, pins[0], pins[1], pins[2], pins[3]);
  if (!bows) return q;
  if (!q.every(isFinite) || q[0] < -1 || q[0] > 2 || q[1] < -1 || q[1] > 2) q = [0.5, 0.5];
  const step = 1e-3;
  for (let i = 0; i < 6; i++) {
    const at = patchPoint(pins, bows, q[0], q[1]);
    const du = patchPoint(pins, bows, q[0] + step, q[1]), dv = patchPoint(pins, bows, q[0], q[1] + step);
    const a = (du[0] - at[0]) / step, b = (dv[0] - at[0]) / step, c = (du[1] - at[1]) / step, d = (dv[1] - at[1]) / step;
    const det = a * d - b * c;
    if (Math.abs(det) < 1e-9) break;
    const ex = p[0] - at[0], ey = p[1] - at[1];
    q = [q[0] + (d * ex - b * ey) / det, q[1] + (a * ey - c * ex) / det];
  }
  return q;
}
// where the point t along each edge is on the patch: bottom, right, top, left
const EDGE_AT = [(t) => [t, 0], (t) => [1, t], (t) => [t, 1], (t) => [0, t]];
const bowAt = (point) => (point + 1) / (BOW_POINTS + 1);   // how far along its edge each bow point sits
export const BOW_POSITIONS = Array.from({ length: BOW_POINTS }, (_, point) => bowAt(point));
// An edge saved with a different number of bows, as the same curve with today's number.
export function resampleBows(edge) {
  if (edge.length === BOW_POINTS) return edge;
  return BOW_POSITIONS.map((t) => [edgeOffset(edge, t, 0), edgeOffset(edge, t, 1)]);
}
// The points you can drag when mapping a screen: its four corners, then five along each edge.
export function mapHandles(mapping) {
  const pins = (mapping && mapping.pins) || DEFAULT_PINS, bows = (mapping && mapping.bows) || null, out = [...pins];
  for (const edge of EDGE_AT) for (let point = 0; point < BOW_POINTS; point++) out.push(patchPoint(pins, bows, ...edge(bowAt(point))));
  return out;
}
// Moves one of those points to p. A corner moves its pin. A point on an edge changes how far the edge bows there.
export function moveMapHandle(mapping, index, p) {
  if (!mapping.pins) mapping.pins = DEFAULT_PINS.map((x) => x.slice());
  if (index < 4) { mapping.pins[index] = p; return; }
  const edge = Math.floor((index - 4) / BOW_POINTS), point = (index - 4) % BOW_POINTS;
  const straight = patchPoint(mapping.pins, null, ...EDGE_AT[edge](bowAt(point)));
  if (!mapping.bows) mapping.bows = noBows();
  mapping.bows[edge][point] = [p[0] - straight[0], p[1] - straight[1]];
}
// The outline of the patch as a list of points, following any bowed edges.
export function patchOutline(mapping, stepsPerEdge = 48) {
  const pins = (mapping && mapping.pins) || DEFAULT_PINS, bows = (mapping && mapping.bows) || null, out = [];
  const round = [(t) => [t, 0], (t) => [1, t], (t) => [1 - t, 1], (t) => [0, 1 - t]];   // once round the patch
  for (const edge of round) for (let i = 0; i < stepsPerEdge; i++) out.push(patchPoint(pins, bows, ...edge(i / stepsPerEdge)));
  return out;
}
// true when every edge of the screen's mapping is straight
export const bowsAreFlat = (bows) => !bows || bows.every((edge) => edge.every((b) => Math.abs(b[0]) < 1e-4 && Math.abs(b[1]) < 1e-4));

// the corner pins of a screen in its display area (x right, y DOWN as saved), as lower-left, lower-right, upper-right, upper-left with y up
export function pinsOf(settings, screenName) {
  const mapping = settings.map && settings.map[screenName];
  if (!mapping || !(mapping.pins || !bowsAreFlat(mapping.bows))) return null;
  return (mapping.pins || DEFAULT_PINS).map((p) => [p[0], 1 - p[1]]);
}
// how far each edge of a screen's mapping bows, with y up like pinsOf, or null when every edge is straight
export function bowsOf(settings, screenName) {
  const mapping = settings.map && settings.map[screenName];
  if (!mapping || bowsAreFlat(mapping.bows)) return null;
  return mapping.bows.map((edge) => edge.map((b) => [b[0], -b[1]]));
}
// a point in a screen's display area (x right, y up, 0..1) -> the screen's own (s, t), following its pins and turn
export function screenCoordsAt(settings, n, x, y, noMap) {
  let q = [x, y];
  const pins = !noMap && pinsOf(settings, n);
  if (pins) q = patchInverse(q, pins, bowsOf(settings, n));
  const ax = screenCoordAxes(settings, n);
  return [ax.A[0] + q[0] * ax.B[0] + q[1] * ax.C[0], ax.A[1] + q[0] * ax.B[1] + q[1] * ax.C[1]];
}
