// Mapping: the four corners and the curved edges that fit a screen's picture to the real screen.
import { screenCoordAxes } from './roompoints.js';

// inverse of a four-corner (bilinear) warp: the point p inside the quad a (lower-left), b, c, d -> its (u, v)
export function invBilinear(point, a, b, cornerC, cornerD) {
  const cr = (x, y) => x[0] * y[1] - x[1] * y[0];
  const alongEdge = [b[0] - a[0], b[1] - a[1]], upEdge = [cornerD[0] - a[0], cornerD[1] - a[1]], twist = [a[0] - b[0] + cornerC[0] - cornerD[0], a[1] - b[1] + cornerC[1] - cornerD[1]], height = [point[0] - a[0], point[1] - a[1]];
  const k2 = cr(twist, upEdge), k1 = cr(alongEdge, upEdge) + cr(height, twist), k0 = cr(height, alongEdge);
  const solveU = (v) => { const dx = alongEdge[0] + twist[0] * v, dy = alongEdge[1] + twist[1] * v; return Math.abs(dx) > Math.abs(dy) ? (height[0] - upEdge[0] * v) / dx : (height[1] - upEdge[1] * v) / dy; };
  if (Math.abs(k2) < 1e-9) { const v = -k0 / k1; return [solveU(v), v]; }
  let width = k1 * k1 - 4 * k0 * k2;
  if (width < 0) return [-1, -1];
  width = Math.sqrt(width);
  let v = (-k1 - width) / (2 * k2), u = solveU(v);
  if (u < 0 || u > 1 || v < 0 || v > 1) { v = (-k1 + width) / (2 * k2); u = solveU(v); }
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
function edgeOffset(bows, position, k) {
  const count = bows.length;
  const x = Math.max(0, Math.min(1, position)) * (count + 1), i = Math.min(Math.floor(x), count), fraction = x - i;
  const at = (j) => {
    if (j < 0) return -bows[0][k];
    if (j === 0 || j === count + 1) return 0;
    if (j > count + 1) return -bows[count - 1][k];
    return bows[j - 1][k];
  };
  const p0 = at(i - 1), p1 = at(i), p2 = at(i + 1), p3 = at(i + 2);
  return 0.5 * (2 * p1 + (p2 - p0) * fraction + (2 * p0 - 5 * p1 + 4 * p2 - p3) * fraction * fraction + (3 * p1 - p0 - 3 * p2 + p3) * fraction * fraction * fraction);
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
export function patchInverse(point, pins, bows) {
  let bilinear = invBilinear(point, pins[0], pins[1], pins[2], pins[3]);
  if (!bows) return bilinear;
  if (!bilinear.every(isFinite) || bilinear[0] < -1 || bilinear[0] > 2 || bilinear[1] < -1 || bilinear[1] > 2) bilinear = [0.5, 0.5];
  const step = 1e-3;
  for (let i = 0; i < 6; i++) {
    const at = patchPoint(pins, bows, bilinear[0], bilinear[1]);
    const du = patchPoint(pins, bows, bilinear[0] + step, bilinear[1]), dv = patchPoint(pins, bows, bilinear[0], bilinear[1] + step);
    const a = (du[0] - at[0]) / step, b = (dv[0] - at[0]) / step, dyAcross = (du[1] - at[1]) / step, dyUp = (dv[1] - at[1]) / step;
    const det = a * dyUp - b * dyAcross;
    if (Math.abs(det) < 1e-9) break;
    const ex = point[0] - at[0], ey = point[1] - at[1];
    bilinear = [bilinear[0] + (dyUp * ex - b * ey) / det, bilinear[1] + (a * ey - dyAcross * ex) / det];
  }
  return bilinear;
}
// where the point t along each edge is on the patch: bottom, right, top, left
const EDGE_AT = [(position) => [position, 0], (position) => [1, position], (position) => [position, 1], (position) => [0, position]];
const bowAt = (point) => (point + 1) / (BOW_POINTS + 1);   // how far along its edge each bow point sits
export const BOW_POSITIONS = Array.from({ length: BOW_POINTS }, (_, point) => bowAt(point));
// An edge saved with a different number of bows, as the same curve with today's number.
export function resampleBows(edge) {
  if (edge.length === BOW_POINTS) return edge;
  return BOW_POSITIONS.map((position) => [edgeOffset(edge, position, 0), edgeOffset(edge, position, 1)]);
}
// The points you can drag when mapping a screen: its four corners, then five along each edge.
export function mapHandles(mapping) {
  const pins = (mapping && mapping.pins) || DEFAULT_PINS, bows = (mapping && mapping.bows) || null, out = [...pins];
  for (const edge of EDGE_AT) for (let point = 0; point < BOW_POINTS; point++) out.push(patchPoint(pins, bows, ...edge(bowAt(point))));
  return out;
}
// Moves one of those points to p. A corner moves its pin. A point on an edge changes how far the edge bows there.
export function moveMapHandle(mapping, index, target) {
  if (!mapping.pins) mapping.pins = DEFAULT_PINS.map((x) => x.slice());
  if (index < 4) { mapping.pins[index] = target; return; }
  const edge = Math.floor((index - 4) / BOW_POINTS), point = (index - 4) % BOW_POINTS;
  const straight = patchPoint(mapping.pins, null, ...EDGE_AT[edge](bowAt(point)));
  if (!mapping.bows) mapping.bows = noBows();
  mapping.bows[edge][point] = [target[0] - straight[0], target[1] - straight[1]];
}
// The outline of the patch as a list of points, following any bowed edges.
export function patchOutline(mapping, stepsPerEdge = 48) {
  const pins = (mapping && mapping.pins) || DEFAULT_PINS, bows = (mapping && mapping.bows) || null, out = [];
  const round = [(position) => [position, 0], (position) => [1, position], (position) => [1 - position, 1], (position) => [0, 1 - position]];   // once round the patch
  for (const edge of round) for (let i = 0; i < stepsPerEdge; i++) out.push(patchPoint(pins, bows, ...edge(i / stepsPerEdge)));
  return out;
}
// true when every edge of the screen's mapping is straight
export const bowsAreFlat = (bows) => !bows || bows.every((edge) => edge.every((b) => Math.abs(b[0]) < 1e-4 && Math.abs(b[1]) < 1e-4));

// the corner pins of a screen in its display area (x right, y DOWN as saved), as lower-left, lower-right, upper-right, upper-left with y up
export function pinsOf(settings, screenName) {
  const mapping = settings.map && settings.map[screenName];
  if (!mapping || !(mapping.pins || !bowsAreFlat(mapping.bows))) return null;
  return (mapping.pins || DEFAULT_PINS).map((pin) => [pin[0], 1 - pin[1]]);
}
// how far each edge of a screen's mapping bows, with y up like pinsOf, or null when every edge is straight
export function bowsOf(settings, screenName) {
  const mapping = settings.map && settings.map[screenName];
  if (!mapping || bowsAreFlat(mapping.bows)) return null;
  return mapping.bows.map((edge) => edge.map((b) => [b[0], -b[1]]));
}
// a point in a screen's display area (x right, y up, 0..1) -> the screen's own (s, t), following its pins and turn
export function screenCoordsAt(settings, screenName, x, y, noMap) {
  let point = [x, y];
  const pins = !noMap && pinsOf(settings, screenName);
  if (pins) point = patchInverse(point, pins, bowsOf(settings, screenName));
  const ax = screenCoordAxes(settings, screenName);
  return [ax.A[0] + point[0] * ax.B[0] + point[1] * ax.C[0], ax.A[1] + point[0] * ax.B[1] + point[1] * ax.C[1]];
}
