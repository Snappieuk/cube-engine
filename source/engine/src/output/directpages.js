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
function directRect(layer) {
  if (layer.rect) return layer.rect;
  return layer.as === 'pano' ? rigOf(settings).geo[rigMaster(settings)].canvas : [0, 0.4, 1, 0.2];
}
function coveredScreens(rect) {
  const rg = rigOf(settings);
  return rg.names.filter((screenName) => { const geometry = rg.geo[screenName].canvas; return !(rect[0] >= geometry[0] + geometry[2] || rect[0] + rect[2] <= geometry[0] || rect[1] >= geometry[1] + geometry[3] || rect[1] + rect[3] <= geometry[1]); });
}
function directSafe(layer) {
  const ns = coveredScreens(directRect(layer));
  // a page shown as itself cannot be bent, turned or flipped, so the screens under it must be flat, unmapped and upright
  return ns.length > 0 && ns.every((screenName) => !curvedSurface(screenName) && !pinsOf(settings, screenName) && !(((settings.rot && settings.rot[screenName]) || 0) % 360) && !(settings.flip && settings.flip[screenName]));
}
// A web layer is an ordinary page, or a 360 game (an Igloo-style page). A 360 game is played as a flat game in its
// own desktop mode, or as 360 wrapped round the room. Auto: 360 when the screens surround the viewer, else flat.
export function pageMode(layer) {
  if (layer.type !== 'web') return '';
  if (layer.as !== 'pano') return 'page';
  const pickValue = () => { if (layer.display === 'direct') return 'flat'; if (layer.display === 'mapped') return '360'; return ''; };
  const v = layer.view || (pickValue());
  if (v === 'flat') return 'game';
  if (v === '360') return '360';
  if (surrounds()) return '360';
  return 'game';
}
// A page shown directly is one frame, so with several canvas windows it lives in the window whose screen holds most of it
export function ownsDirect(layer) {
  if (!SPLIT || !layer.rect) return true;
  const geo = rigOf(settings).geo, [x, y, width, height] = layer.rect;
  let best = null, most = 0;
  for (const screenName of rigNames(settings)) {
    const canvasArea = geo[screenName] && geo[screenName].canvas; if (!canvasArea) continue;
    const a = Math.max(0, Math.min(x + width, canvasArea[0] + canvasArea[2]) - Math.max(x, canvasArea[0])) * Math.max(0, Math.min(y + height, canvasArea[1] + canvasArea[3]) - Math.max(y, canvasArea[1]));
    if (a > most) { most = a; best = screenName; }
  }
  return !best || !placement || !!placement[best];
}
export function directMode(layer) {
  const mode = pageMode(layer);
  if (!mode || mode === '360') return false;
  if (layer.display === 'direct') return true;
  if (layer.display === 'mapped') return false;
  return !surrounds() && directSafe(layer);
}
export function pageUrl(layer) {
  let url = layer.url || location.origin + contentUrl(layer.src);
  if (pageMode(layer) === 'game') url = /[?&]mode=/.test(url) ? url.replace(/([?&]mode=)[^&#]*/, '$1desktop') : url + (url.includes('?') ? '&' : '?') + 'mode=desktop';
  return url;
}
// where the page goes in this window: the box round every part of the screens it covers
export function directBox(layer) {
  const rect = directRect(layer), rg = rigOf(settings), tolerance = 1e-4;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const screenName of coveredScreens(rect)) {
    const geometry = rg.geo[screenName].canvas;
    const u0 = Math.max(rect[0], geometry[0]) + tolerance, u1 = Math.min(rect[0] + rect[2], geometry[0] + geometry[2]) - tolerance;
    const v0 = Math.max(rect[1], geometry[1]) + tolerance, v1 = Math.min(rect[1] + rect[3], geometry[1] + geometry[3]) - tolerance;
    for (const [cu, cv] of [[u0, v0], [u1, v0], [u0, v1], [u1, v1]]) {
      const canvas = clientOfCanvas(cu, cv); if (!canvas) continue;
      x0 = Math.min(x0, canvas[0]); y0 = Math.min(y0, canvas[1]); x1 = Math.max(x1, canvas[0]); y1 = Math.max(y1, canvas[1]);
    }
  }
  if (!(x1 > x0 && y1 > y0)) return null;
  return { x: Math.round(x0), y: Math.round(y0), w: Math.round(x1 - x0), h: Math.round(y1 - y0) };
}
export function frontDirect() {
  for (let i = layerList.length - 1; i >= 0; i--) {
    const layer = layerList[i], parts = layerParts.get(layer.id);
    if (!parts || !parts.loaded || layer.visible === false) continue;
    return parts.direct && parts.iframe ? parts.iframe : null;
  }
  return null;
}
// Escape inside the page still gets out of the canvas, unless the game is holding the mouse (then it lets go first)
export function hookDirectFrame(frameElement) {
  frameElement.addEventListener('load', () => {
    let win; try { win = frameElement.contentWindow; if (!win.document) return; } catch (error) { return; }
    win.addEventListener('keydown', (event) => {
      if (event.key !== 'Escape' || event.shiftKey || win.document.pointerLockElement) return;
      event.preventDefault(); event.stopImmediatePropagation();
      if (SHELL) window.engineShell.hideCanvas();
    }, true);
    if (MASTER && !arranging() && frontDirect() === frameElement) try { win.focus(); } catch (error) { /* ignore */ }
  });
}
