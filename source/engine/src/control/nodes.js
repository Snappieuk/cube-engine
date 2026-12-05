// Opening the node editor for a visual layer.
import { h } from '../dom.js';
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
export function hasGraph(l) { return !!(l && l.type === 'visual' && l.visual && l.visual.graph); }
// the layer the node editor shows: the selected visual if it has a network, otherwise the one edited last,
// otherwise the first visual with a network
function editLayer() {
  const l = selectedLayer();
  if (hasGraph(l)) return (nodeLayer = l.id, l);
  const last = layers.find((x) => x.id === nodeLayer && hasGraph(x)) || layers.find(hasGraph);
  if (last) nodeLayer = last.id;
  return last || null;
}
export function openNodes() {
  const l = editLayer();
  if (l && selectedId !== l.id) { setSelectedId(l.id); renderLayers(); renderProps(); }
  if (nodeEditor && nodeEdFor === (l && l.id)) return;
  closeNodes();
  const host = $('page-nodes');
  if (!l) {
    host.innerHTML = '';
    const vis = layers.find((x) => x.type === 'visual');
    host.append(h('div', { class: 'ne-empty' }, h('p', {}, 'The node editor makes a visual layer out of boxes connected together.'),
      h('button', { onclick: () => { if (vis) editInNodes(vis); else editInNodes(addItem({ kind: 'visual', name: 'Visual' })); } }, vis ? 'Edit ' + (vis.name || 'the visual') + ' in the node editor' : 'Add a visual layer and start')));
    return;
  }
  if (nodeSel && !l.visual.graph.nodes.some((x) => x.id === nodeSel)) nodeSel = null;
  nodeEdFor = l.id;
  channel.postMessage({ t: 'nodeFocus', id: l.id });
  nodeEditor = createNodeEditor(host, {
    name: () => (layers.find((x) => x.id === nodeEdFor) || {}).name || '',
    back: () => showTab('canvas'),
    graph: () => { const x = layers.find((y) => y.id === nodeEdFor); return x && x.visual && x.visual.graph; },
    save: (g, final) => { const x = layers.find((y) => y.id === nodeEdFor); if (x) updateLayer(x.id, { visual: { ...x.visual, graph: g } }, final); },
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
      } catch (e) { importStatus('Could not save it to the library: ' + (e.message || e), true); }
    },
    errors: (m) => { const a = JSON.stringify(m); if (a !== JSON.stringify(nodeErrors)) { setNodeErrors(m); showNodeErrors(); } },
    thumbs: async (bw, bh, ids, tw, th) => { try { const w = $('pvframe').contentWindow; return w.__visThumbs ? w.__visThumbs(nodeEdFor, tw || 128, th || 64, bw, bh, ids) : null; } catch (e) { return null; } },
  });
}
export function closeNodes() { if (nodeEditor) { nodeEditor.destroy(); nodeEditor = null; nodeEdFor = null; channel.postMessage({ t: 'nodeFocus', id: null }); } }
export function editInNodes(l) {
  if (!l) return;
  nodeLayer = l.id; setSelectedId(l.id);
  if (!(l.visual && l.visual.graph)) updateLayer(l.id, { visual: { ...l.visual, graph: graphFromVisual(l.visual || {}) } });
  nodeSel = null; closeNodes(); showTab('nodes');
}
// the settings of the selected node
export function renderNodeProps(box, l, n) {
  const op = OPS[n.type];
  const g = l.visual.graph;
  const fc = (FAMS.find((f) => f[0] === op.fam) || [])[2] || '#888';
  const setP = (k, v, re) => { n.params = { ...(n.params || {}), [k]: v }; updateLayer(l.id, { visual: { ...l.visual, graph: g } }, re); };
  const saveG = () => { updateLayer(l.id, { visual: { ...l.visual, graph: g } }, true); if (nodeEditor) nodeEditor.render(); };
  const nm = h('input', { type: 'text', class: 'grow', value: nodeName(n), spellcheck: 'false' });
  nm.addEventListener('change', () => { const v = nm.value.trim().replace(/\s+/g, '_'); if (v && !g.nodes.some((x) => x !== n && nodeName(x) === v)) n.name = v; else nm.value = nodeName(n); saveG(); });
  nm.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') nm.blur(); });
  box.append(h('div', { class: 'ophead', style: `--c:${fc}` }, h('span', { class: 'tag', style: `color:${fc}` }, op.kind), h('span', { class: 'ptitle' }, op.name)),
    op.desc ? h('p', { class: 'hint' }, op.desc) : null,
    h('div', { class: 'row' }, h('label', {}, 'Name'), nm),
    h('div', { class: 'transport' }, h('button', { onclick: () => { nodeSel = null; renderProps(); if (nodeEditor) nodeEditor.render(); } }, '← Layer settings')));
  const val = (p) => (n.params && n.params[p.k] !== undefined ? n.params[p.k] : p.def);
  const drivers = new Map(g.links.filter((x) => x.to === n.id && x.param).map((x) => [x.param, g.nodes.find((m) => m.id === x.from)]));
  const cols = op.params.filter((p) => p.type === 'col');
  for (const p of op.params) {
    if (p.hidden || p.type === 'col') continue;
    const d = drivers.get(p.k);
    if (d) {
      box.append(h('div', { class: 'row' }, h('label', {}, p.label), h('span', { class: 'driven grow', title: 'This setting follows that number box. Change the number box\'s Size and Middle to suit.' }, '← ' + nodeName(d)),
        h('button', { class: 'mini', onclick: () => { g.links = g.links.filter((x) => !(x.to === n.id && x.param === p.k)); saveG(); renderProps(); } }, 'Unlink')));
      continue;
    }
    if (p.type === 'num' && p.k === 'count' && op.dynIns) box.append(slider(p.label, p.min, p.max, p.step, val(p), (v) => {   // how many inputs: the box grows or shrinks to match
      g.links = g.links.filter((x) => !(x.to === n.id && !x.param && (x.port | 0) >= v)); setP(p.k, v); if (nodeEditor) nodeEditor.render(); }, '', 0));
    else if (p.type === 'num') box.append(slider(p.label, p.min, p.max, p.step, val(p), (v) => setP(p.k, v), '', p.step < 0.01 ? 3 : p.step < 1 ? 2 : 0));
    else if (p.type === 'seg') box.append(seg(p.label, p.opts.map((o, i) => [String(i), o]), String(val(p) | 0), (v) => { setP(p.k, +v, true); if (nodeEditor) nodeEditor.render(); }));
    else if (p.type === 'code') {
      const ta = h('textarea', { class: 'code', spellcheck: 'false', rows: 16 }); ta.value = val(p) || (n.type === 'glslmat' ? MAT_CODE : CODE_START);
      const apply = () => setP('code', ta.value, true);
      ta.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); apply(); } if (e.key === 'Tab') { e.preventDefault(); ta.setRangeText('  ', ta.selectionStart, ta.selectionEnd, 'end'); } });
      box.append(ta, h('div', { class: 'transport' }, h('button', { onclick: apply }, 'Apply'), h('span', { class: 'muted' }, 'Ctrl+Enter')),
        h('div', { class: 'codeerr-slot', 'data-node': n.id }),
        h('p', { class: 'hint' }, op.codeHint || 'Write art(P, uv, t) returning a colour, or paste a Shadertoy shader. tex0(uv) and tex1(uv) read the connected pictures.'));
    }
  }
  for (const p of cols) { const inp = h('input', { type: 'color', class: 'cpick', value: val(p) }); inp.addEventListener('input', () => setP(p.k, inp.value)); box.append(h('div', { class: 'row' }, h('label', {}, p.label), inp)); }
  const hint = { CHOP: 'To use this number, drag from the dot on the right of its box onto another box, then pick the setting it should change.', SOP: 'To see the shape, connect it to an Object, then the Object to a Render 3D, then Render 3D to Out.', MAT: 'Connect it to the second dot of an Object.' }[op.fam];
  if (n.type === 'render') box.append(h('p', { class: 'hint' }, 'Auto shows the whole room around the camera when the layer fills the room, and the camera\'s view in a box. Without a camera it looks at the middle. Without a light it adds one by the camera.'));
  else if (hint) box.append(h('p', { class: 'hint' }, hint));
}
