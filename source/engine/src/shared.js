// Shared config and geometry for Engine³ (control panel, canvas window and preview).
const SURFS = ['ceiling', 'wall', 'floor'];

export const LAYOUTS = {
  span: { label: 'One window across the displays' },
  tiled: { label: 'One output, tiled (the H9 crops it)' },
};
// fractions of one 16:9 output for the tiled layout
const TILED = { ceiling: [0, 0, 0.5, 0.5], floor: [0.5, 0, 0.5, 0.5], wall: [0, 0.5, 1, 0.5] };
// pixel sizes used until the real displays are detected
const DEFAULT_PX = { ceiling: [2560, 1440], wall: [3840, 1080], floor: [2560, 1440] };

// ------------------------------------------------------------ display rigs
// A rig is the set of screens the engine draws on. The shape of each screen comes from its resolution,
// so nothing needs measuring. The canvas is all the screens unfolded flat into one picture.
const RIGS = {
  halfcube: { label: 'Half-cube room: ceiling, wall and floor' },
  row: { label: 'Screens side by side: monitors or a video wall' },
  curved: { label: 'Room with a curved or split wall: walls, floor and ceiling' },
  custom: { label: 'Custom: screens placed in 3D' },
};
const SURF_NAME = /^[a-z][a-z0-9]{0,15}$/;
// one screen of a custom rig: centre x, y, z, turned by yaw (round), pitch (tilt), roll (degrees), w x h in scene units.
// A curved screen bends round a vertical axis through 'bend' degrees (yaw only). 'trim' names a curved screen whose circle
// this screen is cut to, like a floor under a curved wall.
const SURF_DEFAULT = { n: 's1', label: 'Screen', shape: 'flat', x: 0, y: 1.6, z: 0, yaw: 0, pitch: 0, roll: 0, w: 4, h: 2.25, bend: 90, trim: '' };
function cleanSurf(x) {
  const o = { ...SURF_DEFAULT };
  if (!x || !SURF_NAME.test(x.n)) return null;
  o.n = x.n; o.label = String(x.label || x.n).slice(0, 32);
  o.shape = x.shape === 'curved' ? 'curved' : 'flat';
  for (const k of ['x', 'y', 'z']) o[k] = isFinite(+x[k]) ? Math.max(-100, Math.min(100, +x[k])) : 0;
  for (const k of ['yaw', 'pitch', 'roll']) o[k] = isFinite(+x[k]) ? ((((+x[k] + 180) % 360) + 360) % 360) - 180 : 0;
  for (const k of ['w', 'h']) o[k] = isFinite(+x[k]) && +x[k] > 0.01 ? Math.min(200, +x[k]) : SURF_DEFAULT[k];
  o.bend = isFinite(+x.bend) ? Math.max(1, Math.min(350, +x.bend)) : 90;
  o.trim = SURF_NAME.test(x.trim) ? x.trim : '';
  if (SURF_NAME.test(x.group)) o.group = x.group;     // screens with the same group share one display, side by side
  if (x.canvas && Array.isArray(x.canvas) && x.canvas.length === 4 && x.canvas.every((v) => isFinite(+v))) o.canvas = x.canvas.map(Number);
  return o;
}
const DEFAULTS = {
  rig: { kind: 'halfcube', count: 3, angle: 0, align: 'centre', dist: 1, scale: {}, walls: 2, arc: 120, floor: true, ceiling: true },
  sub: {},     // part of a display a screen uses: [x, y, w, h] fractions, for one output split between screens
  map: {},     // mapping: corner pins, how far each edge bows, and the visible outline of each screen, in its display area (0..1, y down)
  room: { W: 8.0, H: 2.25, D: 4.5 },
  eye: null,
  layout: 'span',
  screens: {},
  perf: 'balanced',
  autoOpen: false,
  rot: {},
  flip: {},
  volume: 0.8,
  items: {},
  canvas: { layers: [] },
};

// render resolution (fraction of the display), anti-aliasing and shadow quality
export const PERF = {
  best: { label: 'Best quality', wall: 1, side: 1, aa: true, shadow: 2048, soft: true },
  balanced: { label: 'Balanced', wall: 0.75, side: 0.85, aa: true, shadow: 1024, soft: false },
  fastest: { label: 'Fastest', wall: 0.5, side: 0.6, aa: false, shadow: 0, soft: false },
};

export function mergeConfig(c) {
  c = c || {};
  const out = JSON.parse(JSON.stringify(DEFAULTS));
  if (c.room) for (const k of ['W', 'H', 'D']) if (isFinite(+c.room[k]) && +c.room[k] > 0) out.room[k] = +c.room[k];
  out.roomManual = !!c.roomManual;
  if (c.eye && ['x', 'y', 'z'].every((k) => isFinite(+c.eye[k]))) out.eye = { x: +c.eye.x, y: +c.eye.y, z: +c.eye.z };
  if (LAYOUTS[c.layout]) out.layout = c.layout;
  if (PERF[c.perf]) out.perf = c.perf;
  else if (c.quality === 'full') out.perf = 'best';
  out.autoOpen = !!c.autoOpen;
  out.canvasMouse = c.canvasMouse === 'arrange' ? 'arrange' : 'interact';
  out.showCues = !!c.showCues;
  out.showStats = !!c.showStats;
  out.cueLoop = !!c.cueLoop;
  out.cueSteps = Math.max(1, Math.min(99, c.cueSteps | 0 || 1));
  out.cueStep = Math.max(1, c.cueStep | 0 || 1);
  out.cueTrans = c.cueTrans === 'cut' ? 'cut' : 'fade';
  out.cueDur = isFinite(+c.cueDur) && +c.cueDur > 0 ? +c.cueDur : 0.8;
  out.cueAuto = Math.max(0, +c.cueAuto || 0);
  out.updateAuto = c.updateAuto !== false;   // check for updates by itself
  out.lookMode = c.lookMode === 'drag' ? 'drag' : 'capture';   // 360 content: capture the mouse (FPS) or drag to look
  out.ytQuality = ['hd1080', 'hd1440', 'hd2160', 'highres'].includes(c.ytQuality) ? c.ytQuality : 'hd2160';   // the most YouTube may send
  if (c.lan !== undefined) out.lan = !!c.lan;
  if (c.rig && RIGS[c.rig.kind]) {
    const r = c.rig;
    const surfs = [];
    if (Array.isArray(r.surfs)) for (const x of r.surfs.slice(0, 16)) { const o = cleanSurf(x); if (o && !surfs.some((q) => q.n === o.n)) surfs.push(o); }
    out.rig = {
      surfs, master: SURF_NAME.test(r.master) ? r.master : '',
      basic: ['halfcube', 'onewall', 'row', 'curved'].includes(r.basic) ? r.basic : '',   // the Basic layout this came from ('' = changed in Advanced)
      wallOuts: Math.min(6, Math.max(1, Math.round(+r.wallOuts || 1))),   // displays the half-cube's wrapped wall uses
      kind: r.kind,
      count: Math.min(6, Math.max(1, Math.round(+r.count || 3))),
      angle: Math.min(60, Math.max(0, +r.angle || 0)),
      align: ['centre', 'bottom', 'top'].includes(r.align) ? r.align : 'centre',
      dist: Math.min(3, Math.max(0.3, +r.dist || 1)),
      scale: r.scale && typeof r.scale === 'object' ? r.scale : {},
      walls: Math.min(4, Math.max(1, Math.round(+r.walls || 2))),
      arc: Math.min(300, Math.max(0, +r.arc || 0)),
      floor: r.floor !== false, ceiling: r.ceiling !== false,
    };
    if (r.kind === 'custom' && !surfs.length) out.rig.kind = 'halfcube';
  }
  const pt = (p) => Array.isArray(p) && p.length === 2 && p.every((x) => isFinite(+x)) ? [+p[0], +p[1]] : null;
  for (const [k, v] of Object.entries(c.sub || {})) if (/^[a-z][a-z0-9]{0,15}$/.test(k) && Array.isArray(v) && v.length === 4 && v.every((x) => isFinite(+x))) out.sub[k] = v.map(Number);
  for (const [k, v] of Object.entries(c.map || {})) {
    if (!/^[a-z][a-z0-9]{0,15}$/.test(k) || !v) continue;
    const m = {};
    if (Array.isArray(v.pins) && v.pins.length === 4 && v.pins.every(pt)) m.pins = v.pins.map(pt);
    if (Array.isArray(v.bows) && v.bows.length === 4) {
      // 1.7.0 saved one bow per edge and 1.7.2 saved three: both are redrawn as the same curve with today's points
      const edge = (e) => (pt(e) ? resampleBows([0.75, 1, 0.75].map((k) => [e[0] * k, e[1] * k]))
        : Array.isArray(e) && e.length >= 1 && e.length <= 9 && e.every(pt) ? resampleBows(e.map(pt)) : null);
      if (v.bows.every(edge)) m.bows = v.bows.map(edge);
    }
    if (Array.isArray(v.mask) && v.mask.length >= 1 && v.mask.every(pt)) m.mask = v.mask.map(pt).slice(0, 64);   // used once it has 3 points
    if (m.pins || m.bows || m.mask) out.map[k] = m;
  }
  const NAME = /^[a-z][a-z0-9]{0,15}$/;
  for (const [k, v] of Object.entries(c.rot || {})) if (NAME.test(k) && [0, 90, 180, 270].includes(+v)) out.rot[k] = +v;
  for (const [k, v] of Object.entries(c.flip || {})) if (NAME.test(k)) out.flip[k] = !!v;
  for (const [k, sc] of Object.entries(c.screens || {})) if (NAME.test(k) && sc && isFinite(+sc.width) && isFinite(+sc.height)) out.screens[k] = sc;
  if (isFinite(+c.volume)) out.volume = Math.min(1, Math.max(0, +c.volume));
  if (c.items && typeof c.items === 'object') out.items = c.items;
  // unless the room was set by hand, its shape follows the displays: the wall's shape, and the ceiling's for the depth
  if (!out.roomManual && out.screens.wall) {
    const wp = surfacePx(out, 'wall'), cp = out.screens.ceiling ? surfacePx(out, 'ceiling') : out.screens.floor ? surfacePx(out, 'floor') : [16, 9];
    out.room = { W: 8, H: +(8 * wp[1] / wp[0]).toFixed(4), D: +(8 * cp[1] / cp[0]).toFixed(4) };
  }
  if (c.canvas && Array.isArray(c.canvas.layers)) out.canvas = { layers: c.canvas.layers, cues: Array.isArray(c.canvas.cues) ? c.canvas.cues : [] };
  return out;
}

export function eyeOf(cfg) {
  if (cfg.eye) return [cfg.eye.x, cfg.eye.y, cfg.eye.z];
  return rigOf(cfg).eye.slice();
}
// the screens of the rig, in a fixed order
export function rigNames(cfg) {
  const r = cfg.rig || DEFAULTS.rig;
  if (r.kind === 'custom') return r.surfs.map((x) => x.n);
  if (r.kind === 'row') return Array.from({ length: r.count }, (_, i) => 's' + (i + 1));
  if (r.kind === 'curved') {
    const n = r.walls || 2;
    return [...(r.ceiling !== false ? ['ceiling'] : []), ...Array.from({ length: n }, (_, i) => 'w' + (i + 1)), ...(r.floor !== false ? ['floor'] : [])];
  }
  return SURFS;
}
// the screen that leads: the wall, or the middle screen of a row
export function rigMaster(cfg) {
  const r = cfg.rig || DEFAULTS.rig;
  if (r.kind === 'custom') return rigOf(cfg).master;
  if (r.kind === 'row') return 's' + (Math.floor((r.count - 1) / 2) + 1);
  if (r.kind === 'curved') return 'w' + (Math.floor(((r.walls || 2) - 1) / 2) + 1);
  return 'wall';
}
export function surfLabel(cfg, n) {
  const r = cfg.rig || DEFAULTS.rig;
  if (r.kind === 'custom') { const x = r.surfs.find((q) => q.n === n); return x ? x.label : n; }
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
export function rigOf(cfg) {
  const key = JSON.stringify([cfg.rig, cfg.room, cfg.screens, cfg.sub, cfg.rot]);
  if (_rigCache.key === key) return _rigCache.rig;
  const r = cfg.rig || DEFAULTS.rig;
  const geo = {};
  let out;
  if (r.kind === 'custom') out = customRig(cfg, r);
  else if (r.kind === 'curved') out = curvedRig(cfg, r);
  else if (r.kind !== 'row') {
    const { W, H, D } = cfg.room;
    const T = 2 * D + H;
    geo.ceiling = { O: [-W / 2, H, 0], U: [W, 0, 0], V: [0, 0, D], canvas: [0, 0, 1, D / T] };
    geo.wall = { O: [-W / 2, 0, 0], U: [W, 0, 0], V: [0, H, 0], canvas: [0, D / T, 1, H / T] };
    geo.floor = { O: [-W / 2, 0, D], U: [W, 0, 0], V: [0, 0, -D], canvas: [0, (D + H) / T, 1, D / T] };
    out = { kind: 'halfcube', names: SURFS, master: 'wall', geo, W, T, eye: [0, Math.min(1.6, H * 0.85), 0.6 * D], top: H };
  } else if (r.kind === 'row') {
    const names = rigNames(cfg);
    // screens in a row are usually the same height (a 27" 16:9 and a 49" 32:9 are both about 34 cm tall), whatever their
    // resolution. So each is one unit tall and as wide as its shape, times its size setting.
    // The whole row is then scaled to 8 units across, like the cube's wall.
    const px = names.map((n) => {
      const p = surfacePx(cfg, n), k = +(r.scale && r.scale[n]) || 1;
      const rot = ((cfg.rot && cfg.rot[n]) || 0) % 180 === 90;
      const aspect = rot ? p[1] / p[0] : p[0] / p[1];
      return [aspect * k, k];
    });
    const K = 8 / px.reduce((a, p) => a + p[0], 0);
    const size = px.map((p) => [p[0] * K, p[1] * K]);
    const m = names.indexOf(rigMaster(cfg));
    const eyeY = 1.6, maxH = Math.max(...size.map((z) => z[1]));
    const yOf = (h) => (r.align === 'bottom' ? eyeY - maxH / 2 : r.align === 'top' ? eyeY + maxH / 2 - h : eyeY - h / 2);
    const a = r.angle * Math.PI / 180;
    const [mw, mh] = size[m];
    geo[names[m]] = { O: [-mw / 2, yOf(mh), 0], U: [mw, 0, 0], V: [0, mh, 0] };
    // screens to the right hinge on the right edge and turn in towards the viewer, the same to the left
    let ex = mw / 2, ez = 0;
    for (let i = m + 1; i < names.length; i++) {
      const ang = a * (i - m), [w, h] = size[i];
      const U = [Math.cos(ang) * w, 0, Math.sin(ang) * w];
      geo[names[i]] = { O: [ex, yOf(h), ez], U, V: [0, h, 0] };
      ex += U[0]; ez += U[2];
    }
    ex = -mw / 2; ez = 0;
    for (let i = m - 1; i >= 0; i--) {
      const ang = a * (m - i), [w, h] = size[i];
      const dx = Math.cos(ang) * w, dz = Math.sin(ang) * w;
      geo[names[i]] = { O: [ex - dx, yOf(h), ez + dz], U: [dx, 0, -dz], V: [0, h, 0] };
      ex -= dx; ez += dz;
    }
    // the canvas: the screens unfolded side by side, keeping their heights
    const W = 8;
    const topY = Math.max(...names.map((n) => geo[n].O[1] + geo[n].V[1]));
    const botY = Math.min(...names.map((n) => geo[n].O[1]));
    const T = topY - botY;
    let u = 0;
    names.forEach((n, i) => {
      const g = geo[n], [w, h] = size[i];
      g.canvas = [u / W, (topY - (g.O[1] + h)) / T, w / W, h / T];
      u += w;
    });
    const fz = Math.max(0, ...names.map((n) => Math.max(geo[n].O[2], geo[n].O[2] + geo[n].U[2])));
    out = { kind: 'row', names, master: names[m], geo, W, T, eye: [0, eyeY, fz + 2.7 * r.dist], top: topY };
  }
  for (const n of out.names) if (!out.geo[n].shape) out.geo[n].shape = 'plane';
  _rigCache.key = key; _rigCache.rig = out;
  return out;
}
// the pixel shape of a screen's area (its part of a display, turned if the screen is rotated)
function areaPx(cfg, n) {
  const p = surfacePx(cfg, n), s = (cfg.sub && cfg.sub[n]) || [0, 0, 1, 1];
  const w = p[0] * s[2], h = p[1] * s[3];
  return ((cfg.rot && cfg.rot[n]) || 0) % 180 === 90 ? [h, w] : [w, h];
}
// A room whose wall is split into parts and may be curved into an arc, with a floor and ceiling.
// The wall parts are the same height, each as wide as its shape. The wall is unrolled 8 units long.
// Curved: the wall is part of a circle around the viewer. The floor and ceiling are flat, and their corners that
// fall behind the curved wall are blacked out.
function curvedRig(cfg, r) {
  const names = rigNames(cfg), walls = names.filter((n) => /^w\d$/.test(n));
  const wpx = walls.map((n) => { const p = areaPx(cfg, n), k = +(r.scale && r.scale[n]) || 1; return [p[0] / p[1] * k, k]; });
  const Lw = 8, K = Lw / wpx.reduce((a, p) => a + p[0], 0);
  const H = Math.max(...wpx.map((p) => p[1])) * K;
  const A = Math.max(0, r.arc) * Math.PI / 180;
  const geo = {};
  let x = 0, minX = Infinity, maxX = -Infinity;
  const curved = A > 0.02;
  const R = curved ? Lw / A : 0;
  walls.forEach((n, i) => {
    const w = wpx[i][0] * K, h = wpx[i][1] * K;
    if (curved) {
      const a0 = (x / Lw - 0.5) * A, a1 = ((x + w) / Lw - 0.5) * A;
      geo[n] = { shape: 'cyl', cyl: { cx: 0, cz: R, R, a0, a1, y0: (H - h) / 2, h } };
      for (const a of [a0, a1, (a0 + a1) / 2]) { minX = Math.min(minX, R * Math.sin(a)); maxX = Math.max(maxX, R * Math.sin(a)); }
    } else {
      geo[n] = { shape: 'plane', O: [-Lw / 2 + x, (H - h) / 2, 0], U: [w, 0, 0], V: [0, h, 0] };
      minX = Math.min(minX, -Lw / 2 + x); maxX = Math.max(maxX, -Lw / 2 + x + w);
    }
    geo[n].len = w; geo[n].hgt = h;
    x += w;
  });
  if (curved && A >= Math.PI) { minX = -R; maxX = R; }
  const Wf = maxX - minX;
  // the floor and ceiling cover the space in front of the wall: as wide as the wall spreads, as deep as their shape
  const cut = curved ? { cx: 0, cz: R, R } : null;
  const flat = (n, y, down) => {
    const p = areaPx(cfg, n), k = +(r.scale && r.scale[n]) || 1;
    const D = Wf * p[1] / p[0] * k;
    const z0 = curved ? Math.min(0, R - R * Math.cos(Math.min(A, Math.PI) / 2)) : 0;
    geo[n] = down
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
  walls.forEach((n) => { const g = geo[n]; g.canvas = [u / W, (Dc + (H - g.hgt) / 2) / T, g.len / W, g.hgt / T]; u += g.len; });
  if (Df) geo.floor.canvas = [(W - Wf) / 2 / W, (Dc + H) / T, Wf / W, Df / T];
  const eyeZ = curved ? Math.min(R, 2.7 * (r.dist || 1)) : 2.7 * (r.dist || 1);
  return { kind: 'curved', names, master: rigMaster(cfg), geo, W, T, eye: [0, Math.min(1.6, H * 0.6), eyeZ], top: H, walls, wallH: H };
}
// ------------------------------------------------------------ custom rigs
const D2R = Math.PI / 180;
// the screen's axes: u along its width, v up its height, nrm out of its face (R = Ry(yaw) Rx(pitch) Rz(roll))
export function surfAxes(x) {
  const cy = Math.cos(x.yaw * D2R), sy = Math.sin(x.yaw * D2R), cp = Math.cos(x.pitch * D2R), sp = Math.sin(x.pitch * D2R);
  const cr = Math.cos(x.roll * D2R), sr = Math.sin(x.roll * D2R);
  const Ry = (v) => [cy * v[0] + sy * v[2], v[1], -sy * v[0] + cy * v[2]];
  const Rx = (v) => [v[0], cp * v[1] - sp * v[2], sp * v[1] + cp * v[2]];
  const Rz = (v) => [cr * v[0] - sr * v[1], sr * v[0] + cr * v[1], v[2]];
  const R = (v) => Ry(Rx(Rz(v)));
  return { u: R([1, 0, 0]), v: R([0, 1, 0]), nrm: R([0, 0, 1]) };
}
// the geometry of one custom screen
export function surfGeo(x) {
  if (x.shape === 'curved') {
    const A = x.bend * D2R, R = x.w / A, nx = Math.sin(x.yaw * D2R), nz = Math.cos(x.yaw * D2R);
    const cx = x.x + nx * R, cz = x.z + nz * R, am = Math.atan2(x.x - cx, cz - x.z);
    return { shape: 'cyl', cyl: { cx, cz, R, a0: am - A / 2, a1: am + A / 2, y0: x.y - x.h / 2, h: x.h }, len: x.w, hgt: x.h };
  }
  const { u, v } = surfAxes(x);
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
export function groupSubs(cfg) {
  const out = {};
  if (!cfg.rig || cfg.rig.kind !== 'custom') return out;
  const groups = {};
  for (const x of cfg.rig.surfs) if (x.group) (groups[x.group] = groups[x.group] || []).push(x);
  for (const L of Object.values(groups)) {
    if (L.length < 2) continue;
    const tot = L.reduce((a, x) => a + x.w, 0);
    let u = 0;
    for (const x of L) { out[x.n] = [+(u / tot).toFixed(6), 0, +(x.w / tot).toFixed(6), 1]; u += x.w; }
  }
  return out;
}
// a preset screen's geometry -> a custom screen
function geoToSurf(n, label, g) {
  if (g.shape === 'cyl') {
    const c = g.cyl, A = c.a1 - c.a0, am = (c.a0 + c.a1) / 2;
    return { n, label, shape: 'curved', x: c.cx + c.R * Math.sin(am), y: c.y0 + c.h / 2, z: c.cz - c.R * Math.cos(am), yaw: -am / D2R, pitch: 0, roll: 0, w: c.R * A, h: c.h, bend: A / D2R, trim: '' };
  }
  const L = (a) => Math.hypot(a[0], a[1], a[2]);
  const w = L(g.U), h = L(g.V), u = g.U.map((c) => c / w), v = g.V.map((c) => c / h);
  const nrm = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
  // Euler YXZ from the matrix whose columns are u, v, nrm
  const m23 = nrm[1], pitch = Math.asin(Math.max(-1, Math.min(1, -m23)));
  let yaw, roll;
  if (Math.abs(m23) < 0.99999) { yaw = Math.atan2(nrm[0], nrm[2]); roll = Math.atan2(u[1], v[1]); } else { yaw = Math.atan2(-u[2], u[0]); roll = 0; }
  const C = [0, 1, 2].map((k) => g.O[k] + g.U[k] / 2 + g.V[k] / 2);
  const r3 = (a) => Math.round(a * 1000) / 1000;
  return { n, label, shape: 'flat', x: r3(C[0]), y: r3(C[1]), z: r3(C[2]), yaw: r3(yaw / D2R), pitch: r3(pitch / D2R), roll: r3(roll / D2R), w: r3(w), h: r3(h), bend: 90, trim: '' };
}
// any rig -> the list of custom screens that draws the same thing
export function rigToSurfs(cfg) {
  const rg = rigOf(cfg);
  if (rg.kind === 'custom') return cfg.rig.surfs.map((x) => ({ ...x }));
  const out = rg.names.map((n) => geoToSurf(n, surfLabel(cfg, n), rg.geo[n]));
  // floors and ceilings cut by a curved wall are trimmed to it
  const cw = out.find((x) => x.shape === 'curved');
  if (cw) for (const x of out) if (rg.geo[x.n].cut) x.trim = cw.n;
  return out;
}
// the kind of place a screen takes on the canvas: 'top' faces down (a ceiling), 'bottom' faces up (a floor), else 'side'
export function surfBand(x) {
  if (x.shape === 'curved') return 'side';
  const n = surfAxes(x).nrm[1];
  return n < -0.7 ? 'top' : n > 0.7 ? 'bottom' : 'side';
}
function customRig(cfg, r) {
  const surfs = r.surfs, geo = {};
  for (const x of surfs) geo[x.n] = surfGeo(x);
  for (const x of surfs) {
    const t = x.trim && surfs.find((q) => q.n === x.trim && q.shape === 'curved');
    if (t && t !== x) { const c = geo[t.n].cyl; geo[x.n].cut = { cx: c.cx, cz: c.cz, R: c.R }; }
  }
  const side = surfs.filter((x) => surfBand(x) === 'side'), top = surfs.filter((x) => surfBand(x) === 'top'), bot = surfs.filter((x) => surfBand(x) === 'bottom');
  // the viewer: in front of the upright screens, at their middle height
  const ups = side.length ? side : surfs;
  const avg = (f) => ups.reduce((a, x) => a + f(x), 0) / ups.length;
  const cN = ups.map((x) => (x.shape === 'curved' ? [Math.sin(x.yaw * D2R), 0, Math.cos(x.yaw * D2R)] : surfAxes(x).nrm));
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
export function canvasDir(cfg, u, v) {
  const rg = rigOf(cfg), e = eyeOf(cfg);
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
export function stAxes(cfg, n) {
  const P = [[0, 0], [1, 0], [1, 1], [0, 1]];       // intrinsic corners: lower-left, lower-right, upper-right, upper-left
  let c = [0, 1, 2, 3];
  if (cfg.flip && cfg.flip[n]) c = [c[1], c[0], c[3], c[2]];
  const k = ((Math.round(((cfg.rot && cfg.rot[n]) || 0) / 90) % 4) + 4) % 4;
  c = [0, 1, 2, 3].map((i) => c[(i + k) % 4]);
  const A = P[c[0]], B = P[c[1]], D = P[c[3]];
  return { A, B: [B[0] - A[0], B[1] - A[1]], C: [D[0] - A[0], D[1] - A[1]] };
}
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
// The same curves as numbers the canvas shader can add up quickly. Each edge is cut into BOW_POINTS + 1 pieces, and
// on each piece the offset is c0 + c1 f + c2 f² + c3 f³, with f running 0 to 1 along the piece. Returns the four
// [x, y] values of every piece, edge after edge.
export function edgeCurvePieces(bows) {
  const out = [];
  for (const edge of bows) {
    const count = edge.length;
    const at = (j, k) => (j < 0 ? -edge[0][k] : j === 0 || j === count + 1 ? 0 : j > count + 1 ? -edge[count - 1][k] : edge[j - 1][k]);
    for (let i = 0; i <= count; i++) {
      const piece = [[0, 0], [0, 0], [0, 0], [0, 0]];
      for (const k of [0, 1]) {
        const p0 = at(i - 1, k), p1 = at(i, k), p2 = at(i + 1, k), p3 = at(i + 2, k);
        piece[0][k] = p1; piece[1][k] = 0.5 * (p2 - p0); piece[2][k] = 0.5 * (2 * p0 - 5 * p1 + 4 * p2 - p3); piece[3][k] = 0.5 * (3 * p1 - p0 - 3 * p2 + p3);
      }
      out.push(...piece);
    }
  }
  return out;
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
function resampleBows(edge) {
  if (edge.length === BOW_POINTS) return edge;
  return BOW_POSITIONS.map((t) => [edgeOffset(edge, t, 0), edgeOffset(edge, t, 1)]);
}
// The points you can drag when mapping a screen: its four corners, then five along each edge.
export function mapHandles(m) {
  const pins = (m && m.pins) || DEFAULT_PINS, bows = (m && m.bows) || null, out = [...pins];
  for (const edge of EDGE_AT) for (let point = 0; point < BOW_POINTS; point++) out.push(patchPoint(pins, bows, ...edge(bowAt(point))));
  return out;
}
// Moves one of those points to p. A corner moves its pin. A point on an edge changes how far the edge bows there.
export function moveMapHandle(m, index, p) {
  if (!m.pins) m.pins = DEFAULT_PINS.map((x) => x.slice());
  if (index < 4) { m.pins[index] = p; return; }
  const edge = Math.floor((index - 4) / BOW_POINTS), point = (index - 4) % BOW_POINTS;
  const straight = patchPoint(m.pins, null, ...EDGE_AT[edge](bowAt(point)));
  if (!m.bows) m.bows = noBows();
  m.bows[edge][point] = [p[0] - straight[0], p[1] - straight[1]];
}
// The outline of the patch as a list of points, following any bowed edges.
export function patchOutline(m, stepsPerEdge = 48) {
  const pins = (m && m.pins) || DEFAULT_PINS, bows = (m && m.bows) || null, out = [];
  const round = [(t) => [t, 0], (t) => [1, t], (t) => [1 - t, 1], (t) => [0, 1 - t]];   // once round the patch
  for (const edge of round) for (let i = 0; i < stepsPerEdge; i++) out.push(patchPoint(pins, bows, ...edge(i / stepsPerEdge)));
  return out;
}
// true when every edge of the screen's mapping is straight
export const bowsAreFlat = (bows) => !bows || bows.every((edge) => edge.every((b) => Math.abs(b[0]) < 1e-4 && Math.abs(b[1]) < 1e-4));

// the corner pins of a screen in its display area (x right, y DOWN as saved), as lower-left, lower-right, upper-right, upper-left with y up
export function pinsOf(cfg, n) {
  const m = cfg.map && cfg.map[n];
  if (!m || !(m.pins || !bowsAreFlat(m.bows))) return null;
  return (m.pins || DEFAULT_PINS).map((p) => [p[0], 1 - p[1]]);
}
// how far each edge of a screen's mapping bows, with y up like pinsOf, or null when every edge is straight
export function bowsOf(cfg, n) {
  const m = cfg.map && cfg.map[n];
  if (!m || bowsAreFlat(m.bows)) return null;
  return m.bows.map((edge) => edge.map((b) => [b[0], -b[1]]));
}
// a point in a screen's display area (x right, y up, 0..1) -> the screen's own (s, t), following its pins and turn
export function stAt(cfg, n, x, y, noMap) {
  let q = [x, y];
  const pins = !noMap && pinsOf(cfg, n);
  if (pins) q = patchInverse(q, pins, bowsOf(cfg, n));
  const ax = stAxes(cfg, n);
  return [ax.A[0] + q[0] * ax.B[0] + q[1] * ax.C[0], ax.A[1] + q[0] * ax.B[1] + q[1] * ax.C[1]];
}

// device-pixel size of each surface's display
export function surfacePx(cfg, name) {
  const s = cfg.screens[name];
  if (s) return [Math.round(s.width * (s.dpr || 1)), Math.round(s.height * (s.dpr || 1))];
  return (DEFAULT_PX[name] || [1920, 1080]).slice();
}

// Three-display mode: one tall canvas stacked ceiling / wall / floor (device pixels).
// Floor and ceiling can render at half size to save GPU time.
export function stackLayout(cfg) {
  const regions = {};
  let y = 0, Wc = 0;
  for (const n of rigNames(cfg)) {
    let [w, h] = surfacePx(cfg, n);
    const k = n === rigMaster(cfg) ? PERF[cfg.perf].wall : PERF[cfg.perf].side;
    w = Math.round(w * k); h = Math.round(h * k);
    regions[n] = { x: 0, y, w, h };
    y += h; Wc = Math.max(Wc, w);
  }
  return { Wc, Hc: y, regions };
}

export function tiledFractions(cfg) {
  if (!cfg || !cfg.rig || cfg.rig.kind === 'halfcube') return TILED;
  // a row: side by side, in proportion to each screen's width
  const names = rigNames(cfg), px = names.map((n) => surfacePx(cfg, n));
  const tw = px.reduce((a, p) => a + p[0], 0), mh = Math.max(...px.map((p) => p[1]));
  let x = 0;
  return Object.fromEntries(names.map((n, i) => { const f = [x / tw, 0, px[i][0] / tw, px[i][1] / mh]; x += px[i][0]; return [n, f]; }));
}
export function tiledLayout(Wc, Hc, cfg) {
  const regions = {};
  const F = tiledFractions(cfg);
  for (const n of Object.keys(F)) {
    const f = F[n];
    regions[n] = { x: Math.round(f[0] * Wc), y: Math.round(f[1] * Hc), w: Math.round(f[2] * Wc), h: Math.round(f[3] * Hc) };
  }
  return { Wc, Hc, regions };
}

// physical corners of each surface as they appear in its own image: pa lower-left, pb lower-right, pc upper-left, pd upper-right
export function cornersFor(name, cfg) {
  const g = rigOf(cfg).geo[name] || rigOf(cfg).geo[rigMaster(cfg)];
  const pa = surfacePos(g, 0, 0), pb = surfacePos(g, 1, 0), pc = surfacePos(g, 0, 1);
  const pd = [pb[0] + pc[0] - pa[0], pb[1] + pc[1] - pa[1], pb[2] + pc[2] - pa[2]];
  let c = [pa, pb, pd, pc];
  if (cfg.flip && cfg.flip[name]) c = [c[1], c[0], c[3], c[2]];
  const k = ((Math.round(((cfg.rot && cfg.rot[name]) || 0) / 90) % 4) + 4) % 4;
  c = [0, 1, 2, 3].map((i) => c[(i + k) % 4]);
  return { pa: c[0], pb: c[1], pc: c[3], pd: c[2] };
}

// URL parameters for interactive cube builds. They render at pr=1 into a canvas exactly the size of the layout.
// Cube builds know one room: a back wall with a ceiling and floor reaching out from it. A half-cube made from the
// template has those too (its side walls are extra), so builds play on its back wall, ceiling and floor.
function backWallNames(cfg) {
  const r = cfg.rig || {};
  if (r.kind === 'halfcube') return ['wall'];
  if (r.kind !== 'custom' || !Array.isArray(r.surfs)) return [];
  const has = (n) => r.surfs.some((x) => x.n === n);
  if (!has('ceiling') || !has('floor')) return [];
  return r.surfs.filter((x) => x.n === 'wall' || x.side === 'wall' || /^wall\d+$/.test(x.n)).map((x) => x.n);
}
export function buildsFit(cfg) { return backWallNames(cfg).length > 0; }
function buildRoom(cfg) {
  const r = cfg.rig || {};
  if (r.kind !== 'custom') return cfg.room;
  const ceil = r.surfs.find((x) => x.n === 'ceiling'), back = r.surfs.filter((x) => backWallNames(cfg).includes(x.n));
  if (!ceil || !back.length) return cfg.room;
  return { W: +back.reduce((a, x) => a + x.w, 0).toFixed(4), H: back[0].h, D: ceil.h };
}
// the back wall's place in a layout, joining its parts when it is split across outputs
export function withBackWall(cfg, regions) {
  if (regions.wall) return regions;
  const rs = backWallNames(cfg).map((n) => regions[n]).filter(Boolean);
  if (!rs.length) return regions;
  const x0 = Math.min(...rs.map((q) => q.x)), y0 = Math.min(...rs.map((q) => q.y)), x1 = Math.max(...rs.map((q) => q.x + q.w)), y1 = Math.max(...rs.map((q) => q.y + q.h));
  return { ...regions, wall: { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } };
}
export function buildParams(cfg, layout, pr = 1) {
  const e = eyeOf(cfg);
  const p = new URLSearchParams();
  p.set('mode', 'cube');
  p.set('engine', '1');
  p.set('pr', String(+pr.toFixed(3)));
  const room = buildRoom(cfg);
  p.set('room', [room.W, room.H, room.D].join(','));
  layout = { ...layout, regions: withBackWall(cfg, layout.regions) };
  p.set('eye', e.map((v) => +v.toFixed(3)).join(','));
  p.set('layout', SURFS.map((s) => {
    const r = layout.regions[s];
    return `${s}:${[r.x / layout.Wc, r.y / layout.Hc, r.w / layout.Wc, r.h / layout.Hc].map((v) => +v.toFixed(6)).join(',')}`;
  }).join(';'));
  const rot = SURFS.filter((s) => cfg.rot[s]).map((s) => `${s}:${cfg.rot[s]}`).join(',');
  if (rot) p.set('rot', rot);
  const flip = SURFS.filter((s) => cfg.flip[s]).join(',');
  if (flip) p.set('flip', flip);
  return p.toString();
}

export function contentUrl(rel) { return '/content/' + rel.split('/').map(encodeURIComponent).join('/'); }

function screenKey(s) { return `${s.left},${s.top},${s.width}x${s.height}`; }
export function screenInfo(s) {
  return { key: screenKey(s), label: s.label || '', left: s.left, top: s.top, width: s.width, height: s.height, dpr: s.devicePixelRatio || 1, primary: !!s.isPrimary, num: s.num || 0 };
}
// find the live ScreenDetailed that matches a saved screen
export function matchScreen(screens, saved) {
  if (!saved) return null;
  return screens.find((s) => screenKey(s) === saved.key)
    || screens.find((s) => s.label && s.label === saved.label && s.width === saved.width && s.height === saved.height)
    || null;
}
// best guess: wall = widest non-primary screen, then ceiling above floor (or left of it)
export function autoAssign(screens, cfg) {
  if (cfg && cfg.rig && cfg.rig.kind === 'custom') {
    // ceilings from the top displays, floors from the bottom ones, the upright screens left to right.
    // Screens in a group share one display.
    const rg = rigOf(cfg), surfs = cfg.rig.surfs;
    const units = [];
    for (const x of surfs) { const k = x.group || x.n; let u = units.find((q) => q.k === k); if (!u) units.push(u = { k, names: [], band: surfBand(x) }); u.names.push(x.n); }
    const n = units.length;
    let pool = screens.slice();
    if (pool.length > n) pool = pool.filter((s) => !s.isPrimary);
    if (pool.length < n) return null;
    const out = {};
    const give = (u, s) => { for (const nm of u.names) out[nm] = screenInfo(s); pool = pool.filter((q) => q !== s); };
    let sides = units.filter((u) => u.band === 'side');
    // a single wall strip takes the widest display
    if (sides.length === 1) { give(sides[0], pool.slice().sort((a, b) => b.width / b.height - a.width / a.height)[0]); sides = []; }
    pool.sort((a, b) => (a.top + a.height / 2) - (b.top + b.height / 2));
    for (const u of units.filter((q) => q.band === 'top')) give(u, pool[0]);
    for (const u of units.filter((q) => q.band === 'bottom').reverse()) give(u, pool[pool.length - 1]);
    const az = (u) => rg.side.indexOf(u.names[0]);
    pool.slice(0, sides.length).sort((a, b) => a.left - b.left).forEach((s, i) => give(sides.sort((a, b) => az(a) - az(b))[i], s));
    return rg.names.every((x) => out[x]) ? out : null;
  }
  if (cfg && cfg.rig && cfg.rig.kind === 'curved') {
    // ceiling at the top, walls in the middle row left to right, floor at the bottom
    const names = rigNames(cfg), n = names.length;
    let pool = screens.slice();
    if (pool.length > n) pool = pool.filter((s) => !s.isPrimary);
    if (pool.length < n) return null;
    pool = pool.sort((a, b) => (a.top + a.height / 2) - (b.top + b.height / 2));
    const out = {};
    if (names.includes('ceiling')) out.ceiling = screenInfo(pool.shift());
    if (names.includes('floor')) out.floor = screenInfo(pool.pop());
    const walls = names.filter((x) => /^w\d$/.test(x));
    pool.slice(0, walls.length).sort((a, b) => a.left - b.left).forEach((s, i) => { out[walls[i]] = screenInfo(s); });
    return Object.keys(out).length === n ? out : null;
  }
  if (cfg && cfg.rig && cfg.rig.kind === 'row') {
    // a row: the displays left to right. Leave out the main display if there are more displays than screens.
    const n = cfg.rig.count;
    let pool = screens.slice();
    if (pool.length > n) pool = pool.filter((s) => !s.isPrimary);
    if (pool.length < n) return null;
    pool = pool.sort((a, b) => a.left - b.left).slice(0, n);
    return Object.fromEntries(pool.map((s, i) => ['s' + (i + 1), screenInfo(s)]));
  }
  const pool = screens.filter((s) => !s.isPrimary);
  const list = pool.length >= 3 ? pool : screens.slice();
  if (list.length < 3) return null;
  const wall = list.slice().sort((a, b) => b.width / b.height - a.width / a.height)[0];
  const rest = list.filter((s) => s !== wall).sort((a, b) => (a.top - b.top) || (a.left - b.left));
  return { wall: screenInfo(wall), ceiling: screenInfo(rest[0]), floor: screenInfo(rest[1]) };
}

// Calibration labels for one surface, drawn in window CSS pixels
export function drawSurfaceLabels(octx, n, r, cfg) {
  const c = cornersFor(n, cfg);
  const cx = r.x + r.w / 2, cy = r.y + r.h / 2;
  const big = Math.min(r.h * 0.2, r.w * 0.1);
  octx.strokeStyle = '#fff'; octx.lineWidth = Math.max(2, big * 0.04); octx.strokeRect(r.x + 2, r.y + 2, r.w - 4, r.h - 4);
  octx.textAlign = 'center'; octx.textBaseline = 'middle';
  const label = surfLabel(cfg, n).toUpperCase();
  let fs = big; octx.font = `700 ${fs}px system-ui, sans-serif`;
  while (fs > 8 && octx.measureText(label).width > r.w * 0.9) { fs -= 1; octx.font = `700 ${fs}px system-ui, sans-serif`; }
  octx.fillStyle = '#fff';
  octx.fillText(label, cx, cy - big * 0.25);
  octx.fillStyle = '#ffd27a'; octx.font = `600 ${big * 0.3}px system-ui, sans-serif`;
  if (cfg.rig && (cfg.rig.kind === 'row' || (cfg.rig.kind === 'curved' && /^w\d$/.test(n)))) { octx.fillText('Grid lines should line up from screen to screen', cx, cy + big * 0.6); return; }
  if (n === rigMaster(cfg)) { const t = 'Grid lines should run straight across both edges'; let f2 = big * 0.3; while (f2 > 7 && octx.measureText(t).width > r.w * 0.92) { f2 -= 1; octx.font = `600 ${f2}px system-ui, sans-serif`; } octx.fillText(t, cx, cy + big * 0.6); }
  else {
    const pts = [[c.pa, r.x, r.y + r.h], [c.pb, r.x + r.w, r.y + r.h], [c.pc, r.x, r.y], [c.pd, r.x + r.w, r.y]].filter((p) => Math.abs(p[0][2]) < 1e-6);
    if (pts.length === 2) {
      const tx = (pts[0][1] + pts[1][1]) / 2, ty = (pts[0][2] + pts[1][2]) / 2;
      const ang = Math.atan2(ty - cy, tx - cx);
      const L = Math.min(r.w, r.h) * 0.28;
      const bx = cx, by = cy + big * 0.7;
      const ax = bx + Math.cos(ang) * L, ay = by + Math.sin(ang) * L;
      octx.strokeStyle = '#ffd27a'; octx.lineWidth = Math.max(3, big * 0.07);
      octx.beginPath(); octx.moveTo(bx, by); octx.lineTo(ax, ay); octx.stroke();
      const hl = big * 0.25;
      octx.beginPath(); octx.moveTo(ax + Math.cos(ang) * hl * 0.6, ay + Math.sin(ang) * hl * 0.6);
      octx.lineTo(ax + Math.cos(ang + 2.4) * hl, ay + Math.sin(ang + 2.4) * hl);
      octx.lineTo(ax + Math.cos(ang - 2.4) * hl, ay + Math.sin(ang - 2.4) * hl); octx.closePath();
      octx.fillStyle = '#ffd27a'; octx.fill();
      octx.textAlign = 'left'; octx.fillText('towards wall', cx + big * 0.4, by);
    }
  }
  octx.font = `600 ${big * 0.24}px system-ui, sans-serif`; octx.fillStyle = '#9fd8ff';
  const corners = [[c.pc, r.x, r.y, 'left', 'top'], [c.pd, r.x + r.w, r.y, 'right', 'top'], [c.pa, r.x, r.y + r.h, 'left', 'bottom'], [c.pb, r.x + r.w, r.y + r.h, 'right', 'bottom']];
  for (const [p, x, y, ha, va] of corners) {
    const side = p[0] < 0 ? 'left' : 'right';
    const where = n === 'wall' ? (p[1] === 0 ? 'bottom' : 'top') : (Math.abs(p[2]) < 1e-6 ? 'wall edge' : 'open edge');
    octx.textAlign = ha; octx.textBaseline = va;
    octx.fillText(`${side}, ${where}`, x + (ha === 'left' ? 1 : -1) * big * 0.15, y + (va === 'top' ? 1 : -1) * big * 0.12);
  }
}

// ------------------------------------------------------------ merged canvas (ICE-style)
// The canvas is the room unfolded flat, in metres: X across (-W/2..W/2),
// Y from the floor's open edge (-D) through the wall (0..H) to the ceiling's open edge (H+D).
// ============================================================ merged canvas (ICE-style)
// The ceiling, wall and floor unfold into one tall canvas. Canvas units: u 0..1 left to right,
// v 0..1 from the ceiling's open edge (top) down to the floor's open edge (bottom).
export function canvasDims(cfg) {
  const rg = rigOf(cfg);
  if (rg.kind === 'halfcube') { const { W, H, D } = cfg.room; return { W, H, D, T: 2 * D + H }; }
  const fl = rg.kind === 'curved' ? rg.geo.floor : rg.kind === 'custom' && rg.bottoms.length ? rg.geo[rg.bottoms[0]] : null;
  return { W: rg.W, T: rg.T, H: rg.geo[rg.master].canvas[3] * rg.T, D: fl ? fl.canvas[3] * rg.T : 0 };
}
// ready-made places on the canvas: the whole thing, each screen, and 'main' (the wall or the middle screen)
export function presets(cfg) {
  const rg = rigOf(cfg);
  const P = { whole: { label: rg.kind === 'row' ? 'All screens' : 'Whole canvas', rect: [0, 0, 1, 1] } };
  for (const n of rg.names) P[n] = { label: surfLabel(cfg, n), rect: rg.geo[n].canvas.slice() };
  if (rg.kind === 'halfcube') { const { H, D, T } = canvasDims(cfg); P.wallfloor = { label: 'Wall + floor', rect: [0, D / T, 1, (H + D) / T] }; }
  if (rg.kind === 'curved' && rg.walls.length > 1) {
    const ws = rg.walls.map((n) => rg.geo[n].canvas);
    const x0 = Math.min(...ws.map((c) => c[0])), y0 = Math.min(...ws.map((c) => c[1]));
    const x1 = Math.max(...ws.map((c) => c[0] + c[2])), y1 = Math.max(...ws.map((c) => c[1] + c[3]));
    P.walls = { label: 'Whole wall', rect: [x0, y0, x1 - x0, y1 - y0] };
  }
  if (rg.kind === 'custom' && rg.side.length > 1) {
    const ws = rg.side.map((n) => rg.geo[n].canvas);
    const x0 = Math.min(...ws.map((c) => c[0])), y0 = Math.min(...ws.map((c) => c[1]));
    const x1 = Math.max(...ws.map((c) => c[0] + c[2])), y1 = Math.max(...ws.map((c) => c[1] + c[3]));
    P.walls = { label: cfg.rig.surfs.some((x) => x.group) ? 'Whole wall' : 'All upright screens', rect: [x0, y0, x1 - x0, y1 - y0] };
  }
  P.main = { ...(P.walls || P[rg.master]) };
  return P;
}
// the order the place buttons appear in
export function presetKeys(cfg) {
  const rg = rigOf(cfg);
  if (rg.kind === 'curved') return ['whole', ...(rg.walls.length > 1 ? ['walls'] : []), ...rg.names];
  if (rg.kind === 'custom') return ['whole', ...(rg.side.length > 1 ? ['walls'] : []), ...rg.names];
  return rg.kind === 'halfcube' ? ['whole', 'wall', 'wallfloor', 'floor', 'ceiling'] : ['whole', ...rg.names];
}
export const MODEL_DEFAULTS = {
  mode: 'showcase', size: 2.4, height: 1.3, distance: 3.2, autoRotate: true,
  scale: 1, speed: 1.6, light: 'studio', ground: true, exposure: 1,
};
export const MODEL_EXT = ['.glb', '.gltf', '.obj', '.fbx', '.stl', '.ply'];

let _idc = 0;
export function newId() { return 'L' + Date.now().toString(36) + (++_idc).toString(36) + Math.floor(Math.random() * 1e4).toString(36); }

// turn a library item into a new layer definition
export function layerFromItem(item, cfg) {
  const base = { id: newId(), name: item.name, src: item.src || null, url: item.url || null, files: item.files || null, media: item.media, visible: true, opacity: 1 };
  const P = presets(cfg);
  switch (item.kind) {
    case 'pano': return { ...base, type: 'pano', yaw: 0, pitch: 0, loop: true };
    case 'model': return { ...base, type: 'model', model: { ...MODEL_DEFAULTS } };
    case 'cube': return { ...base, type: 'cube' };
    case 'web': return { ...base, type: 'web', rect: P.main.rect.slice() };
    case 'web360': return { ...base, type: 'web', as: 'pano', yaw: 0, pitch: 0, rect: P.main.rect.slice() };
    case 'text': return { ...base, type: 'text', rect: [0.1, P.main.rect[1] + P.main.rect[3] * 0.3, 0.8, P.main.rect[3] * 0.4], fit: 'stretch', text: { value: item.value || 'Title', align: 'center', size: 0, bold: true, color: '#e6e6e6', panel: false } };
    case 'visual': return { ...base, src: null, type: 'visual', rect: P.whole.rect.slice(), fit: 'stretch', yaw: 0, pitch: 0, visual: { style: 'flow', fill: 'room', c1: '#0a1428', c2: '#2a6db0', c3: '#f0a860', speed: 50, scale: 50, intensity: 60, ...(item.graph ? { graph: item.graph } : {}) } };
    case 'colour': return { ...base, type: 'colour', rect: P.whole.rect.slice(), fit: 'stretch', colour: { mode: 'gradient', c1: '#1a2a44', c2: '#050505', angle: 180 } };
    case 'camera': return { ...base, type: 'camera', media: 'live', device: item.device || null, deviceLabel: item.deviceLabel || null, as: 'flat', rect: P.main.rect.slice(), fit: 'fit' };
    case 'screen': return { ...base, type: 'screen', media: 'live', source: item.source, as: 'flat', rect: P.main.rect.slice(), fit: 'fit' };
    case 'youtube': return { ...base, type: 'youtube', media: 'video', yt: item.yt, as: 'pano', proj: 'auto', stereo: 'auto', yaw: 0, pitch: 0, loop: true, autoName: true, rect: P.main.rect.slice(), fit: 'fit', glow: false };
    case 'slides': return { ...base, type: 'flat', media: 'slides', rect: (P[item.place] || P.main).rect.slice(), fit: P[item.place] && item.place !== 'wall' && item.place !== 'main' ? 'stretch' : 'fit', glow: false, slide: 0 };
    case 'flat': return { ...base, type: 'flat', rect: P.main.rect.slice(), fit: 'fit', glow: false, loop: true };
    default: return { ...base, type: 'auto', rect: P.main.rect.slice(), fit: 'fit', glow: false, loop: true, yaw: 0, pitch: 0 };
  }
}

// how much of the view a panorama covers, guessed from its shape (degrees across, degrees up/down)
export function panoCoverage(aspect) {
  if (!isFinite(aspect) || aspect <= 0) return [360, 180];
  if (Math.abs(aspect - 2) < 0.05) return [360, 180];          // full 360 (equirectangular)
  if (aspect > 2) return [360, Math.max(10, 360 / aspect)];     // wide panorama all the way round
  if (aspect >= 0.9) return [Math.min(360, 180 * aspect), 180]; // 180 degree video/photo and similar
  return [180, 180];
}

// how a 360 picture is packed. 'auto' guesses from the shape: YouTube streams 360 video as a cubemap in a 16:9 frame,
// a square 360 frame is usually 3D with the two eyes stacked top and bottom.
export function resolveProj(d, aspect, seen) {
  // seen: what the engine worked out from the picture itself ({ proj, stereo, rot }), or an older plain projection name
  const S = typeof seen === 'string' ? { proj: seen } : (seen || {});
  let proj = d.proj && d.proj !== 'auto' ? d.proj : 'equirect';
  let stereo = d.stereo && d.stereo !== 'auto' ? d.stereo : 'mono';
  if (!d.proj || d.proj === 'auto') {
    if (d.type === 'youtube' && aspect > 1.65 && aspect < 1.85) proj = S.proj || 'eac';
    else if (d.type === 'youtube' && S.proj) proj = S.proj;
  }
  if (!d.stereo || d.stereo === 'auto') {
    if (S.stereo) stereo = S.stereo;
    else if (proj === 'equirect' && aspect > 0.9 && aspect < 1.1 && (d.type === 'youtube' || d.folder360)) stereo = 'tb';
  }
  const eyeAspect = stereo === 'tb' ? aspect * 2 : stereo === 'sbs' ? aspect / 2 : aspect;
  // turn: quarter turns the picture is rotated by. YouTube's 3D cubemaps have each eye turned a quarter turn
  // anticlockwise, so they read as narrower than tall.
  let rot = d.rot !== undefined && d.rot !== 'auto' ? (+d.rot || 0) : (S.rot !== undefined ? S.rot : (proj === 'eac' && eyeAspect < 1 ? 1 : 0));
  rot = ((rot % 4) + 4) % 4;
  return { proj, stereo, eyeAspect, rot };
}
export function youtubeId(url) {
  const m = String(url || '').match(/(?:youtu\.be\/|youtube(?:-nocookie)?\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/|v\/))([A-Za-z0-9_-]{11})/);
  if (m) return m[1];
  return /^[A-Za-z0-9_-]{11}$/.test(String(url || '').trim()) ? String(url).trim() : null;
}

// cues as steps: a layer shows in the steps listed in its 'steps', or in every step when it has none
export function inStep(l, step) { return !Array.isArray(l.steps) || !l.steps.length || l.steps.includes(step); }
