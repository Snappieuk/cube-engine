// Matching displays to screens, the screen labels, and the place presets.
import { rigMaster, rigNames, rigOf, screenBand, screenLabel } from './room.js';
import { cornersFor } from './canvaslayout.js';
import { screenKey } from './layers.js';

export function screenInfo(display) {
  return { key: screenKey(display), label: display.label || '', left: display.left, top: display.top, width: display.width, height: display.height, dpr: display.devicePixelRatio || 1, primary: !!display.isPrimary, num: display.num || 0 };
}
// find the live ScreenDetailed that matches a saved screen
export function matchScreen(screens, saved) {
  if (!saved) return null;
  return screens.find((screen) => screenKey(screen) === saved.key)
    || screens.find((display) => display.label && display.label === saved.label && display.width === saved.width && display.height === saved.height)
    || null;
}
// best guess: wall = widest non-primary screen, then ceiling above floor (or left of it)
export function autoAssign(screens, settings) {
  if (settings && settings.rig && settings.rig.kind === 'custom') {
    // ceilings from the top displays, floors from the bottom ones, the upright screens left to right.
    // Screens in a group share one display.
    const rg = rigOf(settings), surfs = settings.rig.surfs;
    const units = [];
    for (const x of surfs) { const k = x.group || x.n; let u = units.find((q) => q.k === k); if (!u) units.push(u = { k, names: [], band: screenBand(x) }); u.names.push(x.n); }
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
  if (settings && settings.rig && settings.rig.kind === 'curved') {
    // ceiling at the top, walls in the middle row left to right, floor at the bottom
    const names = rigNames(settings), n = names.length;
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
  if (settings && settings.rig && settings.rig.kind === 'row') {
    // a row: the displays left to right. Leave out the main display if there are more displays than screens.
    const n = settings.rig.count;
    let pool = screens.slice();
    if (pool.length > n) pool = pool.filter((s) => !s.isPrimary);
    if (pool.length < n) return null;
    pool = pool.sort((a, b) => a.left - b.left).slice(0, n);
    return Object.fromEntries(pool.map((s, i) => ['s' + (i + 1), screenInfo(s)]));
  }
  const pool = screens.filter((screen) => !screen.isPrimary);
  const list = pool.length >= 3 ? pool : screens.slice();
  if (list.length < 3) return null;
  const wall = list.slice().sort((a, b) => b.width / b.height - a.width / a.height)[0];
  const rest = list.filter((s) => s !== wall).sort((a, b) => (a.top - b.top) || (a.left - b.left));
  return { wall: screenInfo(wall), ceiling: screenInfo(rest[0]), floor: screenInfo(rest[1]) };
}

// Calibration labels for one surface, drawn in window CSS pixels
export function drawSurfaceLabels(overlayContext, n, r, settings) {
  const c = cornersFor(n, settings);
  const cx = r.x + r.w / 2, cy = r.y + r.h / 2;
  const big = Math.min(r.h * 0.2, r.w * 0.1);
  overlayContext.strokeStyle = '#fff'; overlayContext.lineWidth = Math.max(2, big * 0.04); overlayContext.strokeRect(r.x + 2, r.y + 2, r.w - 4, r.h - 4);
  overlayContext.textAlign = 'center'; overlayContext.textBaseline = 'middle';
  const label = screenLabel(settings, n).toUpperCase();
  let fs = big; overlayContext.font = `700 ${fs}px system-ui, sans-serif`;
  while (fs > 8 && overlayContext.measureText(label).width > r.w * 0.9) { fs -= 1; overlayContext.font = `700 ${fs}px system-ui, sans-serif`; }
  overlayContext.fillStyle = '#fff';
  overlayContext.fillText(label, cx, cy - big * 0.25);
  overlayContext.fillStyle = '#ffd27a'; overlayContext.font = `600 ${big * 0.3}px system-ui, sans-serif`;
  if (settings.rig && (settings.rig.kind === 'row' || (settings.rig.kind === 'curved' && /^w\d$/.test(n)))) { overlayContext.fillText('Grid lines should line up from screen to screen', cx, cy + big * 0.6); return; }
  if (n === rigMaster(settings)) { const t = 'Grid lines should run straight across both edges'; let f2 = big * 0.3; while (f2 > 7 && overlayContext.measureText(t).width > r.w * 0.92) { f2 -= 1; overlayContext.font = `600 ${f2}px system-ui, sans-serif`; } overlayContext.fillText(t, cx, cy + big * 0.6); }
  else {
    const pts = [[c.pa, r.x, r.y + r.h], [c.pb, r.x + r.w, r.y + r.h], [c.pc, r.x, r.y], [c.pd, r.x + r.w, r.y]].filter((p) => Math.abs(p[0][2]) < 1e-6);
    if (pts.length === 2) {
      const tx = (pts[0][1] + pts[1][1]) / 2, ty = (pts[0][2] + pts[1][2]) / 2;
      const ang = Math.atan2(ty - cy, tx - cx);
      const L = Math.min(r.w, r.h) * 0.28;
      const bx = cx, by = cy + big * 0.7;
      const ax = bx + Math.cos(ang) * L, ay = by + Math.sin(ang) * L;
      overlayContext.strokeStyle = '#ffd27a'; overlayContext.lineWidth = Math.max(3, big * 0.07);
      overlayContext.beginPath(); overlayContext.moveTo(bx, by); overlayContext.lineTo(ax, ay); overlayContext.stroke();
      const hl = big * 0.25;
      overlayContext.beginPath(); overlayContext.moveTo(ax + Math.cos(ang) * hl * 0.6, ay + Math.sin(ang) * hl * 0.6);
      overlayContext.lineTo(ax + Math.cos(ang + 2.4) * hl, ay + Math.sin(ang + 2.4) * hl);
      overlayContext.lineTo(ax + Math.cos(ang - 2.4) * hl, ay + Math.sin(ang - 2.4) * hl); overlayContext.closePath();
      overlayContext.fillStyle = '#ffd27a'; overlayContext.fill();
      overlayContext.textAlign = 'left'; overlayContext.fillText('towards wall', cx + big * 0.4, by);
    }
  }
  overlayContext.font = `600 ${big * 0.24}px system-ui, sans-serif`; overlayContext.fillStyle = '#9fd8ff';
  const corners = [[c.pc, r.x, r.y, 'left', 'top'], [c.pd, r.x + r.w, r.y, 'right', 'top'], [c.pa, r.x, r.y + r.h, 'left', 'bottom'], [c.pb, r.x + r.w, r.y + r.h, 'right', 'bottom']];
  for (const [p, x, y, ha, va] of corners) {
    const side = p[0] < 0 ? 'left' : 'right';
    const where = n === 'wall' ? (p[1] === 0 ? 'bottom' : 'top') : (Math.abs(p[2]) < 1e-6 ? 'wall edge' : 'open edge');
    overlayContext.textAlign = ha; overlayContext.textBaseline = va;
    overlayContext.fillText(`${side}, ${where}`, x + (ha === 'left' ? 1 : -1) * big * 0.15, y + (va === 'top' ? 1 : -1) * big * 0.12);
  }
}

// The canvas is the room unfolded flat, in metres: X across (-W/2..W/2),
// Y from the floor's open edge (-D) through the wall (0..H) to the ceiling's open edge (H+D).
// The ceiling, wall and floor unfold into one tall canvas. Canvas units: u 0..1 left to right,
// v 0..1 from the ceiling's open edge (top) down to the floor's open edge (bottom).
export function canvasDims(settings) {
  const rg = rigOf(settings);
  if (rg.kind === 'halfcube') { const { W, H, D } = settings.room; return { W, H, D, T: 2 * D + H }; }
  const fl = rg.kind === 'curved' ? rg.geo.floor : rg.kind === 'custom' && rg.bottoms.length ? rg.geo[rg.bottoms[0]] : null;
  return { W: rg.W, T: rg.T, H: rg.geo[rg.master].canvas[3] * rg.T, D: fl ? fl.canvas[3] * rg.T : 0 };
}
// ready-made places on the canvas: the whole thing, each screen, and 'main' (the wall or the middle screen)
export function presets(settings) {
  const rg = rigOf(settings);
  const P = { whole: { label: rg.kind === 'row' ? 'All screens' : 'Whole canvas', rect: [0, 0, 1, 1] } };
  for (const screenName of rg.names) P[screenName] = { label: screenLabel(settings, screenName), rect: rg.geo[screenName].canvas.slice() };
  if (rg.kind === 'halfcube') { const { H, D, T } = canvasDims(settings); P.wallfloor = { label: 'Wall + floor', rect: [0, D / T, 1, (H + D) / T] }; }
  if (rg.kind === 'curved' && rg.walls.length > 1) {
    const ws = rg.walls.map((screenName) => rg.geo[screenName].canvas);
    const x0 = Math.min(...ws.map((c) => c[0])), y0 = Math.min(...ws.map((c) => c[1]));
    const x1 = Math.max(...ws.map((c) => c[0] + c[2])), y1 = Math.max(...ws.map((c) => c[1] + c[3]));
    P.walls = { label: 'Whole wall', rect: [x0, y0, x1 - x0, y1 - y0] };
  }
  if (rg.kind === 'custom' && rg.side.length > 1) {
    const ws = rg.side.map((screenName) => rg.geo[screenName].canvas);
    const x0 = Math.min(...ws.map((c) => c[0])), y0 = Math.min(...ws.map((c) => c[1]));
    const x1 = Math.max(...ws.map((c) => c[0] + c[2])), y1 = Math.max(...ws.map((c) => c[1] + c[3]));
    P.walls = { label: settings.rig.surfs.some((x) => x.group) ? 'Whole wall' : 'All upright screens', rect: [x0, y0, x1 - x0, y1 - y0] };
  }
  P.main = { ...(P.walls || P[rg.master]) };
  return P;
}
// the order the place buttons appear in
export function presetKeys(settings) {
  const rg = rigOf(settings);
  if (rg.kind === 'curved') return ['whole', ...(rg.walls.length > 1 ? ['walls'] : []), ...rg.names];
  if (rg.kind === 'custom') return ['whole', ...(rg.side.length > 1 ? ['walls'] : []), ...rg.names];
  return rg.kind === 'halfcube' ? ['whole', 'wall', 'wallfloor', 'floor', 'ceiling'] : ['whole', ...rg.names];
}
