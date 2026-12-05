// Making and removing the working parts of a layer: its texture, video, sound and material.
import * as THREE from 'three';
import { createVisual } from '../visual.js';
import { contentUrl, PERF, rigMaster, buildsFit } from '../shared.js';
import { $, LEAD, MASTER, PREVIEW, SPLIT, WEB, cfg, clamp } from './state.js';
import { renderer } from './renderer.js';
import { roomText } from './scene.js';
import { loadImage, loadModel, prepTex } from './loaders.js';
import { visible } from './surfaces.js';
import { muted, rt, setDirty } from './layerbasics.js';
import { directMode, hookDirectFrame, ownsDirect, pageMode, pageUrl } from './directpages.js';
import { drawGenerated } from './textlayers.js';
import { createPanoPage } from './pages360.js';
import { panoBand, panoPpd } from './pagecull.js';
import { createLive } from './capturelayers.js';
import { canvasOpen, previewPlays } from './mirror.js';
import { createYouTube } from './youtube.js';
import { preloadSlide } from './slides.js';
import { webPageSize } from './webpages.js';
import { WEB_STREAM, makeWebTexture, startWebStream, stopWebStream } from './webstream.js';
import { modelOpts, resetWalk } from './models.js';
import { cubeSrc, makeFrame, placeFrames } from './frames.js';
import { postStatus } from './commands.js';

// The size of a visual's picture. Whole room: a 360 picture as sharp as the screens, of which only the part on
// show is drawn. A box: the number of screen pixels it covers. The preview draws at half size.
export function visualSize(d) {
  // a budget of pixels actually drawn, from the performance setting, so a visual never costs more than the card can take
  const P = PERF[cfg.perf] || PERF.balanced, budget = (P.detail >= 1 ? 3.5e6 : P.detail >= 0.75 ? 2.0e6 : 1.1e6) * (PREVIEW ? 0.25 : 1);
  const max = Math.min(8192, renderer.capabilities.maxTextureSize || 8192);
  if ((d.visual || {}).fill !== 'box') {
    const b = panoBand(d), frac = Math.max(0.05, (b[2] - b[0]) * (b[3] - b[1]));
    const want = panoPpd(d) * 360, cap = Math.sqrt(2 * budget / frac);
    const w = clamp(Math.ceil(Math.min(want, cap) / 64) * 64, 512, max);
    return [w, w / 2];
  }
  const [pw, ph] = webPageSize(d);
  const f = Math.min(1, Math.sqrt(budget / (pw * ph)));
  return [Math.max(16, Math.round(pw * f)), Math.max(16, Math.round(ph * f))];
}
// sound for visuals that react to it: the microphone or line-in, measured on the canvas window only
let sound = null;
export function soundLevel() {
  if (PREVIEW) return 0;
  if (!sound) {
    sound = { level: 0, an: null, buf: null };
    navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } }).then((st) => {
      const ac = new AudioContext(), an = ac.createAnalyser();
      an.fftSize = 1024; ac.createMediaStreamSource(st).connect(an);
      sound.an = an; sound.buf = new Float32Array(an.fftSize);
    }).catch(() => { toast('Visuals cannot hear any sound: no microphone or line-in was found', 5000); });
  }
  if (sound.an) {
    sound.an.getFloatTimeDomainData(sound.buf);
    let s = 0; for (let i = 0; i < sound.buf.length; i++) s += sound.buf[i] * sound.buf[i];
    const rms = Math.min(1, Math.sqrt(s / sound.buf.length) * 4);
    sound.level += (rms - sound.level) * (rms > sound.level ? 0.5 : 0.08);   // quick to rise, slow to fall
  }
  return sound.level;
}
export const visualFps = () => (PREVIEW && canvasOpen() ? 10 : 30);
export function srcKey(d) { return [d.type === 'visual' ? 'vis-' + ((d.visual || {}).fill || 'room') : '', pageMode(d), directMode(d) ? (ownsDirect(d) ? 'direct' : 'away') : '', d.type === 'auto' || d.type === 'pano' || d.type === 'flat' ? 'media' : d.type, d.src, d.url, (d.files || []).join('|'), d.media, d.yt, d.type === 'web' ? (d.as === 'pano' ? 'pano' + (d.res || '') : 'flat') : ''].join('#'); }
// a short message in the middle of the main screen (canvas only)
export function toast(msg, ms = 2500) {
  if (PREVIEW || !LEAD) return;
  const el = $('toast');
  const v = visible.find((x) => x.name === rigMaster(cfg)) || visible[0];
  if (v) { el.style.left = (v.rect.x + v.rect.w / 2) + 'px'; el.style.top = (v.rect.y + v.rect.h * 0.82) + 'px'; }
  el.textContent = msg; el.classList.add('on');
  clearTimeout(toast._h); toast._h = setTimeout(() => el.classList.remove('on'), ms);
}
export function disposeRt(r) {
  if (!r) return;
  r.dead = true;
  if (r.live) { r.live.getTracks().forEach((t) => t.stop()); r.live = null; }
  if (r.vis) { r.vis.dispose(); r.vis = null; }
  if (r.page) { clearInterval(r.page.poll); if (r.page.frame) r.page.frame.remove(); if (r.pageStream) r.pageStream.getTracks().forEach((t) => t.stop()); r.page = null; }
  if (r.yt) {
    clearInterval(r.yt.poll);
    if (r.yt.frame) { r.yt.frame.remove(); r.video = null; }
    if (r.video && r.video.srcObject) r.video.srcObject = null;
  }
  if (r.video) { r.video.pause(); if (r.video.srcObject) r.video.srcObject = null; else { r.video.removeAttribute('src'); r.video.load(); } }
  if (r.tex) r.tex.dispose();
  if (r.slides) r.slides.texs.forEach((t) => t && t.dispose && t.dispose());
  if (r.iframe) r.iframe.remove();
  if (r.web) { stopWebStream(r); if (!SPLIT || LEAD) window.cubeShell.webDestroy(r.id); r.web = null; }
  if (r.pivot) { r.pivot.parent && r.pivot.parent.remove(r.pivot); r.pivot.traverse((o) => { if (o.geometry) o.geometry.dispose(); }); }
  setDirty(true);
}
// One rule for every kind of content: the canvas window plays it. The preview plays it only while the canvas window
// is closed. While the canvas is open the preview shows the canvas window itself (see the mirror), so it loads nothing.
export async function createRt(d) {
  const r = { id: d.id, key: srcKey(d), kind: d.type, loaded: false, error: '', aspect: 16 / 9, spin: { yaw: 0, pitch: 0, zoom: 0, auto: 0 } };
  rt.set(d.id, r);
  if (PREVIEW && !(await previewPlays(r))) { r.loaded = true; r.kind = 'none'; setDirty(true); return; }
  if (r.dead) return;
  try {
    if (d.type === 'youtube') {
      await createYouTube(d, r);
      if (r.dead) return;
    } else if (d.type === 'visual') {
      r.vis = createVisual();
      const room = (d.visual || {}).fill !== 'box';
      r.kind = room ? 'pano' : 'flat';
      const [w, h] = visualSize(d);
      r.vis.update(renderer, d.visual || {}, w, h, performance.now(), 1000, null, 0);
      r.tex = r.vis.tex(); r.aspect = w / h; r.loaded = true;
    } else if (d.type === 'text' || d.type === 'colour') {
      drawGenerated(d, r);
      r.kind = roomText(d) ? 'pano' : 'flat'; r.loaded = true;
    } else if (d.type === 'camera' || d.type === 'screen') {
      await createLive(d, r);
      if (r.dead) return;
    } else if (d.type === 'web' && directMode(d) && !ownsDirect(d)) {
      r.kind = 'none'; r.loaded = true;   // another canvas window shows this page
    } else if (d.type === 'web' && directMode(d)) {
      r.direct = true; r.kind = 'flat';
      r.iframe = makeFrame(pageUrl(d), 'web'); r.iframe.classList.add('direct'); hookDirectFrame(r.iframe);
      r.loaded = true; placeFrames();
    } else if (d.type === 'web' && pageMode(d) === '360') {
      await createPanoPage(d, r);
      if (r.dead) return;
    } else if (d.type === 'web') {
      // the page runs in a hidden window of the app and arrives here as a picture, so it can go anywhere on the canvas
      if (!WEB) throw new Error('Web pages need the Engine³ desktop app.');
      const [pw, ph] = webPageSize(d);
      r.web = { w: pw, h: ph, url: pageUrl(d), zoom: d.zoom || 100, stream: null };
      r.tex = makeWebTexture(pw, ph);
      r.aspect = pw / ph; r.kind = 'flat'; r.swap = 1;
      // with several canvas windows the lead makes the page, and every window shows its picture
      const page = { id: d.id, url: r.web.url, width: pw, height: ph, zoom: r.web.zoom / 100 };
      if (!SPLIT || LEAD) await window.cubeShell.webCreate({ ...page, stream: WEB_STREAM });
      if (WEB_STREAM && !(await startWebStream(d.id, r)) && !r.dead && (!SPLIT || LEAD)) {
        await window.cubeShell.webCreate({ ...page, stream: false });   // no stream: have the app send raw frames
      }
      if (r.dead) return;
      r.loaded = true;
    } else if (d.type === 'cube' && !buildsFit(cfg)) {
      throw new Error('Cube builds were made for the older one-wall layout and do not run on this setup yet.');
    } else if (d.type === 'cube') {
      // a cube build is one hidden frame covering every surface
      r.iframe = makeFrame(cubeSrc(d), 'cube');
      r.loaded = true; placeFrames();
    } else if (d.type === 'model') {
      const { obj, animations } = await loadModel(d.src);
      if (r.dead) return;
      const box = new THREE.Box3().setFromObject(obj);
      r.box = box; r.size0 = box.getSize(new THREE.Vector3()); r.center0 = box.getCenter(new THREE.Vector3());
      r.obj = obj; r.pivot = new THREE.Group(); r.inner = new THREE.Group();
      r.inner.add(obj); r.pivot.add(r.inner);
      if (animations.length) { r.mixer = new THREE.AnimationMixer(obj); animations.forEach((a) => r.mixer.clipAction(a).play()); }
      r.loaded = true;
    } else if (d.media === 'slides') {
      const i0 = clamp(d.slide | 0, 0, d.files.length - 1);   // a cue can start the deck part-way through
      r.slides = { files: d.files, index: i0, texs: [] };
      r.slides.texs[i0] = await loadImage(d.files[i0]);
      r.aspect = r.slides.texs[i0].image.width / r.slides.texs[i0].image.height;
      r.kind = 'flat'; r.loaded = true;
      preloadSlide(r, i0 + 1); preloadSlide(r, i0 - 1);
    } else if (d.media === 'video') {
      const v = document.createElement('video');
      v.src = contentUrl(d.src); v.loop = d.loop !== false; v.playsInline = true; v.preload = 'auto'; v.volume = cfg.volume; v.muted = muted || !!d.muted;
      await new Promise((res, rej) => {
        v.addEventListener('loadeddata', res, { once: true });
        v.addEventListener('error', () => rej(new Error('This video format could not be played. Try H.264 MP4.')), { once: true });
      });
      if (r.dead) { v.removeAttribute('src'); return; }
      try { await v.play(); } catch (e) { v.muted = true; try { await v.play(); } catch (e2) { /* ignore */ } }
      r.video = v; r.aspect = v.videoWidth / v.videoHeight;
      r.tex = prepTex(new THREE.VideoTexture(v));
      r.tex.generateMipmaps = false; r.tex.minFilter = THREE.LinearFilter;   // mipmapping a 4K video every frame is expensive
      r.loaded = true;
    } else {
      r.tex = await loadImage(d.src);
      if (r.dead) return;
      r.aspect = r.tex.image.width / r.tex.image.height; r.loaded = true;
    }
    if (d.type === 'auto') r.kind = Math.abs(r.aspect - 2) < 0.04 ? 'pano' : 'flat';
    if (d.type === 'pano' || d.type === 'flat') r.kind = d.type;
    if (d.type === 'youtube') r.kind = d.as === 'flat' ? 'flat' : 'pano';
    if (d.type === 'camera' || d.type === 'screen') r.kind = d.as === 'pano' || d.as === 'game' ? 'pano' : 'flat';
    if (r.kind === 'model' && modelOpts(d).mode === 'walk') resetWalk(d, r);
  } catch (e) {
    r.error = (e && e.message) || 'Could not load this item';
    toast(`${d.name}: ${r.error}`, 6000);
  }
  setDirty(true);
  if (MASTER) postStatus();
}
