// Tooltips. "HEADING|text" shows a heading line.
import { clamp } from '../maths.js';
import { dom } from '../dom.js';
import { $, selectedId } from './state.js';
import { removeLayer } from './layerslist.js';

// ---- tooltips: quicker and easier to read than the system ones. "HEADING|text" shows a heading line.
const tipEl = dom('div', { id: 'tip', role: 'tooltip' });
document.body.append(tipEl);
let tipT = null, tipFor = null;
function hideTip() { clearTimeout(tipT); tipT = null; tipFor = null; tipEl.classList.remove('on'); }
addEventListener('pointerover', (event) => {
  const el = event.target.closest && event.target.closest('[title],[data-tip]');
  if (!el || el.dataset.tipoff) { if (!el) hideTip(); return; }
  if (el.hasAttribute('title')) { el.dataset.tip = el.getAttribute('title'); el.removeAttribute('title'); }
  if (el === tipFor) return;
  hideTip(); if (!(el.dataset.tip || '').trim()) return; tipFor = el;
  tipT = setTimeout(() => {
    if (tipFor !== el || !el.isConnected) return;
    const [head, body] = el.dataset.tip.includes('|') ? el.dataset.tip.split('|') : ['', el.dataset.tip];
    tipEl.replaceChildren(...(head ? [dom('b', {}, head)] : []), dom('span', {}, body));
    tipEl.classList.add('on');
    const bounds = el.getBoundingClientRect(), tipBounds = tipEl.getBoundingClientRect();
    const below = bounds.bottom + 8 + tipBounds.height < innerHeight;
    tipEl.style.left = clamp(bounds.left + bounds.width / 2 - tipBounds.width / 2, 6, innerWidth - tipBounds.width - 6) + 'px';
    tipEl.style.top = (below ? bounds.bottom + 8 : bounds.top - tipBounds.height - 8) + 'px';
  }, 420);
});
addEventListener('pointerout', (event) => { if (tipFor && (!event.relatedTarget || !tipFor.contains(event.relatedTarget))) hideTip(); });
addEventListener('pointerdown', hideTip, true);
addEventListener('wheel', hideTip, { passive: true, capture: true });
// Delete removes the selected layer when the layers list or the preview has the focus
addEventListener('keydown', (event) => {
  if (event.key !== 'Delete' || !selectedId) return;
  const target = event.target;
  if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable)) return;
  const onCanvasTab = $('page-canvas') && $('page-canvas').style.display !== 'none';
  if ((target && target.closest && target.closest('#layers')) || (target === document.body && onCanvasTab)) { event.preventDefault(); removeLayer(selectedId); }
});
