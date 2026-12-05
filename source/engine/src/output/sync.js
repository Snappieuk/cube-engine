// Keeping several canvas windows in step.
import { clamp } from '../maths.js';
import { LEAD, SPLIT, channel } from './state.js';
import { nav, layerParts, setDirty } from './layerbasics.js';

// With several canvas windows the lead sends what moves on its own (the walking position, turned models, video
// times) twenty times a second, and the others match it. Videos are nudged faster or slower to stay together,
// and only jump when they are far apart.
let syncAcc = 0;
export function sendSync(dt) {
  if (!SPLIT || !LEAD || (syncAcc += dt) < 0.05) return;
  syncAcc = 0;
  const spins = {}, vids = {};
  for (const [id, parts] of layerParts) {
    if (parts.kind === 'model') spins[id] = [parts.spin.yaw, parts.spin.pitch, parts.spin.zoom, parts.spin.auto];
    if (parts.video) vids[id] = [parts.video.currentTime, parts.video.paused];
  }
  channel.postMessage({ t: 'gsync', at: Date.now(), nav: [nav.pos.toArray(), nav.yaw, nav.owner], spins, vids });
}
export function takeSync(message) {
  if (!SPLIT || LEAD) return;
  nav.pos.fromArray(message.nav[0]); nav.yaw = message.nav[1]; nav.owner = message.nav[2]; nav.v = { fwd: 0, strafe: 0, turn: 0, rise: 0 };
  for (const [id, a] of Object.entries(message.spins || {})) { const parts = layerParts.get(id); if (parts && parts.spin) { [parts.spin.yaw, parts.spin.pitch, parts.spin.zoom, parts.spin.auto] = a; } }
  for (const [id, [time, paused]] of Object.entries(message.vids || {})) {
    const parts = layerParts.get(id), v = parts && parts.video; if (!v || v.readyState < 2) continue;
    if (paused !== v.paused) { if (paused) v.pause(); else v.play().catch(() => {}); }
    const dur = isFinite(v.duration) ? v.duration : 0;
    let diff = time + (paused ? 0 : (Date.now() - message.at) / 1000) - v.currentTime;
    if (dur && Math.abs(diff) > dur / 2) diff -= Math.sign(diff) * dur;   // one of them just looped
    if (Math.abs(diff) > (paused ? 0.04 : 0.5)) { v.currentTime = (v.currentTime + diff + dur) % (dur || Infinity); v.playbackRate = 1; }
    else v.playbackRate = Math.abs(diff) > 0.03 ? 1 + clamp(diff * 0.5, -0.08, 0.08) : 1;
  }
  setDirty(true);
}
