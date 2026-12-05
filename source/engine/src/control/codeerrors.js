// Showing errors from a visual's code.
import { dom } from '../dom.js';

// what went wrong with shader code, in plain words: each "Line n" jumps to that line in the box, and the graphics card's
// own wording is kept under Details
export function codeError(err, ta) {
  if (!err) return null;
  const [plain, raw] = String(err).replace(/^Custom code: /, '').split('\nDetails:\n');
  const goLine = (lineNumber) => { const lines = ta.value.split('\n'); const at = lines.slice(0, lineNumber - 1).join('\n').length + (lineNumber > 1 ? 1 : 0); ta.focus(); ta.setSelectionRange(at, at + (lines[lineNumber - 1] || '').length); ta.scrollTop = Math.max(0, (lineNumber - 4) * 15); };
  return dom('div', { class: 'codeerr' },
    ...plain.split('\n').map((ln) => { const match = /^Line (\d+): (.*)$/.exec(ln); return dom('p', {}, match ? dom('button', { class: 'mini', onclick: () => goLine(+match[1]) }, 'Line ' + match[1]) : null, match ? ' ' + match[2] : ln); }),
    raw ? dom('details', {}, dom('summary', {}, 'Details'), dom('pre', {}, raw)) : null);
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
