// Making and removing the working parts of a layer: its texture, video, sound and material.
import { clamp } from '../maths.js';
import { PERF, rigMaster } from '../shared.js';
import { $, LEAD, MASTER, PREVIEW, SPLIT, settings } from './state.js';
import { renderer } from './renderer.js';
import { visible } from './surfaces.js';
import { layerParts, setDirty } from './layerbasics.js';
import { directMode, ownsDirect, pageMode } from './directpages.js';
import { panoBand, panoPpd } from './pagecull.js';
import { canvasOpen, previewPlays } from './mirror.js';
import { webPageSize } from './webpages.js';
import { stopWebStream } from './webstream.js';
import { modelOpts, resetWalk } from './models.js';
import { postStatus } from './commands.js';
import { kindOf } from './kinds.js';

// The size of a visual's picture. Whole room: a 360 picture as sharp as the screens, of which only the part on
// show is drawn. A box: the number of screen pixels it covers. The preview draws at half size.
export function visualSize(d) {
  // a budget of pixels actually drawn, from the performance setting, so a visual never costs more than the card can take
  const P = PERF[settings.perf] || PERF.balanced, budget = (P.detail >= 1 ? 3.5e6 : P.detail >= 0.75 ? 2.0e6 : 1.1e6) * (PREVIEW ? 0.25 : 1);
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
export function sourceKey(d) { return [d.type === 'visual' ? 'vis-' + ((d.visual || {}).fill || 'room') : '', pageMode(d), directMode(d) ? (ownsDirect(d) ? 'direct' : 'away') : '', d.type === 'auto' || d.type === 'pano' || d.type === 'flat' ? 'media' : d.type, d.src, d.url, (d.files || []).join('|'), d.media, d.yt, d.type === 'web' ? (d.as === 'pano' ? 'pano' + (d.res || '') : 'flat') : ''].join('#'); }
// a short message in the middle of the main screen (canvas only)
export function toast(msg, ms = 2500) {
  if (PREVIEW || !LEAD) return;
  const el = $('toast');
  const v = visible.find((x) => x.name === rigMaster(settings)) || visible[0];
  if (v) { el.style.left = (v.rect.x + v.rect.w / 2) + 'px'; el.style.top = (v.rect.y + v.rect.h * 0.82) + 'px'; }
  el.textContent = msg; el.classList.add('on');
  clearTimeout(toast._h); toast._h = setTimeout(() => el.classList.remove('on'), ms);
}
export function disposeLayerParts(r) {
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
  if (r.web) { stopWebStream(r); if (!SPLIT || LEAD) window.engineShell.webDestroy(r.id); r.web = null; }
  if (r.pivot) { r.pivot.parent && r.pivot.parent.remove(r.pivot); r.pivot.traverse((o) => { if (o.geometry) o.geometry.dispose(); }); }
  setDirty(true);
}
// One rule for every kind of content: the canvas window plays it. The preview plays it only while the canvas window
// is closed. While the canvas is open the preview shows the canvas window itself (see the mirror), so it loads nothing.
export async function createLayerParts(d) {
  const r = { id: d.id, key: sourceKey(d), kind: d.type, loaded: false, error: '', aspect: 16 / 9, spin: { yaw: 0, pitch: 0, zoom: 0, auto: 0 } };
  layerParts.set(d.id, r);
  if (PREVIEW && !(await previewPlays(r))) { r.loaded = true; r.kind = 'none'; setDirty(true); return; }
  if (r.dead) return;
  try {
    const kind = kindOf(d);
    await kind.make(d, r);
    if (r.dead) return;
    if (kind.shownAs) r.kind = kind.shownAs(d, r);
    if (r.kind === 'model' && modelOpts(d).mode === 'walk') resetWalk(d, r);
  } catch (e) {
    r.error = (e && e.message) || 'Could not load this item';
    toast(`${d.name}: ${r.error}`, 6000);
  }
  setDirty(true);
  if (MASTER) postStatus();
}
