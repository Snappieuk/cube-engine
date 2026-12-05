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
  const under = flatUnder(cp); if (under) return under;
  const target = turnTarget(x, y); if (!target) return null;
  const parts = layerParts.get(target.id);
  return !arranging() && parts && (parts.page || parts.direct) ? null : target;
}
function openCmenu(x, y, layer) {
  closeCmenu();
  channel.postMessage({ t: 'layerAction', id: layer.id, action: 'select' });
  const items = [['front', 'Bring to front'], ['back', 'Send to back'], ['hide', 'Hide'], ['dup', 'Duplicate']];
  if (layer.type === 'web') items.push(['reload', 'Reload page']);
  items.push(null, ['delete', 'Delete']);
  cmenu = document.createElement('div'); cmenu.className = 'ctx';
  const head = document.createElement('div'); head.className = 'ctxhead'; head.textContent = layer.name || layer.type; cmenu.append(head);
  for (const it of items) {
    if (!it) { const sp = document.createElement('div'); sp.className = 'ctxsep'; cmenu.append(sp); continue; }
    const b = document.createElement('button'); b.className = 'ctxitem' + (it[0] === 'delete' ? ' danger' : ''); b.textContent = it[1];
    b.addEventListener('click', () => { closeCmenu(); channel.postMessage({ t: 'layerAction', id: layer.id, action: it[0] }); });
    cmenu.append(b);
  }
  document.body.append(cmenu);
  const rc = cmenu.getBoundingClientRect();
  cmenu.style.left = Math.min(x, innerWidth - rc.width - 4) + 'px'; cmenu.style.top = Math.min(y, innerHeight - rc.height - 4) + 'px';
}
if (MASTER) {
  addEventListener('pointerdown', (event) => {
    if (cmenu && !cmenu.contains(event.target)) { closeCmenu(); if (event.button !== 2) { event.stopImmediatePropagation(); event.preventDefault(); } }
    cmenuDown = event.button === 2 ? { x: event.clientX, y: event.clientY } : null;
  }, true);
  addEventListener('contextmenu', (event) => {
    const d0 = cmenuDown; cmenuDown = null;
    if (!d0 || document.pointerLockElement || activeVolume() || Math.hypot(event.clientX - d0.x, event.clientY - d0.y) > 5) return;
    const under = itemUnder(event.clientX, event.clientY);
    if (under) openCmenu(event.clientX, event.clientY, under);
  });
  addEventListener('keydown', (event) => { if (cmenu && event.key === 'Escape') { event.preventDefault(); event.stopImmediatePropagation(); closeCmenu(); } }, true);
}
{
  addEventListener('contextmenu', (event) => event.preventDefault());
  addEventListener('pointerdown', (event) => {
    if (activeVolume()) return;
    if (event.button === 2) {
      // right-drag: turn the view. The game or page is never told, so it carries on as it was made.
      const target = canvasPoint(event.clientX, event.clientY) && turnTarget();
      if (target) { setCanvasDrag({ mode: 'turn', id: target.id, x: event.clientX, y: event.clientY, moved: true, look: true }); try { document.body.setPointerCapture(event.pointerId); } catch (err) { /* ignore */ } return; }
    }
    if (!arranging() && SHELL && webHit(event.clientX, event.clientY)) return;
    const cp = canvasPoint(event.clientX, event.clientY);
    if (!cp) return;
    const under = flatUnder(cp);
    const pg = !under && !arranging() && frontPage();
    // a 360 page: a click goes to the page, a drag turns the view. The press is held back until it is clear which.
    if (pg) { const point = pagePointAt(event.clientX, event.clientY, pg.d, pg.r); if (point) setCanvasDrag({ mode: 'page', id: pg.d.id, q: point, x: event.clientX, y: event.clientY, button: event.button, moved: false }); return; }
    if (under) setCanvasDrag({ mode: 'move', id: under.id, cp, rect: under.rect.slice(), x: event.clientX, y: event.clientY, moved: false, button: event.button });
    else { const target = turnTarget(event.clientX, event.clientY); if (target) setCanvasDrag({ mode: 'turn', id: target.id, x: event.clientX, y: event.clientY, moved: false, text: roomText(target) }); }
    if (canvasDrag) { try { document.body.setPointerCapture(event.pointerId); } catch (err) { /* ignore */ } }
  });
  addEventListener('pointermove', (event) => {
    const pg = !canvasDrag && !arranging() && frontPage();
    if (pg && !activeVolume() && !(SHELL && webHit(event.clientX, event.clientY))) {
      const cp = canvasPoint(event.clientX, event.clientY);
      if (canvasDrag || (cp && !flatUnder(cp))) { const point = pagePointAt(event.clientX, event.clientY, pg.d, pg.r); if (point) forwardToFrame(pg.r.page.frame, { type: 'move', ...point, buttons: event.buttons }); if (!canvasDrag) { document.body.style.cursor = 'default'; return; } }
    }
    if (canvasDrag && canvasDrag.mode === 'page') {
      if (Math.hypot(event.clientX - canvasDrag.x, event.clientY - canvasDrag.y) > 6) setCanvasDrag({ mode: 'turn', id: canvasDrag.id, x: event.clientX, y: event.clientY, moved: true });
      return;
    }
    if (!canvasDrag) { if (ROLE === 'span' || document.body.style.cursor !== 'none') document.body.style.cursor = canvasCursor(event); return; }
    const dist = Math.hypot(event.clientX - canvasDrag.x, event.clientY - canvasDrag.y);
    if (dist > 4) canvasDrag.moved = true;
    if (!canvasDrag.moved || (canvasLocked() && canvasDrag.mode === 'move' && !isVisBox(canvasDrag.id))) return;
    if (canvasDrag.mode === 'move') {
      const cp = canvasPoint(event.clientX, event.clientY); if (!cp) return;
      const [x, y, width, height] = canvasDrag.rect;
      const nx = clamp(x + cp[0] - canvasDrag.cp[0], -width * 0.9, 1 - width * 0.1), ny = clamp(y + cp[1] - canvasDrag.cp[1], -height * 0.9, 1 - height * 0.1);
      sendEdit(canvasDrag.id, { rect: [nx, ny, width, height] });
    } else {
      const dx = event.clientX - canvasDrag.x, dy = event.clientY - canvasDrag.y;
      canvasDrag.x = event.clientX; canvasDrag.y = event.clientY;
      const layer = layerList.find((z) => z.id === canvasDrag.id), parts = layerParts.get(canvasDrag.id);
      if (!layer || !parts) return;
      if (canvasDrag.text) {
        // text in the room follows the pointer round the walls, floor and ceiling
        const a = lookDirAt(event.clientX, event.clientY), b = lookDirAt(event.clientX - dx, event.clientY - dy);
        if (a && b) sendEdit(layer.id, roomTextMoved(layer, b.toArray(), a.toArray()));
      } else if (parts.kind === 'pano') sendEdit(layer.id, { yaw: (((layer.yaw || 0) - dx * 0.12 + 540) % 360) - 180, pitch: clamp((layer.pitch || 0) + dy * 0.08, -45, 45) });
      else share('spin', { id: layer.id, dyaw: dx * 0.004, dpitch: dy * 0.003 });
    }
    document.body.style.cursor = 'grabbing';
  });
  addEventListener('pointerup', (event) => {
    const grab = canvasDrag; setCanvasDrag(null);
    if (!grab) return;
    if (grab.mode === 'page') {
      const pg = frontPage();
      if (pg) { forwardToFrame(pg.r.page.frame, { type: 'down', ...grab.q, button: grab.button, buttons: 1 }); forwardToFrame(pg.r.page.frame, { type: 'up', ...grab.q, button: grab.button }); }
      return;
    }
    const layer = layerList.find((z) => z.id === grab.id);
    if (grab.moved) { if (layer && !(canvasLocked() && grab.mode === 'move')) sendEdit(grab.id, grab.mode === 'move' ? { rect: layer.rect } : { yaw: layer.yaw, pitch: layer.pitch }, true); return; }
    // a click, not a drag
    if (grab.mode === 'move' && layer) {
      const parts = layerParts.get(layer.id);
      if (arranging()) { /* only selects */ }
      else if (parts && parts.slides) layerCmd({ id: layer.id, cmd: 'slide', delta: event.button === 2 ? -1 : 1 });
      else if (parts && parts.video && !parts.live) layerCmd({ id: layer.id, cmd: 'toggle' });
      channel.postMessage({ t: 'canvasEdit', id: layer.id, patch: {}, done: true });   // selects it in the control panel
    }
  });
  addEventListener('wheel', (event) => {
    if (activeVolume()) return;
    if (!arranging() && SHELL && webHit(event.clientX, event.clientY)) return;
    const cp = canvasPoint(event.clientX, event.clientY); if (!cp) return;
    const under = flatUnder(cp);
    const pg = !under && !arranging() && frontPage();
    if (pg) { const point = pagePointAt(event.clientX, event.clientY, pg.d, pg.r); if (point) forwardToFrame(pg.r.page.frame, { type: 'wheel', ...point, deltaY: event.deltaY }); return; }
    if (under && canvasLocked() && under.type !== 'visual') return;   // a visual box has nothing to click, so it moves and resizes in either mode
    if (under) {
      // resize around the pointer
      const k = Math.exp(-event.deltaY * 0.0012);
      const [x, y, width, height] = under.rect;
      const nw = clamp(width * k, 0.02, 3), nh = nw * height / width;
      const nx = cp[0] - (cp[0] - x) * nw / width, ny = cp[1] - (cp[1] - y) * nh / height;
      sendEdit(under.id, { rect: [nx, ny, nw, nh] });
      clearTimeout(wheelT); setWheelT(setTimeout(() => sendEdit(under.id, { rect: under.rect }, true), 250));
      return;
    }
    const target = turnTarget();
    if (target && layerParts.get(target.id).kind === 'model') share('spin', { id: target.id, dzoom: event.deltaY * 0.002 });
  }, { passive: true });
}
