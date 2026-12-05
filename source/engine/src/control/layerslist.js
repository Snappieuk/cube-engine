// The layers list on the right.
import { h } from '../dom.js';
import { newId, layerFromItem, inStep } from '../shared.js';
import { $, settings, kindOf, layers, library, layerStatus, selectedId, setLayers, setSelectedId } from './state.js';
import { pushLayers, updateLayer } from './pushing.js';
import { famOf } from './library.js';
import { openCtx } from './menus.js';
import { cmd, renderProps } from './props.js';
import { curStep, shown, stepsOn } from './cues.js';
import { importStatus } from './importing.js';

function moveLayer(id, dir) {
  const i = layers.findIndex((l) => l.id === id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= layers.length) return;
  [layers[i], layers[j]] = [layers[j], layers[i]];
  pushLayers();
}
// one action on a layer, from the right-click menu here or on the canvas window
// back to how the layer was when it was added: same content, default place, look and settings. Ctrl+Z undoes it.
export function resetLayer(l) {
  const it = library.find((x) => x.id === l.src) || {
    kind: l.type === 'auto' ? 'auto' : l.type, name: l.name, src: l.src, media: l.media, url: l.url, yt: l.yt,
    value: l.text ? l.text.value : l.value, source: l.source, device: l.device, deviceLabel: l.deviceLabel, files: l.files,
  };
  const fresh = layerFromItem({ ...it, graph: l.type === 'visual' && l.visual ? l.visual.graph : undefined }, settings);
  if (l.type === 'text' && l.text) fresh.text = { ...fresh.text, value: l.text.value };
  const i = layers.indexOf(l);
  layers[i] = { ...fresh, id: l.id, name: l.name, step: l.step, visible: l.visible };
  pushLayers(); renderLayers(); renderProps();
  importStatus(`Reset "${l.name}". Ctrl+Z puts it back.`);
}
export function layerAction(id, a) {
  const l = layers.find((x) => x.id === id); if (!l) return;
  if (a === 'delete') { removeLayer(id); return; }
  if (a === 'hide') { updateLayer(id, { visible: l.visible === false }, true); renderLayers(); return; }
  if (a === 'front' || a === 'back') { setLayers(layers.filter((x) => x !== l)); if (a === 'front') layers.push(l); else layers.unshift(l); }
  if (a === 'dup') { const c = JSON.parse(JSON.stringify(l)); c.id = newId(); c.name = l.name + ' copy'; layers.splice(layers.indexOf(l) + 1, 0, c); setSelectedId(c.id); }
  if (a === 'reload') { cmd(id, 'reload'); return; }
  if (a === 'reset') { resetLayer(l); return; }
  if (a === 'select') { if (selectedId !== id) { setSelectedId(id); renderLayers(); renderProps(); } return; }
  pushLayers(); renderLayers(); renderProps();
}
export function layerMenuItems(l) {
  const items = [['front', 'Bring to front'], ['back', 'Send to back'], ['hide', l.visible === false ? 'Show' : 'Hide'], ['dup', 'Duplicate']];
  if (l.type === 'web') items.push(['reload', 'Reload page']);
  items.push(['reset', 'Reset this layer']);
  items.push(null, ['delete', 'Delete', 'Del']);
  return items;
}
// the item under a point on the flat preview: a box on top, else the 360 picture or 3D model behind
export function layerAtUV(u, v) {
  const boxy = (l) => l && (kindOf(l) === 'flat' || kindOf(l) === 'web') && l.rect;
  const hit = [...shown()].reverse().find((l) => l.visible !== false && boxy(l) && u >= l.rect[0] && u <= l.rect[0] + l.rect[2] && v >= l.rect[1] && v <= l.rect[1] + l.rect[3]);
  return hit || [...shown()].reverse().find((l) => l.visible !== false && (kindOf(l) === 'model' || kindOf(l) === 'pano')) || null;
}
export function removeLayer(id) { setLayers(layers.filter((l) => l.id !== id)); if (selectedId === id) setSelectedId(layers.length ? layers[layers.length - 1].id : null); pushLayers(); }
export function renderLayers() {
  const box = $('layers');
  box.innerHTML = '';
  if (!layers.length) { box.append(h('div', { class: 'empty' }, 'The canvas is empty. Press a name in the library to show it, or "+ Add" to stack layers.')); return; }
  [...layers].reverse().forEach((l) => {
    const st = layerStatus(l.id);
    const state = st.error ? h('span', { class: 'lerr', title: String(st.error).split('\nDetails:\n')[0] }, 'error') : st.loaded === false ? h('span', { class: 'lload' }, 'loading') : null;
    const [ft, fc] = famOf(kindOf(l), l.media, l.type === 'web' && l.as === 'pano' ? 'web360' : l.type);
    const outOfStep = stepsOn() && !inStep(l, curStep());
    box.append(h('div', { class: 'layer ' + fc + (l.id === selectedId ? ' on' : '') + (l.visible === false || outOfStep ? ' off' : ''), title: outOfStep ? 'Not in this step' : '', onclick: (e) => { if (e.target.closest('button,input')) return; setSelectedId(l.id); renderLayers(); renderProps(); },
      oncontextmenu: (e) => { e.preventDefault(); openCtx(e.clientX, e.clientY, l); }, tabindex: 0 },
      h('input', { type: 'checkbox', class: 'vis', checked: l.visible !== false, title: 'Show or hide', onchange: (e) => updateLayer(l.id, { visible: e.target.checked }, true) }),
      h('span', { class: 'lname' }, l.name), state,
      stepsOn() && Array.isArray(l.steps) && l.steps.length ? h('span', { class: 'lsteps', title: 'Shows in steps ' + l.steps.join(', ') }, l.steps.join(',')) : null,
      h('span', { class: 'tag' }, ft),
      h('button', { class: 'icon', title: 'Bring forward', onclick: () => moveLayer(l.id, 1) }, '▲'),
      h('button', { class: 'icon', title: 'Send back', onclick: () => moveLayer(l.id, -1) }, '▼'),
      h('button', { class: 'icon', title: 'Remove', onclick: () => removeLayer(l.id) }, '✕')));
  });
}
