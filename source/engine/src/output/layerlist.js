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

export function textureOf(r) {
  if (!r || !r.loaded) return null;
  if (r.slides) { const t = r.slides.texs[r.slides.index]; return t instanceof THREE.Texture ? t : null; }
  return r.tex || null;
}
export function setLayers(newDefs) {
  newDefs.forEach(fromOlderNames);
  const ids = new Set(newDefs.map((d) => d.id));
  for (const [id, r] of layerParts) if (!ids.has(id)) { disposeLayerParts(r); layerParts.delete(id); }
  setLayerList(newDefs);
  for (const d of layerList) {
    const r = layerParts.get(d.id);
    if (!r || r.key !== sourceKey(d)) { if (r) disposeLayerParts(r); createLayerParts(d); }
    else {
      if (r.video && !r.yt) r.video.loop = d.loop !== false;
      if ((d.type === 'pano' || d.type === 'flat') && r.loaded && !r.slides) r.kind = d.type;
      if ((d.type === 'text' || d.type === 'colour') && r.loaded && r.genKey !== generatedKey(d)) drawGenerated(d, r);
      if (d.type === 'text' && r.loaded) r.kind = roomText(d) ? 'pano' : 'flat';
      if ((d.type === 'camera' || d.type === 'screen') && r.loaded) r.kind = d.as === 'pano' || d.as === 'game' ? 'pano' : 'flat';
      if (d.type === 'youtube' && r.loaded) r.kind = (r.yt && r.yt.ad) || d.as === 'flat' ? 'flat' : 'pano';
      if (r.web && r.loaded && (!SPLIT || LEAD)) {
        const [pw, ph] = webPageSize(d);
        if ((d.zoom || 100) !== r.web.zoom) { r.web.zoom = d.zoom || 100; window.engineShell.webZoom(d.id, r.web.zoom / 100); }
        if (Math.abs(pw / ph - r.web.w / r.web.h) / (r.web.w / r.web.h) > 0.06 || Math.abs(pw - r.web.w) / r.web.w > 0.15) {
          clearTimeout(r.resizeT);
          r.resizeT = setTimeout(async () => {
            const res = await window.engineShell.webResize(d.id, pw, ph);
            if (!res || r.dead) return;
            r.web.w = res.width; r.web.h = res.height; r.aspect = res.width / res.height;
            if (r.web.stream) await startWebStream(d.id, r);   // a stream keeps the size it started at: start it again
            else { r.tex.dispose(); r.tex = makeWebTexture(res.width, res.height); }
            setDirty(true);
          }, 400);
        }
      }
    }
  }
  if (MASTER) { placeFrames(); postStatus(); }
  setDirty(true);
}
