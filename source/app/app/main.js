// Engine³ desktop app (Electron). Before 1.6 it was called Cube Engine, and its folders are moved to the new names
// the first time 1.6 starts.
// - Built-in server for the engine pages, content library, config and sessions (no Python needed).
// - Control window on the main display.
// - Canvas window: one borderless window spanning the room's displays, like Igloo Core Engine's canvas.
// - Web page layers rendered off-screen and drawn onto the canvas like any other picture.
'use strict';
const { app, BrowserWindow, screen, ipcMain, Menu, shell, desktopCapturer, globalShortcut } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const { startServer } = require('./server');
const { createUpdater } = require('./updater');

// A folder from before 1.6 is renamed to its new name, unless something is already there. If the rename fails, the
// old folder is used where it is.
function movedFrom(oldDir, newDir) {
  if (fs.existsSync(newDir) || !fs.existsSync(oldDir)) return newDir;
  try { fs.renameSync(oldDir, newDir); return newDir; } catch (e) { return oldDir; }
}
// Electron keeps the control panel's own storage (its remembered choices) in a folder named after the app. It is set
// before the single-instance lock, which lives in the same folder.
app.setPath('userData', movedFrom(path.join(app.getPath('appData'), 'Cube Engine'), path.join(app.getPath('appData'), 'Engine3')));
if (!app.requestSingleInstanceLock()) { app.quit(); process.exit(0); }
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
app.commandLine.appendSwitch('ignore-gpu-blocklist');
// on a PC with two graphics cards (one built into the processor), draw on the powerful one
app.commandLine.appendSwitch('force_high_performance_gpu');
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
if (process.env.E3_DEBUG_PORT) app.commandLine.appendSwitch('remote-debugging-port', process.env.E3_DEBUG_PORT);

const ENGINE = path.join(__dirname, 'engine');
const SAMPLES = path.join(__dirname, 'samples');
const PRELOAD = path.join(__dirname, 'preload.js');

// ------------------------------------------------------------ data folder (content, sessions, config)
function pickDataDir() {
  if (process.env.E3_DATA) return process.env.E3_DATA;
  const beside = app.isPackaged ? path.join(path.dirname(process.execPath), 'data') : path.join(__dirname, '..', 'data');
  try { fs.mkdirSync(beside, { recursive: true }); fs.accessSync(beside, fs.constants.W_OK); return beside; } catch (e) { /* not writable */ }
  return movedFrom(path.join(app.getPath('documents'), 'Cube Engine'), path.join(app.getPath('documents'), 'Engine3'));
}
function seedData(dataDir) {
  for (const sub of ['content', 'sessions']) {
    const dst = path.join(dataDir, sub), src = path.join(SAMPLES, sub);
    if (!fs.existsSync(dst) && fs.existsSync(src)) fs.cpSync(src, dst, { recursive: true });
  }
  // samples added in later versions are copied in once, so a sample someone deleted does not come back
  const NEW_SAMPLES = ['slides/Slides example'];
  const RENAMED_SAMPLES = { 'cube/Starfall Lake.html': 'volume/Starfall Lake.html', 'slides/Cube template example': 'slides/Slides example' };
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
  offered = offered.map((x) => RENAMED_SAMPLES[x] || x);   // a sample offered under its old name is not offered again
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

// ------------------------------------------------------------ displays (displays.js)
const { FAKE_DISPLAYS, readWindowsNumbers, displays, canvasPlan, placementOf } = require('./displays');

// ------------------------------------------------------------ windows
let controlWin = null, canvasKey = '';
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
  controlWin.loadURL(`http://localhost:${srv.port}/control?shell=1${process.env.E3_YT_BASE ? '&ytbase=' + encodeURIComponent(process.env.E3_YT_BASE) : ''}`);   // ytbase: testing only
  controlWin.once('ready-to-show', () => controlWin.show());
  controlWin.on('closed', () => { controlWin = null; app.quit(); });
}
// the canvas windows, lead first: { win, g, placement }
let canvasWins = [];
const liveWins = () => canvasWins.filter((c) => c.win && !c.win.isDestroyed());
function openCanvas(quiet) {
  const open = liveWins();
  const wasHidden = !!(quiet && open.length && !open[0].win.isVisible());
  const cfg = loadConfig();
  const plan = canvasPlan(cfg);
  const aa = cfg.perf === 'fastest' ? 0 : 1;
  const role = cfg.layout === 'tiled' ? 'main' : 'span';
  const key = JSON.stringify([plan, aa, role]);
  if (open.length) {
    if (key === canvasKey) { if (!quiet) for (const c of open) { c.win.show(); if (!c.g.framed) fitCanvas(c); } if (!quiet && open[0]) open[0].win.focus(); return canvasState(); }
    for (const c of open) c.win.destroy();
  }
  canvasKey = key;
  const split = plan.groups.length > 1;
  const ytb = process.env.E3_YT_BASE ? '&ytbase=' + encodeURIComponent(process.env.E3_YT_BASE) : '';
  canvasWins = plan.groups.map((g, i) => {
    const w = new BrowserWindow({
      x: g.x, y: g.y, width: g.width, height: g.height,
      frame: g.framed, resizable: g.framed, movable: g.framed, enableLargerThanScreen: true, hasShadow: false, roundedCorners: false,
      backgroundColor: '#000000', skipTaskbar: !g.framed && (!g.coversMain || i > 0), alwaysOnTop: !g.framed && !g.coversMain, show: false,
      title: 'Engine³ – Canvas', autoHideMenuBar: true,
      webPreferences: { preload: PRELOAD, contextIsolation: true, sandbox: true, backgroundThrottling: false, autoplayPolicy: 'no-user-gesture-required', webSecurity: false },
    });
    const c = { win: w, g, placement: null };
    w.removeMenu();
    if (!g.framed) w.setBounds({ x: g.x, y: g.y, width: g.width, height: g.height });
    // the other windows are silent: the lead plays the sound
    if (i > 0) w.webContents.setAudioMuted(true);
    w.loadURL(`http://localhost:${srv.port}/output?role=${role}&aa=${aa}&shell=1&group=${i}&lead=${i === 0 ? 1 : 0}&split=${split ? 1 : 0}&windows=${plan.groups.length}${ytb}`);
    w.once('ready-to-show', () => { if (!wasHidden) w.showInactive(); if (i === 0 && !wasHidden) w.focus(); if (!g.framed) fitCanvas(c); });
    if (!g.framed) {
      // Windows keeps its taskbar above ordinary always-on-top windows, so the canvas sits at the screen-saver level.
      // A window that also covers the main display only does that while it has focus, so the control panel can still come forward.
      if (!g.coversMain) w.setAlwaysOnTop(true, 'screen-saver');
      else {
        w.on('focus', () => { if (!w.isDestroyed()) w.setAlwaysOnTop(true, 'screen-saver'); });
        w.on('blur', () => { if (!w.isDestroyed()) w.setAlwaysOnTop(false); });
      }
    }
    // closing any canvas window closes them all
    w.on('closed', () => { if (canvasWins.includes(c)) closeCanvas(); });
    return c;
  });
  return canvasState();
}
// a window across displays with different scaling can come out the wrong size the first time:
// set the bounds again until Windows agrees, so no strip of a display is left uncovered
function fitCanvas(c) {
  let tries = 0;
  const g = c.g;
  const fix = () => {
    if (!c.win || c.win.isDestroyed()) return;
    // The window is fitted in physical pixels. Its size in Windows' scaled units depends on which display Windows
    // counts it as being on, and that can change as it moves, so ask again each time and repeat until it covers.
    const want = FAKE_DISPLAYS ? { x: g.x, y: g.y, width: g.width, height: g.height } : screen.screenToDipRect(c.win, g.phys);
    const now = FAKE_DISPLAYS ? c.win.getBounds() : screen.dipToScreenRect(c.win, c.win.getBounds());
    const target = FAKE_DISPLAYS ? want : g.phys;
    const off = (k) => Math.abs(now[k] - target[k]) > 1;
    if (off('x') || off('y') || off('width') || off('height')) { c.win.setPosition(want.x, want.y); c.win.setBounds(want); }
    c.placement = placementOf(c);
    if (c.placement) c.win.webContents.send('shell:placement', c.placement.place);
    if (++tries < 8) setTimeout(fix, tries * 150);
  };
  fix();
}
function closeCanvas() {
  const all = canvasWins; canvasWins = []; canvasKey = '';
  for (const c of all) if (c.win && !c.win.isDestroyed()) c.win.destroy();
  webPages.sweep();
  return canvasState();
}
function canvasState() {
  const open = liveWins();
  return { open: !!open.length, visible: open.some((c) => c.win.isVisible()), windows: open.length, bounds: open.length ? open[0].win.getBounds() : null };
}
function hideCanvas() { for (const c of liveWins()) c.win.hide(); }
function refreshCanvasBounds() {
  if (controlWin) controlWin.webContents.send('shell:displays-changed');
  if (liveWins().length) openCanvas(true);
}

// ------------------------------------------------------------ web page layers (webpages.js)
const webPages = require('./webpages');
webPages.setup({ canvasWindows: () => liveWins().map((c) => c.win) });

// ------------------------------------------------------------ IPC
ipcMain.handle('shell:displays', () => displays());
ipcMain.handle('shell:openCanvas', () => openCanvas());
ipcMain.handle('shell:refreshCanvas', () => openCanvas(true));
ipcMain.handle('shell:closeCanvas', () => closeCanvas());
ipcMain.handle('shell:canvasState', () => canvasState());
ipcMain.handle('shell:placement', (ev) => { const c = liveWins().find((x) => x.win.webContents === ev.sender); return c && c.placement ? c.placement.place : null; });
// the engine's theme sets the colours of the window's own buttons
ipcMain.on('shell:titleBar', (_e, o) => {
  if (!controlWin || controlWin.isDestroyed() || !controlWin.setTitleBarOverlay || !o) return;
  const hex = (c) => (/^#[0-9a-f]{6}$/i.test(c) ? c : undefined);
  try { controlWin.setTitleBarOverlay({ color: hex(o.color), symbolColor: hex(o.symbolColor), height: Math.max(24, Math.min(48, +o.height || 34)) }); } catch (e) { /* not on this system */ }
});
ipcMain.handle('shell:hideCanvas', () => { hideCanvas(); if (controlWin) { if (controlWin.isMinimized()) controlWin.restore(); controlWin.show(); controlWin.focus(); } return canvasState(); });
ipcMain.handle('shell:info', () => {
  const nets = [];
  for (const list of Object.values(os.networkInterfaces())) for (const n of list || []) if (n.family === 'IPv4' && !n.internal) nets.push(`http://${n.address}:${srv.port}/control`);
  return { version: app.getVersion(), dataDir: DATA, port: srv.port, lan: srv.host === '0.0.0.0', lanUrls: nets, autoStart: app.getLoginItemSettings().openAtLogin };
});
// the canvas window as a video source, for the Live view in the control panel
// one capture source per canvas window, with where the window is
// pixels: how many real pixels the window covers, so the control panel can skip capturing a very large one
ipcMain.handle('shell:canvasSources', () => liveWins().map((c, i) => ({ group: i, id: c.win.getMediaSourceId(), bounds: c.win.getBounds(), pixels: c.g.phys ? c.g.phys.width * c.g.phys.height : 0 })));
require('./graphics').setup({ controlWindow: () => controlWin });
ipcMain.handle('shell:setAutoStart', (_e, on) => { app.setLoginItemSettings({ openAtLogin: !!on }); return app.getLoginItemSettings().openAtLogin; });
ipcMain.handle('shell:openContentFolder', () => shell.openPath(path.join(DATA, 'content')));
// windows and screens that can be shown on the canvas (not the engine's own windows)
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
    reloadAll: () => { for (const w of [...liveWins().map((c) => c.win), controlWin]) if (w && !w.isDestroyed()) w.webContents.reloadIgnoringCache(); },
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
      const open = liveWins(); if (!open.length) return;
      if (open.some((c) => c.win.isVisible())) { hideCanvas(); if (controlWin) controlWin.focus(); } else for (const c of open) c.win.showInactive();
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
