// Opening the node editor for a visual layer.
import { dom } from '../dom.js';
import { createNodeEditor } from '../nodeeditor.js';
import { OPS, FAMS, nodeName, graphFromVisual, MAT_CODE, CODE_START } from '../ops.js';
import { $, channel, layers, selectedId, selectedLayer, setSelectedId } from './state.js';
import { updateLayer } from './pushing.js';
import { loadLibrary } from './library.js';
import { addItem } from './additem.js';
import { renderLayers } from './layerslist.js';
import { renderProps, seg, slider } from './props.js';
import { ask } from './dialog.js';
import { nodeErrors, setNodeErrors, showNodeErrors } from './codeerrors.js';
import { showTab } from './header.js';
import { importStatus, upload } from './importing.js';

// ---- the node editor, for the selected visual layer
export let nodeEditor = null, nodeEdFor = null, nodeSel = null, nodeLayer = null;
export const nodesOpen = () => $('page-nodes').style.display !== 'none';
export function hasGraph(layer) { return !!(layer && layer.type === 'visual' && layer.visual && layer.visual.graph); }
// the layer the node editor shows: the selected visual if it has a network, otherwise the one edited last,
// otherwise the first visual with a network
function editLayer() {
  const layer = selectedLayer();
  if (hasGraph(layer)) return (nodeLayer = layer.id, layer);
  const last = layers.find((x) => x.id === nodeLayer && hasGraph(x)) || layers.find(hasGraph);
  if (last) nodeLayer = last.id;
  return last || null;
}
export function openNodes() {
  const layer = editLayer();
  if (layer && selectedId !== layer.id) { setSelectedId(layer.id); renderLayers(); renderProps(); }
  if (nodeEditor && nodeEdFor === (layer && layer.id)) return;
  closeNodes();
  const host = $('page-nodes');
  if (!layer) {
    host.innerHTML = '';
    const vis = layers.find((x) => x.type === 'visual');
    host.append(dom('div', { class: 'ne-empty' }, dom('p', {}, 'The node editor makes a visual layer out of boxes connected together.'),
      dom('button', { onclick: () => { if (vis) editInNodes(vis); else editInNodes(addItem({ kind: 'visual', name: 'Visual' })); } }, vis ? 'Edit ' + (vis.name || 'the visual') + ' in the node editor' : 'Add a visual layer and start')));
    return;
  }
  if (nodeSel && !layer.visual.graph.nodes.some((x) => x.id === nodeSel)) nodeSel = null;
  nodeEdFor = layer.id;
  channel.postMessage({ t: 'nodeFocus', id: layer.id });
  nodeEditor = createNodeEditor(host, {
    name: () => (layers.find((x) => x.id === nodeEdFor) || {}).name || '',
    back: () => showTab('canvas'),
    graph: () => { const x = layers.find((y) => y.id === nodeEdFor); return x && x.visual && x.visual.graph; },
    save: (graph, final) => { const x = layers.find((y) => y.id === nodeEdFor); if (x) updateLayer(x.id, { visual: { ...x.visual, graph: graph } }, final); },
    select: (id) => { nodeSel = id; renderProps(); },
    selected: () => nodeSel,
    ask: (text, ok) => ask(text, ok ? { ok } : { ok: 'OK', noCancel: true }),
    toLibrary: async (data, pictureOf) => {
      // the picture in the editor's viewer goes beside it, as its thumbnail in the library
      const name = data.name.replace(/[\\/:*?"<>|]+/g, '').trim() || 'Visual';
      try {
        const j = await upload('visuals', name + '.e3nodes', new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' }));
        const base = j.path.replace(/^visuals\//, '').replace(/\.(e3|cube)nodes$/, '');
        const pic = pictureOf && pictureOf.width > 8 ? await new Promise((res) => pictureOf.toBlob(res, 'image/jpeg', 0.85)) : null;
        if (pic) await upload('visuals', base + '.jpg', pic, '&replace=1');
        await loadLibrary();
        importStatus(`Saved "${base}" to the library, in Visuals.`);
      } catch (error) { importStatus('Could not save it to the library: ' + (error.message || error), true); }
    },
    errors: (problems) => { const a = JSON.stringify(problems); if (a !== JSON.stringify(nodeErrors)) { setNodeErrors(problems); showNodeErrors(); } },
    thumbs: async (bw, bh, ids, tw, th) => { try { const frameWindow = $('pvframe').contentWindow; return frameWindow.__visThumbs ? frameWindow.__visThumbs(nodeEdFor, tw || 128, th || 64, bw, bh, ids) : null; } catch (error) { return null; } },
  });
}
export function closeNodes() { if (nodeEditor) { nodeEditor.destroy(); nodeEditor = null; nodeEdFor = null; channel.postMessage({ t: 'nodeFocus', id: null }); } }
export function editInNodes(layer) {
  if (!layer) return;
  nodeLayer = layer.id; setSelectedId(layer.id);
  if (!(layer.visual && layer.visual.graph)) updateLayer(layer.id, { visual: { ...layer.visual, graph: graphFromVisual(layer.visual || {}) } });
  nodeSel = null; closeNodes(); showTab('nodes');
}
// the settings of the selected node
export function renderNodeProps(box, layer, node) {
  const op = OPS[node.type];
  const graph = layer.visual.graph;
  const fc = (FAMS.find((family) => family[0] === op.fam) || [])[2] || '#888';
  const setP = (k, v, re) => { node.params = { ...(node.params || {}), [k]: v }; updateLayer(layer.id, { visual: { ...layer.visual, graph: graph } }, re); };
  const saveG = () => { updateLayer(layer.id, { visual: { ...layer.visual, graph: graph } }, true); if (nodeEditor) nodeEditor.render(); };
  const nm = dom('input', { type: 'text', class: 'grow', value: nodeName(node), spellcheck: 'false' });
  nm.addEventListener('change', () => { const v = nm.value.trim().replace(/\s+/g, '_'); if (v && !graph.nodes.some((x) => x !== node && nodeName(x) === v)) node.name = v; else nm.value = nodeName(node); saveG(); });
  nm.addEventListener('keydown', (event) => { event.stopPropagation(); if (event.key === 'Enter') nm.blur(); });
  box.append(dom('div', { class: 'ophead', style: `--c:${fc}` }, dom('span', { class: 'tag', style: `color:${fc}` }, op.kind), dom('span', { class: 'ptitle' }, op.name)),
    op.desc ? dom('p', { class: 'hint' }, op.desc) : null,
    dom('div', { class: 'row' }, dom('label', {}, 'Name'), nm),
    dom('div', { class: 'transport' }, dom('button', { onclick: () => { nodeSel = null; renderProps(); if (nodeEditor) nodeEditor.render(); } }, '← Layer settings')));
  const val = (param) => (node.params && node.params[param.k] !== undefined ? node.params[param.k] : param.def);
  const drivers = new Map(graph.links.filter((x) => x.to === node.id && x.param).map((x) => [x.param, graph.nodes.find((message) => message.id === x.from)]));
  const cols = op.params.filter((param) => param.type === 'col');
  for (const param of op.params) {
    if (param.hidden || param.type === 'col') continue;
    const driver = drivers.get(param.k);
    if (driver) {
      box.append(dom('div', { class: 'row' }, dom('label', {}, param.label), dom('span', { class: 'driven grow', title: 'This setting follows that number box. Change the number box\'s Size and Middle to suit.' }, '← ' + nodeName(driver)),
        dom('button', { class: 'mini', onclick: () => { graph.links = graph.links.filter((x) => !(x.to === node.id && x.param === param.k)); saveG(); renderProps(); } }, 'Unlink')));
      continue;
    }
    const pickValue = () => { if (param.step < 0.01) return 3; if (param.step < 1) return 2; return 0; };
    if (param.type === 'num' && param.k === 'count' && op.dynIns) box.append(slider(param.label, param.min, param.max, param.step, val(param), (v) => {   // how many inputs: the box grows or shrinks to match
      graph.links = graph.links.filter((x) => !(x.to === node.id && !x.param && (x.port | 0) >= v)); setP(param.k, v); if (nodeEditor) nodeEditor.render(); }, '', 0));
    else if (param.type === 'num') box.append(slider(param.label, param.min, param.max, param.step, val(param), (v) => setP(param.k, v), '', pickValue()));
    else if (param.type === 'seg') box.append(seg(param.label, param.opts.map((option, i) => [String(i), option]), String(val(param) | 0), (v) => { setP(param.k, +v, true); if (nodeEditor) nodeEditor.render(); }));
    else if (param.type === 'code') {
      const ta = dom('textarea', { class: 'code', spellcheck: 'false', rows: 16 }); ta.value = val(param) || (node.type === 'glslmat' ? MAT_CODE : CODE_START);
      const apply = () => setP('code', ta.value, true);
      ta.addEventListener('keydown', (event) => { event.stopPropagation(); if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) { event.preventDefault(); apply(); } if (event.key === 'Tab') { event.preventDefault(); ta.setRangeText('  ', ta.selectionStart, ta.selectionEnd, 'end'); } });
      box.append(ta, dom('div', { class: 'transport' }, dom('button', { onclick: apply }, 'Apply'), dom('span', { class: 'muted' }, 'Ctrl+Enter')),
        dom('div', { class: 'codeerr-slot', 'data-node': node.id }),
        dom('p', { class: 'hint' }, op.codeHint || 'Write art(P, uv, t) returning a colour, or paste a Shadertoy shader. tex0(uv) and tex1(uv) read the connected pictures.'));
    }
  }
  for (const column of cols) { const inp = dom('input', { type: 'color', class: 'cpick', value: val(column) }); inp.addEventListener('input', () => setP(column.k, inp.value)); box.append(dom('div', { class: 'row' }, dom('label', {}, column.label), inp)); }
  const hint = { CHOP: 'To use this number, drag from the dot on the right of its box onto another box, then pick the setting it should change.', SOP: 'To see the shape, connect it to an Object, then the Object to a Render 3D, then Render 3D to Out.', MAT: 'Connect it to the second dot of an Object.' }[op.fam];
  if (node.type === 'render') box.append(dom('p', { class: 'hint' }, 'Auto shows the whole room around the camera when the layer fills the room, and the camera\'s view in a box. Without a camera it looks at the middle. Without a light it adds one by the camera.'));
  else if (hint) box.append(dom('p', { class: 'hint' }, hint));
}
