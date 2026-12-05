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
setInterval(async () => { try { const st = await window.engineShell.canvasState(); if (!st.open && lastSeen) canvasGone(); const hid = !!(st.open && st.visible === false); if (hid !== shellHidden) { shellHidden = hid; renderHeader(); } } catch (error) { /* ignore */ } }, 1000);
// mouse modes only change how clicks are handled: tell the windows straight away, without refreshing the canvas
function pushModes() { channel.postMessage({ t: 'cfg', cfg: { ...settings, canvas: { layers } } }); saveConfig(); }
function setLookMode(mode) { settings.lookMode = mode === 'drag' ? 'drag' : 'capture'; pushModes(); renderHeader(); }
export function setMouseMode(mode) {
  settings.canvasMouse = mode === 'arrange' ? 'arrange' : 'interact';
  pushModes(); renderHeader();
}
// true when the canvas is drawn in software instead of on a graphics card
export function renderHeader() {
  document.querySelectorAll('#lookmode button').forEach((b) => b.classList.toggle('on', b.dataset.l === (settings.lookMode === 'drag' ? 'drag' : 'capture')));
  document.querySelectorAll('#mousemode button').forEach((b) => b.classList.toggle('on', b.dataset.m === (settings.canvasMouse === 'arrange' ? 'arrange' : 'interact')));
  const ok = outputOpen();
  const pill = $('outstatus');
  if (!ok) { pill.className = 'pill off'; pill.textContent = 'Canvas closed'; }
  else { pill.className = 'pill ok'; if (status.hidden || shellHidden) pill.textContent = 'Canvas hidden. Open canvas shows it'; else if (status.windows > 1) pill.textContent = `Canvas open in ${status.windows} windows, ${status.fps} fps`; else pill.textContent = `Canvas window open, ${status.outRes[0]}×${status.outRes[1]}, ${status.fps} fps`; }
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
if (window.engineShell && window.engineShell.onGraphicsRestarted) window.engineShell.onGraphicsRestarted((parts) => { perfLog.note(`The graphics process stopped and was restarted (${parts.reason})`, true); perfView.refresh(); });
export function showTab(name) {
  $('app').dataset.tab = name;
  // the node editor belongs to a visual layer: its tab only shows while a visual layer is selected
  for (const tab of ['canvas', 'nodes', 'content', 'setup', 'perf', 'help']) $('tab-' + tab).classList.toggle('on', tab === name);
  for (const tab of ['canvas', 'content', 'setup', 'nodes', 'perf', 'help']) $('page-' + tab).style.display = tabDisplay(tab, name);
  if (name === 'help') renderHelp();
  if (name === 'nodes') openNodes(); else closeNodes();
  if (name === 'setup') renderSetup();
  if (name === 'perf') perfView.mount($('perf'));
  if (name === 'content') renderBrowser();
  if (name === 'canvas') drawPreview();
}
let lastKey = '';
channel.onmessage = (event) => {
  if (event.data && event.data.t === 'cvlayout' && event.data.map) liveLayout.set(event.data.group || 0, { win: event.data.win, map: event.data.map });
  if (event.data && event.data.t === 'canvasBye') liveLayout.clear();
  const message = event.data;
  if (!message) return;
  if (message.t === 'hello' && message.from !== 'control') { channel.postMessage({ t: 'cfg', cfg: { ...settings, canvas: { layers } } }); channel.postMessage({ t: 'state', layers: shown() }); if (nodeEdFor) channel.postMessage({ t: 'nodeFocus', id: nodeEdFor }); }
  if (message.t === 'pstatus') {
    // redraw only when something meaningful changes. The play position just moves the timeline.
    const key = JSON.stringify(Object.entries(message.layers || {}).map(([id, s2]) => [id, s2.loaded, s2.error, s2.kind, s2.playing, s2.slide, s2.muted, !!s2.size, s2.ad, s2.title]));
    setPreviewStatus(message.layers); const changed = key !== previewStatus._k; previewStatus._k = key;
    if (!outputOpen()) {
      for (const layer of layers) {
        const s2 = message.layers && message.layers[layer.id];
        if (layer.type === 'youtube' && layer.autoName && s2 && s2.title && !s2.ad && layer.name !== s2.title) { layer.name = s2.title; layer.autoName = false; pushLayers(); saveLink('https://www.youtube.com/watch?v=' + layer.yt, s2.title, true); }
      }
      if (changed) { renderLayers(); if (!drag) renderProps(); }
      updateLive();
    }
  }
  if (message.t === 'canvasEdit') {
    noteChange();
    const layer = layers.find((x) => x.id === message.id);
    if (!layer) return;
    Object.assign(layer, message.patch);
    if (message.done) { setSelectedId(layer.id); pushLayers(true); } else { drawPreview(); saveConfig(); }
    return;
  }
  if (message.t === 'canvasKey') { stepShow(message.dir); return; }
  if (message.t === 'undo') { undoStep(message.dir, 'content'); return; }   // from the canvas window: its content
  if (message.t === 'mouseMode') { setMouseMode(message.mode); return; }
  if (message.t === 'lookMode') { setLookMode(message.mode); return; }
  if (message.t === 'mapEsc') { if (wizard) endWizard(); else channel.postMessage({ t: 'mapMode', on: false }); return; }
  if (message.t === 'mapEdit') {
    settings.map = settings.map || {};
    if (message.map && (message.map.pins || (message.map.mask && message.map.mask.length))) settings.map[message.name] = { ...(message.map.pins ? { pins: message.map.pins } : {}), ...(message.map.pins && !bowsAreFlat(message.map.bows) ? { bows: message.map.bows } : {}), ...(message.map.mask && message.map.mask.length ? { mask: message.map.mask } : {}) };
    else delete settings.map[message.name];
    saveConfig(); channel.postMessage({ t: 'cfg', cfg: { ...settings, canvas: { layers } } });
    if ($('page-setup').style.display !== 'none') renderSetup();
    return;
  }
  if (message.t === 'canvasBye') { setLastSeen(0); live.copies.clear(); perfLog.closed(); perfView.refresh(); return; }
  if (message.t === 'layerAction') { layerAction(message.id, message.action); return; }
  if (message.t === 'status') {
    setStatus(message); setLastSeen(Date.now());
    if (perfLog.add(message)) perfView.refresh();
    for (const layer of layers) {
      const s2 = message.layers && message.layers[layer.id];
      if (layer.type === 'youtube' && layer.autoName && s2 && s2.title && !s2.ad && layer.name !== s2.title) { layer.name = s2.title; layer.autoName = false; pushLayers(); saveLink('https://www.youtube.com/watch?v=' + layer.yt, s2.title, true); }
    }
    const key = JSON.stringify([message.test, message.gamepad, Object.entries(message.layers || {}).map(([id, layerState]) => [id, layerState.loaded, layerState.error, layerState.kind, layerState.playing, layerState.slide, layerState.muted, !!layerState.size])]);
    if (key !== lastKey) { lastKey = key; renderLayers(); if (!drag) renderProps(); }
    updateLive();
  }
};
setInterval(renderHeader, 500);
addEventListener('keydown', (event) => {
  const tag = document.activeElement && document.activeElement.tagName;
  if (document.activeElement === pv || ['INPUT', 'SELECT', 'TEXTAREA'].includes(tag) && !['range', 'checkbox'].includes(document.activeElement.type)) return;
  const top = (pred) => [...layers].reverse().find(pred);
  if (event.key === ' ') { event.preventDefault(); const v = (selectedLayer() && selectedLayer().media === 'video') ? selectedLayer() : top((layer) => layer.media === 'video'); if (v) cmd(v.id, 'toggle'); }
  else if (['ArrowRight', 'PageDown', 'ArrowLeft', 'PageUp'].includes(event.key)) {
    if (top((layer) => layer.media === 'slides') || stepsOn()) { event.preventDefault(); stepShow(event.key === 'ArrowRight' || event.key === 'PageDown' ? 1 : -1); }
  } else if (event.key === 't' || event.key === 'T') toggleTest();
});

$('openout').addEventListener('click', openOutput);
$('closeout').addEventListener('click', async () => {
  // closing the canvas in the middle of a video stops it on the screens: check first
  const playing = layers.find((layer) => layerStatus(layer.id).playing);
  if (playing && !(await ask(`"${playing.name}" is playing on the screens. Close the canvas anyway?`, { ok: 'Close canvas' }))) return;
  closeOutputs();
});
document.querySelectorAll('#mousemode button').forEach((b) => b.addEventListener('click', () => setMouseMode(b.dataset.m)));
document.querySelectorAll('#lookmode button').forEach((b) => b.addEventListener('click', () => setLookMode(b.dataset.l)));
$('refresh').addEventListener('click', loadLibrary);

// The Settings, Performance and Help tabs use the page's own layout. The others are flex boxes.
function tabDisplay(tab, name) {
  if (tab !== name) return 'none';
  return tab === 'setup' || tab === 'perf' || tab === 'help' ? '' : 'flex';
}
