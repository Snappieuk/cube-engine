// Right-click menus.
import { dom } from '../dom.js';
import { kindOf, selectedId, setSelectedId } from './state.js';
import { famOf } from './library.js';
import { layerAction, layerMenuItems, renderLayers } from './layerslist.js';
import { renderProps } from './props.js';

export let menuElement = null;
export function closeCtx() { if (menuElement) { menuElement.remove(); menuElement = null; } }
// a right-click menu: a heading, then items [label, action, shortcut, danger] or null for a divider
export function openMenu(x, y, head, items) {
  closeCtx();
  menuElement = dom('div', { id: 'ctxmenu', class: 'ctx' },
    dom('div', { class: 'ctxhead ' + (head.fc || '') }, head.tag ? dom('span', { class: 'tag' }, head.tag) : null, dom('span', { class: 'ctxname' }, head.name)),
    ...items.map((it) => it ? dom('button', { class: 'ctxitem' + (it[3] ? ' danger' : ''), onclick: () => { const keep = it[1](); if (keep !== true) closeCtx(); } }, dom('span', {}, it[0]), it[2] ? dom('kbd', {}, it[2]) : null) : dom('div', { class: 'ctxsep' })));
  document.body.append(menuElement);
  const bounds = menuElement.getBoundingClientRect();
  menuElement.style.left = Math.max(4, Math.min(x, innerWidth - bounds.width - 4)) + 'px';
  menuElement.style.top = Math.max(4, Math.min(y, innerHeight - bounds.height - 4)) + 'px';
}
export function openCtx(x, y, layer) {
  if (selectedId !== layer.id) { setSelectedId(layer.id); renderLayers(); renderProps(); }
  const [ft, fc] = famOf(kindOf(layer), layer.media, layer.type === 'web' && layer.as === 'pano' ? 'web360' : layer.type);
  openMenu(x, y, { tag: ft, fc, name: layer.name }, layerMenuItems(layer).map((it) => it && [it[1], () => layerAction(layer.id, it[0]), it[2], it[0] === 'delete']));
}
