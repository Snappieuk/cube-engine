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
  for (const [id, r] of layerParts) {
    if (r.kind === 'model') spins[id] = [r.spin.yaw, r.spin.pitch, r.spin.zoom, r.spin.auto];
    if (r.video) vids[id] = [r.video.currentTime, r.video.paused];
  }
  channel.postMessage({ t: 'gsync', at: Date.now(), nav: [nav.pos.toArray(), nav.yaw, nav.owner], spins, vids });
}
export function takeSync(m) {
  if (!SPLIT || LEAD) return;
  nav.pos.fromArray(m.nav[0]); nav.yaw = m.nav[1]; nav.owner = m.nav[2]; nav.v = { fwd: 0, strafe: 0, turn: 0, rise: 0 };
  for (const [id, a] of Object.entries(m.spins || {})) { const r = layerParts.get(id); if (r && r.spin) { [r.spin.yaw, r.spin.pitch, r.spin.zoom, r.spin.auto] = a; } }
  for (const [id, [t, paused]] of Object.entries(m.vids || {})) {
    const r = layerParts.get(id), v = r && r.video; if (!v || v.readyState < 2) continue;
    if (paused !== v.paused) { if (paused) v.pause(); else v.play().catch(() => {}); }
    const dur = isFinite(v.duration) ? v.duration : 0;
    let diff = t + (paused ? 0 : (Date.now() - m.at) / 1000) - v.currentTime;
    if (dur && Math.abs(diff) > dur / 2) diff -= Math.sign(diff) * dur;   // one of them just looped
    if (Math.abs(diff) > (paused ? 0.04 : 0.5)) { v.currentTime = (v.currentTime + diff + dur) % (dur || Infinity); v.playbackRate = 1; }
    else v.playbackRate = Math.abs(diff) > 0.03 ? 1 + clamp(diff * 0.5, -0.08, 0.08) : 1;
  }
  setDirty(true);
}
