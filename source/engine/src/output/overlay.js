// Drawn over everything: the idle text and the screen labels.
import { drawSurfaceLabels, rigMaster } from '../shared.js';
import { PREVIEW, settings } from './state.js';
import { overlayContext, overlay } from './renderer.js';
import { visible } from './surfaces.js';
import { layerList, testOn } from './layerbasics.js';
import { drawMapping, mapping } from './mapping.js';

export function drawOverlay() {
  const dpr = devicePixelRatio;
  const pixelWidth = Math.round(innerWidth * dpr), pixelHeight = Math.round(innerHeight * dpr);
  if (overlay.width !== pixelWidth || overlay.height !== pixelHeight) { overlay.width = pixelWidth; overlay.height = pixelHeight; }
  overlayContext.setTransform(1, 0, 0, 1, 0, 0); overlayContext.clearRect(0, 0, pixelWidth, pixelHeight); overlayContext.setTransform(dpr, 0, 0, dpr, 0, 0);
  const empty = !layerList.some((layer) => layer.visible !== false);
  const wallV = visible.find((v) => v.name === rigMaster(settings));
  if (empty && !testOn && wallV) {
    const wall = wallV.rect;
    overlayContext.textAlign = 'center'; overlayContext.textBaseline = 'middle';
    const big = Math.min(wall.h * 0.16, wall.w * 0.06);
    overlayContext.fillStyle = '#e6ecfa'; overlayContext.font = `700 ${big}px "Segoe UI", system-ui, sans-serif`;
    overlayContext.fillText('Engine³', wall.x + wall.w / 2, wall.y + wall.h * 0.4);
    overlayContext.fillStyle = '#8fa3cc'; overlayContext.font = `500 ${big * 0.36}px "Segoe UI", system-ui, sans-serif`;
    overlayContext.fillText('Ready. Add something to the canvas in the control panel.', wall.x + wall.w / 2, wall.y + wall.h * 0.58);
  }
  if (testOn && !mapping.on) for (const v of visible) drawSurfaceLabels(overlayContext, v.name, v.rect, settings);
  if (PREVIEW) return;
  // outlines: everything outside a screen's outline is black
  for (const v of visible) {
    const screenMap = settings.map && settings.map[v.name], rect = v.rect;
    if (!screenMap || !screenMap.mask || screenMap.mask.length < 3 || mapping.on) continue;
    // kept inside this screen: a shape drawn across a whole shared display must not spill onto its neighbour
    overlayContext.save(); overlayContext.beginPath(); overlayContext.rect(rect.x, rect.y, rect.w, rect.h); overlayContext.clip();
    overlayContext.beginPath(); overlayContext.rect(rect.x, rect.y, rect.w, rect.h);
    screenMap.mask.forEach((point, i) => (i ? overlayContext.lineTo : overlayContext.moveTo).call(overlayContext, rect.x + point[0] * rect.w, rect.y + point[1] * rect.h));
    overlayContext.closePath(); overlayContext.fillStyle = '#000'; overlayContext.fill('evenodd'); overlayContext.restore();
  }
  if (mapping.on) drawMapping();
}
