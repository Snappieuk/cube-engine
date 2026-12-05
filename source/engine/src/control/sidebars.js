// Folding the side panels.
import { mergeConfig } from '../shared.js';
import { $, settings, channel, layers, library, outputOpen, selectedId, selectedLayer, setSettings, setFilter, setLayers, setSelectedId,
  setSessionName, setShellInfo, status } from './state.js';
import { undoBaseline } from './undo.js';
import { pushLayers, updateLayer } from './pushing.js';
import { closeOutputs, openOutput, screenDetails } from './canvaswindow.js';
import { loadLibrary, renderLibrary } from './library.js';
import { addItem, showItem } from './additem.js';
import { renderLayers, resetLayer } from './layerslist.js';
import { deleteItem, renameItem } from './itemactions.js';
import { renderProps } from './props.js';
import { editInNodes } from './nodes.js';
import { cues, renderCueLoop, renderCues, setCues, shown } from './cues.js';
import { drawPreview, previewLoop, sizePreview } from './preview.js';
import { ask } from './dialog.js';
import { deleteSession, loadSessions, openSession, saveSession, sessionHistory } from './sessions.js';
import { renderSetup } from './setuptab.js';
import { migrateHalfCube } from './roomprops.js';
import { applyCuesShown, seedExamples } from './updates.js';
import { renderHeader, showTab } from './header.js';

// fold the library pane away for more room, and remember it
function setLibFold(shut) {
  $('app').classList.toggle('libshut', shut);
  $('libfold').textContent = shut ? '»' : '«';
  $('libfold').title = shut ? 'Show the library' : 'Fold the library away';
  try { localStorage.setItem('e3.libFold', shut ? '1' : ''); } catch (error) { /* ignore */ }
  setTimeout(() => { sizePreview(); drawPreview(); }, 30);
}
$('libfold').addEventListener('click', () => setLibFold(!$('app').classList.contains('libshut')));
try { if (localStorage.getItem('e3.libFold')) setLibFold(true); } catch (error) { /* ignore */ }
// the same for the right side: layers, cues and parameters
function setSideFold(shut) {
  $('app').classList.toggle('sideshut', shut);
  $('sidefold').textContent = shut ? '«' : '»';
  $('sidefold').title = shut ? 'Show layers, cues and parameters' : 'Fold this side away';
  try { localStorage.setItem('e3.sideFold', shut ? '1' : ''); } catch (error) { /* ignore */ }
  setTimeout(() => { sizePreview(); drawPreview(); }, 30);
}
$('sidefold').addEventListener('click', () => setSideFold(!$('app').classList.contains('sideshut')));
try { if (localStorage.getItem('e3.sideFold')) setSideFold(true); } catch (error) { /* ignore */ }
$('search').addEventListener('input', (event) => { setFilter(event.target.value); renderLibrary(); });
$('tab-canvas').addEventListener('click', () => showTab('canvas'));
$('tab-nodes').addEventListener('click', () => { const layer = selectedLayer(); if (layer && layer.type === 'visual') editInNodes(layer); });
$('tab-help').addEventListener('click', () => showTab('help'));
$('tab-setup').addEventListener('click', () => showTab('setup'));
$('tab-perf').addEventListener('click', () => showTab('perf'));
$('tab-content').addEventListener('click', () => showTab('content'));
$('clear').addEventListener('click', async () => { if (!layers.length || await ask('Remove every layer from the canvas?', { ok: 'Clear canvas' })) { setLayers([]); setSelectedId(null); setSessionName(''); pushLayers(); } });
$('sessions').addEventListener('change', (event) => openSession(event.target.value));
$('savesess').addEventListener('click', () => saveSession(false));
$('saveas').addEventListener('click', () => saveSession(true));
$('delsess').addEventListener('click', deleteSession);
$('sesshist').addEventListener('click', (event) => sessionHistory(event.currentTarget));
addEventListener('resize', drawPreview);

(async () => {
  try { const response = await fetch('/api/config', { cache: 'no-store' }); const raw = await response.json(); setSettings(mergeConfig(raw)); migrateHalfCube(); setLayers((settings.canvas && settings.canvas.layers) || []); setCues((settings.canvas && settings.canvas.cues) || []); } catch (error) { /* defaults */ }
  undoBaseline();
  // the window's own minimise, maximise and close buttons, in the top bar's colours
  if (window.engineShell.setTitleBar) window.engineShell.setTitleBar({ color: '#0a0b0d', symbolColor: '#b8bbbf', height: 38 });
  applyCuesShown(); renderCueLoop();
  if (window.engineShell.updateOk) { window.engineShell.updateOk(); window.engineShell.setUpdateAuto(settings.updateAuto !== false); }
  setSelectedId(layers.length ? layers[layers.length - 1].id : null);
  setShellInfo(await window.engineShell.info());
  if (settings.layout !== 'tiled') settings.layout = 'span';
  window.engineShell.onDisplaysChanged(async () => { await screenDetails(); if ($('page-setup').style.display !== 'none') renderSetup(); });
  screenDetails();
  await loadLibrary();
  loadSessions();
  seedExamples();
  renderLayers(); renderProps(); renderHeader(); renderCues();
  requestAnimationFrame(previewLoop);
  channel.postMessage({ t: 'hello', from: 'control' });
  channel.postMessage({ t: 'state', layers: shown() });
  if (settings.autoOpen) setTimeout(() => { if (!outputOpen()) openOutput(); }, 600);
})();
window.__ctl = {
  get status() { return status; }, get cfg() { return settings; }, get library() { return library; }, get layers() { return layers; },
  get sel() { return selectedId; },
  openOutput, closeOutputs, showItem, addItem, openSession, updateLayer, editInNodes, deleteItem, renameItem, resetLayer, saveSession, showTab, get cues() { return cues; },
};
