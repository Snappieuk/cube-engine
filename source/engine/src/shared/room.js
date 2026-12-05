// The room: its screens, their shapes and where they stand.
import { D2R } from '../maths.js';
import { DEFAULTS, SURFS } from './settings.js';
import { surfacePx } from './canvaslayout.js';

export function viewerOf(settings) {
  if (settings.eye) return [settings.eye.x, settings.eye.y, settings.eye.z];
  return rigOf(settings).eye.slice();
}
// the screens of the rig, in a fixed order
export function rigNames(settings) {
  const r = settings.rig || DEFAULTS.rig;
  if (r.kind === 'custom') return r.surfs.map((x) => x.n);
  if (r.kind === 'row') return Array.from({ length: r.count }, (_, i) => 's' + (i + 1));
  if (r.kind === 'curved') {
    const n = r.walls || 2;
    return [...(r.ceiling !== false ? ['ceiling'] : []), ...Array.from({ length: n }, (_, i) => 'w' + (i + 1)), ...(r.floor !== false ? ['floor'] : [])];
  }
  return SURFS;
}
// the screen that leads: the wall, or the middle screen of a row
export function rigMaster(settings) {
  const r = settings.rig || DEFAULTS.rig;
  if (r.kind === 'custom') return rigOf(settings).master;
  if (r.kind === 'row') return 's' + (Math.floor((r.count - 1) / 2) + 1);
  if (r.kind === 'curved') return 'w' + (Math.floor(((r.walls || 2) - 1) / 2) + 1);
  return 'wall';
}
export function screenLabel(settings, n) {
  const r = settings.rig || DEFAULTS.rig;
  if (r.kind === 'custom') { const x = r.surfs.find((screen) => screen.n === n); return x ? x.label : n; }
  if (r.kind === 'curved' && /^w\d$/.test(n)) {
    const i = +n.slice(1) - 1, k = r.walls || 2;
    if (k === 1) return 'Wall';
    if (k === 2) return ['Wall L', 'Wall R'][i];
    if (k === 3) return ['Wall L', 'Wall C', 'Wall R'][i];
    return 'Wall ' + (i + 1);
  }
  if (r.kind !== 'row') return n.charAt(0).toUpperCase() + n.slice(1);
  const i = +n.slice(1) - 1;
  if (r.count === 2) return ['Left', 'Right'][i];
  if (r.count === 3) return ['Left', 'Centre', 'Right'][i];
  return 'Screen ' + (i + 1);
}
const _rigCache = { key: '', rig: null };
// geometry of every screen: O lower-left corner, U along its width, V up its height (all in scene units),
// and where it sits on the canvas: [u, v, w, h] with v measured from the top
export function rigOf(settings) {
  const key = JSON.stringify([settings.rig, settings.room, settings.screens, settings.sub, settings.rot]);
  if (_rigCache.key === key) return _rigCache.rig;
  const r = settings.rig || DEFAULTS.rig;
  let out;
  if (r.kind === 'custom') out = customRig(settings, r);
  else if (r.kind === 'curved') out = curvedRig(settings, r);
  else if (r.kind === 'row') out = rowRig(settings, r);
  else out = threeSurfaceRig(settings);
  for (const screenName of out.names) if (!out.geo[screenName].shape) out.geo[screenName].shape = 'plane';
  _rigCache.key = key; _rigCache.rig = out;
  return out;
}
// A room with a ceiling, one wall and a floor, each with its own display.
function threeSurfaceRig(settings) {
  const geo = {};
  const { W, H, D } = settings.room;
  const T = 2 * D + H;
  geo.ceiling = { O: [-W / 2, H, 0], U: [W, 0, 0], V: [0, 0, D], canvas: [0, 0, 1, D / T] };
  geo.wall = { O: [-W / 2, 0, 0], U: [W, 0, 0], V: [0, H, 0], canvas: [0, D / T, 1, H / T] };
  geo.floor = { O: [-W / 2, 0, D], U: [W, 0, 0], V: [0, 0, -D], canvas: [0, (D + H) / T, 1, D / T] };
  return { kind: 'halfcube', names: SURFS, master: 'wall', geo, W, T, eye: [0, Math.min(1.6, H * 0.85), 0.6 * D], top: H };
}
// Screens side by side: monitors or a video wall.
function rowRig(settings, r) {
  const geo = {};
  const names = rigNames(settings);
  // screens in a row are usually the same height (a 27" 16:9 and a 49" 32:9 are both about 34 cm tall), whatever their
  // resolution. So each is one unit tall and as wide as its shape, times its size setting.
  // The whole row is then scaled to 8 units across, like the half-cube's wall.
  const px = names.map((screenName) => {
    const pixels = surfacePx(settings, screenName), k = +(r.scale && r.scale[screenName]) || 1;
    const rot = ((settings.rot && settings.rot[screenName]) || 0) % 180 === 90;
    const aspect = rot ? pixels[1] / pixels[0] : pixels[0] / pixels[1];
    return [aspect * k, k];
  });
  const K = 8 / px.reduce((a, p) => a + p[0], 0);
  const size = px.map((p) => [p[0] * K, p[1] * K]);
  const m = names.indexOf(rigMaster(settings));
  const eyeY = 1.6, maxH = Math.max(...size.map((z) => z[1]));
  const yOf = (h) => (r.align === 'bottom' ? eyeY - maxH / 2 : r.align === 'top' ? eyeY + maxH / 2 - h : eyeY - h / 2);
  const a = r.angle * Math.PI / 180;
  const [mw, mh] = size[m];
  geo[names[m]] = { O: [-mw / 2, yOf(mh), 0], U: [mw, 0, 0], V: [0, mh, 0] };
  // screens to the right hinge on the right edge and turn in towards the viewer, the same to the left
  let ex = mw / 2, ez = 0;
  for (let i = m + 1; i < names.length; i++) {
    const ang = a * (i - m), [width, height] = size[i];
    const U = [Math.cos(ang) * width, 0, Math.sin(ang) * width];
    geo[names[i]] = { O: [ex, yOf(height), ez], U, V: [0, height, 0] };
    ex += U[0]; ez += U[2];
  }
  ex = -mw / 2; ez = 0;
  for (let i = m - 1; i >= 0; i--) {
    const ang = a * (m - i), [width, height] = size[i];
    const dx = Math.cos(ang) * width, dz = Math.sin(ang) * width;
    geo[names[i]] = { O: [ex - dx, yOf(height), ez + dz], U: [dx, 0, -dz], V: [0, height, 0] };
    ex -= dx; ez += dz;
  }
  // the canvas: the screens unfolded side by side, keeping their heights
  const W = 8;
  const topY = Math.max(...names.map((screenName) => geo[screenName].O[1] + geo[screenName].V[1]));
  const botY = Math.min(...names.map((screenName) => geo[screenName].O[1]));
  const T = topY - botY;
  let u = 0;
  names.forEach((screenName, i) => {
    const geometry = geo[screenName], [width, height] = size[i];
    geometry.canvas = [u / W, (topY - (geometry.O[1] + height)) / T, width / W, height / T];
    u += width;
  });
  const fz = Math.max(0, ...names.map((screenName) => Math.max(geo[screenName].O[2], geo[screenName].O[2] + geo[screenName].U[2])));
  return { kind: 'row', names, master: names[m], geo, W, T, eye: [0, eyeY, fz + 2.7 * r.dist], top: topY };
}
// the pixel shape of a screen's area (its part of a display, turned if the screen is rotated)
function areaPx(settings, screenName) {
  const pixels = surfacePx(settings, screenName), s = (settings.sub && settings.sub[screenName]) || [0, 0, 1, 1];
  const width = pixels[0] * s[2], height = pixels[1] * s[3];
  return ((settings.rot && settings.rot[screenName]) || 0) % 180 === 90 ? [height, width] : [width, height];
}
// A room whose wall is split into parts and may be curved into an arc, with a floor and ceiling.
// The wall parts are the same height, each as wide as its shape. The wall is unrolled 8 units long.
// Curved: the wall is part of a circle around the viewer. The floor and ceiling are flat, and their corners that
// fall behind the curved wall are blacked out.
function curvedRig(settings, r) {
  const names = rigNames(settings), walls = names.filter((n) => /^w\d$/.test(n));
  const wpx = walls.map((screenName) => { const p = areaPx(settings, screenName), k = +(r.scale && r.scale[screenName]) || 1; return [p[0] / p[1] * k, k]; });
  const Lw = 8, K = Lw / wpx.reduce((a, p) => a + p[0], 0);
  const H = Math.max(...wpx.map((p) => p[1])) * K;
  const A = Math.max(0, r.arc) * Math.PI / 180;
  const geo = {};
  let x = 0, minX = Infinity, maxX = -Infinity;
  const curved = A > 0.02;
  const R = curved ? Lw / A : 0;
  walls.forEach((screenName, i) => {
    const width = wpx[i][0] * K, height = wpx[i][1] * K;
    if (curved) {
      const a0 = (x / Lw - 0.5) * A, a1 = ((x + width) / Lw - 0.5) * A;
      geo[screenName] = { shape: 'cyl', cyl: { cx: 0, cz: R, R, a0, a1, y0: (H - height) / 2, h: height } };
      for (const a of [a0, a1, (a0 + a1) / 2]) { minX = Math.min(minX, R * Math.sin(a)); maxX = Math.max(maxX, R * Math.sin(a)); }
    } else {
      geo[screenName] = { shape: 'plane', O: [-Lw / 2 + x, (H - height) / 2, 0], U: [width, 0, 0], V: [0, height, 0] };
      minX = Math.min(minX, -Lw / 2 + x); maxX = Math.max(maxX, -Lw / 2 + x + width);
    }
    geo[screenName].len = width; geo[screenName].hgt = height;
    x += width;
  });
  if (curved && A >= Math.PI) { minX = -R; maxX = R; }
  const Wf = maxX - minX;
  // the floor and ceiling cover the space in front of the wall: as wide as the wall spreads, as deep as their shape
  const cut = curved ? { cx: 0, cz: R, R } : null;
  const flat = (screenName, y, down) => {
    const p = areaPx(settings, screenName), k = +(r.scale && r.scale[screenName]) || 1;
    const D = Wf * p[1] / p[0] * k;
    const z0 = curved ? Math.min(0, R - R * Math.cos(Math.min(A, Math.PI) / 2)) : 0;
    geo[screenName] = down
      ? { shape: 'plane', O: [minX, y, z0 + D], U: [Wf, 0, 0], V: [0, 0, -D], cut, len: Wf, hgt: D }
      : { shape: 'plane', O: [minX, y, z0], U: [Wf, 0, 0], V: [0, 0, D], cut, len: Wf, hgt: D };
  };
  if (names.includes('floor')) flat('floor', 0, true);
  if (names.includes('ceiling')) flat('ceiling', H, false);
  // the canvas: ceiling on top, the unrolled wall in the middle, floor at the bottom (like the half-cube)
  const Dc = names.includes('ceiling') ? geo.ceiling.hgt : 0, Df = names.includes('floor') ? geo.floor.hgt : 0;
  const W = Math.max(Lw, Wf), T = Dc + H + Df;
  if (Dc) geo.ceiling.canvas = [(W - Wf) / 2 / W, 0, Wf / W, Dc / T];
  let u = (W - Lw) / 2;
  walls.forEach((screenName) => { const geometry = geo[screenName]; geometry.canvas = [u / W, (Dc + (H - geometry.hgt) / 2) / T, geometry.len / W, geometry.hgt / T]; u += geometry.len; });
  if (Df) geo.floor.canvas = [(W - Wf) / 2 / W, (Dc + H) / T, Wf / W, Df / T];
  const eyeZ = curved ? Math.min(R, 2.7 * (r.dist || 1)) : 2.7 * (r.dist || 1);
  return { kind: 'curved', names, master: rigMaster(settings), geo, W, T, eye: [0, Math.min(1.6, H * 0.6), eyeZ], top: H, walls, wallH: H };
}
// the screen's axes: u along its width, v up its height, nrm out of its face (R = Ry(yaw) Rx(pitch) Rz(roll))
export function screenAxes(x) {
  const cy = Math.cos(x.yaw * D2R), sy = Math.sin(x.yaw * D2R), cp = Math.cos(x.pitch * D2R), sp = Math.sin(x.pitch * D2R);
  const cr = Math.cos(x.roll * D2R), sr = Math.sin(x.roll * D2R);
  const Ry = (v) => [cy * v[0] + sy * v[2], v[1], -sy * v[0] + cy * v[2]];
  const Rx = (v) => [v[0], cp * v[1] - sp * v[2], sp * v[1] + cp * v[2]];
  const Rz = (v) => [cr * v[0] - sr * v[1], sr * v[0] + cr * v[1], v[2]];
  const R = (v) => Ry(Rx(Rz(v)));
  return { u: R([1, 0, 0]), v: R([0, 1, 0]), nrm: R([0, 0, 1]) };
}
// the geometry of one custom screen
export function screenGeometry(x) {
  if (x.shape === 'curved') {
    const A = x.bend * D2R, R = x.w / A, nx = Math.sin(x.yaw * D2R), nz = Math.cos(x.yaw * D2R);
    const cx = x.x + nx * R, cz = x.z + nz * R, am = Math.atan2(x.x - cx, cz - x.z);
    return { shape: 'cyl', cyl: { cx, cz, R, a0: am - A / 2, a1: am + A / 2, y0: x.y - x.h / 2, h: x.h }, len: x.w, hgt: x.h };
  }
  const { u, v } = screenAxes(x);
  const U = u.map((c) => c * x.w), V = v.map((c) => c * x.h);
  return { shape: 'plane', O: [0, 1, 2].map((k) => [x.x, x.y, x.z][k] - U[k] / 2 - V[k] / 2), U, V, len: x.w, hgt: x.h };
}
// The half-cube: an open-fronted box. One output wraps round three sides (left, back, right), the ceiling and floor
// each have their own. The box's shape comes from the resolutions: the ceiling is W x D, the wall strip is D + W + D long.
export function halfCubeTemplate(wallPx, ceilPx, oneWall, outs = 1) {
  if (oneWall) {
    // the back wall alone on the wall output, with the ceiling and floor reaching out from it
    const W = 8, H = W * wallPx[1] / wallPx[0], D = W * ceilPx[1] / ceilPx[0], r = (v) => Math.round(v * 1000) / 1000;
    return { master: 'wall', eye: { x: 0, y: r(Math.min(1.6, H * 0.85)), z: r(D * 0.6) }, surfs: [
      { n: 'ceiling', label: 'Ceiling', shape: 'flat', x: 0, y: r(H), z: r(D / 2), yaw: 0, pitch: 90, roll: 0, w: W, h: r(D), bend: 90, trim: '' },
      { n: 'wall', label: 'Wall', shape: 'flat', x: 0, y: r(H / 2), z: 0, yaw: 0, pitch: 0, roll: 0, w: W, h: r(H), bend: 90, trim: '' },
      { n: 'floor', label: 'Floor', shape: 'flat', x: 0, y: 0, z: r(D / 2), yaw: 0, pitch: -90, roll: 0, w: W, h: r(D), bend: 90, trim: '' }] };
  }
  // The wall strip (left, back, right, unrolled) is split evenly across 'outs' displays of the wall's shape.
  // A display can cover parts of two sides: each part is its own screen, and the parts share that display.
  const N = Math.max(1, Math.min(6, Math.round(outs) || 1));
  const L = 8, H = L * wallPx[1] / (wallPx[0] * N), A = ceilPx[0] / ceilPx[1];
  const D = L / (2 + A), W = A * D, r = (v) => Math.round(v * 1000) / 1000;
  const sides = [
    { k: 'wl', label: 'left', s0: 0, s1: D, P0: [-W / 2, 0, D], u: [0, 0, -1], yaw: 90 },
    { k: 'wall', label: 'back', s0: D, s1: D + W, P0: [-W / 2, 0, 0], u: [1, 0, 0], yaw: 0 },
    { k: 'wr', label: 'right', s0: D + W, s1: L, P0: [W / 2, 0, 0], u: [0, 0, 1], yaw: -90 },
  ];
  const walls = [];
  for (let o = 0; o < N; o++) {
    const a = o * L / N, b = (o + 1) * L / N;
    for (const sd of sides) {
      const p0 = Math.max(a, sd.s0), p1 = Math.min(b, sd.s1);
      if (p1 - p0 < 1e-6) continue;
      const mid = (p0 + p1) / 2 - sd.s0;
      const n = N === 1 ? sd.k : sd.k + (o + 1);
      walls.push({ n, label: `Wall (${sd.label}${N > 1 ? `, output ${o + 1}` : ''})`, shape: 'flat',
        x: r(sd.P0[0] + sd.u[0] * mid), y: r(H / 2), z: r(sd.P0[2] + sd.u[2] * mid), yaw: sd.yaw, pitch: 0, roll: 0, w: r(p1 - p0), h: r(H), bend: 90, trim: '',
        group: N === 1 ? 'wall' : 'wo' + (o + 1), side: sd.k, mid: (p0 + p1) / 2 });
    }
  }
  // the main screen: the part with the middle of the back wall
  const ctr = D + W / 2, main = walls.find((x) => x.side === 'wall' && Math.abs(x.mid - ctr) <= x.w / 2 + 1e-3) || walls[0];
  for (const x of walls) { delete x.side; delete x.mid; }
  const surfs = [
    { n: 'ceiling', label: 'Ceiling', shape: 'flat', x: 0, y: r(H), z: r(D / 2), yaw: 0, pitch: 90, roll: 0, w: r(W), h: r(D), bend: 90, trim: '' },
    ...walls,
    { n: 'floor', label: 'Floor', shape: 'flat', x: 0, y: 0, z: r(D / 2), yaw: 0, pitch: -90, roll: 0, w: r(W), h: r(D), bend: 90, trim: '' },
  ];
  return { surfs, master: main.n, eye: { x: 0, y: r(Math.min(1.6, H * 0.6)), z: r(D * 0.55) } };
}
// screens that share a display split it left to right in proportion to their widths
export function groupSubs(settings) {
  const out = {};
  if (!settings.rig || settings.rig.kind !== 'custom') return out;
  const groups = {};
  for (const x of settings.rig.surfs) if (x.group) (groups[x.group] = groups[x.group] || []).push(x);
  for (const L of Object.values(groups)) {
    if (L.length < 2) continue;
    const tot = L.reduce((a, x) => a + x.w, 0);
    let u = 0;
    for (const x of L) { out[x.n] = [+(u / tot).toFixed(6), 0, +(x.w / tot).toFixed(6), 1]; u += x.w; }
  }
  return out;
}
// a preset screen's geometry -> a custom screen
function geoToSurf(n, label, geometry) {
  if (geometry.shape === 'cyl') {
    const cylinder = geometry.cyl, A = cylinder.a1 - cylinder.a0, am = (cylinder.a0 + cylinder.a1) / 2;
    return { n, label, shape: 'curved', x: cylinder.cx + cylinder.R * Math.sin(am), y: cylinder.y0 + cylinder.h / 2, z: cylinder.cz - cylinder.R * Math.cos(am), yaw: -am / D2R, pitch: 0, roll: 0, w: cylinder.R * A, h: cylinder.h, bend: A / D2R, trim: '' };
  }
  const L = (a) => Math.hypot(a[0], a[1], a[2]);
  const width = L(geometry.U), height = L(geometry.V), u = geometry.U.map((c) => c / width), v = geometry.V.map((c) => c / height);
  const nrm = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
  // Euler YXZ from the matrix whose columns are u, v, nrm
  const m23 = nrm[1], pitch = Math.asin(Math.max(-1, Math.min(1, -m23)));
  let yaw, roll;
  if (Math.abs(m23) < 0.99999) { yaw = Math.atan2(nrm[0], nrm[2]); roll = Math.atan2(u[1], v[1]); } else { yaw = Math.atan2(-u[2], u[0]); roll = 0; }
  const C = [0, 1, 2].map((k) => geometry.O[k] + geometry.U[k] / 2 + geometry.V[k] / 2);
  const r3 = (a) => Math.round(a * 1000) / 1000;
  return { n, label, shape: 'flat', x: r3(C[0]), y: r3(C[1]), z: r3(C[2]), yaw: r3(yaw / D2R), pitch: r3(pitch / D2R), roll: r3(roll / D2R), w: r3(width), h: r3(height), bend: 90, trim: '' };
}
// any rig -> the list of custom screens that draws the same thing
export function rigToScreens(settings) {
  const rg = rigOf(settings);
  if (rg.kind === 'custom') return settings.rig.surfs.map((x) => ({ ...x }));
  const out = rg.names.map((screenName) => geoToSurf(screenName, screenLabel(settings, screenName), rg.geo[screenName]));
  // floors and ceilings cut by a curved wall are trimmed to it
  const cw = out.find((x) => x.shape === 'curved');
  if (cw) for (const x of out) if (rg.geo[x.n].cut) x.trim = cw.n;
  return out;
}
// the kind of place a screen takes on the canvas: 'top' faces down (a ceiling), 'bottom' faces up (a floor), else 'side'
export function screenBand(x) {
  if (x.shape === 'curved') return 'side';
  const n = screenAxes(x).nrm[1];
  return n < -0.7 ? 'top' : n > 0.7 ? 'bottom' : 'side';
}
function customRig(settings, r) {
  const surfs = r.surfs, geo = {};
  for (const x of surfs) geo[x.n] = screenGeometry(x);
  for (const x of surfs) {
    const t = x.trim && surfs.find((screen) => screen.n === x.trim && screen.shape === 'curved');
    if (t && t !== x) { const cylinder = geo[t.n].cyl; geo[x.n].cut = { cx: cylinder.cx, cz: cylinder.cz, R: cylinder.R }; }
  }
  const side = surfs.filter((x) => screenBand(x) === 'side'), top = surfs.filter((x) => screenBand(x) === 'top'), bot = surfs.filter((x) => screenBand(x) === 'bottom');
  // the viewer: in front of the upright screens, at their middle height
  const ups = side.length ? side : surfs;
  const avg = (f) => ups.reduce((a, x) => a + f(x), 0) / ups.length;
  const cN = ups.map((x) => (x.shape === 'curved' ? [Math.sin(x.yaw * D2R), 0, Math.cos(x.yaw * D2R)] : screenAxes(x).nrm));
  const nx = cN.reduce((a, n) => a + n[0], 0) / ups.length, nz = cN.reduce((a, n) => a + n[2], 0) / ups.length;
  const curvedOne = ups.find((x) => x.shape === 'curved');
  let eye = [avg((x) => x.x) + nx * 2.7, side.length ? avg((x) => x.y) : 1.6, avg((x) => x.z) + nz * 2.7];
  if (curvedOne) {
    // inside the curve: towards the middle of its circle, no more than 2.7 units out from the screens
    const cs = ups.filter((x) => x.shape === 'curved'), m = (f) => cs.reduce((a, x) => a + f(x), 0) / cs.length;
    const ox = m((x) => geo[x.n].cyl.cx), oz = m((x) => geo[x.n].cyl.cz), sx = m((x) => x.x), sz = m((x) => x.z);
    const d = Math.hypot(ox - sx, oz - sz), k = d > 2.7 ? 2.7 / d : 1;
    eye = [sx + (ox - sx) * k, eye[1], sz + (oz - sz) * k];
  }
  // the canvas: upright screens left to right as seen from the viewer, ceilings above, floors below.
  // A screen can also be given its own place on the canvas.
  const az = (x) => Math.atan2(x.x - eye[0], -(x.z - eye[2]));
  side.sort((a, b) => az(a) - az(b));
  const rowW = (L) => L.reduce((a, x) => a + x.w, 0);
  const sideW = rowW(side), topY = side.length ? Math.max(...side.map((x) => x.y + x.h / 2)) : 0, botY = side.length ? Math.min(...side.map((x) => x.y - x.h / 2)) : 0;
  const bandH = topY - botY, topH = top.length ? Math.max(...top.map((x) => x.h)) : 0, botH = bot.length ? Math.max(...bot.map((x) => x.h)) : 0;
  const W = Math.max(sideW, rowW(top), rowW(bot), 0.01), T = Math.max(topH + bandH + botH, 0.01);
  const lay = (L, y, rowH, mid) => {
    let u = (W - rowW(L)) / 2;
    for (const x of L) { const vy = mid ? y + (topY - (x.y + x.h / 2)) : y + (rowH - x.h) / 2; geo[x.n].canvas = [u / W, vy / T, x.w / W, x.h / T]; u += x.w; }
  };
  lay(top, 0, topH); lay(side, topH, bandH, true); lay(bot, topH + bandH, botH);
  for (const x of surfs) if (x.canvas) geo[x.n].canvas = x.canvas.slice();
  const names = surfs.map((x) => x.n);
  let master = r.master && names.includes(r.master) ? r.master : '';
  if (!master) {
    const pool = side.length ? side : surfs;
    master = pool.slice().sort((a, b) => Math.abs(az(a)) - Math.abs(az(b)) || b.w * b.h - a.w * a.h)[0].n;
  }
  return { kind: 'custom', names, master, geo, W, T, eye, top: topY, side: side.map((x) => x.n), tops: top.map((x) => x.n), bottoms: bot.map((x) => x.n) };
}
