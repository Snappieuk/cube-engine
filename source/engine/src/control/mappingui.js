// Using part of a display, and the mapping controls.
import { clamp } from '../maths.js';
import { dom } from '../dom.js';
import { settings } from './state.js';
import { pushSettings } from './pushing.js';
import { ask } from './dialog.js';
import { renderSetup } from './setuptab.js';

const PARTS = [['whole', 'Whole display', [0, 0, 1, 1]], ['l2', 'Left half', [0, 0, 0.5, 1]], ['r2', 'Right half', [0.5, 0, 0.5, 1]],
  ['t2', 'Top half', [0, 0, 1, 0.5]], ['b2', 'Bottom half', [0, 0.5, 1, 0.5]],
  ['l3', 'Left third', [0, 0, 1 / 3, 1]], ['m3', 'Middle third', [1 / 3, 0, 1 / 3, 1]], ['r3', 'Right third', [2 / 3, 0, 1 / 3, 1]]];
export function partSelect(screenName) {
  const cur = (settings.sub && settings.sub[screenName]) || [0, 0, 1, 1];
  const match = PARTS.find((part) => part[2].every((x, i) => Math.abs(x - cur[i]) < 1e-3));
  const selectedId = dom('select', { title: 'Which part of the display this screen uses, when one output is split between screens' },
    PARTS.map(([k, label]) => dom('option', { value: k, selected: match && match[0] === k }, label)),
    dom('option', { value: 'custom', selected: !match }, match ? 'Custom area…' : `Custom (${cur.map((x) => Math.round(x * 100)).join(', ')}%)`));
  selectedId.addEventListener('change', async () => {
    let v;
    if (selectedId.value === 'custom') {
      const typed = ((await ask('The area of the display, in percent: left, top, width, height', { input: cur.map((x) => Math.round(x * 100)).join(', '), ok: 'Use' })) || '').split(/[ ,]+/).map(Number).filter((x) => isFinite(x));
      if (typed.length !== 4) { renderSetup(); return; }
      v = typed.map((x) => clamp(x / 100, 0, 1));
    } else v = PARTS.find((part) => part[0] === selectedId.value)[2].slice();
    settings.sub = settings.sub || {};
    if (v.join() === '0,0,1,1') delete settings.sub[screenName]; else settings.sub[screenName] = v;
    pushSettings(); renderSetup();
  });
  return selectedId;
}
