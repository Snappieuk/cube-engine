// 360 web pages: Igloo games and other pages that draw a whole surround.
import { clamp } from '../maths.js';
import { viewerOf, contentUrl, PERF, rigOf, surfacePx, surfacePos } from '../shared.js';
import { settings } from './state.js';
import { fovK } from './layerbasics.js';
import { hookGL, usePageCanvas } from './pagecull.js';

// The page runs in a hidden frame behind the canvas, in Igloo mode, so it draws a 2:1 equirectangular picture.
// That picture is wrapped round the room like a 360 video. Clicks on the screens are turned back into the point
// of the page's picture in that direction, so the page's own click handling works unchanged.
function pageCanvas(doc) {
  let best = null;
  for (const found of doc.querySelectorAll('canvas')) if (found.width * found.height > (best ? best.width * best.height : 0) && found.offsetParent !== null) best = found;
  return best;
}
// Auto detail for a 360 page: no sharper than the screens can show. The sharpest screen's pixels per degree sets
// the picture (360° across) and the game's cube camera (90° a face), so small setups never pay for an 8K render.
function panoPageAuto(layer) {
  const quality = PERF[settings.perf] || PERF.balanced, rg = rigOf(settings), eye = viewerOf(settings);
  let ppd = 6;
  for (const screenName of rg.names) {
    const geometry = rg.geo[screenName], px = surfacePx(settings, screenName), sub = (settings.sub && settings.sub[screenName]) || [0, 0, 1, 1];
    const dir = (point) => { const v = [point[0] - eye[0], point[1] - eye[1], point[2] - eye[2]], length = Math.hypot(...v) || 1; return v.map((part) => part / length); };
    const a = dir(surfacePos(geometry, 0, 0.5)), middle = dir(surfacePos(geometry, 0.5, 0.5)), b = dir(surfacePos(geometry, 1, 0.5));
    const ang = (first, second) => Math.acos(Math.max(-1, Math.min(1, first[0] * second[0] + first[1] * second[1] + first[2] * second[2])));
    const deg = (ang(a, middle) + ang(middle, b)) * 180 / Math.PI;
    if (deg > 1) ppd = Math.max(ppd, px[0] * sub[2] * quality.detail / deg);
  }
  ppd /= fovK(layer);   // on a desk the picture is shown zoomed out, so each screen pixel covers more of it
  const strong = quality.detail >= 1;
  const fullWidth = clamp(Math.ceil(ppd * 360 / 512) * 512, 2048, strong ? 7680 : 3072);
  const cube = clamp(Math.ceil(ppd * 90 / 256) * 256, 768, strong ? 2048 : 1536);
  return [fullWidth, fullWidth / 2, cube];
}
export async function createPanoPage(layer, parts) {
  let url = layer.url || location.origin + contentUrl(layer.src);
  // Igloo mode, and a cube camera sharp enough for the detail chosen (unless the address already sets them)
  const pickValue = () => { if (layer.res === 'max') return [7680, 3840, 2048]; if (layer.res === 'high') return [4096, 2048, 2048]; if (layer.res === 'low') return [2048, 1024, 1024]; if (layer.res === 'std') return [3072, 1536, 1536]; return panoPageAuto(layer); };
  const [pageWidth, pageHeight, cubeRes] = pickValue();
  const add = (k, v) => { if (!new RegExp('[?&]' + k + '=').test(url)) url += (url.includes('?') ? '&' : '?') + k + '=' + v; };
  add('mode', 'igloo'); add('cube', cubeRes);
  const element = document.createElement('iframe');
  element.allow = 'autoplay; fullscreen';
  element.name = 'e3-page';
  Object.assign(element.style, { position: 'fixed', left: '0px', top: '0px', width: pageWidth + 'px', height: pageHeight + 'px', border: '0', zIndex: '-1', pointerEvents: 'none', background: '#000' });
  element.src = url;
  document.body.append(element);
  parts.page = { frame: element, W: pageWidth, H: pageHeight, canvas: null, poll: 0 };
  const t0 = performance.now();
  let found = null;
  while (!parts.dead && !found) {
    let doc = null;
    try { doc = element.contentDocument; } catch (error) { doc = null; }
    if (doc && doc.readyState !== 'loading') { const k = pageCanvas(doc); if (k && k.width > 64) found = k; }
    if (!found && performance.now() - t0 > 25000) throw new Error(doc ? 'The page did not draw a 360 picture. It needs a canvas that fills its window.' : 'The page could not be opened.');
    if (!found) await new Promise((res) => setTimeout(res, 250));
  }
  if (parts.dead) return;
  parts.page.cull = { on: true, none: false, rect: null, gen: 0, key: '' };
  try { hookGL(element.contentWindow, parts.page.cull); } catch (error) { /* another address: drawn in full */ }
  usePageCanvas(parts, found);
  parts.page.poll = setInterval(() => {   // the page may replace its canvas (a new level, a resize)
    let doc = null; try { doc = element.contentDocument; } catch (error) { return; }
    const k = doc && pageCanvas(doc);
    if (k && k !== parts.page.canvas) usePageCanvas(parts, k);
    try { if (element.contentWindow.__e3Cull !== parts.page.cull) { parts.page.cull.key = ''; hookGL(element.contentWindow, parts.page.cull); } } catch (error) { /* ignore */ }   // reloaded
  }, 1000);
  parts.kind = 'pano'; parts.loaded = true;
}
