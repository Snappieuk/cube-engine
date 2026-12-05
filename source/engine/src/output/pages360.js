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
  for (const c of doc.querySelectorAll('canvas')) if (c.width * c.height > (best ? best.width * best.height : 0) && c.offsetParent !== null) best = c;
  return best;
}
// Auto detail for a 360 page: no sharper than the screens can show. The sharpest screen's pixels per degree sets
// the picture (360° across) and the game's cube camera (90° a face), so small setups never pay for an 8K render.
function panoPageAuto(d) {
  const P = PERF[settings.perf] || PERF.balanced, rg = rigOf(settings), eye = viewerOf(settings);
  let ppd = 6;
  for (const n of rg.names) {
    const g = rg.geo[n], px = surfacePx(settings, n), sub = (settings.sub && settings.sub[n]) || [0, 0, 1, 1];
    const dir = (p) => { const v = [p[0] - eye[0], p[1] - eye[1], p[2] - eye[2]], l = Math.hypot(...v) || 1; return v.map((c) => c / l); };
    const a = dir(surfacePos(g, 0, 0.5)), m = dir(surfacePos(g, 0.5, 0.5)), b = dir(surfacePos(g, 1, 0.5));
    const ang = (p, q) => Math.acos(Math.max(-1, Math.min(1, p[0] * q[0] + p[1] * q[1] + p[2] * q[2])));
    const deg = (ang(a, m) + ang(m, b)) * 180 / Math.PI;
    if (deg > 1) ppd = Math.max(ppd, px[0] * sub[2] * P.detail / deg);
  }
  ppd /= fovK(d);   // on a desk the picture is shown zoomed out, so each screen pixel covers more of it
  const strong = P.detail >= 1;
  const W = clamp(Math.ceil(ppd * 360 / 512) * 512, 2048, strong ? 7680 : 3072);
  const cube = clamp(Math.ceil(ppd * 90 / 256) * 256, 768, strong ? 2048 : 1536);
  return [W, W / 2, cube];
}
export async function createPanoPage(d, r) {
  let url = d.url || location.origin + contentUrl(d.src);
  // Igloo mode, and a cube camera sharp enough for the detail chosen (unless the address already sets them)
  const [W, H, cubeRes] = d.res === 'max' ? [7680, 3840, 2048] : d.res === 'high' ? [4096, 2048, 2048] : d.res === 'low' ? [2048, 1024, 1024] : d.res === 'std' ? [3072, 1536, 1536] : panoPageAuto(d);
  const add = (k, v) => { if (!new RegExp('[?&]' + k + '=').test(url)) url += (url.includes('?') ? '&' : '?') + k + '=' + v; };
  add('mode', 'igloo'); add('cube', cubeRes);
  const f = document.createElement('iframe');
  f.allow = 'autoplay; fullscreen';
  f.name = 'e3-page';
  Object.assign(f.style, { position: 'fixed', left: '0px', top: '0px', width: W + 'px', height: H + 'px', border: '0', zIndex: '-1', pointerEvents: 'none', background: '#000' });
  f.src = url;
  document.body.append(f);
  r.page = { frame: f, W, H, canvas: null, poll: 0 };
  const t0 = performance.now();
  let c = null;
  while (!r.dead && !c) {
    let doc = null;
    try { doc = f.contentDocument; } catch (e) { doc = null; }
    if (doc && doc.readyState !== 'loading') { const k = pageCanvas(doc); if (k && k.width > 64) c = k; }
    if (!c && performance.now() - t0 > 25000) throw new Error(doc ? 'The page did not draw a 360 picture. It needs a canvas that fills its window.' : 'The page could not be opened.');
    if (!c) await new Promise((res) => setTimeout(res, 250));
  }
  if (r.dead) return;
  r.page.cull = { on: true, none: false, rect: null, gen: 0, key: '' };
  try { hookGL(f.contentWindow, r.page.cull); } catch (e) { /* another address: drawn in full */ }
  usePageCanvas(r, c);
  r.page.poll = setInterval(() => {   // the page may replace its canvas (a new level, a resize)
    let doc = null; try { doc = f.contentDocument; } catch (e) { return; }
    const k = doc && pageCanvas(doc);
    if (k && k !== r.page.canvas) usePageCanvas(r, k);
    try { if (f.contentWindow.__e3Cull !== r.page.cull) { r.page.cull.key = ''; hookGL(f.contentWindow, r.page.cull); } } catch (e) { /* ignore */ }   // reloaded
  }, 1000);
  r.kind = 'pano'; r.loaded = true;
}
