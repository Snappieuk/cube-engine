// Which screens this window draws, and where each one sits in the window.
import * as THREE from 'three';
import { viewerOf, cornersFor, stackLayout, tiledLayout, PERF, rigOf, rigNames, rigMaster, withBackWall } from '../shared.js';
import { $, EYE, PREVIEW, ROLE, SHELL, settings } from './state.js';
import { renderer } from './renderer.js';
import { sun } from './scene.js';
import { layerList, setDirty } from './layerbasics.js';
import { setLayers } from './layerlist.js';
import { resize } from './loop.js';

// regions: { name: {x,y,w,h} } in canvas pixels. visible: [{ name, rect }] in window CSS pixels.
export let regions = {}, visible = [];
export let layoutAt = null;   // where the window was when the surfaces were placed
// where each display sits inside the canvas window, from the app (null in a normal window)
export let placement = null;
if (SHELL && ROLE === 'span') {
  // a page shown directly may belong to another window once the screens are known, so the layers are looked at again
  window.engineShell.onPlacement((placed) => { if (JSON.stringify(placed) !== JSON.stringify(placement)) { placement = placed; resize(); setLayers(layerList); } });
  window.engineShell.placement().then((placed) => { if (placed) { placement = placed; resize(); setLayers(layerList); } });
}
let scale = 1;
export const NOROT = () => ({ ...settings, rot: {}, flip: {} });
export function cornersOf(screenName) { return cornersFor(screenName, PREVIEW ? NOROT() : settings); }
export function computeLayout() {
  const quality = PERF[settings.perf] || PERF.balanced;
  const dpr = devicePixelRatio;
  scale = PREVIEW ? 1 : quality.canvas;
  const Wc = Math.max(16, Math.round(innerWidth * dpr * scale)), Hc = Math.max(16, Math.round(innerHeight * dpr * scale));
  if (ROLE === 'main') {
    regions = tiledLayout(Wc, Hc, settings).regions;
    visible = rigNames(settings).map((screenName) => { const box = regions[screenName]; return { name: screenName, rect: { x: box.x / Wc * innerWidth, y: box.y / Hc * innerHeight, w: box.w / Wc * innerWidth, h: box.h / Hc * innerHeight } }; });
  } else if (ROLE === 'span') {
    // one window across the displays: each surface is drawn where its display sits inside the window. The app works
    // that out (as fractions of the window, in real pixels) and tells this page; a surface with no display draws nothing.
    layoutAt = [window.screenX, window.screenY];
    regions = {}; visible = [];
    if (placement) {
      for (const screenName of rigNames(settings)) {
        const area = placement[screenName]; if (!area) continue;
        const sub = (settings.sub && settings.sub[screenName]) || [0, 0, 1, 1];
        const css = { x: (area[0] + sub[0] * area[2]) * innerWidth, y: (area[1] + sub[1] * area[3]) * innerHeight, w: sub[2] * area[2] * innerWidth, h: sub[3] * area[3] * innerHeight };
        visible.push({ name: screenName, rect: css });
        // each edge is rounded to a whole pixel, and the size is the gap between edges. Rounding the size itself can
        // leave a one-pixel black line between two screens that share a display.
        const px = (v) => Math.round(v * dpr * scale), left = px(css.x), top = px(css.y);
        regions[screenName] = { x: left, y: top, w: px(css.x + css.w) - left, h: px(css.y + css.h) - top };
      }
    } else {   // a normal window while the displays aren't all assigned: the surfaces side by side
      regions = tiledLayout(Wc, Hc, settings).regions;
      visible = rigNames(settings).map((screenName) => { const box = regions[screenName]; return { name: screenName, rect: { x: box.x / Wc * innerWidth, y: box.y / Hc * innerHeight, w: box.w / Wc * innerWidth, h: box.h / Hc * innerHeight } }; });
    }
  } else {
    regions = {};
    // the canvas, unfolded, fills the preview
    const rg = rigOf(settings);
    for (const screenName of rg.names) { const geometry = rg.geo[screenName].canvas, left = Math.round(geometry[0] * Wc), top = Math.round(geometry[1] * Hc); regions[screenName] = { x: left, y: top, w: Math.round((geometry[0] + geometry[2]) * Wc) - left, h: Math.round((geometry[1] + geometry[3]) * Hc) - top }; }
    visible = [];
  }
  const size = renderer.getSize(new THREE.Vector2());
  if (size.x !== Wc || size.y !== Hc) renderer.setSize(Wc, Hc, false);
  const sm = quality.shadow || 0;
  sun.castShadow = sm > 0;
  if (sm && sun.shadow.mapSize.x !== sm) { sun.shadow.mapSize.set(sm, sm); if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; } }
  renderer.shadowMap.type = quality.soft ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
  EYE.fromArray(viewerOf(settings));
  computeBuildLayout();
  setDirty(true);
}
// the screens' areas in this window, for the mouse. The preview draws nothing over itself (its list of visible
// screens stays empty) but still needs to know where each screen is, as the unfolded canvas fills it.
export function ptrRegions() {
  if (!PREVIEW) return visible;
  const rg = rigOf(settings);
  return rg.names.map((screenName) => { const geometry = rg.geo[screenName].canvas; return { name: screenName, rect: { x: geometry[0] * innerWidth, y: geometry[1] * innerHeight, w: geometry[2] * innerWidth, h: geometry[3] * innerHeight } }; });
}
export function wallRect() { const v = visible.find((x) => x.name === rigMaster(settings)); return v ? v.rect : { x: 0, y: 0, w: innerWidth, h: innerHeight }; }

// Volume pages draw one canvas covering the back wall, floor and ceiling. The canvas window shows it where the
// screens are. The preview, while it plays everything itself, runs it hidden in a stacked layout and shows each part.
export let BL = null, view = { sx: 1, sy: 1, tx: 0, ty: 0 };
function computeBuildLayout() {
  if (PREVIEW) { BL = stackLayout(settings); view = { sx: 1, sy: 1, tx: 0, ty: 0 }; }
  else if (ROLE === 'span') {
    const regionsCss = {};
    for (const v of visible) regionsCss[v.name] = { x: Math.round(v.rect.x), y: Math.round(v.rect.y), w: Math.round(v.rect.w), h: Math.round(v.rect.h) };
    BL = { Wc: innerWidth, Hc: innerHeight, regions: withBackWall(settings, regionsCss) };
    view = { sx: 1, sy: 1, tx: 0, ty: 0 };
  } else {
    const dpr = devicePixelRatio;
    BL = tiledLayout(Math.round(innerWidth * dpr), Math.round(innerHeight * dpr), settings);
    view = { sx: 1 / dpr, sy: 1 / dpr, tx: 0, ty: 0 };
  }
  Object.assign($('world').style, { width: BL.Wc + 'px', height: BL.Hc + 'px', transform: `translate(${view.tx}px, ${view.ty}px) scale(${view.sx}, ${view.sy})` });
}
