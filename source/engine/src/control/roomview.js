// The live canvas for the 3D views.
import { dom } from '../dom.js';
import { $, settings, channel, outputOpen } from './state.js';
import { previewDown, previewMove, previewUp } from './preview.js';
import { editScreen, room, roomPush, roomSync } from './room.js';
import { liveView } from './live.js';
import { renderRoomProps } from './roomprops.js';
import { loadMod } from './importing.js';

// The preview draws the whole canvas, so its picture is streamed onto each screen at that screen's place on the canvas.
export function liveCanvas() {
  try { return $('pvframe').contentDocument.querySelector('#stage canvas'); } catch (error) { return null; }
}
$('pvframe').addEventListener('load', () => { setTimeout(() => { if (view3d.ed) view3d.ed.setContent(liveCanvas()); if (room.ed && room.content) room.ed.setContent(liveCanvas()); }, 800); });
// the 3D view on the Canvas tab: the canvas on the screens. Content works on the picture, Screens moves the screens.
export const view3d = { on: false, el: null, ed: null, tool: 'content' };
const v3 = { live: false };
// to the canvas window when it is open, else to the preview (which plays everything itself while the canvas is closed)
export function vpointer(type, event) { channel.postMessage({ t: 'vpointer', to: outputOpen() ? 'canvas' : 'preview', type, cu: event.cuv[0], cv: event.cuv[1], button: event.button || 0 }); }
// the preview may not be ready when a 3D view opens: keep trying until its picture is there
setInterval(() => {
  const canvas = liveCanvas(); if (!canvas) return;
  if (view3d.ed && view3d.on) view3d.ed.setContent(canvas);
  if (room.ed && room.content) room.ed.setContent(canvas);
}, 1500);
export function contentApi() {
  return {
    // Interact (with the canvas open): the press goes to the canvas window, like clicking the real screens.
    // Arrange, or no canvas window: move and resize things, as in the flat preview.
    contentDown: (event) => { v3.live = settings.canvasMouse !== 'arrange'; if (v3.live) vpointer('down', event); else previewDown(event); },
    contentMove: (event) => { if (v3.live) vpointer('move', event); else previewMove(event); },
    contentUp: (event) => { if (v3.live) vpointer('up', event); else previewUp(); v3.live = false; },
    change: (screenName, patch) => editScreen(screenName, patch, 'gizmo'),
    commit: () => { roomPush(true); renderRoomProps(); },
    select: (screenName) => { room.sel = screenName; for (const ed of [room.ed, view3d.ed]) if (ed) ed.select(screenName); renderRoomProps(); },
  };
}
async function setView(v) {
  view3d.on = v === '3d';
  document.querySelectorAll('#viewmode button').forEach((b) => b.classList.toggle('on', b.dataset.v === v));
  liveView(v === 'live');
  $('pvwrap').classList.toggle('is3d', view3d.on);
  const box = $('pv3d'); box.hidden = !view3d.on;
  if (!view3d.on) return;
  if (!view3d.el) {
    view3d.el = dom('div', { class: 'roomview' });
    const tools = dom('div', { class: 'roomtools' },
      dom('div', { class: 'seg' }, [['content', 'Content'], ['screens', 'Screens']].map(([tab, label]) => dom('button', { class: view3d.tool === tab ? 'on' : '', title: tab === 'content' ? 'Drag pictures and turn 360s on the screens' : 'Pick and move the screens themselves', onclick: (event) => {
        view3d.tool = tab; view3d.ed && view3d.ed.setTool(tab);
        event.target.parentNode.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b === event.target)); } }, label))),
      dom('span', { class: 'sp' }),
      dom('div', { class: 'seg views' }, [['fit', 'Fit'], ['front', 'Front'], ['top', 'Top'], ['viewer', 'Viewer']].map(([k, label]) => dom('button', { onclick: () => view3d.ed && (k === 'fit' ? view3d.ed.frame() : view3d.ed.view(k)) }, label))));
    box.append(tools, view3d.el, dom('div', { class: 'roomkeys' }, 'Click and drag on a screen to use what is on it, the same as on the real screens. Drag empty space to look around.'));
    const { mountRoomEditor } = await loadMod('/engine/roomedit.js');
    view3d.ed = mountRoomEditor(view3d.el, contentApi());
    view3d.ed.setTool(view3d.tool);
    roomSync(); view3d.ed.setContent(liveCanvas());
    setTimeout(() => view3d.ed.frame(), 50);
  }
}
document.querySelectorAll('#viewmode button').forEach((b) => b.addEventListener('click', () => setView(b.dataset.v)));
