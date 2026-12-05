// Steps: numbered moments in the show.
import { clamp } from '../maths.js';
import { dom } from '../dom.js';
import { inStep } from '../shared.js';
import { $, settings, channel, layers, layerStatus, selectedId, setSelectedId } from './state.js';
import { saveConfig } from './saving.js';
import { pushLayers, updateLayer } from './pushing.js';
import { renderLayers } from './layerslist.js';
import { cmd, renderProps, seg, slider } from './props.js';

// Each layer picks the steps it shows in (none picked: every step). The canvas always shows the current step, so
// building a show is just editing the canvas on each step. A clicker goes through slides first, then the steps.
export let cues = [];   // the old saved-canvas cues, kept only so old files still open
let stepTimer = null, stepEnds = 0;
export const stepsOn = () => !!settings.showCues;
export const stepCount = () => Math.max(settings.cueSteps || 1, ...layers.flatMap((layer) => layer.steps || []));
export const curStep = () => clamp(settings.cueStep || 1, 1, stepCount());
export function shown() { if (!stepsOn()) return layers; const step = curStep(); return layers.filter((layer) => inStep(layer, step)); }
// a layer made while on a step belongs to that step
export function stepNew(layer) { if (stepsOn() && stepCount() > 1) layer.steps = [curStep()]; return layer; }
const nextStep = () => { const step = curStep(), count = stepCount(); if (step < count) return step + 1; if (settings.cueLoop) return 1; return step; };
// back: decks that come into view start on their last slide, so stepping backwards runs the show in reverse
export function goStep(stepNumber, back) {
  stepNumber = clamp(stepNumber, 1, stepCount());
  const before = new Set(shown().map((layer) => layer.id));
  settings.cueStep = stepNumber; saveConfig();
  let ls = shown();
  if (back) ls = ls.map((layer) => (!before.has(layer.id) && layer.media === 'slides' && layer.files ? { ...layer, slide: layer.files.length - 1 } : layer));
  channel.postMessage({ t: 'cue', layers: ls, trans: settings.cueTrans, dur: settings.cueDur });
  if (!ls.some((layer) => layer.id === selectedId)) setSelectedId(ls.length ? ls[ls.length - 1].id : null);
  clearTimeout(stepTimer); stepEnds = 0;
  if (settings.cueAuto > 0) { stepEnds = Date.now() + settings.cueAuto * 1000; stepTimer = setTimeout(() => { if (nextStep() !== curStep()) goStep(nextStep()); }, settings.cueAuto * 1000); }
  renderLayers(); renderProps(); renderCues();
}
// the clicker's next and back: the slides of the deck on screen first, then the steps
export function stepShow(dir) {
  const sl = [...shown()].reverse().find((layer) => layer.media === 'slides' && layer.visible !== false);
  const st = sl && layerStatus(sl.id);
  if (sl && st && st.slides) {
    const at = st.slide || 0;
    if ((dir > 0 && at < st.slides - 1) || (dir < 0 && at > 0) || !stepsOn() || stepCount() < 2) { cmd(sl.id, 'slide', { delta: dir }); return; }
  }
  if (!stepsOn()) return;
  if (dir > 0) { if (nextStep() !== curStep()) goStep(nextStep()); } else if (curStep() > 1) goStep(curStep() - 1, true);
}
export function renderCues() {
  const box = $('cues');
  if (!box) return;
  box.innerHTML = '';
  const count = stepCount(), step = curStep();
  box.append(dom('div', { class: 'steps' },
    ...Array.from({ length: count }, (_, k) => dom('button', { class: 'step' + (k + 1 === step ? ' on' : ''), title: 'Go to step ' + (k + 1), onclick: () => goStep(k + 1) }, String(k + 1))),
    dom('button', { class: 'step add', title: 'Add a step at the end', onclick: () => { settings.cueSteps = count + 1; saveConfig(); goStep(count + 1); } }, '+'),
    count > 1 ? dom('button', { class: 'step add', title: 'Remove the last step. Layers only in it move to the step before.', onclick: () => {
      for (const layer of layers) if (layer.steps) { layer.steps = layer.steps.filter((k) => k !== count); if (!layer.steps.length) layer.steps = [count - 1]; }
      settings.cueSteps = count - 1; if (settings.cueStep > count - 1) settings.cueStep = count - 1; pushLayers(); goStep(curStep());
    } }, '−') : null));
  box.append(seg('Change', [['fade', 'Fade'], ['cut', 'Cut']], settings.cueTrans, (v) => { settings.cueTrans = v; saveConfig(); renderCues(); }));
  if (settings.cueTrans !== 'cut') box.append(slider('Fade time', 0.2, 5, 0.1, settings.cueDur, (v) => { settings.cueDur = v; saveConfig(); }, 's', 1));
  box.append(slider('Next after', 0, 600, 1, settings.cueAuto, (v) => { settings.cueAuto = v; saveConfig(); }, 's'),
    dom('p', { class: 'hint' }, 'Pick the steps each layer shows in, in its Parameters. Go, the arrows or a clicker move to the next step, after going through any slides on screen. Next after moves on by itself. 0 waits for you.'));
}
setInterval(() => { if (stepEnds && $('cues')) { const el = document.querySelector('#cues .step.on'); if (el) el.title = `Next in ${Math.max(0, Math.ceil((stepEnds - Date.now()) / 1000))} s`; } }, 500);
$('cuego').addEventListener('click', () => { if (nextStep() !== curStep()) goStep(nextStep()); });
$('cueprev').addEventListener('click', () => stepShow(-1));
export function renderCueLoop() { $('cueloop').classList.toggle('on', !!settings.cueLoop); }
$('cueloop').addEventListener('click', () => { settings.cueLoop = !settings.cueLoop; saveConfig(); renderCueLoop(); });
$('cuenext').addEventListener('click', () => stepShow(1));
// which steps the selected layer shows in
export function stepsRow(layer) {
  const count = stepCount(), all = !Array.isArray(layer.steps) || !layer.steps.length;
  const toggle = (k) => {
    let st = all ? [] : layer.steps.slice();
    st = st.includes(k) ? st.filter((x) => x !== k) : [...st, k].sort((a, b) => a - b);
    updateLayer(layer.id, { steps: st.length ? st : undefined }, true); pushLayers();
  };
  return dom('div', {}, dom('div', { class: 'row' }, dom('label', {}, 'Shows in'),
    dom('div', { class: 'steps small' }, dom('button', { class: 'step wide' + (all ? ' on' : ''), onclick: () => { updateLayer(layer.id, { steps: undefined }, true); pushLayers(); } }, 'Every step'),
      ...Array.from({ length: count }, (_, k) => dom('button', { class: 'step' + (!all && layer.steps.includes(k + 1) ? ' on' : ''), onclick: () => toggle(k + 1) }, String(k + 1))))));
}

// other parts change these through here
export function setCues(value) { cues = value; return value; }
