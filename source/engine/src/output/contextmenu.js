// The right-click menu on the canvas window.
import { clamp } from '../maths.js';
import { roomTextMoved } from '../shared.js';
import { MASTER, ROLE, SHELL, channel } from './state.js';
import { roomText } from './scene.js';
import { layerList, layerParts } from './layerbasics.js';
import { forwardToFrame, frontPage, pagePointAt } from './pagecull.js';
import { webHit } from './webstream.js';
import { arranging, canvasCursor, canvasLocked, canvasPoint, canvasDrag, flatUnder, lookDirAt, sendEdit, setCanvasDrag,
  setWheelT, turnTarget, wheelT } from './pointer.js';
import { isVisBox } from './look.js';
import { share } from './models.js';
import { activeVolume } from './frames.js';
import { layerCmd } from './commands.js';

// ---- right-click menu on the canvas window: in Arrange for anything, in Interact for anything that is not a page or
// game (those keep their own right-click). Right-drag still turns the view.
let cmenu = null, cmenuDown = null;
function closeCmenu() { if (cmenu) { cmenu.remove(); cmenu = null; } }
function itemUnder(x, y) {
  const cp = canvasPoint(x, y); if (!cp) return null;
  if (!arranging() && SHELL && webHit(x, y)) return null;
  const f = flatUnder(cp); if (f) return f;
  const t = turnTarget(x, y); if (!t) return null;
  const r = layerParts.get(t.id);
  return !arranging() && r && (r.page || r.direct) ? null : t;
}
function openCmenu(x, y, d) {
  closeCmenu();
  channel.postMessage({ t: 'layerAction', id: d.id, action: 'select' });
  const items = [['front', 'Bring to front'], ['back', 'Send to back'], ['hide', 'Hide'], ['dup', 'Duplicate']];
  if (d.type === 'web') items.push(['reload', 'Reload page']);
  items.push(null, ['delete', 'Delete']);
  cmenu = document.createElement('div'); cmenu.className = 'ctx';
  const head = document.createElement('div'); head.className = 'ctxhead'; head.textContent = d.name || d.type; cmenu.append(head);
  for (const it of items) {
    if (!it) { const sp = document.createElement('div'); sp.className = 'ctxsep'; cmenu.append(sp); continue; }
    const b = document.createElement('button'); b.className = 'ctxitem' + (it[0] === 'delete' ? ' danger' : ''); b.textContent = it[1];
    b.addEventListener('click', () => { closeCmenu(); channel.postMessage({ t: 'layerAction', id: d.id, action: it[0] }); });
    cmenu.append(b);
  }
  document.body.append(cmenu);
  const rc = cmenu.getBoundingClientRect();
  cmenu.style.left = Math.min(x, innerWidth - rc.width - 4) + 'px'; cmenu.style.top = Math.min(y, innerHeight - rc.height - 4) + 'px';
}
if (MASTER) {
  addEventListener('pointerdown', (e) => {
    if (cmenu && !cmenu.contains(e.target)) { closeCmenu(); if (e.button !== 2) { e.stopImmediatePropagation(); e.preventDefault(); } }
    cmenuDown = e.button === 2 ? { x: e.clientX, y: e.clientY } : null;
  }, true);
  addEventListener('contextmenu', (e) => {
    const d0 = cmenuDown; cmenuDown = null;
    if (!d0 || document.pointerLockElement || activeVolume() || Math.hypot(e.clientX - d0.x, e.clientY - d0.y) > 5) return;
    const d = itemUnder(e.clientX, e.clientY);
    if (d) openCmenu(e.clientX, e.clientY, d);
  });
  addEventListener('keydown', (e) => { if (cmenu && e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); closeCmenu(); } }, true);
}
{
  addEventListener('contextmenu', (e) => e.preventDefault());
  addEventListener('pointerdown', (e) => {
    if (activeVolume()) return;
    if (e.button === 2) {
      // right-drag: turn the view. The game or page is never told, so it carries on as it was made.
      const t = canvasPoint(e.clientX, e.clientY) && turnTarget();
      if (t) { setCanvasDrag({ mode: 'turn', id: t.id, x: e.clientX, y: e.clientY, moved: true, look: true }); try { document.body.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ } return; }
    }
    if (!arranging() && SHELL && webHit(e.clientX, e.clientY)) return;
    const cp = canvasPoint(e.clientX, e.clientY);
    if (!cp) return;
    const f = flatUnder(cp);
    const pg = !f && !arranging() && frontPage();
    // a 360 page: a click goes to the page, a drag turns the view. The press is held back until it is clear which.
    if (pg) { const q = pagePointAt(e.clientX, e.clientY, pg.d, pg.r); if (q) setCanvasDrag({ mode: 'page', id: pg.d.id, q, x: e.clientX, y: e.clientY, button: e.button, moved: false }); return; }
    if (f) setCanvasDrag({ mode: 'move', id: f.id, cp, rect: f.rect.slice(), x: e.clientX, y: e.clientY, moved: false, button: e.button });
    else { const t = turnTarget(e.clientX, e.clientY); if (t) setCanvasDrag({ mode: 'turn', id: t.id, x: e.clientX, y: e.clientY, moved: false, text: roomText(t) }); }
    if (canvasDrag) { try { document.body.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ } }
  });
  addEventListener('pointermove', (e) => {
    const pg = !canvasDrag && !arranging() && frontPage();
    if (pg && !activeVolume() && !(SHELL && webHit(e.clientX, e.clientY))) {
      const cp = canvasPoint(e.clientX, e.clientY);
      if (canvasDrag || (cp && !flatUnder(cp))) { const q = pagePointAt(e.clientX, e.clientY, pg.d, pg.r); if (q) forwardToFrame(pg.r.page.frame, { type: 'move', ...q, buttons: e.buttons }); if (!canvasDrag) { document.body.style.cursor = 'default'; return; } }
    }
    if (canvasDrag && canvasDrag.mode === 'page') {
      if (Math.hypot(e.clientX - canvasDrag.x, e.clientY - canvasDrag.y) > 6) setCanvasDrag({ mode: 'turn', id: canvasDrag.id, x: e.clientX, y: e.clientY, moved: true });
      return;
    }
    if (!canvasDrag) { if (ROLE === 'span' || document.body.style.cursor !== 'none') document.body.style.cursor = canvasCursor(e); return; }
    const dist = Math.hypot(e.clientX - canvasDrag.x, e.clientY - canvasDrag.y);
    if (dist > 4) canvasDrag.moved = true;
    if (!canvasDrag.moved || (canvasLocked() && canvasDrag.mode === 'move' && !isVisBox(canvasDrag.id))) return;
    if (canvasDrag.mode === 'move') {
      const cp = canvasPoint(e.clientX, e.clientY); if (!cp) return;
      const [x, y, w, h] = canvasDrag.rect;
      const nx = clamp(x + cp[0] - canvasDrag.cp[0], -w * 0.9, 1 - w * 0.1), ny = clamp(y + cp[1] - canvasDrag.cp[1], -h * 0.9, 1 - h * 0.1);
      sendEdit(canvasDrag.id, { rect: [nx, ny, w, h] });
    } else {
      const dx = e.clientX - canvasDrag.x, dy = e.clientY - canvasDrag.y;
      canvasDrag.x = e.clientX; canvasDrag.y = e.clientY;
      const d = layerList.find((z) => z.id === canvasDrag.id), r = layerParts.get(canvasDrag.id);
      if (!d || !r) return;
      if (canvasDrag.text) {
        // text in the room follows the pointer round the walls, floor and ceiling
        const a = lookDirAt(e.clientX, e.clientY), b = lookDirAt(e.clientX - dx, e.clientY - dy);
        if (a && b) sendEdit(d.id, roomTextMoved(d, b.toArray(), a.toArray()));
      } else if (r.kind === 'pano') sendEdit(d.id, { yaw: (((d.yaw || 0) - dx * 0.12 + 540) % 360) - 180, pitch: clamp((d.pitch || 0) + dy * 0.08, -45, 45) });
      else share('spin', { id: d.id, dyaw: dx * 0.004, dpitch: dy * 0.003 });
    }
    document.body.style.cursor = 'grabbing';
  });
  addEventListener('pointerup', (e) => {
    const g = canvasDrag; setCanvasDrag(null);
    if (!g) return;
    if (g.mode === 'page') {
      const pg = frontPage();
      if (pg) { forwardToFrame(pg.r.page.frame, { type: 'down', ...g.q, button: g.button, buttons: 1 }); forwardToFrame(pg.r.page.frame, { type: 'up', ...g.q, button: g.button }); }
      return;
    }
    const d = layerList.find((z) => z.id === g.id);
    if (g.moved) { if (d && !(canvasLocked() && g.mode === 'move')) sendEdit(g.id, g.mode === 'move' ? { rect: d.rect } : { yaw: d.yaw, pitch: d.pitch }, true); return; }
    // a click, not a drag
    if (g.mode === 'move' && d) {
      const r = layerParts.get(d.id);
      if (arranging()) { /* only selects */ }
      else if (r && r.slides) layerCmd({ id: d.id, cmd: 'slide', delta: e.button === 2 ? -1 : 1 });
      else if (r && r.video && !r.live) layerCmd({ id: d.id, cmd: 'toggle' });
      channel.postMessage({ t: 'canvasEdit', id: d.id, patch: {}, done: true });   // selects it in the control panel
    }
  });
  addEventListener('wheel', (e) => {
    if (activeVolume()) return;
    if (!arranging() && SHELL && webHit(e.clientX, e.clientY)) return;
    const cp = canvasPoint(e.clientX, e.clientY); if (!cp) return;
    const f = flatUnder(cp);
    const pg = !f && !arranging() && frontPage();
    if (pg) { const q = pagePointAt(e.clientX, e.clientY, pg.d, pg.r); if (q) forwardToFrame(pg.r.page.frame, { type: 'wheel', ...q, deltaY: e.deltaY }); return; }
    if (f && canvasLocked() && f.type !== 'visual') return;   // a visual box has nothing to click, so it moves and resizes in either mode
    if (f) {
      // resize around the pointer
      const k = Math.exp(-e.deltaY * 0.0012);
      const [x, y, w, h] = f.rect;
      const nw = clamp(w * k, 0.02, 3), nh = nw * h / w;
      const nx = cp[0] - (cp[0] - x) * nw / w, ny = cp[1] - (cp[1] - y) * nh / h;
      sendEdit(f.id, { rect: [nx, ny, nw, nh] });
      clearTimeout(wheelT); setWheelT(setTimeout(() => sendEdit(f.id, { rect: f.rect }, true), 250));
      return;
    }
    const t = turnTarget();
    if (t && layerParts.get(t.id).kind === 'model') share('spin', { id: t.id, dzoom: e.deltaY * 0.002 });
  }, { passive: true });
}
