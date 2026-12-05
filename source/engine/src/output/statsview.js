// The on-screen numbers, and showing or hiding the cursor.
import * as THREE from 'three';
import { rigMaster } from '../shared.js';
import { MASTER, PREVIEW, ROLE, settings } from './state.js';
import { renderer } from './renderer.js';
import { visible } from './surfaces.js';
import { layerList, layerParts } from './layerbasics.js';
import { ytPlayer } from './youtube.js';
import { fpsNow, postStatus } from './commands.js';
import { mapping } from './mapping.js';

// Performance > Readout: how fast it draws, and for each video how YouTube or the file is keeping up
let statsT = null;
export function setStats(on) {
  let el = document.getElementById('stats');
  if (!on || !(MASTER || PREVIEW)) { if (statsT) { clearInterval(statsT); statsT = null; } if (el) el.remove(); return; }
  if (statsT) return;
  el = document.createElement('div'); el.id = 'stats'; document.body.append(el);
  const show = () => {
    const v0 = visible.find((x) => x.name === rigMaster(settings)) || visible[0];
    if (PREVIEW) { el.style.left = '8px'; el.style.top = '8px'; } else if (v0) { el.style.left = (v0.rect.x + 12) + 'px'; el.style.top = (v0.rect.y + 12) + 'px'; }
    const lines = [`${PREVIEW ? 'PREVIEW' : 'CANVAS'}  ${fpsNow.toFixed(0)} fps  ${renderer.getSize(new THREE.Vector2()).toArray().join('x')}`];
    for (const layer of layerList) {
      const parts = layerParts.get(layer.id); if (!parts || !parts.video) continue;
      const v = parts.video, q = v.getVideoPlaybackQuality ? v.getVideoPlaybackQuality() : null;
      let ahead = 0; try { for (let i = 0; i < v.buffered.length; i++) if (v.buffered.start(i) <= v.currentTime + 0.1) ahead = Math.max(ahead, v.buffered.end(i) - v.currentTime); } catch (error) { /* none */ }
      let ytq = ''; try { const p = parts.yt && ytPlayer(parts); if (p && p.getPlaybackQuality) ytq = '  youtube ' + p.getPlaybackQuality(); } catch (error) { /* none */ }
      lines.push(`${(layer.name || layer.type).slice(0, 28).toUpperCase()}  ${v.videoWidth}x${v.videoHeight}${ytq}`,
        `   ${v.paused ? 'paused' : 'playing'}  buffered ${ahead.toFixed(1)} s  dropped ${q ? q.droppedVideoFrames : '?'} of ${q ? q.totalVideoFrames : '?'} frames${v.readyState < 3 ? '  WAITING FOR DATA' : ''}`);
    }
    for (const layer of layerList) {
      const parts = layerParts.get(layer.id), c = parts && parts.page && parts.page.cull; if (!c) continue;
      const now = performance.now(), fps = c.lastT ? ((c.frames || 0) - c.lastF) * 1000 / (now - c.lastT) : 0;
      c.lastT = now; c.lastF = c.frames || 0;
      lines.push(`${(layer.name || 'page').slice(0, 28).toUpperCase()}  game ${fps.toFixed(0)} fps  ${parts.page.W}x${parts.page.H}`,
        `   picture drawn: ${c.on && c.rect ? Math.round((c.rect[2] - c.rect[0]) * (c.rect[3] - c.rect[1]) * 100) + '%' : '100%'}`);
    }
    if (lines.length === 1) lines.push('No video playing');
    el.textContent = lines.join('\n');
  };
  show(); statsT = setInterval(show, 500);
}
// hide the mouse pointer on the screens when it has not moved for a few seconds
export let cursorT = null;
export function showCursor() {
  if (ROLE !== 'span') return;
  if (document.body.style.cursor === 'none') document.body.style.cursor = 'default';
  clearTimeout(cursorT);
  cursorT = setTimeout(() => { if (!mapping.on) document.body.style.cursor = 'none'; }, 3000);
}
if (ROLE === 'span') { addEventListener('pointermove', showCursor); showCursor(); }
document.addEventListener('visibilitychange', () => { if (MASTER) postStatus(); });
