// The layers list on the right.
import { dom } from '../dom.js';
import { newId, layerFromItem, inStep } from '../shared.js';
import { $, settings, kindOf, layers, library, layerStatus, selectedId, setLayers, setSelectedId } from './state.js';
import { pushLayers, updateLayer } from './pushing.js';
import { famOf } from './library.js';
import { openCtx } from './menus.js';
import { cmd, renderProps } from './props.js';
import { curStep, shown, stepsOn } from './cues.js';
import { importStatus } from './importing.js';

function moveLayer(id, dir) {
  const i = layers.findIndex((layer) => layer.id === id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= layers.length) return;
  [layers[i], layers[j]] = [layers[j], layers[i]];
  pushLayers();
}
// one action on a layer, from the right-click menu here or on the canvas window
// back to how the layer was when it was added: same content, default place, look and settings. Ctrl+Z undoes it.
export function resetLayer(layer) {
  const it = library.find((x) => x.id === layer.src) || {
    kind: layer.type === 'auto' ? 'auto' : layer.type, name: layer.name, src: layer.src, media: layer.media, url: layer.url, yt: layer.yt,
    value: layer.text ? layer.text.value : layer.value, source: layer.source, device: layer.device, deviceLabel: layer.deviceLabel, files: layer.files,
  };
  const fresh = layerFromItem({ ...it, graph: layer.type === 'visual' && layer.visual ? layer.visual.graph : undefined }, settings);
  if (layer.type === 'text' && layer.text) fresh.text = { ...fresh.text, value: layer.text.value };
  const i = layers.indexOf(layer);
  layers[i] = { ...fresh, id: layer.id, name: layer.name, step: layer.step, visible: layer.visible };
  pushLayers(); renderLayers(); renderProps();
  importStatus(`Reset "${layer.name}". Ctrl+Z puts it back.`);
}
export function layerAction(id, a) {
  const layer = layers.find((x) => x.id === id); if (!layer) return;
  if (a === 'delete') { removeLayer(id); return; }
  if (a === 'hide') { updateLayer(id, { visible: layer.visible === false }, true); renderLayers(); return; }
  if (a === 'front' || a === 'back') { setLayers(layers.filter((x) => x !== layer)); if (a === 'front') layers.push(layer); else layers.unshift(layer); }
  if (a === 'dup') { const copy = JSON.parse(JSON.stringify(layer)); copy.id = newId(); copy.name = layer.name + ' copy'; layers.splice(layers.indexOf(layer) + 1, 0, copy); setSelectedId(copy.id); }
  if (a === 'reload') { cmd(id, 'reload'); return; }
  if (a === 'reset') { resetLayer(layer); return; }
  if (a === 'select') { if (selectedId !== id) { setSelectedId(id); renderLayers(); renderProps(); } return; }
  pushLayers(); renderLayers(); renderProps();
}
export function layerMenuItems(layer) {
  const items = [['front', 'Bring to front'], ['back', 'Send to back'], ['hide', layer.visible === false ? 'Show' : 'Hide'], ['dup', 'Duplicate']];
  if (layer.type === 'web') items.push(['reload', 'Reload page']);
  items.push(['reset', 'Reset this layer']);
  items.push(null, ['delete', 'Delete', 'Del']);
  return items;
}
// the item under a point on the flat preview: a box on top, else the 360 picture or 3D model behind
export function layerAtUV(u, v) {
  const boxy = (layer) => layer && (kindOf(layer) === 'flat' || kindOf(layer) === 'web') && layer.rect;
  const hit = [...shown()].reverse().find((layer) => layer.visible !== false && boxy(layer) && u >= layer.rect[0] && u <= layer.rect[0] + layer.rect[2] && v >= layer.rect[1] && v <= layer.rect[1] + layer.rect[3]);
  return hit || [...shown()].reverse().find((layer) => layer.visible !== false && (kindOf(layer) === 'model' || kindOf(layer) === 'pano')) || null;
}
export function removeLayer(id) { setLayers(layers.filter((layer) => layer.id !== id)); if (selectedId === id) setSelectedId(layers.length ? layers[layers.length - 1].id : null); pushLayers(); }
export function renderLayers() {
  const box = $('layers');
  box.innerHTML = '';
  if (!layers.length) { box.append(dom('div', { class: 'empty' }, 'The canvas is empty. Press a name in the library to show it, or "+ Add" to stack layers.')); return; }
  [...layers].reverse().forEach((layer) => {
    const st = layerStatus(layer.id);
    let state;
    if (st.error) state = dom('span', { class: 'lerr', title: String(st.error).split('\nDetails:\n')[0] }, 'error');
    else if (st.loaded === false) state = dom('span', { class: 'lload' }, 'loading');
    else state = null;
    const [ft, fc] = famOf(kindOf(layer), layer.media, layer.type === 'web' && layer.as === 'pano' ? 'web360' : layer.type);
    const outOfStep = stepsOn() && !inStep(layer, curStep());
    box.append(dom('div', { class: 'layer ' + fc + (layer.id === selectedId ? ' on' : '') + (layer.visible === false || outOfStep ? ' off' : ''), title: outOfStep ? 'Not in this step' : '', onclick: (event) => { if (event.target.closest('button,input')) return; setSelectedId(layer.id); renderLayers(); renderProps(); },
      oncontextmenu: (event) => { event.preventDefault(); openCtx(event.clientX, event.clientY, layer); }, tabindex: 0 },
      dom('input', { type: 'checkbox', class: 'vis', checked: layer.visible !== false, title: 'Show or hide', onchange: (event) => updateLayer(layer.id, { visible: event.target.checked }, true) }),
      dom('span', { class: 'lname' }, layer.name), state,
      stepsOn() && Array.isArray(layer.steps) && layer.steps.length ? dom('span', { class: 'lsteps', title: 'Shows in steps ' + layer.steps.join(', ') }, layer.steps.join(',')) : null,
      dom('span', { class: 'tag' }, ft),
      dom('button', { class: 'icon', title: 'Bring forward', onclick: () => moveLayer(layer.id, 1) }, '▲'),
      dom('button', { class: 'icon', title: 'Send back', onclick: () => moveLayer(layer.id, -1) }, '▼'),
      dom('button', { class: 'icon', title: 'Remove', onclick: () => removeLayer(layer.id) }, '✕')));
  });
}
