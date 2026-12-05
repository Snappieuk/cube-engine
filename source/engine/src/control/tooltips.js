// Tooltips. "HEADING|text" shows a heading line.
import { clamp } from '../maths.js';
import { h } from '../dom.js';
import { $, selectedId } from './state.js';
import { removeLayer } from './layerslist.js';

// ---- tooltips: quicker and easier to read than the system ones. "HEADING|text" shows a heading line.
const tipEl = h('div', { id: 'tip', role: 'tooltip' });
document.body.append(tipEl);
let tipT = null, tipFor = null;
function hideTip() { clearTimeout(tipT); tipT = null; tipFor = null; tipEl.classList.remove('on'); }
addEventListener('pointerover', (e) => {
  const el = e.target.closest && e.target.closest('[title],[data-tip]');
  if (!el || el.dataset.tipoff) { if (!el) hideTip(); return; }
  if (el.hasAttribute('title')) { el.dataset.tip = el.getAttribute('title'); el.removeAttribute('title'); }
  if (el === tipFor) return;
  hideTip(); if (!(el.dataset.tip || '').trim()) return; tipFor = el;
  tipT = setTimeout(() => {
    if (tipFor !== el || !el.isConnected) return;
    const [head, body] = el.dataset.tip.includes('|') ? el.dataset.tip.split('|') : ['', el.dataset.tip];
    tipEl.replaceChildren(...(head ? [h('b', {}, head)] : []), h('span', {}, body));
    tipEl.classList.add('on');
    const r = el.getBoundingClientRect(), t = tipEl.getBoundingClientRect();
    const below = r.bottom + 8 + t.height < innerHeight;
    tipEl.style.left = clamp(r.left + r.width / 2 - t.width / 2, 6, innerWidth - t.width - 6) + 'px';
    tipEl.style.top = (below ? r.bottom + 8 : r.top - t.height - 8) + 'px';
  }, 420);
});
addEventListener('pointerout', (e) => { if (tipFor && (!e.relatedTarget || !tipFor.contains(e.relatedTarget))) hideTip(); });
addEventListener('pointerdown', hideTip, true);
addEventListener('wheel', hideTip, { passive: true, capture: true });
// Delete removes the selected layer when the layers list or the preview has the focus
addEventListener('keydown', (e) => {
  if (e.key !== 'Delete' || !selectedId) return;
  const t = e.target;
  if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
  const onCanvasTab = $('page-canvas') && $('page-canvas').style.display !== 'none';
  if ((t && t.closest && t.closest('#layers')) || (t === document.body && onCanvasTab)) { e.preventDefault(); removeLayer(selectedId); }
});
