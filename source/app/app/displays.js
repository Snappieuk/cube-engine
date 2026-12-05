// The displays connected to the PC, and how the canvas windows are laid over them.
'use strict';
const { screen } = require('electron');

const SURFS = ['ceiling', 'wall', 'floor'];
// the numbers Windows gives the displays (Settings > Display), read from \\.\DISPLAYn by position in physical pixels
let winNums = new Map();
function readWindowsNumbers() {
  if (process.platform !== 'win32') return;
  const ps = "Add-Type -TypeDefinition 'using System.Runtime.InteropServices; public class Dpi { [DllImport(\"user32.dll\")] public static extern bool SetProcessDPIAware(); }'; [Dpi]::SetProcessDPIAware() | Out-Null; Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.Screen]::AllScreens | ForEach-Object { $_.DeviceName + '|' + $_.Bounds.X + '|' + $_.Bounds.Y }";
  require('child_process').execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], { windowsHide: true, timeout: 8000 }, (err, out) => {
    if (err || !out) return;
    const m = new Map();
    for (const line of String(out).split(/\r?\n/)) { const [dev, x, y] = line.trim().split('|'); const n = /DISPLAY(\d+)/i.exec(dev || ''); if (n) m.set(`${+x},${+y}`, +n[1]); }
    if (m.size) winNums = m;
  });
}
function winNumber(d) {
  if (!winNums.size) return 0;
  try { const r = screen.dipToScreenRect(null, d.bounds); return winNums.get(`${r.x},${r.y}`) || 0; } catch (e) { return 0; }
}
function displays() {
  if (process.env.CUBE_FAKE_DISPLAYS) return JSON.parse(process.env.CUBE_FAKE_DISPLAYS);
  const prim = screen.getPrimaryDisplay().id;
  return screen.getAllDisplays().map((d, i) => ({
    id: d.id, label: d.label || `Display ${i + 1}`, left: d.bounds.x, top: d.bounds.y, width: d.bounds.width, height: d.bounds.height,
    availLeft: d.workArea.x, availTop: d.workArea.y, availWidth: d.workArea.width, availHeight: d.workArea.height,
    devicePixelRatio: d.scaleFactor, isPrimary: d.id === prim, num: winNumber(d), refresh: Math.round(d.displayFrequency || 0),
    // where the display really is, in physical pixels. Windows scaling (125%, 150%...) makes the sizes above smaller
    // than this, and with different scaling on different displays they no longer line up edge to edge.
    phys: screen.dipToScreenRect(null, d.bounds),
  }));
}
// a display's rectangle in physical pixels (the test displays have no scaling, so theirs is the same either way)
const physOf = (d) => d.phys || { x: d.left, y: d.top, width: d.width, height: d.height };
const keyOf = (s) => `${s.left},${s.top},${s.width}x${s.height}`;
function matchDisplay(list, saved) {
  if (!saved) return null;
  return list.find((d) => keyOf(d) === saved.key) || list.find((d) => d.label && d.label === saved.label && d.width === saved.width && d.height === saved.height) || null;
}
// The canvas covers every assigned display. Displays that touch share one window; when they don't all touch (an unused
// display between them, or a gap) each group gets its own window, so nothing is ever drawn on a display that isn't part
// of the setup. The window holding the main screen leads: it plays the sound and keeps the web pages.
function canvasPlan(cfg) {
  const list = displays();
  // the screens of the display setup: the half-cube's three surfaces, or a row of screens s1, s2, ...
  const rig = cfg.rig || {};
  const n = Math.min(6, Math.max(1, Math.round(+rig.count || 3)));
  const nw = Math.min(4, Math.max(1, Math.round(+rig.walls || 2)));
  const custom = rig.kind === 'custom' && Array.isArray(rig.surfs) ? rig.surfs.map((x) => x && x.n).filter(Boolean) : null;
  const names = custom && custom.length ? custom : rig.kind === 'row' ? Array.from({ length: n }, (_, i) => 's' + (i + 1))
    : rig.kind === 'curved' ? [...(rig.ceiling !== false ? ['ceiling'] : []), ...Array.from({ length: nw }, (_, i) => 'w' + (i + 1)), ...(rig.floor !== false ? ['floor'] : [])]
    : SURFS;
  const master = custom && custom.length ? (custom.includes(rig.master) ? rig.master : custom[0]) : rig.kind === 'row' ? 's' + (Math.floor((n - 1) / 2) + 1) : rig.kind === 'curved' ? 'w' + (Math.floor((nw - 1) / 2) + 1) : 'wall';
  const roles = cfg.layout === 'tiled' ? [master] : names;
  const pairs = roles.map((r) => [r, matchDisplay(list, cfg.screens && cfg.screens[r])]);
  const found = [...new Set(pairs.map((p) => p[1]).filter(Boolean))];
  // until every screen of the setup has a display, the canvas is a normal window on the main display
  if (pairs.some((p) => !p[1])) {
    const p = list.find((d) => d.isPrimary) || list[0] || { left: 0, top: 0, width: 1280, height: 720 };
    const w = Math.round(p.width * 0.6), h = Math.round(w * (cfg.layout === 'tiled' ? 9 / 16 : 0.5625));
    return { framed: true, groups: [{ x: p.left + 60, y: p.top + 60, width: w, height: h, framed: true, lead: true, assigned: [] }] };
  }
  // displays that touch (edges or corners) go in one group
  // measured in physical pixels, so displays with different Windows scaling still count as touching
  const touch = (da, db) => { const a = physOf(da), b = physOf(db); return a.x <= b.x + b.width && b.x <= a.x + a.width && a.y <= b.y + b.height && b.y <= a.y + a.height; };
  const sets = found.map((d) => [d]);
  for (let merged = true; merged;) {
    merged = false;
    for (let i = 0; i < sets.length && !merged; i++) for (let j = i + 1; j < sets.length && !merged; j++) {
      if (sets[i].some((a) => sets[j].some((b) => touch(a, b)))) { sets[i].push(...sets.splice(j, 1)[0]); merged = true; }
    }
  }
  // One window covers the whole rectangle round its displays. If a display that isn't part of the setup lies inside
  // that rectangle, the window would cover it, so that group is split into one window for each of its displays.
  // (Cutting the unwanted part out of one window's shape also works, but Windows then draws the window very slowly.)
  const rectRound = (ds) => { const r = ds.map(physOf); const x0 = Math.min(...r.map((q) => q.x)), y0 = Math.min(...r.map((q) => q.y)); return { x0, y0, x1: Math.max(...r.map((q) => q.x + q.width)), y1: Math.max(...r.map((q) => q.y + q.height)) }; };
  const coversOther = (ds) => { const b = rectRound(ds); return list.some((d) => { const r = physOf(d); return !ds.includes(d) && r.x < b.x1 && r.x + r.width > b.x0 && r.y < b.y1 && r.y + r.height > b.y0; }); };
  for (let i = sets.length - 1; i >= 0; i--) if (sets[i].length > 1 && coversOther(sets[i])) sets.splice(i, 1, ...sets[i].map((d) => [d]));
  const leadDisp = (pairs.find((p) => p[0] === master) || pairs[0])[1];
  const groups = sets.map((ds) => {
    const x0 = Math.min(...ds.map((d) => d.left)), y0 = Math.min(...ds.map((d) => d.top));
    const x1 = Math.max(...ds.map((d) => d.left + d.width)), y1 = Math.max(...ds.map((d) => d.top + d.height));
    // the rectangle the window has to cover, in physical pixels: this is what it is fitted to (see fitCanvas)
    const px0 = Math.min(...ds.map((d) => physOf(d).x)), py0 = Math.min(...ds.map((d) => physOf(d).y));
    const px1 = Math.max(...ds.map((d) => physOf(d).x + physOf(d).width)), py1 = Math.max(...ds.map((d) => physOf(d).y + physOf(d).height));
    const g = { x: x0, y: y0, width: x1 - x0, height: y1 - y0, phys: { x: px0, y: py0, width: px1 - px0, height: py1 - py0 }, framed: false,
      lead: ds.includes(leadDisp), coversMain: ds.some((d) => d.isPrimary), assigned: pairs.filter((p) => ds.includes(p[1])) };
    return g;
  });
  groups.sort((a, b) => (b.lead - a.lead) || (a.x - b.x));   // the lead is group 0
  return { framed: false, groups };
}
// Where each assigned display sits inside its canvas window, as fractions of the window. Worked out in physical
// pixels, so it stays right when the displays use different scaling (their DIP coordinates don't line up then).
const FAKE_DISPLAYS = !!process.env.CUBE_FAKE_DISPLAYS;   // made-up displays, for tests
const rectOf = (d) => ({ x: d.left, y: d.top, width: d.width, height: d.height });
function placementOf(c) {
  if (!c.win || c.win.isDestroyed() || c.g.framed) return null;
  const wb = c.win.getContentBounds();
  const w = FAKE_DISPLAYS ? wb : screen.dipToScreenRect(c.win, wb);
  const out = {};
  for (const [n, d] of c.g.assigned) {
    const p = FAKE_DISPLAYS ? rectOf(d) : screen.dipToScreenRect(null, rectOf(d));
    out[n] = [(p.x - w.x) / w.width, (p.y - w.y) / w.height, p.width / w.width, p.height / w.height];
  }
  return { place: out, dip: [wb.width, wb.height] };
}

module.exports = { FAKE_DISPLAYS, readWindowsNumbers, displays, physOf, canvasPlan, placementOf };
