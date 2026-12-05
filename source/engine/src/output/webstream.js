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
export function stopWebStream(parts) {
  if (!parts.web || !parts.web.stream) return;
  parts.web.stream.getTracks().forEach((track) => track.stop());
  parts.web.stream = null;
}
// Starts (or restarts) the stream of layer r's page and shows it as the layer's picture. False if there is no stream.
export async function startWebStream(id, parts) {
  stopWebStream(parts);
  const giveUpAt = performance.now() + WEB_STREAM_WAIT_MS;
  try {
    let source = null;   // with several canvas windows the lead may not have made the page yet: ask until it has
    while (!(source = await window.engineShell.webStream(id))) {
      if (parts.dead || performance.now() > giveUpAt) return false;
      await new Promise((done) => setTimeout(done, 200));
    }
    const { w: width, h: height } = parts.web;
    const stream = await navigator.mediaDevices.getUserMedia({ audio: false,
      video: { mandatory: { chromeMediaSource: 'tab', chromeMediaSourceId: source, minWidth: width, maxWidth: width, minHeight: height, maxHeight: height, maxFrameRate: 30 } } });
    const video = Object.assign(document.createElement('video'), { muted: true, playsInline: true, srcObject: stream });
    video.play().catch(() => {});   // not waited for: it only finishes once a picture has arrived
    // The stream has its first picture once the video knows its size. A page that is not changing sends nothing by
    // itself, so it is asked to draw again until that picture arrives.
    // If that is not enough the page is loaded again once, which always makes it draw.
    const reloadAt = performance.now() + WEB_STREAM_RELOAD_MS;
    let reloaded = false;
    while (!video.videoWidth && !parts.dead && performance.now() < giveUpAt) {
      if (!reloaded && performance.now() > reloadAt && (!SPLIT || LEAD)) { reloaded = true; window.engineShell.webNav(id, 'reload'); }
      else window.engineShell.webInvalidate(id);
      await new Promise((done) => setTimeout(done, 200));
    }
    if (!video.videoWidth || parts.dead || !parts.web) { stream.getTracks().forEach((track) => track.stop()); return false; }
    const redraw = () => { if (parts.web && parts.web.stream === stream) { setDirty(true); video.requestVideoFrameCallback(redraw); } };
    video.requestVideoFrameCallback(redraw);
    parts.web.stream = stream;
    if (parts.tex) parts.tex.dispose();
    parts.tex = new THREE.VideoTexture(video);
    parts.tex.generateMipmaps = false; parts.tex.minFilter = THREE.LinearFilter; parts.tex.colorSpace = THREE.NoColorSpace;
    parts.swap = 0;   // a stream's colours arrive the right way round, raw frames arrive with red and blue swapped
    setDirty(true);
    return true;
  } catch (error) { return false; }
}
export function makeWebTexture(width, height) {
  const texture = new THREE.DataTexture(new Uint8Array(width * height * 4), width, height, THREE.RGBAFormat);
  texture.flipY = true; texture.generateMipmaps = false; texture.minFilter = THREE.LinearFilter; texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}
if (WEB) {
  // each frame is acknowledged once used, so the app only sends the next one then (nothing queues up)
  const ack = (id) => { if (window.engineShell.webAck && (!SPLIT || LEAD)) window.engineShell.webAck(id); };
  window.engineShell.onWebFrame((frameData) => {
    ack(frameData.id);
    const parts = layerParts.get(frameData.id);
    if (!parts || !parts.web || !parts.tex || parts.web.stream) return;
    const img = parts.tex.image;
    if (frameData.W !== img.width || frameData.H !== img.height) {     // page size changed: start a fresh texture and ask for a full frame
      parts.tex.dispose(); parts.tex = makeWebTexture(frameData.W, frameData.H); parts.web.w = frameData.W; parts.web.h = frameData.H; parts.aspect = frameData.W / frameData.H;
      if (!(frameData.x === 0 && frameData.y === 0 && frameData.w === frameData.W && frameData.h === frameData.H)) { window.engineShell.webInvalidate(frameData.id); return; }
    }
    const src = frameData.data instanceof Uint8Array ? frameData.data : new Uint8Array(frameData.data);
    const dst = parts.tex.image.data, rowBytes = frameData.w * 4;
    for (let y = 0; y < frameData.h; y++) dst.set(src.subarray(y * rowBytes, y * rowBytes + rowBytes), ((frameData.y + y) * frameData.W + frameData.x) * 4);
    parts.tex.needsUpdate = true;
    setDirty(true);
  });
}
// which web layer (and where on its page) is under a point in this window
export function webHit(clientX, clientY) {
  for (const v of ptrRegions()) {
    const rect = v.rect;
    if (clientX < rect.x || clientX > rect.x + rect.w || clientY < rect.y || clientY > rect.y + rect.h) continue;
    const st = screenCoordsAt(settings, v.name, (clientX - rect.x) / rect.w, 1 - (clientY - rect.y) / rect.h);
    if (st[0] < 0 || st[0] > 1 || st[1] < 0 || st[1] > 1) return null;
    const [cu, cv] = surfaceCanvas(rigOf(settings).geo[v.name], st[0], st[1]);
    for (let i = layerList.length - 1; i >= 0; i--) {
      const layer = layerList[i], parts = layerParts.get(layer.id);
      if (!parts || layer.visible === false) continue;
      if (parts.kind === 'flat' && layer.rect) {
        const [x, y, width, height] = layer.rect;
        if (cu >= x && cu <= x + width && cv >= y && cv <= y + height) {
          if (!parts.web) return null;   // a picture is on top here
          return { id: layer.id, x: Math.round((cu - x) / width * parts.web.w), y: Math.round((cv - y) / height * parts.web.h) };
        }
      }
    }
    return null;
  }
  return null;
}
export let webFocus = null, webDown = null;
if (WEB) {
  const btn = (b) => {
    if (b === 2) return 'right';
    if (b === 1) return 'middle';
    return 'left';
  };
  addEventListener('pointerdown', (event) => {
    if (activeVolume() || arranging()) return;
    const hit = webHit(event.clientX, event.clientY);
    webFocus = hit ? hit.id : null; webDown = hit;
    if (hit) window.engineShell.webInput(hit.id, { type: 'mouseDown', x: hit.x, y: hit.y, button: btn(event.button), clickCount: event.detail || 1 });
  });
  addEventListener('pointermove', (event) => {
    showCursor();
    if (activeVolume() || arranging()) return;
    const hit = webDown ? webHit(event.clientX, event.clientY) || webDown : webHit(event.clientX, event.clientY);
    if (hit) window.engineShell.webInput(hit.id, { type: 'mouseMove', x: hit.x, y: hit.y, button: webDown ? 'left' : undefined });
  });
  addEventListener('pointerup', (event) => {
    if (activeVolume() || arranging()) return;
    const hit = webHit(event.clientX, event.clientY) || webDown;
    if (hit) window.engineShell.webInput(hit.id, { type: 'mouseUp', x: hit.x, y: hit.y, button: btn(event.button), clickCount: event.detail || 1 });
    webDown = null;
  });
  addEventListener('wheel', (event) => {
    if (activeVolume() || arranging()) return;
    const hit = webHit(event.clientX, event.clientY);
    if (hit) window.engineShell.webInput(hit.id, { type: 'mouseWheel', x: hit.x, y: hit.y, deltaX: -event.deltaX, deltaY: -event.deltaY, canScroll: true });
  }, { passive: true });
}
