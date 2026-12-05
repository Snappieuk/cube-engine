// Putting a library item on the canvas.
import { contentUrl, layerFromItem, inStep } from '../shared.js';
import { $, settings, layers, outputOpen, setLayers, setSelectedId, status } from './state.js';
import { pushLayers } from './pushing.js';
import { curStep, stepCount, stepNew, stepsOn } from './cues.js';
import { ask } from './dialog.js';
import { importStatus } from './importing.js';

// a saved visual in the library is a node network in a file: read it, then add the layer
const needsGraph = (it) => it.kind === 'visual' && it.src && !it.graph;
async function withGraph(it) {
  try { const j = await (await fetch(contentUrl(it.src), { cache: 'no-store' })).json(); return { ...it, graph: j.graph || j }; } catch (e) { importStatus(`${it.name}: this saved visual could not be read.`, true); return null; }
}
export function showItem(it) {
  if (needsGraph(it)) { withGraph(it).then((x) => x && showItem(x)); return; }
  const l = layerFromItem(it, settings);
  if (stepsOn() && stepCount() > 1) {   // replace only what is on this step
    const n = curStep(), N = stepCount();
    setLayers(layers.flatMap((x) => {
      if (!inStep(x, n)) return [x];
      const st = (Array.isArray(x.steps) && x.steps.length ? x.steps : Array.from({ length: N }, (_, k) => k + 1)).filter((k) => k !== n);
      return st.length ? [{ ...x, steps: st }] : [];
    }));
    l.steps = [n]; layers.push(l);
  } else setLayers([l]);
  setSelectedId(l.id);
  pushLayers();
  hintIfClosed();
}
// every way of adding content (library, add menu, links, uploads, the remote) comes here
export function addItem(it) {
  if (needsGraph(it)) { withGraph(it).then((x) => x && addItem(x)); return null; }
  // adding something that keeps redrawing while the canvas is already struggling: ask first
  const heavy = ['visual', 'volume', 'web', 'model', 'youtube'].includes(it.kind) || it.media === 'video';
  if (heavy && !it.sure && outputOpen() && status && status.fps > 0 && status.fps < 25 && layers.length) {
    ask(`The canvas is drawing ${status.fps} frames a second at the moment, so adding "${it.name || 'this'}" may make it jerky. Add it anyway? Hiding or removing another moving layer first helps.`, { ok: 'Add it' })
      .then((ok) => { if (ok) addItem({ ...it, sure: true }); });
    return null;
  }
  const l = stepNew(layerFromItem(it, settings));
  if (l.type === 'volume') setLayers(layers.filter((x) => x.type !== 'volume'));
  // things that fill the room go underneath, everything else on top
  if (l.type === 'pano' || l.type === 'youtube' || l.type === 'colour' || l.as === 'pano') layers.unshift(l); else layers.push(l);
  setSelectedId(l.id);
  pushLayers();
  hintIfClosed();
  return l;
}
function hintIfClosed() { if (!outputOpen()) $('outnote').textContent = 'The canvas window is closed. Press Open canvas to show it on the screens.'; }
