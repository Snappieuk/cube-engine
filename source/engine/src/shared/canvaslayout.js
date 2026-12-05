// How the screens are laid out on the canvas and on the displays.
import { DEFAULT_PX, PERF, SURFS, TILED } from './settings.js';
import { viewerOf, rigMaster, rigNames, rigOf } from './room.js';
import { surfacePos } from './roompoints.js';

// device-pixel size of each surface's display
export function surfacePx(settings, name) {
  const display = settings.screens[name];
  if (display) return [Math.round(display.width * (display.dpr || 1)), Math.round(display.height * (display.dpr || 1))];
  return (DEFAULT_PX[name] || [1920, 1080]).slice();
}

// Three-display mode: one tall canvas stacked ceiling / wall / floor (device pixels).
// Floor and ceiling can render at half size to save GPU time.
export function stackLayout(settings) {
  const regions = {};
  let y = 0, Wc = 0;
  for (const screenName of rigNames(settings)) {
    let [width, height] = surfacePx(settings, screenName);
    const k = PERF[settings.perf].canvas;
    width = Math.round(width * k); height = Math.round(height * k);
    regions[screenName] = { x: 0, y, w: width, h: height };
    y += height; Wc = Math.max(Wc, width);
  }
  return { Wc, Hc: y, regions };
}

export function tiledFractions(settings) {
  if (!settings || !settings.rig || settings.rig.kind === 'halfcube') return TILED;
  // a row: side by side, in proportion to each screen's width
  const names = rigNames(settings), px = names.map((n) => surfacePx(settings, n));
  const tw = px.reduce((a, p) => a + p[0], 0), mh = Math.max(...px.map((p) => p[1]));
  let x = 0;
  return Object.fromEntries(names.map((n, i) => { const f = [x / tw, 0, px[i][0] / tw, px[i][1] / mh]; x += px[i][0]; return [n, f]; }));
}
export function tiledLayout(Wc, Hc, settings) {
  const regions = {};
  const F = tiledFractions(settings);
  for (const screenName of Object.keys(F)) {
    const f = F[screenName];
    regions[screenName] = { x: Math.round(f[0] * Wc), y: Math.round(f[1] * Hc), w: Math.round(f[2] * Wc), h: Math.round(f[3] * Hc) };
  }
  return { Wc, Hc, regions };
}

// physical corners of each surface as they appear in its own image: pa lower-left, pb lower-right, pc upper-left, pd upper-right
export function cornersFor(name, settings) {
  const geometry = rigOf(settings).geo[name] || rigOf(settings).geo[rigMaster(settings)];
  const pa = surfacePos(geometry, 0, 0), pb = surfacePos(geometry, 1, 0), pc = surfacePos(geometry, 0, 1);
  const pd = [pb[0] + pc[0] - pa[0], pb[1] + pc[1] - pa[1], pb[2] + pc[2] - pa[2]];
  let c = [pa, pb, pd, pc];
  if (settings.flip && settings.flip[name]) c = [c[1], c[0], c[3], c[2]];
  const k = ((Math.round(((settings.rot && settings.rot[name]) || 0) / 90) % 4) + 4) % 4;
  c = [0, 1, 2, 3].map((i) => c[(i + k) % 4]);
  return { pa: c[0], pb: c[1], pc: c[3], pd: c[2] };
}

// URL parameters for volume pages. They render at pr=1 into a canvas exactly the size of the layout.
// Volume pages know one room: a back wall with a ceiling and floor reaching out from it. A half-cube made from the
// template has those too (its side walls are extra), so builds play on its back wall, ceiling and floor.
function backWallNames(settings) {
  const r = settings.rig || {};
  if (r.kind === 'halfcube') return ['wall'];
  if (r.kind !== 'custom' || !Array.isArray(r.surfs)) return [];
  const has = (n) => r.surfs.some((x) => x.n === n);
  if (!has('ceiling') || !has('floor')) return [];
  return r.surfs.filter((x) => x.n === 'wall' || x.side === 'wall' || /^wall\d+$/.test(x.n)).map((x) => x.n);
}
export function buildsFit(settings) { return backWallNames(settings).length > 0; }
function buildRoom(settings) {
  const r = settings.rig || {};
  if (r.kind !== 'custom') return settings.room;
  const ceil = r.surfs.find((x) => x.n === 'ceiling'), back = r.surfs.filter((x) => backWallNames(settings).includes(x.n));
  if (!ceil || !back.length) return settings.room;
  return { W: +back.reduce((a, x) => a + x.w, 0).toFixed(4), H: back[0].h, D: ceil.h };
}
// the back wall's place in a layout, joining its parts when it is split across outputs
export function withBackWall(settings, regions) {
  if (regions.wall) return regions;
  const rs = backWallNames(settings).map((screenName) => regions[screenName]).filter(Boolean);
  if (!rs.length) return regions;
  const x0 = Math.min(...rs.map((q) => q.x)), y0 = Math.min(...rs.map((q) => q.y)), x1 = Math.max(...rs.map((q) => q.x + q.w)), y1 = Math.max(...rs.map((q) => q.y + q.h));
  return { ...regions, wall: { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } };
}
export function buildParams(settings, layout, pr = 1) {
  const e = viewerOf(settings);
  const p = new URLSearchParams();
  p.set('mode', 'cube');   // the pages read this name, so it stays
  p.set('engine', '1');
  p.set('pr', String(+pr.toFixed(3)));
  const room = buildRoom(settings);
  p.set('room', [room.W, room.H, room.D].join(','));
  layout = { ...layout, regions: withBackWall(settings, layout.regions) };
  p.set('eye', e.map((v) => +v.toFixed(3)).join(','));
  p.set('layout', SURFS.map((s) => {
    const r = layout.regions[s];
    return `${s}:${[r.x / layout.Wc, r.y / layout.Hc, r.w / layout.Wc, r.h / layout.Hc].map((v) => +v.toFixed(6)).join(',')}`;
  }).join(';'));
  const rot = SURFS.filter((s) => settings.rot[s]).map((s) => `${s}:${settings.rot[s]}`).join(',');
  if (rot) p.set('rot', rot);
  const flip = SURFS.filter((s) => settings.flip[s]).join(',');
  if (flip) p.set('flip', flip);
  return p.toString();
}
