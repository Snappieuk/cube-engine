// Engine³ (formerly Cube Engine) desktop app (Electron). The data folder keeps its old name so nothing moves.
// - Built-in server for the engine pages, content library, config and sessions (no Python needed).
// - Control window on the main display.
// - Canvas window: one borderless window spanning the three cube displays, like Igloo Core Engine's canvas.
// - Web page layers rendered off-screen and drawn onto the canvas like any other picture.
'use strict';
const { app, BrowserWindow, screen, ipcMain, Menu, shell, nativeImage, desktopCapturer, globalShortcut } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const { startServer } = require('./server');
const { createUpdater } = require('./updater');

if (!app.requestSingleInstanceLock()) { app.quit(); process.exit(0); }
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
app.commandLine.appendSwitch('ignore-gpu-blocklist');
app.commandLine.appendSwitch('disable-renderer-backgrounding');
app.commandLine.appendSwitch('disable-background-timer-throttling');
// YouTube layers: the canvas window reads the video inside YouTube's own embedded player, like Igloo's YouTube player does.
// That needs the embed in the same process as the canvas page, and the canvas window's same-origin wall turned off.
app.commandLine.appendSwitch('disable-site-isolation-trials');
// No throttling of the hidden players behind the canvas (YouTube's player feeds its video from timers), and none for
// a canvas window that Windows thinks is covered
app.commandLine.appendSwitch('disable-backgrounding-occluded-windows');
app.commandLine.appendSwitch('disable-features', 'IsolateOrigins,site-per-process,WebRtcHideLocalIpsWithMdns,CalculateNativeWinOcclusion,ThrottleUnimportantFrameTimers,IntensiveWakeUpThrottling,ThrottleDisplayNoneAndVisibilityHiddenCrossOriginIframes,ThrottleOffscreenAnimatingSvgImages,BackgroundVideoTrackOptimization');
// a plain Chrome user agent, so YouTube treats the app like a normal browser
{
  const osPart = process.platform === 'win32' ? 'Windows NT 10.0; Win64; x64' : process.platform === 'darwin' ? 'Macintosh; Intel Mac OS X 10_15_7' : 'X11; Linux x86_64';
  app.userAgentFallback = `Mozilla/5.0 (${osPart}) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${process.versions.chrome} Safari/537.36`;
}
if (process.env.CUBE_DEBUG_PORT) app.commandLine.appendSwitch('remote-debugging-port', process.env.CUBE_DEBUG_PORT);

const ENGINE = path.join(__dirname, 'engine');
const SAMPLES = path.join(__dirname, 'samples');
const PRELOAD = path.join(__dirname, 'preload.js');
const SURFS = ['ceiling', 'wall', 'floor'];

// ------------------------------------------------------------ data folder (content, sessions, config)
function pickDataDir() {
  if (process.env.CUBE_DATA) return process.env.CUBE_DATA;
  const beside = app.isPackaged ? path.join(path.dirname(process.execPath), 'data') : path.join(__dirname, '..', 'data');
  try { fs.mkdirSync(beside, { recursive: true }); fs.accessSync(beside, fs.constants.W_OK); return beside; } catch (e) { /* not writable */ }
  return path.join(app.getPath('documents'), 'Cube Engine');
}
function seedData(dataDir) {
  for (const sub of ['content', 'sessions']) {
    const dst = path.join(dataDir, sub), src = path.join(SAMPLES, sub);
    if (!fs.existsSync(dst) && fs.existsSync(src)) fs.cpSync(src, dst, { recursive: true });
  }
  // samples added in later versions are copied in once, so a sample someone deleted does not come back
  const NEW_SAMPLES = ['slides/Cube template example'];
  const mark = path.join(dataDir, 'content', '.samples.json');
  let offered = null;
  try { offered = JSON.parse(fs.readFileSync(mark, 'utf8')); } catch (e) { offered = null; }
  const all = [];
  try {
    for (const f of fs.readdirSync(path.join(SAMPLES, 'content'))) {
      for (const n of fs.readdirSync(path.join(SAMPLES, 'content', f))) all.push(f + '/' + n);
    }
  } catch (e) { /* no samples */ }
  if (!offered) offered = all.filter((x) => !NEW_SAMPLES.includes(x));
  for (const x of all) {
    if (offered.includes(x)) continue;
    const dst = path.join(dataDir, 'content', x);
    try { if (!fs.existsSync(dst)) fs.cpSync(path.join(SAMPLES, 'content', x), dst, { recursive: true }); } catch (e) { /* skip */ }
    offered.push(x);
  }
  try { fs.writeFileSync(mark, JSON.stringify(offered)); } catch (e) { /* read-only */ }
  const cfgFile = path.join(dataDir, 'config.json');
  if (!fs.existsSync(cfgFile)) fs.writeFileSync(cfgFile, JSON.stringify({ layout: 'span', perf: 'balanced' }, null, 2));
}
const DATA = pickDataDir();
let srv = null;
const loadConfig = () => { try { return JSON.parse(fs.readFileSync(path.join(DATA, 'config.json'), 'utf8')); } catch (e) { return {}; } };

// ------------------------------------------------------------ displays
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
    devicePixelRatio: d.scaleFactor, isPrimary: d.id === prim, num: winNumber(d),
  }));
}
const keyOf = (s) => `${s.left},${s.top},${s.width}x${s.height}`;
function matchDisplay(list, saved) {
  if (!saved) return null;
  return list.find((d) => keyOf(d) === saved.key) || list.find((d) => d.label && d.label === saved.label && d.width === saved.width && d.height === saved.height) || null;
}
// the canvas window covers every assigned cube display (or just the wall display in tiled mode)
function canvasBounds(cfg) {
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
  const found = pairs.map((p) => p[1]).filter(Boolean);
  // until every screen of the setup has a display, the canvas is a normal window on the main display
  if (found.length < roles.length) {
    const p = list.find((d) => d.isPrimary) || list[0] || { left: 0, top: 0, width: 1280, height: 720 };
    const w = Math.round(p.width * 0.6), h = Math.round(w * (cfg.layout === 'tiled' ? 9 / 16 : 0.5625));
    return { x: p.left + 60, y: p.top + 60, width: w, height: h, framed: true };
  }
  const x0 = Math.min(...found.map((d) => d.left)), y0 = Math.min(...found.map((d) => d.top));
  const x1 = Math.max(...found.map((d) => d.left + d.width)), y1 = Math.max(...found.map((d) => d.top + d.height));
  // on a desk setup the canvas can cover the main display too: then it must not stay on top of the control panel
  const out = { x: x0, y: y0, width: x1 - x0, height: y1 - y0, framed: false, coversMain: found.some((d) => d.isPrimary), assigned: pairs };
  // a display that isn't part of the setup but sits inside that rectangle (or a gap between displays) is cut out of the window,
  // so the canvas only appears on the assigned displays
  const inside = (d) => d.left < x1 && d.left + d.width > x0 && d.top < y1 && d.top + d.height > y0;
  const area = found.reduce((a, d) => a + d.width * d.height, 0);
  out.cut = list.some((d) => !found.includes(d) && inside(d)) || area < out.width * out.height;
  return out;
}
// Where each assigned display sits inside the canvas window, as fractions of the window. Worked out in physical
// pixels, so it stays right when the displays use different scaling (their DIP coordinates don't line up then).
const FAKE = !!process.env.CUBE_FAKE_DISPLAYS;
const rectOf = (d) => ({ x: d.left, y: d.top, width: d.width, height: d.height });
function canvasPlacement(b) {
  if (!canvasWin || canvasWin.isDestroyed() || !b || b.framed) return null;
  const wb = canvasWin.getContentBounds();
  const w = FAKE ? wb : screen.dipToScreenRect(canvasWin, wb);
  const out = {};
  for (const [n, d] of b.assigned) {
    const p = FAKE ? rectOf(d) : screen.dipToScreenRect(null, rectOf(d));
    out[n] = [(p.x - w.x) / w.width, (p.y - w.y) / w.height, p.width / w.width, p.height / w.height];
  }
  return { place: out, dip: [wb.width, wb.height] };
}
let placement = null;

// ------------------------------------------------------------ windows
let controlWin = null, canvasWin = null, canvasKey = '';
function createControl() {
  const p = displays().find((d) => d.isPrimary);
  controlWin = new BrowserWindow({
    width: 1440, height: 900, x: p ? p.left + 40 : undefined, y: p ? p.top + 30 : undefined,
    backgroundColor: '#0d0d0d', title: 'Engine³', autoHideMenuBar: true, show: false, icon: path.join(__dirname, 'icon.png'),
    // our own grey title bar: the page draws it, Windows draws the minimise, maximise and close buttons in matching colours
    titleBarStyle: 'hidden', titleBarOverlay: { color: '#0e0e0e', symbolColor: '#cdcdcd', height: 34 },
    // the preview inside the control panel runs YouTube and 360 pages from other sites while the canvas is closed.
    // It is a frame of this window and draws web pages the same way the canvas does, so the bridge reaches frames too
    // (the bridge itself only opens for the app's own pages).
    webPreferences: { preload: PRELOAD, contextIsolation: true, sandbox: true, nodeIntegrationInSubFrames: true, backgroundThrottling: false, webSecurity: false, autoplayPolicy: 'no-user-gesture-required' },
  });
  controlWin.removeMenu();
  controlWin.loadURL(`http://localhost:${srv.port}/control?shell=1${process.env.CUBE_YT_BASE ? '&ytbase=' + encodeURIComponent(process.env.CUBE_YT_BASE) : ''}`);   // ytbase: testing only
  controlWin.once('ready-to-show', () => controlWin.show());
  controlWin.on('closed', () => { controlWin = null; app.quit(); });
}
function openCanvas(quiet) {
  const wasHidden = !!(quiet && canvasWin && !canvasWin.isDestroyed() && !canvasWin.isVisible());
  const cfg = loadConfig();
  const b = canvasBounds(cfg);
  const aa = cfg.perf === 'fastest' ? 0 : 1;
  const role = cfg.layout === 'tiled' ? 'main' : 'span';
  const key = JSON.stringify([b, aa, role]);
  if (canvasWin && !canvasWin.isDestroyed()) {
    if (key === canvasKey) { if (!quiet) { canvasWin.show(); canvasWin.focus(); if (!b.framed) fitCanvas(b); } return canvasState(); }
    canvasWin.destroy();
  }
  canvasKey = key;
  canvasWin = new BrowserWindow({
    x: b.x, y: b.y, width: b.width, height: b.height,
    frame: b.framed, resizable: b.framed, movable: b.framed, enableLargerThanScreen: true, hasShadow: false, roundedCorners: false,
    backgroundColor: '#000000', skipTaskbar: !b.framed && !b.coversMain, alwaysOnTop: !b.framed && !b.coversMain, show: false, title: 'Engine³ – Canvas', autoHideMenuBar: true,
    webPreferences: { preload: PRELOAD, contextIsolation: true, sandbox: true, backgroundThrottling: false, autoplayPolicy: 'no-user-gesture-required', webSecurity: false },
  });
  canvasWin.removeMenu();
  if (!b.framed) canvasWin.setBounds({ x: b.x, y: b.y, width: b.width, height: b.height });
  const ytb = process.env.CUBE_YT_BASE ? '&ytbase=' + encodeURIComponent(process.env.CUBE_YT_BASE) : '';
  canvasWin.loadURL(`http://localhost:${srv.port}/output?role=${role}&aa=${aa}&shell=1${ytb}`);
  canvasWin.once('ready-to-show', () => { if (!wasHidden) canvasWin.show(); if (!b.framed) fitCanvas(b); });
  if (!b.framed) {
    // Windows keeps its taskbar above ordinary always-on-top windows, so the canvas sits at the screen-saver level.
    // When the canvas also covers the main display, it only does that while it has focus, so the control panel can still come forward.
    if (!b.coversMain) canvasWin.setAlwaysOnTop(true, 'screen-saver');
    else {
      canvasWin.on('focus', () => { if (canvasWin && !canvasWin.isDestroyed()) canvasWin.setAlwaysOnTop(true, 'screen-saver'); });
      canvasWin.on('blur', () => { if (canvasWin && !canvasWin.isDestroyed()) canvasWin.setAlwaysOnTop(false); });
    }
  }
  canvasWin.on('closed', () => { canvasWin = null; canvasKey = ''; sweepWeb(); });
  return canvasState();
}
// a window across displays with different scaling can come out the wrong size the first time:
// set the bounds again until Windows agrees, so no strip of a display is left uncovered
function fitCanvas(b) {
  let tries = 0;
  const fix = () => {
    if (!canvasWin || canvasWin.isDestroyed()) return;
    const g = canvasWin.getBounds();
    if (g.x !== b.x || g.y !== b.y || g.width !== b.width || g.height !== b.height) { canvasWin.setPosition(b.x, b.y); canvasWin.setBounds({ x: b.x, y: b.y, width: b.width, height: b.height }); }
    placement = canvasPlacement(b);
    // a display that isn't part of the setup but sits inside the window (or a gap between displays) is cut out of it,
    // so the canvas only appears on the assigned displays
    if (placement && b.cut && canvasWin.setShape) {
      const [W, H] = placement.dip;
      const rects = Object.values(placement.place).map(([x, y, w, h]) => {
        const l = Math.max(0, Math.floor(x * W)), t = Math.max(0, Math.floor(y * H));
        return { x: l, y: t, width: Math.ceil((x + w) * W) - l, height: Math.ceil((y + h) * H) - t };
      });
      try { canvasWin.setShape(rects); } catch (e) { /* not supported here */ }
    }
    if (placement) canvasWin.webContents.send('shell:placement', placement.place);
    if (++tries < 6) setTimeout(fix, tries * 150);
  };
  fix();
}
function closeCanvas() { if (canvasWin && !canvasWin.isDestroyed()) canvasWin.destroy(); canvasWin = null; canvasKey = ''; return canvasState(); }
function canvasState() {
  const open = !!(canvasWin && !canvasWin.isDestroyed());
  return { open, visible: open && canvasWin.isVisible(), bounds: open ? canvasWin.getBounds() : null };
}
function refreshCanvasBounds() {
  if (controlWin) controlWin.webContents.send('shell:displays-changed');
  if (canvasWin && !canvasWin.isDestroyed()) openCanvas(true);
}

// ------------------------------------------------------------ web page layers (rendered off-screen, drawn on the canvas)
// The canvas window and the preview each ask for their own pages; a page belongs to the frame that made it and its
// pictures go back to that frame only.
const webs = new Map();   // owner:id -> { win, w, h, owner }
const frameKey = (f) => f.processId + '.' + f.routingId;
const alive = (f) => { try { return !!f && !f.detached && !(f.isDestroyed && f.isDestroyed()); } catch (e) { return false; } };
const webOf = (ev, id) => webs.get(frameKey(ev.senderFrame) + ':' + id);
// pages are drawn at the pixel size they cover on the displays, up to 10240 x 5120 (about 20 million pixels)
function webSize(width, height) {
  let w = Math.max(160, Math.round(width)), h = Math.max(120, Math.round(height));
  const f = Math.min(1, 10240 / w, 5120 / h, Math.sqrt(2.0e7 / (w * h)));
  return [Math.round(w * f), Math.round(h * f)];
}
function createWeb(owner, { id, url, width, height, zoom }) {
  const key = frameKey(owner) + ':' + id;
  destroyWeb(key);
  const [w, h] = webSize(width, height);
  const win = new BrowserWindow({
    show: false, width: w, height: h, useContentSize: true, frame: false, enableLargerThanScreen: true,
    webPreferences: { offscreen: true, backgroundThrottling: false, contextIsolation: true, sandbox: true, autoplayPolicy: 'no-user-gesture-required' },
  });
  const entry = { win, w, h, full: true, zoom: zoom || 1, owner };
  win.webContents.on('did-finish-load', () => { try { win.webContents.setZoomFactor(entry.zoom); } catch (e) { /* ignore */ } });
  webs.set(key, entry);
  win.webContents.setFrameRate(30);
  win.webContents.setWindowOpenHandler(({ url: u }) => { win.loadURL(u); return { action: 'deny' }; });
  // Flow control: one frame in flight at a time. Repaints while the canvas is busy are merged into one pending
  // area, and the newest picture of it is sent once the canvas says it has used the last one.
  entry.busy = false; entry.pend = null; entry.img = null; entry.sentAt = 0;
  entry.flush = () => {
    if (!alive(owner)) { destroyWeb(key); return; }
    if (!entry.pend || !entry.img) return;
    const size = entry.img.getSize();
    let r = entry.full ? { x: 0, y: 0, width: size.width, height: size.height } : entry.pend;
    r = { x: Math.max(0, r.x), y: Math.max(0, r.y), width: Math.min(r.width, size.width - Math.max(0, r.x)), height: Math.min(r.height, size.height - Math.max(0, r.y)) };
    entry.pend = null;
    if (r.width <= 0 || r.height <= 0) return;
    entry.full = false;
    const part = (r.x === 0 && r.y === 0 && r.width === size.width && r.height === size.height) ? entry.img : entry.img.crop(r);
    entry.busy = true; entry.sentAt = Date.now();
    owner.send('web:frame', { id, W: size.width, H: size.height, x: r.x, y: r.y, w: r.width, h: r.height, data: part.toBitmap() });
  };
  win.webContents.on('paint', (_e, dirty, image) => {
    if (!alive(owner)) { destroyWeb(key); return; }
    entry.img = image;
    const p = entry.pend;
    entry.pend = !p ? { ...dirty } : (() => { const x0 = Math.min(p.x, dirty.x), y0 = Math.min(p.y, dirty.y); return { x: x0, y: y0, width: Math.max(p.x + p.width, dirty.x + dirty.width) - x0, height: Math.max(p.y + p.height, dirty.y + dirty.height) - y0 }; })();
    // a lost acknowledgement (the canvas reloaded) must not stall the page
    if (entry.busy && Date.now() - entry.sentAt > 1000) entry.busy = false;
    if (!entry.busy) entry.flush();
  });
  win.loadURL(url).catch(() => {});
  return { ok: true, width: w, height: h };
}
ipcMain.on('web:ack', (ev, id) => { const e = webOf(ev, id); if (e) { e.busy = false; if (e.pend) e.flush(); } });
function destroyWeb(key) { const e = webs.get(key); if (e) { try { e.win.destroy(); } catch (err) { /* gone */ } webs.delete(key); } }
// pages whose frame has gone (the canvas closed, the preview reloaded) are closed too
function sweepWeb() { for (const [k, e] of [...webs]) if (!alive(e.owner)) destroyWeb(k); }
setInterval(sweepWeb, 5000);

// ------------------------------------------------------------ IPC
ipcMain.handle('shell:displays', () => displays());
ipcMain.handle('shell:openCanvas', () => openCanvas());
ipcMain.handle('shell:refreshCanvas', () => openCanvas(true));
ipcMain.handle('shell:closeCanvas', () => closeCanvas());
ipcMain.handle('shell:canvasState', () => canvasState());
ipcMain.handle('shell:placement', () => (placement ? placement.place : null));
// the engine's theme sets the colours of the window's own buttons
ipcMain.on('shell:titleBar', (_e, o) => {
  if (!controlWin || controlWin.isDestroyed() || !controlWin.setTitleBarOverlay || !o) return;
  const hex = (c) => (/^#[0-9a-f]{6}$/i.test(c) ? c : undefined);
  try { controlWin.setTitleBarOverlay({ color: hex(o.color), symbolColor: hex(o.symbolColor), height: Math.max(24, Math.min(48, +o.height || 34)) }); } catch (e) { /* not on this system */ }
});
ipcMain.handle('shell:hideCanvas', () => { if (canvasWin && !canvasWin.isDestroyed()) canvasWin.hide(); if (controlWin) { if (controlWin.isMinimized()) controlWin.restore(); controlWin.show(); controlWin.focus(); } return canvasState(); });
ipcMain.handle('shell:info', () => {
  const nets = [];
  for (const list of Object.values(os.networkInterfaces())) for (const n of list || []) if (n.family === 'IPv4' && !n.internal) nets.push(`http://${n.address}:${srv.port}/control`);
  return { version: app.getVersion(), dataDir: DATA, port: srv.port, lan: srv.host === '0.0.0.0', lanUrls: nets, autoStart: app.getLoginItemSettings().openAtLogin };
});
// the canvas window as a video source, for the Live view in the control panel
ipcMain.handle('shell:canvasSource', () => (canvasWin && !canvasWin.isDestroyed() ? canvasWin.getMediaSourceId() : null));
ipcMain.handle('shell:setAutoStart', (_e, on) => { app.setLoginItemSettings({ openAtLogin: !!on }); return app.getLoginItemSettings().openAtLogin; });
ipcMain.handle('shell:openContentFolder', () => shell.openPath(path.join(DATA, 'content')));
// windows and screens that can be shown on the cube (not the engine's own windows)
ipcMain.handle('shell:sources', async () => {
  const list = await desktopCapturer.getSources({ types: ['screen', 'window'], thumbnailSize: { width: 320, height: 180 }, fetchWindowIcons: false });
  return list.filter((x) => !/^(Cube Engine|Engine³)/.test(x.name)).map((x) => ({ id: x.id, name: x.name, screen: x.id.startsWith('screen:'), thumb: x.thumbnail.isEmpty() ? '' : x.thumbnail.toDataURL() }));
});
ipcMain.handle('shell:showItem', (_e, rel) => {
  const base = path.resolve(DATA, 'content');
  const full = path.resolve(base, ...String(rel || '').split('/').filter((x) => x && x !== '..' && x !== '.'));
  if (full.startsWith(base + path.sep) && fs.existsSync(full)) shell.showItemInFolder(full); else shell.openPath(base);
});
ipcMain.handle('shell:restart', () => { app.relaunch(); app.exit(0); });
ipcMain.handle('web:create', (ev, o) => createWeb(ev.senderFrame, o));
ipcMain.handle('web:destroy', (ev, id) => destroyWeb(frameKey(ev.senderFrame) + ':' + id));
ipcMain.handle('web:resize', (ev, { id, width, height }) => {
  const e = webOf(ev, id); if (!e) return null;
  [e.w, e.h] = webSize(width, height);
  e.win.setContentSize(e.w, e.h); e.full = true; e.win.webContents.invalidate();
  return { width: e.w, height: e.h };
});
ipcMain.handle('web:zoom', (ev, { id, zoom }) => {
  const e = webOf(ev, id); if (!e) return false;
  e.zoom = Math.max(0.25, Math.min(5, +zoom || 1));
  try { e.win.webContents.setZoomFactor(e.zoom); } catch (err) { /* ignore */ }
  e.full = true; e.win.webContents.invalidate();
  return true;
});
ipcMain.handle('web:nav', (ev, { id, action, url }) => {
  const e = webOf(ev, id); if (!e) return false;
  const wc = e.win.webContents;
  if (action === 'back' && wc.navigationHistory.canGoBack()) wc.navigationHistory.goBack();
  else if (action === 'forward' && wc.navigationHistory.canGoForward()) wc.navigationHistory.goForward();
  else if (action === 'reload') wc.reload();
  else if (action === 'load' && url) wc.loadURL(url).catch(() => {});
  return true;
});
ipcMain.on('web:input', (msg, { id, ev }) => {
  const e = webOf(msg, id); if (!e) return;
  try {
    if (ev.type === 'mouseDown') e.win.webContents.focus();
    e.win.webContents.sendInputEvent(ev);
  } catch (err) { /* bad event */ }
});
ipcMain.on('web:invalidate', (ev, id) => { const e = webOf(ev, id); if (e) { e.full = true; e.win.webContents.invalidate(); } });

// ------------------------------------------------------------ start
app.whenReady().then(async () => {
  Menu.setApplicationMenu(null);
  fs.mkdirSync(DATA, { recursive: true });
  seedData(DATA);
  const cfg = loadConfig();
  const host = cfg.lan ? '0.0.0.0' : '127.0.0.1';
  // updates: the engine pages may come from a downloaded update in the data folder
  updater = createUpdater({
    dataDir: DATA, appDir: __dirname, bundledEngine: ENGINE, shellVersion: app.getVersion(),
    onState: (st) => { if (controlWin && !controlWin.isDestroyed()) controlWin.webContents.send('update:state', st); },
    reloadAll: () => { for (const w of [canvasWin, controlWin]) if (w && !w.isDestroyed()) w.webContents.reloadIgnoringCache(); },
    relaunch: () => { app.relaunch(); app.exit(0); },
    log: (m) => console.log(m),
  });
  srv = await startServer({ engineDir: () => updater.engineDir(), dataDir: DATA, port: 8765, host });
  srv.host = host;
  createControl();
  readWindowsNumbers();
  const displaysChanged = () => { readWindowsNumbers(); refreshCanvasBounds(); };
  screen.on('display-added', displaysChanged);
  screen.on('display-removed', displaysChanged);
  screen.on('display-metrics-changed', displaysChanged);
  if (cfg.autoOpen) setTimeout(openCanvas, 800);
  // Ctrl+Alt+C hides or shows the canvas, for setups where it covers the screen the control panel is on
  try {
    globalShortcut.register('CommandOrControl+Alt+C', () => {
      if (!canvasWin || canvasWin.isDestroyed()) return;
      if (canvasWin.isVisible()) { canvasWin.hide(); if (controlWin) controlWin.focus(); } else canvasWin.showInactive();
    });
  } catch (e) { /* taken by another app */ }
});
// ------------------------------------------------------------ updates
let updater = null, updAuto = true, updTimer = null;
ipcMain.handle('update:state', () => updater && updater.state());
ipcMain.handle('update:check', () => updater && updater.check());
ipcMain.handle('update:applyEngine', () => updater && updater.applyEngine());
ipcMain.handle('update:applyShell', () => updater && updater.applyShell());
ipcMain.on('update:ok', () => updater && updater.engineOk());
// the control panel says whether to check by itself: then a check soon after starting, and every hour
ipcMain.on('update:auto', (_e, on) => {
  const first = updTimer === null;
  updAuto = !!on;
  clearInterval(updTimer); updTimer = setInterval(() => { if (updAuto && updater) updater.check(); }, 60 * 60 * 1000);
  if (first && updAuto) setTimeout(() => updater && updater.check(), 8000);
});
app.on('will-quit', () => { try { globalShortcut.unregisterAll(); } catch (e) { /* ignore */ } });
app.on('second-instance', () => { if (controlWin) { if (controlWin.isMinimized()) controlWin.restore(); controlWin.focus(); } });
app.on('window-all-closed', () => app.quit());
