// Taking a new list of layers from the control panel.
import * as THREE from 'three';
import { LEAD, MASTER, SPLIT } from './state.js';
import { roomText } from './scene.js';
import { layerList, layerParts, setLayerList, setDirty } from './layerbasics.js';
import { createLayerParts, disposeLayerParts, sourceKey } from './layerruntime.js';
import { drawGenerated, generatedKey } from './textlayers.js';
import { webPageSize } from './webpages.js';
import { makeWebTexture, startWebStream } from './webstream.js';
import { placeFrames } from './frames.js';
import { postStatus } from './commands.js';
import { fromOlderNames } from '../shared/layers.js';

export function textureOf(parts) {
  if (!parts || !parts.loaded) return null;
  if (parts.slides) { const texture = parts.slides.texs[parts.slides.index]; return texture instanceof THREE.Texture ? texture : null; }
  return parts.tex || null;
}
export function setLayers(newDefs) {
  newDefs.forEach(fromOlderNames);
  const ids = new Set(newDefs.map((newDef) => newDef.id));
  for (const [id, parts] of layerParts) if (!ids.has(id)) { disposeLayerParts(parts); layerParts.delete(id); }
  setLayerList(newDefs);
  for (const layer of layerList) refreshLayer(layer);
  if (MASTER) { placeFrames(); postStatus(); }
  setDirty(true);
}

// Brings one layer's working parts in line with what the control panel now says about it.
function refreshLayer(layer) {
  const parts = layerParts.get(layer.id);
  if (!parts || parts.key !== sourceKey(layer)) { if (parts) disposeLayerParts(parts); createLayerParts(layer); }
  else {
    if (parts.video && !parts.yt) parts.video.loop = layer.loop !== false;
    if ((layer.type === 'pano' || layer.type === 'flat') && parts.loaded && !parts.slides) parts.kind = layer.type;
    if ((layer.type === 'text' || layer.type === 'colour') && parts.loaded && parts.genKey !== generatedKey(layer)) drawGenerated(layer, parts);
    if (layer.type === 'text' && parts.loaded) parts.kind = roomText(layer) ? 'pano' : 'flat';
    if ((layer.type === 'camera' || layer.type === 'screen') && parts.loaded) parts.kind = layer.as === 'pano' || layer.as === 'game' ? 'pano' : 'flat';
    if (layer.type === 'youtube' && parts.loaded) parts.kind = (parts.yt && parts.yt.ad) || layer.as === 'flat' ? 'flat' : 'pano';
    if (parts.web && parts.loaded && (!SPLIT || LEAD)) {
      const [pw, ph] = webPageSize(layer);
      if ((layer.zoom || 100) !== parts.web.zoom) { parts.web.zoom = layer.zoom || 100; window.engineShell.webZoom(layer.id, parts.web.zoom / 100); }
      if (Math.abs(pw / ph - parts.web.w / parts.web.h) / (parts.web.w / parts.web.h) > 0.06 || Math.abs(pw - parts.web.w) / parts.web.w > 0.15) {
        clearTimeout(parts.resizeT);
        parts.resizeT = setTimeout(async () => {
          const res = await window.engineShell.webResize(layer.id, pw, ph);
          if (!res || parts.dead) return;
          parts.web.w = res.width; parts.web.h = res.height; parts.aspect = res.width / res.height;
          if (parts.web.stream) await startWebStream(layer.id, parts);   // a stream keeps the size it started at: start it again
          else { parts.tex.dispose(); parts.tex = makeWebTexture(res.width, res.height); }
          setDirty(true);
        }, 400);
      }
    }
  }
}
