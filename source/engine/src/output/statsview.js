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
      const v = parts.video, playback = v.getVideoPlaybackQuality ? v.getVideoPlaybackQuality() : null;
      let ahead = 0; try { for (let i = 0; i < v.buffered.length; i++) if (v.buffered.start(i) <= v.currentTime + 0.1) ahead = Math.max(ahead, v.buffered.end(i) - v.currentTime); } catch (error) { /* none */ }
      let ytq = ''; try { const player = parts.yt && ytPlayer(parts); if (player && player.getPlaybackQuality) ytq = '  youtube ' + player.getPlaybackQuality(); } catch (error) { /* none */ }
      lines.push(`${(layer.name || layer.type).slice(0, 28).toUpperCase()}  ${v.videoWidth}x${v.videoHeight}${ytq}`,
        `   ${v.paused ? 'paused' : 'playing'}  buffered ${ahead.toFixed(1)} s  dropped ${playback ? playback.droppedVideoFrames : '?'} of ${playback ? playback.totalVideoFrames : '?'} frames${v.readyState < 3 ? '  WAITING FOR DATA' : ''}`);
    }
    for (const layer of layerList) {
      const parts = layerParts.get(layer.id), cull = parts && parts.page && parts.page.cull; if (!cull) continue;
      const now = performance.now(), fps = cull.lastT ? ((cull.frames || 0) - cull.lastF) * 1000 / (now - cull.lastT) : 0;
      cull.lastT = now; cull.lastF = cull.frames || 0;
      lines.push(`${(layer.name || 'page').slice(0, 28).toUpperCase()}  game ${fps.toFixed(0)} fps  ${parts.page.W}x${parts.page.H}`,
        `   picture drawn: ${cull.on && cull.rect ? Math.round((cull.rect[2] - cull.rect[0]) * (cull.rect[3] - cull.rect[1]) * 100) + '%' : '100%'}`);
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
