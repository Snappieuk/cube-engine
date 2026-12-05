// Showing errors from a visual's code.
import { h } from '../dom.js';

// what went wrong with shader code, in plain words: each "Line n" jumps to that line in the box, and the graphics card's
// own wording is kept under Details
export function codeError(err, ta) {
  if (!err) return null;
  const [plain, raw] = String(err).replace(/^Custom code: /, '').split('\nDetails:\n');
  const goLine = (n) => { const lines = ta.value.split('\n'); const at = lines.slice(0, n - 1).join('\n').length + (n > 1 ? 1 : 0); ta.focus(); ta.setSelectionRange(at, at + (lines[n - 1] || '').length); ta.scrollTop = Math.max(0, (n - 4) * 15); };
  return h('div', { class: 'codeerr' },
    ...plain.split('\n').map((ln) => { const m = /^Line (\d+): (.*)$/.exec(ln); return h('p', {}, m ? h('button', { class: 'mini', onclick: () => goLine(+m[1]) }, 'Line ' + m[1]) : null, m ? ' ' + m[2] : ln); }),
    raw ? h('details', {}, h('summary', {}, 'Details'), h('pre', {}, raw)) : null);
}
export let nodeErrors = {};
export function showNodeErrors() {
  const box = document.querySelector('.codeerr-slot'); if (!box) return;
  box.innerHTML = '';
  const el = codeError(nodeErrors[box.dataset.node], box.previousElementSibling.previousElementSibling);
  if (el) box.append(el);
}

// other parts change these through here
export function setNodeErrors(value) { nodeErrors = value; return value; }
