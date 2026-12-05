// Live: a copy of the canvas window shown here.
import { dom } from '../dom.js';
import { canvasDims, rigOf, rigNames, screenLabel } from '../shared.js';
import { $, settings, channel, status } from './state.js';

// For a desk that faces away from the screens: this shows what is really on the screens, and the mouse and keyboard
// here are passed to the canvas window, the same as using it in person.
// The canvas can be one window or several (one per group of touching displays). Each window sends a small copy of its
// finished picture about twenty times a second (canvascopy.js), and the preview and the Live view both show that.
// A web page or game shown as its own page on top of the canvas is not in that picture. While one is showing, the
// window is screen-captured instead, which is far heavier, so a large canvas is then only captured for the Live view.
const LARGE_CANVAS_PIXELS = 10e6;      // a canvas window with more pixels than this is only captured while the Live view is open
const LARGE_CANVAS_CAPTURE_FPS = 8;    // and then this often
export const live = { on: false, caps: new Map(), copies: new Map(), raf: 0 };   // caps: group -> { src, stream, video, bounds }, copies: group -> canvas
const copyChannel = new BroadcastChannel('engine3-canvas-copy');
copyChannel.onmessage = (event) => {
  const message = event.data;
  let copy = live.copies.get(message.group);
  if (!copy) { copy = document.createElement('canvas'); live.copies.set(message.group, copy); }
  if (copy.width !== message.width || copy.height !== message.height) { copy.width = message.width; copy.height = message.height; }
  copy.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(message.pixels), message.width, message.height), 0, 0);
  copy.dataset.copyNo = String((+copy.dataset.copyNo || 0) + 1);   // the preview redraws when this changes
};
// The picture of one canvas window to show: its capture while there is one, otherwise its latest copy.
function canvasPicture(group) {
  const capture = live.caps.get(group);
  if (capture && capture.video.readyState >= 2 && capture.video.videoWidth) return capture.video;
  return live.copies.get(group) || null;
}
window.__canvasPicture = canvasPicture;   // the preview shows the same pictures
function liveNote(html) { $('livenote').innerHTML = ''; if (html) $('livenote').append(...html); }
function dropCap(group) {
  const capture = live.caps.get(group); if (!capture) return;
  if (capture.stream) capture.stream.getTracks().forEach((track) => track.stop());
  capture.video.srcObject = null; live.caps.delete(group);
}
async function liveConnect() {
  let st = null; try { st = await window.engineShell.canvasState(); } catch (error) { /* not ready */ }
  if (!st || !st.open) {
    for (const group of [...live.caps.keys()]) dropCap(group);
    liveNote(['The canvas window is closed.', dom('br'), dom('button', { onclick: () => $('openout').click() }, 'Open canvas')]);
    return;
  }
  if (!(status && status.pageOnTop)) {   // the copies show everything: no capture needed
    for (const group of [...live.caps.keys()]) dropCap(group);
    liveNote(null);
    return;
  }
  let list = []; try { list = await window.engineShell.canvasSources(); } catch (error) { /* not ready */ }
  if (!list || !list.length) { liveNote(['The canvas window could not be shown here.']); return; }
  for (const group of [...live.caps.keys()]) if (!list.some((x) => x.group === group)) dropCap(group);
  let failed = false;
  for (const x of list) {
    let capture = live.caps.get(x.group);
    const large = (x.pixels || 0) > LARGE_CANVAS_PIXELS;
    if (large && !live.on) { if (capture) dropCap(x.group); continue; }
    const frameRate = large ? LARGE_CANVAS_CAPTURE_FPS : 20;
    if (capture && capture.src === x.id && capture.frameRate === frameRate && capture.stream && capture.stream.active) { capture.bounds = x.bounds; continue; }
    if (capture) dropCap(x.group);
    capture = { src: x.id, bounds: x.bounds, frameRate, stream: null, video: Object.assign(document.createElement('video'), { muted: true, autoplay: true, playsInline: true }) };
    try {
      capture.stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { mandatory: { chromeMediaSource: 'desktop', chromeMediaSourceId: x.id, maxWidth: 2560, maxHeight: 1440, maxFrameRate: frameRate } } });
      capture.video.srcObject = capture.stream; capture.video.play().catch(() => {});
      live.caps.set(x.group, capture);
    } catch (error) { failed = true; }
  }
  liveNote(failed && !live.caps.size ? ['The canvas window could not be shown here.'] : null);
}
// The Live view is laid out like the room itself (the unfolded canvas: ceiling above the wall, floor below, side walls
// beside it), whatever order the displays are in. Each canvas window says where each of its surfaces' corners are in its
// own pixels, and the surface is copied from that window's capture into its place, turned the right way up.
export const liveLayout = new Map();   // canvas window group -> { win, map: { surface: [top-left, top-right, bottom-left] } }
function liveFit() {
  const box = $('pvlive'), { W: canvasWidth, T: canvasHeight } = canvasDims(settings);
  const k = Math.min(box.clientWidth / canvasWidth, box.clientHeight / canvasHeight);
  return { cw: Math.max(1, Math.round(canvasWidth * k)), ch: Math.max(1, Math.round(canvasHeight * k)) };
}
function liveDraw() {
  live.raf = 0;
  if (!live.on) return;
  const cv = $('livecv'), dpr = devicePixelRatio, { cw, ch } = liveFit();
  if (cv.width !== cw * dpr || cv.height !== ch * dpr) { cv.width = cw * dpr; cv.height = ch * dpr; cv.style.width = cw + 'px'; cv.style.height = ch + 'px'; }
  const x = cv.getContext('2d'), CW = cv.width, CH = cv.height, geo = rigOf(settings).geo;
  x.setTransform(1, 0, 0, 1, 0, 0);
  x.fillStyle = '#000'; x.fillRect(0, 0, CW, CH);
  for (const [group, layout] of liveLayout) {
    const v = canvasPicture(group);
    if (!v) continue;
    const scale = (v.videoWidth || v.width) / layout.win[0];   // the picture is smaller or larger than the window itself
    for (const [screenName, corners] of Object.entries(layout.map)) {
      const canvasArea = geo[screenName] && geo[screenName].canvas; if (!canvasArea) continue;
      const D0 = [canvasArea[0] * CW, canvasArea[1] * CH], D1 = [(canvasArea[0] + canvasArea[2]) * CW, canvasArea[1] * CH], D2 = [canvasArea[0] * CW, (canvasArea[1] + canvasArea[3]) * CH];
      const S0 = [corners[0][0] * scale, corners[0][1] * scale], S1 = [corners[1][0] * scale, corners[1][1] * scale], S2 = [corners[2][0] * scale, corners[2][1] * scale];
      // the affine map that takes the surface's corners in the capture onto its place in the room
      const sa = [S1[0] - S0[0], S1[1] - S0[1]], sb = [S2[0] - S0[0], S2[1] - S0[1]];
      const da = [D1[0] - D0[0], D1[1] - D0[1]], db = [D2[0] - D0[0], D2[1] - D0[1]];
      const det = sa[0] * sb[1] - sb[0] * sa[1]; if (!det) continue;
      const i00 = sb[1] / det, i01 = -sb[0] / det, i10 = -sa[1] / det, i11 = sa[0] / det;
      const a = da[0] * i00 + db[0] * i10, cc = da[0] * i01 + db[0] * i11;
      const b = da[1] * i00 + db[1] * i10, upPart = da[1] * i01 + db[1] * i11;
      x.save();
      x.beginPath(); x.rect(D0[0], D0[1], canvasArea[2] * CW, canvasArea[3] * CH); x.clip();
      x.setTransform(a, b, cc, upPart, D0[0] - (a * S0[0] + cc * S0[1]), D0[1] - (b * S0[0] + upPart * S0[1]));
      x.drawImage(v, 0, 0);
      x.restore();
    }
  }
  // the surfaces' outlines and names, faintly, so the room's shape reads even where a surface is dark
  x.strokeStyle = 'rgba(255,255,255,.16)'; x.lineWidth = dpr; x.fillStyle = 'rgba(255,255,255,.45)'; x.font = `600 ${10 * dpr}px system-ui`;
  for (const screenName of rigNames(settings)) {
    const canvasArea = geo[screenName] && geo[screenName].canvas; if (!canvasArea) continue;
    x.strokeRect(canvasArea[0] * CW + 0.5, canvasArea[1] * CH + 0.5, canvasArea[2] * CW - 1, canvasArea[3] * CH - 1);
    x.fillText(screenLabel(settings, screenName).toUpperCase(), canvasArea[0] * CW + 6 * dpr, canvasArea[1] * CH + 14 * dpr);
  }
  live.raf = requestAnimationFrame(liveDraw);
}
export function liveView(on) {
  live.on = on;
  $('pvlive').hidden = !on;
  if (on) { if (!live.raf) live.raf = requestAnimationFrame(liveDraw); setTimeout(() => $('pvlive').focus(), 50); }
  liveConnect();   // starts or stops capturing a large canvas straight away
}
// checks every two seconds whether a capture is needed, and starts or stops it
setInterval(liveConnect, 2000);
// a point on the Live view is a point in the unfolded room (canvas units), which the canvas windows place themselves
function liveSend(type, event, extra = {}) {
  const bounds = $('livecv').getBoundingClientRect(); if (!bounds.width) return;
  const cu = (event.clientX - bounds.left) / bounds.width, cv = (event.clientY - bounds.top) / bounds.height;
  const k = canvasDims(settings).W / bounds.width;   // canvas units per pixel here, for mouse movement
  channel.postMessage({ t: 'vpointer', to: 'canvas', type, cu, cv, button: event.button || 0, buttons: event.buttons || 0, mx: (event.movementX || 0) * k, my: (event.movementY || 0) * k, ...extra });
}
{
  const el = $('pvlive'), cv = $('livecv');
  cv.addEventListener('pointerdown', (event) => { event.preventDefault(); el.focus(); cv.setPointerCapture(event.pointerId); liveSend('down', event); });
  cv.addEventListener('pointermove', (event) => liveSend('move', event));
  cv.addEventListener('pointerup', (event) => liveSend('up', event, { buttons: 0 }));
  cv.addEventListener('wheel', (event) => { event.preventDefault(); liveSend('wheel', event, { deltaY: event.deltaY }); }, { passive: false });
  cv.addEventListener('contextmenu', (event) => event.preventDefault());
  const key = (event, type) => {
    if (event.ctrlKey && ['s', 'z', 'y'].includes(event.key.toLowerCase())) return;   // the control panel's own shortcuts still work
    event.preventDefault(); event.stopPropagation();
    channel.postMessage({ t: 'rkey', to: 'canvas', type, key: event.key, code: event.code });
  };
  el.addEventListener('keydown', (event) => key(event, 'down'));
  el.addEventListener('keyup', (event) => key(event, 'up'));
}
