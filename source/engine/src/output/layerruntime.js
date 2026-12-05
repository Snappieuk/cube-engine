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
export function visualSize(layer) {
  // a budget of pixels actually drawn, from the performance setting, so a visual never costs more than the card can take
  const quality = PERF[settings.perf] || PERF.balanced, budget = (pixelBudget(quality.detail)) * (PREVIEW ? 0.25 : 1);
  const max = Math.min(8192, renderer.capabilities.maxTextureSize || 8192);
  if ((layer.visual || {}).fill !== 'box') {
    const b = panoBand(layer), frac = Math.max(0.05, (b[2] - b[0]) * (b[3] - b[1]));
    const want = panoPpd(layer) * 360, cap = Math.sqrt(2 * budget / frac);
    const width = clamp(Math.ceil(Math.min(want, cap) / 64) * 64, 512, max);
    return [width, width / 2];
  }
  const [pw, ph] = webPageSize(layer);
  const shrink = Math.min(1, Math.sqrt(budget / (pw * ph)));
  return [Math.max(16, Math.round(pw * shrink)), Math.max(16, Math.round(ph * shrink))];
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
    let sum = 0; for (let i = 0; i < sound.buf.length; i++) sum += sound.buf[i] * sound.buf[i];
    const rms = Math.min(1, Math.sqrt(sum / sound.buf.length) * 4);
    sound.level += (rms - sound.level) * (rms > sound.level ? 0.5 : 0.08);   // quick to rise, slow to fall
  }
  return sound.level;
}
export const visualFps = () => (PREVIEW && canvasOpen() ? 10 : 30);
export function sourceKey(layer) { return [layer.type === 'visual' ? 'vis-' + ((layer.visual || {}).fill || 'room') : '', pageMode(layer), directKey(layer), layer.type === 'auto' || layer.type === 'pano' || layer.type === 'flat' ? 'media' : layer.type, layer.src, layer.url, (layer.files || []).join('|'), layer.media, layer.yt, pageKey(layer)].join('#'); }
// a short message in the middle of the main screen (canvas only)
export function toast(msg, ms = 2500) {
  if (PREVIEW || !LEAD) return;
  const el = $('toast');
  const v = visible.find((x) => x.name === rigMaster(settings)) || visible[0];
  if (v) { el.style.left = (v.rect.x + v.rect.w / 2) + 'px'; el.style.top = (v.rect.y + v.rect.h * 0.82) + 'px'; }
  el.textContent = msg; el.classList.add('on');
  clearTimeout(toast._h); toast._h = setTimeout(() => el.classList.remove('on'), ms);
}
export function disposeLayerParts(parts) {
  if (!parts) return;
  parts.dead = true;
  if (parts.live) { parts.live.getTracks().forEach((track) => track.stop()); parts.live = null; }
  if (parts.vis) { parts.vis.dispose(); parts.vis = null; }
  if (parts.page) { clearInterval(parts.page.poll); if (parts.page.frame) parts.page.frame.remove(); if (parts.pageStream) parts.pageStream.getTracks().forEach((track) => track.stop()); parts.page = null; }
  if (parts.yt) {
    clearInterval(parts.yt.poll);
    if (parts.yt.frame) { parts.yt.frame.remove(); parts.video = null; }
    if (parts.video && parts.video.srcObject) parts.video.srcObject = null;
  }
  if (parts.video) { parts.video.pause(); if (parts.video.srcObject) parts.video.srcObject = null; else { parts.video.removeAttribute('src'); parts.video.load(); } }
  if (parts.tex) parts.tex.dispose();
  if (parts.slides) parts.slides.texs.forEach((texture) => texture && texture.dispose && texture.dispose());
  if (parts.iframe) parts.iframe.remove();
  if (parts.web) { stopWebStream(parts); if (!SPLIT || LEAD) window.engineShell.webDestroy(parts.id); parts.web = null; }
  if (parts.pivot) { parts.pivot.parent && parts.pivot.parent.remove(parts.pivot); parts.pivot.traverse((object) => { if (object.geometry) object.geometry.dispose(); }); }
  setDirty(true);
}
// One rule for every kind of content: the canvas window plays it. The preview plays it only while the canvas window
// is closed. While the canvas is open the preview shows the canvas window itself (see the mirror), so it loads nothing.
export async function createLayerParts(layer) {
  const parts = { id: layer.id, key: sourceKey(layer), kind: layer.type, loaded: false, error: '', aspect: 16 / 9, spin: { yaw: 0, pitch: 0, zoom: 0, auto: 0 } };
  layerParts.set(layer.id, parts);
  if (PREVIEW && !(await previewPlays(parts))) { parts.loaded = true; parts.kind = 'none'; setDirty(true); return; }
  if (parts.dead) return;
  try {
    const kind = kindOf(layer);
    await kind.make(layer, parts);
    if (parts.dead) return;
    if (kind.shownAs) parts.kind = kind.shownAs(layer, parts);
    if (parts.kind === 'model' && modelOpts(layer).mode === 'walk') resetWalk(layer, parts);
  } catch (error) {
    parts.error = (error && error.message) || 'Could not load this item';
    toast(`${layer.name}: ${parts.error}`, 6000);
  }
  setDirty(true);
  if (MASTER) postStatus();
}

function pixelBudget(detail) {
  if (detail >= 1) return 3.5e6;
  return detail >= 0.75 ? 2.0e6 : 1.1e6;
}

function directKey(layer) {
  if (!directMode(layer)) return '';
  return ownsDirect(layer) ? 'direct' : 'away';
}

function pageKey(layer) {
  if (layer.type !== 'web') return '';
  return layer.as === 'pano' ? 'pano' + (layer.res || '') : 'flat';
}
