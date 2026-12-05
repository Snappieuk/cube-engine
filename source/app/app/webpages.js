// Web page layers that cannot be shown as themselves (on a curved, mapped or turned screen): each runs in a hidden
// window, and its picture goes to the canvas or the preview that asked for it.
'use strict';
const { BrowserWindow, ipcMain } = require('electron');

let canvasWindows = () => [];   // the open canvas windows, given by main.js in setup()
// The canvas and the preview each ask for their own pages. A page the preview made goes back to the preview only. A page
// the canvas made belongs to the canvas as a whole: when it is several windows, its pictures go to every one of them.
const webs = new Map();   // owner:id -> { win, w, h, owner }
const frameKey = (f) => f.processId + '.' + f.routingId;
const alive = (f) => { try { return !!f && !f.detached && !(f.isDestroyed && f.isDestroyed()); } catch (e) { return false; } };
const ownerOf = (f) => (canvasWindows().some((win) => frameKey(win.webContents.mainFrame) === frameKey(f)) ? 'canvas' : f);
const ownerKey = (o) => (o === 'canvas' ? 'canvas' : frameKey(o));
const ownerAlive = (o) => (o === 'canvas' ? canvasWindows().length > 0 : alive(o));
function ownerSend(o, ch, msg) { if (o === 'canvas') for (const win of canvasWindows()) win.webContents.send(ch, msg); else o.send(ch, msg); }
const webOf = (ev, id) => webs.get(ownerKey(ownerOf(ev.senderFrame)) + ':' + id);
// pages are drawn at the pixel size they cover on the displays, up to 10240 x 5120 (about 20 million pixels)
function webSize(width, height) {
  let w = Math.max(160, Math.round(width)), h = Math.max(120, Math.round(height));
  const f = Math.min(1, 10240 / w, 5120 / h, Math.sqrt(2.0e7 / (w * h)));
  return [Math.round(w * f), Math.round(h * f)];
}
// A page's zoom: the layer's own zoom, times how far a streamed page had to be shrunk to fit a window.
function applyWebZoom(entry) { try { entry.win.webContents.setZoomFactor(entry.zoom * entry.fit); } catch (e) { /* the page has gone */ } }
// Sizes a streamed page's window. The system may not allow a window as large as was asked for, usually no larger than
// the desktop. The window then keeps the shape that was asked for at a smaller size, and the page is zoomed out by the
// same amount so it lays itself out as it would have at full size.
function fitStreamWindow(entry, width, height) {
  entry.win.setContentSize(width, height);
  const [gotW, gotH] = entry.win.getContentSize();
  entry.fit = Math.min(1, gotW / width, gotH / height);
  entry.w = Math.max(16, Math.round(width * entry.fit)); entry.h = Math.max(16, Math.round(height * entry.fit));
  if (entry.fit < 1) entry.win.setContentSize(entry.w, entry.h);
  applyWebZoom(entry);
}
// A hidden page reaches the canvas in one of two ways.
// stream: the page is an ordinary hidden window, and the canvas records it as a video stream (web:stream below). The
//   picture stays on the graphics card all the way.
// frames: the page is drawn off screen and each changed part is sent to the canvas as raw pixels (web:frame). This
//   copies every picture through the processor. It is kept for when a stream cannot be started.
function createWeb(frame, { id, url, width, height, zoom, stream }) {
  const owner = ownerOf(frame), key = ownerKey(owner) + ':' + id;
  destroyWeb(key);
  const [w, h] = webSize(width, height);
  const win = new BrowserWindow({
    show: false, width: w, height: h, useContentSize: true, frame: false, enableLargerThanScreen: true, skipTaskbar: true,
    webPreferences: { offscreen: !stream, backgroundThrottling: false, contextIsolation: true, sandbox: true, autoplayPolicy: 'no-user-gesture-required' },
  });
  const entry = { win, w, h, full: true, zoom: zoom || 1, fit: 1, owner, stream: !!stream };
  win.webContents.on('did-finish-load', () => applyWebZoom(entry));
  webs.set(key, entry);
  win.webContents.setWindowOpenHandler(({ url: u }) => { win.loadURL(u); return { action: 'deny' }; });
  if (stream) {
    fitStreamWindow(entry, w, h);
    win.loadURL(url).catch(() => {});
    return { ok: true, width: entry.w, height: entry.h, stream: true };
  }
  win.webContents.setFrameRate(30);
  // Flow control: one frame in flight at a time. Repaints while the canvas is busy are merged into one pending
  // area, and the newest picture of it is sent once the canvas says it has used the last one.
  entry.busy = false; entry.pend = null; entry.img = null; entry.sentAt = 0;
  entry.flush = () => {
    if (!ownerAlive(owner)) { destroyWeb(key); return; }
    if (!entry.pend || !entry.img) return;
    const size = entry.img.getSize();
    let r = entry.full ? { x: 0, y: 0, width: size.width, height: size.height } : entry.pend;
    r = { x: Math.max(0, r.x), y: Math.max(0, r.y), width: Math.min(r.width, size.width - Math.max(0, r.x)), height: Math.min(r.height, size.height - Math.max(0, r.y)) };
    entry.pend = null;
    if (r.width <= 0 || r.height <= 0) return;
    entry.full = false;
    const part = (r.x === 0 && r.y === 0 && r.width === size.width && r.height === size.height) ? entry.img : entry.img.crop(r);
    entry.busy = true; entry.sentAt = Date.now();
    ownerSend(owner, 'web:frame', { id, W: size.width, H: size.height, x: r.x, y: r.y, w: r.width, h: r.height, data: part.toBitmap() });
  };
  win.webContents.on('paint', (_e, dirty, image) => {
    if (!ownerAlive(owner)) { destroyWeb(key); return; }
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
function sweepWeb() { for (const [k, e] of [...webs]) if (!ownerAlive(e.owner)) destroyWeb(k); }
setInterval(sweepWeb, 5000);
ipcMain.handle('web:create', (ev, o) => createWeb(ev.senderFrame, o));
ipcMain.handle('web:destroy', (ev, id) => destroyWeb(ownerKey(ownerOf(ev.senderFrame)) + ':' + id));
ipcMain.handle('web:resize', (ev, { id, width, height }) => {
  const e = webOf(ev, id); if (!e) return null;
  [e.w, e.h] = webSize(width, height);
  if (e.stream) fitStreamWindow(e, e.w, e.h);
  else { e.win.setContentSize(e.w, e.h); e.full = true; e.win.webContents.invalidate(); }
  return { width: e.w, height: e.h };
});
// The id the asking window uses to record a streamed page (with getUserMedia and chromeMediaSource 'tab'). It only
// works for the window that asked, and for a few seconds.
ipcMain.handle('web:stream', (ev, id) => {
  const e = webOf(ev, id);
  return e && e.stream ? e.win.webContents.getMediaSourceId(ev.sender) : null;
});
ipcMain.handle('web:zoom', (ev, { id, zoom }) => {
  const e = webOf(ev, id); if (!e) return false;
  e.zoom = Math.max(0.25, Math.min(5, +zoom || 1));
  applyWebZoom(e);
  if (!e.stream) { e.full = true; e.win.webContents.invalidate(); }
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
// Draw the whole page again. A page that is not changing sends nothing, so the canvas asks for this when it needs a
// picture: the first one of a stream, or a full raw frame.
ipcMain.on('web:invalidate', (ev, id) => {
  const e = webOf(ev, id); if (!e) return;
  e.full = true;
  e.win.webContents.invalidate();
  // a hidden window that has never been drawn has nothing to stream: taking a picture of it makes it draw
  if (e.stream) e.win.webContents.capturePage().catch(() => {});
});

function setup(options) { canvasWindows = options.canvasWindows; }
module.exports = { setup, sweep: sweepWeb };
