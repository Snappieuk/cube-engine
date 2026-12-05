// The header, the tabs, and messages from the canvas.
import { createPerformanceLog, createPerformanceView, softwareDrawn } from '../perfview.js';
import { bowsAreFlat } from '../shared.js';
import { $, settings, channel, lastSeen, layers, layerStatus, outputOpen, previewStatus, selectedLayer, setLastSeen, setPreviewStatus, setSelectedId,
  setStatus, status } from './state.js';
import { saveConfig } from './saving.js';
import { noteChange, undoStep } from './undo.js';
import { pushLayers } from './pushing.js';
import { canvasGone, closeOutputs, openOutput } from './canvaswindow.js';
import { loadLibrary } from './library.js';
import { renderBrowser } from './browser.js';
import { layerAction, renderLayers } from './layerslist.js';
import { cmd, renderProps } from './props.js';
import { updateLive } from './propskinds.js';
import { closeNodes, nodeEdFor, openNodes } from './nodes.js';
import { shown, stepShow, stepsOn } from './cues.js';
import { drag, drawPreview, pv } from './preview.js';
import { ask } from './dialog.js';
import { renderHelp } from './help.js';
import { renderSetup } from './setuptab.js';
import { live, liveLayout } from './live.js';
import { endWizard, wizard } from './mappingwizard.js';
import { upd } from './updates.js';
import { toggleTest } from './outputsetup.js';
import { saveLink } from './importing.js';

let shellHidden = false;
setInterval(async () => { try { const st = await window.engineShell.canvasState(); if (!st.open && lastSeen) canvasGone(); const hid = !!(st.open && st.visible === false); if (hid !== shellHidden) { shellHidden = hid; renderHeader(); } } catch (e) { /* ignore */ } }, 1000);
// mouse modes only change how clicks are handled: tell the windows straight away, without refreshing the canvas
function pushModes() { channel.postMessage({ t: 'cfg', cfg: { ...settings, canvas: { layers } } }); saveConfig(); }
function setLookMode(m) { settings.lookMode = m === 'drag' ? 'drag' : 'capture'; pushModes(); renderHeader(); }
export function setMouseMode(m) {
  settings.canvasMouse = m === 'arrange' ? 'arrange' : 'interact';
  pushModes(); renderHeader();
}
// true when the canvas is drawn in software instead of on a graphics card
export function renderHeader() {
  document.querySelectorAll('#lookmode button').forEach((b) => b.classList.toggle('on', b.dataset.l === (settings.lookMode === 'drag' ? 'drag' : 'capture')));
  document.querySelectorAll('#mousemode button').forEach((b) => b.classList.toggle('on', b.dataset.m === (settings.canvasMouse === 'arrange' ? 'arrange' : 'interact')));
  const ok = outputOpen();
  const pill = $('outstatus');
  if (!ok) { pill.className = 'pill off'; pill.textContent = 'Canvas closed'; }
  else { pill.className = 'pill ok'; pill.textContent = status.hidden || shellHidden ? 'Canvas hidden. Open canvas shows it' : (status.windows > 1 ? `Canvas open in ${status.windows} windows, ${status.fps} fps` : `Canvas window open, ${status.outRes[0]}×${status.outRes[1]}, ${status.fps} fps`); }
  if (ok && softwareDrawn(status.gpu)) { pill.className = 'pill warn'; pill.textContent += '. Not using the graphics card, see Performance'; }
  // one button: Open canvas when it is closed or hidden, Close canvas when it is showing
  $('openout').hidden = ok && !(status.hidden || shellHidden);
  $('closeout').hidden = !ok;
}
// The Performance tab: a rolling log of how the canvas window is keeping up (perfview.js)
export const perfLog = createPerformanceLog();
export const perfView = createPerformanceView(perfLog, {
  status: () => (outputOpen() ? status : null),
  shell: window.engineShell || null,
  versions: () => ({ engine: upd && upd.engine, app: upd && upd.shell }),
  statsShown: () => !!settings.showStats,
  setStatsShown: (on) => { settings.showStats = on; pushModes(); },
});
if (window.engineShell && window.engineShell.onGraphicsRestarted) window.engineShell.onGraphicsRestarted((r) => { perfLog.note(`The graphics process stopped and was restarted (${r.reason})`, true); perfView.refresh(); });
export function showTab(name) {
  $('app').dataset.tab = name;
  // the node editor belongs to a visual layer: its tab only shows while a visual layer is selected
  for (const t of ['canvas', 'nodes', 'content', 'setup', 'perf', 'help']) $('tab-' + t).classList.toggle('on', t === name);
  for (const t of ['canvas', 'content', 'setup', 'nodes', 'perf', 'help']) $('page-' + t).style.display = t === name ? (t === 'setup' || t === 'perf' || t === 'help' ? '' : 'flex') : 'none';
  if (name === 'help') renderHelp();
  if (name === 'nodes') openNodes(); else closeNodes();
  if (name === 'setup') renderSetup();
  if (name === 'perf') perfView.mount($('perf'));
  if (name === 'content') renderBrowser();
  if (name === 'canvas') drawPreview();
}
let lastKey = '';
channel.onmessage = (e) => {
  if (e.data && e.data.t === 'cvlayout' && e.data.map) liveLayout.set(e.data.group || 0, { win: e.data.win, map: e.data.map });
  if (e.data && e.data.t === 'canvasBye') liveLayout.clear();
  const m = e.data;
  if (!m) return;
  if (m.t === 'hello' && m.from !== 'control') { channel.postMessage({ t: 'cfg', cfg: { ...settings, canvas: { layers } } }); channel.postMessage({ t: 'state', layers: shown() }); if (nodeEdFor) channel.postMessage({ t: 'nodeFocus', id: nodeEdFor }); }
  if (m.t === 'pstatus') {
    // redraw only when something meaningful changes. The play position just moves the timeline.
    const key = JSON.stringify(Object.entries(m.layers || {}).map(([id, s2]) => [id, s2.loaded, s2.error, s2.kind, s2.playing, s2.slide, s2.muted, !!s2.size, s2.ad, s2.title]));
    setPreviewStatus(m.layers); const changed = key !== previewStatus._k; previewStatus._k = key;
    if (!outputOpen()) {
      for (const l of layers) {
        const s2 = m.layers && m.layers[l.id];
        if (l.type === 'youtube' && l.autoName && s2 && s2.title && !s2.ad && l.name !== s2.title) { l.name = s2.title; l.autoName = false; pushLayers(); saveLink('https://www.youtube.com/watch?v=' + l.yt, s2.title, true); }
      }
      if (changed) { renderLayers(); if (!drag) renderProps(); }
      updateLive();
    }
  }
  if (m.t === 'canvasEdit') {
    noteChange();
    const l = layers.find((x) => x.id === m.id);
    if (!l) return;
    Object.assign(l, m.patch);
    if (m.done) { setSelectedId(l.id); pushLayers(true); } else { drawPreview(); saveConfig(); }
    return;
  }
  if (m.t === 'canvasKey') { stepShow(m.dir); return; }
  if (m.t === 'undo') { undoStep(m.dir, 'content'); return; }   // from the canvas window: its content
  if (m.t === 'mouseMode') { setMouseMode(m.mode); return; }
  if (m.t === 'lookMode') { setLookMode(m.mode); return; }
  if (m.t === 'mapEsc') { if (wizard) endWizard(); else channel.postMessage({ t: 'mapMode', on: false }); return; }
  if (m.t === 'mapEdit') {
    settings.map = settings.map || {};
    if (m.map && (m.map.pins || (m.map.mask && m.map.mask.length))) settings.map[m.name] = { ...(m.map.pins ? { pins: m.map.pins } : {}), ...(m.map.pins && !bowsAreFlat(m.map.bows) ? { bows: m.map.bows } : {}), ...(m.map.mask && m.map.mask.length ? { mask: m.map.mask } : {}) };
    else delete settings.map[m.name];
    saveConfig(); channel.postMessage({ t: 'cfg', cfg: { ...settings, canvas: { layers } } });
    if ($('page-setup').style.display !== 'none') renderSetup();
    return;
  }
  if (m.t === 'canvasBye') { setLastSeen(0); live.copies.clear(); perfLog.closed(); perfView.refresh(); return; }
  if (m.t === 'layerAction') { layerAction(m.id, m.action); return; }
  if (m.t === 'status') {
    setStatus(m); setLastSeen(Date.now());
    if (perfLog.add(m)) perfView.refresh();
    for (const l of layers) {
      const s2 = m.layers && m.layers[l.id];
      if (l.type === 'youtube' && l.autoName && s2 && s2.title && !s2.ad && l.name !== s2.title) { l.name = s2.title; l.autoName = false; pushLayers(); saveLink('https://www.youtube.com/watch?v=' + l.yt, s2.title, true); }
    }
    const key = JSON.stringify([m.test, m.gamepad, Object.entries(m.layers || {}).map(([id, s]) => [id, s.loaded, s.error, s.kind, s.playing, s.slide, s.muted, !!s.size])]);
    if (key !== lastKey) { lastKey = key; renderLayers(); if (!drag) renderProps(); }
    updateLive();
  }
};
setInterval(renderHeader, 500);
addEventListener('keydown', (e) => {
  const tag = document.activeElement && document.activeElement.tagName;
  if (document.activeElement === pv || ['INPUT', 'SELECT', 'TEXTAREA'].includes(tag) && !['range', 'checkbox'].includes(document.activeElement.type)) return;
  const top = (pred) => [...layers].reverse().find(pred);
  if (e.key === ' ') { e.preventDefault(); const v = (selectedLayer() && selectedLayer().media === 'video') ? selectedLayer() : top((l) => l.media === 'video'); if (v) cmd(v.id, 'toggle'); }
  else if (['ArrowRight', 'PageDown', 'ArrowLeft', 'PageUp'].includes(e.key)) {
    if (top((l) => l.media === 'slides') || stepsOn()) { e.preventDefault(); stepShow(e.key === 'ArrowRight' || e.key === 'PageDown' ? 1 : -1); }
  } else if (e.key === 't' || e.key === 'T') toggleTest();
});

$('openout').addEventListener('click', openOutput);
$('closeout').addEventListener('click', async () => {
  // closing the canvas in the middle of a video stops it on the screens: check first
  const playing = layers.find((l) => layerStatus(l.id).playing);
  if (playing && !(await ask(`"${playing.name}" is playing on the screens. Close the canvas anyway?`, { ok: 'Close canvas' }))) return;
  closeOutputs();
});
document.querySelectorAll('#mousemode button').forEach((b) => b.addEventListener('click', () => setMouseMode(b.dataset.m)));
document.querySelectorAll('#lookmode button').forEach((b) => b.addEventListener('click', () => setLookMode(b.dataset.l)));
$('refresh').addEventListener('click', loadLibrary);
