// Looking around 360 content with the mouse captured.
import { clamp } from '../maths.js';
import { LEAD, MASTER, SHELL, settings } from './state.js';
import { wallRect } from './surfaces.js';
import { layerList, layerParts } from './layerbasics.js';
import { toast } from './layerruntime.js';
import { forwardToFrame, frontPage, pagePointAt } from './pagecull.js';
import { webHit } from './webstream.js';
import { arranging, canvasPoint, flatUnder, sendEdit, turnTarget } from './pointer.js';
import { share } from './models.js';
import { activeVolume } from './frames.js';
import { fromAfar } from './commands.js';
import { mapping } from './mapping.js';

// On 360 content (360 video, images, pages and games, 3D models) a click captures the mouse: moving it turns the view,
// like a first-person game, and clicks go to the content at the crosshair in the middle of the main screen. Esc lets
// go. The turning is done here, on the picture, so games and pages carry on exactly as they were made.
const look = { el: null, last: 0 };
// a layer can turn capture off (visuals start with it off): then a click there drags the view instead
export const isVisBox = (id) => { const d = layerList.find((x) => x.id === id); return !!(d && d.type === 'visual'); };
const captures = (d) => (d.type === 'visual' ? d.capture === true : d.capture !== false);
function lookTarget() { if (arranging() || settings.lookMode === 'drag' || fromAfar) return null; const t = turnTarget(); return t && captures(t) ? t : null; }
function crosshair() { const R = wallRect(); return [R.x + R.w / 2, R.y + R.h / 2]; }
// a hint shown on the canvas the first few times something happens, then not again
export function hintOnce(key, msg) {
  if (!LEAD) return;
  let n = 0; try { n = +localStorage.getItem('hint.' + key) || 0; localStorage.setItem('hint.' + key, String(n + 1)); } catch (e) { /* no storage */ }
  if (n < 3) toast(msg, 4000);
}
document.addEventListener('pointerlockchange', () => { if (document.pointerLockElement) hintOnce('lock', 'The mouse is locked to the canvas. Esc unlocks it'); });
function lockLook() { try { const p = document.body.requestPointerLock({ unadjustedMovement: true }); if (p && p.catch) p.catch(() => document.body.requestPointerLock()); } catch (e) { document.body.requestPointerLock(); } }
if (MASTER) {
  document.addEventListener('pointerlockchange', () => {
    const on = document.pointerLockElement === document.body;
    if (on && !look.el) { look.el = document.createElement('div'); look.el.id = 'crosshair'; document.body.append(look.el); }
    if (look.el) { const t = turnTarget(); look.el.style.display = on && !(t && t.dot === false) ? 'block' : 'none'; const [x, y] = crosshair(); Object.assign(look.el.style, { left: x + 'px', top: y + 'px' }); }
    if (!on) { const t = turnTarget(); if (t) { const d = layerList.find((z) => z.id === t.id); if (d && layerParts.get(d.id) && layerParts.get(d.id).kind === 'pano') sendEdit(d.id, { yaw: d.yaw, pitch: d.pitch }, true); } }
  });
  const atCross = () => { const pg = frontPage(); if (!pg) return null; const [x, y] = crosshair(); const q = pagePointAt(x, y, pg.d, pg.r); return q ? { pg, q } : null; };
  addEventListener('pointerdown', (e) => {
    const locked = document.pointerLockElement === document.body;
    if (locked) {
      e.stopImmediatePropagation(); e.preventDefault();
      const a = atCross(); if (a) forwardToFrame(a.pg.r.page.frame, { type: 'down', ...a.q, button: e.button, buttons: 1 });
      return;
    }
    if (!e.isTrusted || e.button !== 0 || activeVolume() || mapping.on) return;   // clicks passed on from the control panel go straight through
    const cp = canvasPoint(e.clientX, e.clientY);
    if (!cp || flatUnder(cp) || (SHELL && webHit(e.clientX, e.clientY)) || !lookTarget()) return;
    e.stopImmediatePropagation(); e.preventDefault();
    lockLook();
  }, true);
  addEventListener('pointerup', (e) => {
    if (document.pointerLockElement !== document.body) return;
    e.stopImmediatePropagation();
    const a = atCross(); if (a) forwardToFrame(a.pg.r.page.frame, { type: 'up', ...a.q, button: e.button });
  }, true);
  addEventListener('pointermove', (e) => {
    if (document.pointerLockElement !== document.body) return;
    e.stopImmediatePropagation();
    const t = turnTarget(); if (!t) return;
    const d = layerList.find((z) => z.id === t.id), r = layerParts.get(t.id); if (!d || !r) return;
    const dx = e.movementX || 0, dy = e.movementY || 0;
    // like a first-person game: mouse right looks right, mouse up looks up (the opposite of dragging the picture)
    if (r.kind === 'pano') sendEdit(d.id, { yaw: (((d.yaw || 0) + dx * 0.1 + 540) % 360) - 180, pitch: clamp((d.pitch || 0) - dy * 0.07, -60, 60) });
    else share('spin', { id: d.id, dyaw: -dx * 0.004, dpitch: -dy * 0.003 });
    // hovering: the page sees the pointer at the crosshair
    const now = performance.now();
    if (now - look.last > 33) { look.last = now; const a = atCross(); if (a) forwardToFrame(a.pg.r.page.frame, { type: 'move', ...a.q, buttons: e.buttons }); }
  }, true);
}
