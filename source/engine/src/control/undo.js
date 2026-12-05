// Undo and redo.
import { $, settings, channel, layers, selectedId, setLayers, setSelectedId } from './state.js';
import { reopenCanvasSoon, saveConfig } from './saving.js';
import { loadLibrary } from './library.js';
import { renderLayers } from './layerslist.js';
import { renderProps } from './props.js';
import { nodeEditor, nodeEdFor } from './nodes.js';
import { shown } from './cues.js';
import { drawPreview, sizePreview } from './preview.js';
import { renderHelp, roomCheck } from './help.js';
import { renderSetup } from './setuptab.js';
import { roomSync } from './room.js';
import { renderRoomProps } from './roomprops.js';
import { showTab } from './header.js';
import { importStatus } from './importing.js';

// Three separate histories, so undoing never mixes them: the canvas content (layers, node networks included),
// the settings, and the library (renames, moves and deletes). Ctrl+Z undoes whichever belongs to the tab on show:
// settings on Settings, the library on Content, and the canvas content on Canvas and Nodes.
const undo = { content: { past: [], future: [], last: null }, layout: { past: [], future: [], last: null }, t: 0, busy: false };
const snapOf = {
  content: () => JSON.stringify(layers),
  layout: () => { const { canvas, ...rest } = settings; return JSON.stringify(rest); },   // eslint-disable-line no-unused-vars
};
export function undoBaseline() { for (const k of ['content', 'layout']) undo[k].last = snapOf[k](); }
export function noteChange() {
  if (undo.busy) return;
  clearTimeout(undo.t);
  undo.t = setTimeout(() => {
    for (const k of ['content', 'layout']) {
      const u = undo[k], now = snapOf[k]();
      if (u.last === null) { u.last = now; continue; }
      if (now === u.last) continue;
      u.past.push(u.last); if (u.past.length > 100) u.past.shift();
      u.future = []; u.last = now;
    }
  }, 350);
}
function restoreState(k, json) {
  const st = JSON.parse(json);
  undo.busy = true;
  undo[k].last = json;
  if (k === 'content') {
    setLayers(st);
    if (!layers.find((layer) => layer.id === selectedId)) setSelectedId(null);
    channel.postMessage({ t: 'state', layers: shown() });
    saveConfig();
    renderLayers(); renderProps();
    if (nodeEditor) { if (layers.some((layer) => layer.id === nodeEdFor)) nodeEditor.render(); else showTab('canvas'); }
  } else {
    Object.assign(settings, st);
    channel.postMessage({ t: 'cfg', cfg: { ...settings, canvas: { layers } } });
    saveConfig(); reopenCanvasSoon();      // the canvas window moves to the restored displays
    sizePreview(); drawPreview(); roomSync();
    if ($('page-setup').style.display !== 'none') renderSetup(); else renderRoomProps();
  }
  undo.busy = false;
}
// the library's history: each step knows how to undo and redo itself on disk
const libHist = { past: [], future: [] };
export function libDone(step) { libHist.past.push(step); if (libHist.past.length > 50) libHist.past.shift(); libHist.future = []; }
async function libStep(dir) {
  const from = dir < 0 ? libHist.past : libHist.future, to = dir < 0 ? libHist.future : libHist.past;
  const step = from.pop(); if (!step) return;
  try { await (dir < 0 ? step.undo() : step.redo()); to.push(step); await loadLibrary(); importStatus((dir < 0 ? 'Undone: ' : 'Redone: ') + step.label + '.'); }
  catch (error) { importStatus((dir < 0 ? 'Could not undo: ' : 'Could not redo: ') + (error.message || error), true); }
}
export function undoStep(dir, area) {
  if (!area && $('page-content').style.display !== 'none') { libStep(dir); return; }
  const k = area || ($('page-setup').style.display !== 'none' || $('page-help').style.display !== 'none' ? 'layout' : 'content');
  const u = undo[k];
  clearTimeout(undo.t);
  // first catch up with anything not recorded yet
  for (const kk of ['content', 'layout']) { const v = undo[kk], now = snapOf[kk](); if (v.last !== null && now !== v.last) { v.past.push(v.last); v.future = []; v.last = now; } }
  const from = dir < 0 ? u.past : u.future, to = dir < 0 ? u.future : u.past;
  if (!from.length) return;
  to.push(u.last);
  restoreState(k, from.pop());
  if (k === 'layout' && roomCheck) renderHelp();
}
addEventListener('keydown', (event) => {
  if (!(event.ctrlKey || event.metaKey)) return;
  const target = event.target;
  if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) return;
  const k = event.key.toLowerCase();
  if (k === 'z' && !event.shiftKey) { event.preventDefault(); undoStep(-1); }
  else if (k === 'y' || (k === 'z' && event.shiftKey)) { event.preventDefault(); undoStep(1); }
});
