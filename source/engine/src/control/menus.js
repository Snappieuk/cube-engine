// Right-click menus.
import { h } from '../dom.js';
import { kindOf, sel, setSel } from './state.js';
import { famOf } from './library.js';
import { layerAction, layerMenuItems, renderLayers } from './layerslist.js';
import { renderProps } from './props.js';

export let ctxEl = null;
export function closeCtx() { if (ctxEl) { ctxEl.remove(); ctxEl = null; } }
// a right-click menu: a heading, then items [label, action, shortcut, danger] or null for a divider
export function openMenu(x, y, head, items) {
  closeCtx();
  ctxEl = h('div', { id: 'ctxmenu', class: 'ctx' },
    h('div', { class: 'ctxhead ' + (head.fc || '') }, head.tag ? h('span', { class: 'tag' }, head.tag) : null, h('span', { class: 'ctxname' }, head.name)),
    ...items.map((it) => it ? h('button', { class: 'ctxitem' + (it[3] ? ' danger' : ''), onclick: () => { const keep = it[1](); if (keep !== true) closeCtx(); } }, h('span', {}, it[0]), it[2] ? h('kbd', {}, it[2]) : null) : h('div', { class: 'ctxsep' })));
  document.body.append(ctxEl);
  const r = ctxEl.getBoundingClientRect();
  ctxEl.style.left = Math.max(4, Math.min(x, innerWidth - r.width - 4)) + 'px';
  ctxEl.style.top = Math.max(4, Math.min(y, innerHeight - r.height - 4)) + 'px';
}
export function openCtx(x, y, l) {
  if (sel !== l.id) { setSel(l.id); renderLayers(); renderProps(); }
  const [ft, fc] = famOf(kindOf(l), l.media, l.type === 'web' && l.as === 'pano' ? 'web360' : l.type);
  openMenu(x, y, { tag: ft, fc, name: l.name }, layerMenuItems(l).map((it) => it && [it[1], () => layerAction(l.id, it[0]), it[2], it[0] === 'delete']));
}
