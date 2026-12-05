// A hidden web page arriving as a video stream.
import * as THREE from 'three';
import { rigOf, surfaceCanvas, screenCoordsAt } from '../shared.js';
import { LEAD, SPLIT, WEB, settings } from './state.js';
import { ptrRegions } from './surfaces.js';
import { layerList, layerParts, setDirty } from './layerbasics.js';
import { arranging } from './pointer.js';
import { showCursor } from './statsview.js';
import { activeVolume } from './frames.js';

// ---- a hidden page as a video stream
// The app can run the page as an ordinary hidden window, which this window records as a video stream. The picture
// then stays on the graphics card from the page to the canvas. Without a stream, the app sends each changed part of
// the page as raw pixels (onWebFrame below), which copies every picture through the processor.
export const WEB_STREAM = WEB && !!window.engineShell.webStream;
const WEB_STREAM_WAIT_MS = 4000;   // how long to wait for the page to exist and for its first picture
const WEB_STREAM_RELOAD_MS = 1200;  // with no picture after this long, the page is loaded again to make it draw
export function stopWebStream(r) {
  if (!r.web || !r.web.stream) return;
  r.web.stream.getTracks().forEach((track) => track.stop());
  r.web.stream = null;
}
// Starts (or restarts) the stream of layer r's page and shows it as the layer's picture. False if there is no stream.
export async function startWebStream(id, r) {
  stopWebStream(r);
  const giveUpAt = performance.now() + WEB_STREAM_WAIT_MS;
  try {
    let source = null;   // with several canvas windows the lead may not have made the page yet: ask until it has
    while (!(source = await window.engineShell.webStream(id))) {
      if (r.dead || performance.now() > giveUpAt) return false;
      await new Promise((done) => setTimeout(done, 200));
    }
    const { w, h } = r.web;
    const stream = await navigator.mediaDevices.getUserMedia({ audio: false,
      video: { mandatory: { chromeMediaSource: 'tab', chromeMediaSourceId: source, minWidth: w, maxWidth: w, minHeight: h, maxHeight: h, maxFrameRate: 30 } } });
    const video = Object.assign(document.createElement('video'), { muted: true, playsInline: true, srcObject: stream });
    video.play().catch(() => {});   // not waited for: it only finishes once a picture has arrived
    // The stream has its first picture once the video knows its size. A page that is not changing sends nothing by
    // itself, so it is asked to draw again until that picture arrives.
    // If that is not enough the page is loaded again once, which always makes it draw.
    const reloadAt = performance.now() + WEB_STREAM_RELOAD_MS;
    let reloaded = false;
    while (!video.videoWidth && !r.dead && performance.now() < giveUpAt) {
      if (!reloaded && performance.now() > reloadAt && (!SPLIT || LEAD)) { reloaded = true; window.engineShell.webNav(id, 'reload'); }
      else window.engineShell.webInvalidate(id);
      await new Promise((done) => setTimeout(done, 200));
    }
    if (!video.videoWidth || r.dead || !r.web) { stream.getTracks().forEach((track) => track.stop()); return false; }
    const redraw = () => { if (r.web && r.web.stream === stream) { setDirty(true); video.requestVideoFrameCallback(redraw); } };
    video.requestVideoFrameCallback(redraw);
    r.web.stream = stream;
    if (r.tex) r.tex.dispose();
    r.tex = new THREE.VideoTexture(video);
    r.tex.generateMipmaps = false; r.tex.minFilter = THREE.LinearFilter; r.tex.colorSpace = THREE.NoColorSpace;
    r.swap = 0;   // a stream's colours arrive the right way round, raw frames arrive with red and blue swapped
    setDirty(true);
    return true;
  } catch (e) { return false; }
}
export function makeWebTexture(w, h) {
  const t = new THREE.DataTexture(new Uint8Array(w * h * 4), w, h, THREE.RGBAFormat);
  t.flipY = true; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; t.magFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}
if (WEB) {
  // each frame is acknowledged once used, so the app only sends the next one then (nothing queues up)
  const ack = (id) => { if (window.engineShell.webAck && (!SPLIT || LEAD)) window.engineShell.webAck(id); };
  window.engineShell.onWebFrame((f) => {
    ack(f.id);
    const r = layerParts.get(f.id);
    if (!r || !r.web || !r.tex || r.web.stream) return;
    const img = r.tex.image;
    if (f.W !== img.width || f.H !== img.height) {     // page size changed: start a fresh texture and ask for a full frame
      r.tex.dispose(); r.tex = makeWebTexture(f.W, f.H); r.web.w = f.W; r.web.h = f.H; r.aspect = f.W / f.H;
      if (!(f.x === 0 && f.y === 0 && f.w === f.W && f.h === f.H)) { window.engineShell.webInvalidate(f.id); return; }
    }
    const src = f.data instanceof Uint8Array ? f.data : new Uint8Array(f.data);
    const dst = r.tex.image.data, rowBytes = f.w * 4;
    for (let y = 0; y < f.h; y++) dst.set(src.subarray(y * rowBytes, y * rowBytes + rowBytes), ((f.y + y) * f.W + f.x) * 4);
    r.tex.needsUpdate = true;
    setDirty(true);
  });
}
// which web layer (and where on its page) is under a point in this window
export function webHit(clientX, clientY) {
  for (const v of ptrRegions()) {
    const R = v.rect;
    if (clientX < R.x || clientX > R.x + R.w || clientY < R.y || clientY > R.y + R.h) continue;
    const st = screenCoordsAt(settings, v.name, (clientX - R.x) / R.w, 1 - (clientY - R.y) / R.h);
    if (st[0] < 0 || st[0] > 1 || st[1] < 0 || st[1] > 1) return null;
    const [cu, cv] = surfaceCanvas(rigOf(settings).geo[v.name], st[0], st[1]);
    for (let i = layerList.length - 1; i >= 0; i--) {
      const d = layerList[i], r = layerParts.get(d.id);
      if (!r || d.visible === false) continue;
      if (r.kind === 'flat' && d.rect) {
        const [x, y, w, h] = d.rect;
        if (cu >= x && cu <= x + w && cv >= y && cv <= y + h) {
          if (!r.web) return null;   // a picture is on top here
          return { id: d.id, x: Math.round((cu - x) / w * r.web.w), y: Math.round((cv - y) / h * r.web.h) };
        }
      }
    }
    return null;
  }
  return null;
}
export let webFocus = null, webDown = null;
if (WEB) {
  const btn = (b) => (b === 2 ? 'right' : b === 1 ? 'middle' : 'left');
  addEventListener('pointerdown', (e) => {
    if (activeVolume() || arranging()) return;
    const hit = webHit(e.clientX, e.clientY);
    webFocus = hit ? hit.id : null; webDown = hit;
    if (hit) window.engineShell.webInput(hit.id, { type: 'mouseDown', x: hit.x, y: hit.y, button: btn(e.button), clickCount: e.detail || 1 });
  });
  addEventListener('pointermove', (e) => {
    showCursor();
    if (activeVolume() || arranging()) return;
    const hit = webDown ? webHit(e.clientX, e.clientY) || webDown : webHit(e.clientX, e.clientY);
    if (hit) window.engineShell.webInput(hit.id, { type: 'mouseMove', x: hit.x, y: hit.y, button: webDown ? 'left' : undefined });
  });
  addEventListener('pointerup', (e) => {
    if (activeVolume() || arranging()) return;
    const hit = webHit(e.clientX, e.clientY) || webDown;
    if (hit) window.engineShell.webInput(hit.id, { type: 'mouseUp', x: hit.x, y: hit.y, button: btn(e.button), clickCount: e.detail || 1 });
    webDown = null;
  });
  addEventListener('wheel', (e) => {
    if (activeVolume() || arranging()) return;
    const hit = webHit(e.clientX, e.clientY);
    if (hit) window.engineShell.webInput(hit.id, { type: 'mouseWheel', x: hit.x, y: hit.y, deltaX: -e.deltaX, deltaY: -e.deltaY, canScroll: true });
  }, { passive: true });
}
