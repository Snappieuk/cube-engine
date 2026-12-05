// Saving settings and reopening the canvas after a change that needs it.
import { $, SHELL, settings, layers } from './state.js';
import { noteChange } from './undo.js';
import { cues } from './cues.js';

let saveTimer = null;
export function saveConfig() {
  noteChange();
  clearTimeout(saveTimer);
  $('saved').textContent = 'Saving…';
  saveTimer = setTimeout(async () => {
  if (!SHELL) { document.body.innerHTML = '<p style="font:14px Segoe UI,sans-serif;color:#aaa;padding:40px">Open Engine³ from its desktop app. Phones and tablets on the network can use the remote at /remote.</p>'; return; }
    try {
      settings.canvas = { layers, cues };
      await fetch('/api/config', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(settings) });
      $('saved').textContent = 'Saved';
    } catch (error) { $('saved').textContent = 'Could not save (is the engine server running?)'; }
  }, 500);
}
export async function saveNow() {
  clearTimeout(saveTimer);
  settings.canvas = { layers, cues };
  try { await fetch('/api/config', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(settings) }); $('saved').textContent = 'Saved'; } catch (error) { /* ignore */ }
}
// the desktop app re-creates its canvas window when the layout, displays or performance change
let reopenT = null;
export function reopenCanvasSoon() {
  clearTimeout(reopenT);
  reopenT = setTimeout(async () => { const st = await window.engineShell.canvasState(); if (st.open) { await saveNow(); window.engineShell.refreshCanvas(); } }, 600);
}
