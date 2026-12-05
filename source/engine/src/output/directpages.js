// Web pages shown straight on the displays, with no copy through the canvas.
import { contentUrl, rigOf, rigNames, rigMaster, pinsOf } from '../shared.js';
import { MASTER, SHELL, SPLIT, settings } from './state.js';
import { placement } from './surfaces.js';
import { layerList, layerParts, surrounds } from './layerbasics.js';
import { arranging, clientOfCanvas } from './pointer.js';
import { curvedSurface } from './warp.js';

// On flat screens (a desk, one wall) a web page or game is best shown as a live window placed straight over the
// screens it covers: the browser draws it with no copying, and it gets the real mouse and keyboard. A game made for
// the Igloo then runs in its own desktop mode, with its own mouse look. In a room that surrounds the viewer, or on a
// curved, mapped or turned screen, the page has to be drawn through the engine instead so it can wrap and bend.
function directRect(d) {
  if (d.rect) return d.rect;
  return d.as === 'pano' ? rigOf(settings).geo[rigMaster(settings)].canvas : [0, 0.4, 1, 0.2];
}
function coveredScreens(rect) {
  const rg = rigOf(settings);
  return rg.names.filter((n) => { const c = rg.geo[n].canvas; return !(rect[0] >= c[0] + c[2] || rect[0] + rect[2] <= c[0] || rect[1] >= c[1] + c[3] || rect[1] + rect[3] <= c[1]); });
}
function directSafe(d) {
  const ns = coveredScreens(directRect(d));
  // a page shown as itself cannot be bent, turned or flipped, so the screens under it must be flat, unmapped and upright
  return ns.length > 0 && ns.every((n) => !curvedSurface(n) && !pinsOf(settings, n) && !(((settings.rot && settings.rot[n]) || 0) % 360) && !(settings.flip && settings.flip[n]));
}
// A web layer is an ordinary page, or a 360 game (an Igloo-style page). A 360 game is played as a flat game in its
// own desktop mode, or as 360 wrapped round the room. Auto: 360 when the screens surround the viewer, else flat.
export function pageMode(d) {
  if (d.type !== 'web') return '';
  if (d.as !== 'pano') return 'page';
  const v = d.view || (d.display === 'direct' ? 'flat' : d.display === 'mapped' ? '360' : '');
  return v === 'flat' ? 'game' : v === '360' ? '360' : surrounds() ? '360' : 'game';
}
// A page shown directly is one frame, so with several canvas windows it lives in the window whose screen holds most of it
export function ownsDirect(d) {
  if (!SPLIT || !d.rect) return true;
  const geo = rigOf(settings).geo, [x, y, w, h] = d.rect;
  let best = null, most = 0;
  for (const n of rigNames(settings)) {
    const c = geo[n] && geo[n].canvas; if (!c) continue;
    const a = Math.max(0, Math.min(x + w, c[0] + c[2]) - Math.max(x, c[0])) * Math.max(0, Math.min(y + h, c[1] + c[3]) - Math.max(y, c[1]));
    if (a > most) { most = a; best = n; }
  }
  return !best || !placement || !!placement[best];
}
export function directMode(d) {
  const m = pageMode(d);
  if (!m || m === '360') return false;
  if (d.display === 'direct') return true;
  if (d.display === 'mapped') return false;
  return !surrounds() && directSafe(d);
}
export function pageUrl(d) {
  let url = d.url || location.origin + contentUrl(d.src);
  if (pageMode(d) === 'game') url = /[?&]mode=/.test(url) ? url.replace(/([?&]mode=)[^&#]*/, '$1desktop') : url + (url.includes('?') ? '&' : '?') + 'mode=desktop';
  return url;
}
// where the page goes in this window: the box round every part of the screens it covers
export function directBox(d) {
  const rect = directRect(d), rg = rigOf(settings), e = 1e-4;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const n of coveredScreens(rect)) {
    const c = rg.geo[n].canvas;
    const u0 = Math.max(rect[0], c[0]) + e, u1 = Math.min(rect[0] + rect[2], c[0] + c[2]) - e;
    const v0 = Math.max(rect[1], c[1]) + e, v1 = Math.min(rect[1] + rect[3], c[1] + c[3]) - e;
    for (const [cu, cv] of [[u0, v0], [u1, v0], [u0, v1], [u1, v1]]) {
      const p = clientOfCanvas(cu, cv); if (!p) continue;
      x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]);
    }
  }
  if (!(x1 > x0 && y1 > y0)) return null;
  return { x: Math.round(x0), y: Math.round(y0), w: Math.round(x1 - x0), h: Math.round(y1 - y0) };
}
export function frontDirect() {
  for (let i = layerList.length - 1; i >= 0; i--) {
    const d = layerList[i], r = layerParts.get(d.id);
    if (!r || !r.loaded || d.visible === false) continue;
    return r.direct && r.iframe ? r.iframe : null;
  }
  return null;
}
// Escape inside the page still gets out of the canvas, unless the game is holding the mouse (then it lets go first)
export function hookDirectFrame(f) {
  f.addEventListener('load', () => {
    let win; try { win = f.contentWindow; if (!win.document) return; } catch (e) { return; }
    win.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape' || e.shiftKey || win.document.pointerLockElement) return;
      e.preventDefault(); e.stopImmediatePropagation();
      if (SHELL) window.engineShell.hideCanvas();
    }, true);
    if (MASTER && !arranging() && frontDirect() === f) try { win.focus(); } catch (e) { /* ignore */ }
  });
}
