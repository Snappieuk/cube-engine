// The mapping wizard.
import { clamp } from '../maths.js';
import { dom } from '../dom.js';
import { surfacePx, mapHandles, moveMapHandle, patchOutline, bowsAreFlat } from '../shared.js';
import { $, settings, channel, layers, outputOpen } from './state.js';
import { saveConfig } from './saving.js';
import { pushSettings } from './pushing.js';
import { ask } from './dialog.js';
import { renderSetup } from './setuptab.js';
import { displayUnits, fixGroups } from './room.js';

// One screen at a time. Step 1 (edges): the screen shows the test pattern and a yellow border where its picture
// ends. Drag that screen's corners here until the border sits on the real edges. Step 2 (hidden parts): if part of
// the screen is missing or cut off, click round the part that is really there. The real screen updates as you go.
export const DEF_PINS = () => [[0, 1], [1, 1], [1, 0], [0, 0]];   // lower-left, lower-right, upper-right, upper-left, y down
export let wizard = null;          // { i: step index, steps: [...], drag }
function wizSteps() {
  const out = [{ kind: 'intro' }];
  // One step for each display: line its border up with the real screen. Everything outside the border is black
  // already, so there is no separate step for hidden parts. (Outlines saved by older versions still apply.)
  for (const u of displayUnits()) out.push({ kind: 'edges', n: u.key, u });
  out.push({ kind: 'done' });
  return out;
}
function startWizard() {
  if (!outputOpen()) { ask('Open the canvas first, so the screens can show the test pattern while you map them.', { ok: 'OK', noCancel: true }); return; }
  wizard = { i: 0, steps: wizSteps(), drag: null, maskOn: {} };
  renderWizard();
}
export function endWizard() {
  wizard = null;
  channel.postMessage({ t: 'mapMode', on: false });
  const el = $('mapwiz'); if (el) el.remove();
  if ($('page-setup').style.display !== 'none') renderSetup();
}
let wizSendT = 0;
function wizPush(screenName, done) {
  // keep the map tidy: no entry for a screen with nothing changed
  const mapping = settings.map[screenName];
  if (mapping && bowsAreFlat(mapping.bows)) delete mapping.bows;
  if (mapping && !mapping.bows && mapping.pins && mapping.pins.every((pin, i) => Math.abs(pin[0] - DEF_PINS()[i][0]) < 1e-4 && Math.abs(pin[1] - DEF_PINS()[i][1]) < 1e-4)) delete mapping.pins;
  if (mapping && !mapping.pins && !mapping.bows && !(mapping.mask && mapping.mask.length)) delete settings.map[screenName];
  const now = performance.now();
  fixGroups();
  if (done || now - wizSendT > 60) { wizSendT = now; channel.postMessage({ t: 'cfg', cfg: { ...settings, canvas: { layers } } }); }
  if (done) saveConfig();
}
addEventListener('keydown', (event) => { if (event.key === 'Escape' && wizard && !document.querySelector('.modal, .dlg')) endWizard(); });
function renderWizard() {
  let el = $('mapwiz');
  if (!el) { el = dom('div', { id: 'mapwiz' }); document.body.append(el); }
  el.innerHTML = '';
  const st = wizard.steps[wizard.i];
  const units = displayUnits(), nScreens = units.length;
  const screenNo = st.u ? units.findIndex((u) => u.key === st.u.key) + 1 : 0;
  channel.postMessage({ t: 'mapMode', on: true, focus: st.u ? st.u.names : null, key: st.n || null, label: st.u ? st.u.label : '', wizard: true, tool: st.kind === 'hidden' ? 'mask' : 'pins' });
  const head = dom('div', { class: 'wizhead' },
    dom('span', { class: 'wiztitle' }, 'Mapping'),
    st.u ? dom('span', { class: 'wizstep' }, `Display ${screenNo} of ${nScreens}: ${st.u.label}`) : null,
    dom('span', { class: 'sp' }), dom('button', { onclick: endWizard }, 'Close'));
  const body = dom('div', { class: 'wizbody' });
  const nav = dom('div', { class: 'wiznav' });
  const back = dom('button', { onclick: () => { wizard.i = Math.max(0, wizard.i - 1); renderWizard(); } }, '◀ Back');
  const next = (label = 'Next ▶') => dom('button', { class: 'primary', onclick: () => { if (st.n) wizPush(st.n, true); wizard.i = Math.min(wizard.steps.length - 1, wizard.i + 1); renderWizard(); } }, label);
  if (st.kind === 'intro') {
    body.append(dom('h2', {}, 'Line the picture up with the real screens'),
      dom('p', {}, 'Use this when the picture does not sit exactly on a screen, or a screen has a curved edge.'),
      dom('p', {}, `There are ${nScreens} displays to go through. On each, line up the yellow border with the edges of the real screen. Anything outside the border goes black. Press Next to skip a step.`));
    nav.append(dom('span', { class: 'sp' }), next('Start ▶'));
  } else if (st.kind === 'done') {
    const list = units.map((u) => { const mapping = (settings.map || {})[u.key] || {}; return `${u.label}: ${[mapping.pins ? 'edges adjusted' : '', mapping.mask && mapping.mask.length >= 3 ? 'hidden parts blacked out' : ''].filter(Boolean).join(', ') || 'no changes'}`; });
    body.append(dom('h2', {}, 'Mapping done'), dom('p', {}, 'Saved. The engine uses it from now on.'), dom('ul', {}, list.map((label) => dom('li', {}, label))),
      dom('p', { class: 'hint' }, 'Run mapping again from Setup at any time to change it, or reset a screen there.'));
    nav.append(back, dom('span', { class: 'sp' }), dom('button', { class: 'primary', onclick: endWizard }, 'Finish'));
  } else {
    const screenName = st.n;
    settings.map = settings.map || {};
    const screenMap = () => settings.map[screenName] || (settings.map[screenName] = {});
    const label = st.u.label + (st.u.sides ? ` (${st.u.sides})` : '');
    if (st.kind === 'edges') {
      body.append(dom('p', { class: 'wizsay' }, `Look at ${label} in the room. The yellow border on it shows where the picture ends.`),
        dom('p', { class: 'wizsay' }, 'Drag the yellow corners below until the border on the screen sits exactly on the screen\'s edges. If it already does, press Next.'),
        dom('p', { class: 'wizsay' }, 'If an edge of the screen is curved, like a floor or ceiling that meets a curved wall, drag the round handles along that edge until the border follows the curve.'));
    } else {
      const has = !!(screenMap().mask && screenMap().mask.length) || wizard.maskOn[screenName];
      body.append(dom('p', { class: 'wizsay' }, `Is any part of ${label} missing or hidden? For example, a corner cut off by a curved wall, or covered by a frame.`),
        dom('div', { class: 'seg wizyn' },
          dom('button', { class: has ? '' : 'on', onclick: () => { wizard.maskOn[screenName] = false; if (settings.map[screenName]) delete settings.map[screenName].mask; wizPush(screenName, true); renderWizard(); } }, 'No, the whole screen shows'),
          dom('button', { class: has ? 'on' : '', onclick: () => { wizard.maskOn[screenName] = true; renderWizard(); } }, 'Yes, part is hidden')));
      if (has) body.append(dom('p', { class: 'wizsay' }, 'Click round the part of the screen that is really there, going round the edge. Drag a point to move it. Right-click a point to remove it. Everything outside the shape goes black.'));
    }
    const showDiagram = st.kind === 'edges' || (screenMap().mask && screenMap().mask.length) || wizard.maskOn[screenName];
    if (showDiagram) {
      const cv = dom('canvas', { class: 'wizcv' });
      body.append(cv);
      setTimeout(() => wizDiagram(cv, st.u, st.kind), 0);
    }
    const tools = dom('div', { class: 'wiztools' });
    if (st.kind === 'edges') tools.append(dom('button', { onclick: () => { if (settings.map[screenName]) { delete settings.map[screenName].pins; delete settings.map[screenName].bows; } wizPush(screenName, true); renderWizard(); } }, 'Reset edges'));
    else if (showDiagram) tools.append(dom('button', { onclick: () => { if (settings.map[screenName]) delete settings.map[screenName].mask; wizPush(screenName, true); renderWizard(); } }, 'Clear the shape'));
    body.append(tools);
    nav.append(back, dom('span', { class: 'sp' }), next(st.kind === 'hidden' && wizard.i + 1 < wizard.steps.length - 1 ? 'Next screen ▶' : 'Next ▶'));
  }
  el.append(dom('div', { class: 'wizbox' }, head, body, nav));
}
// the diagram of one screen: its outline, a grid, the picture's border (corners) and the visible shape
function wizDiagram(cv, u, kind) {
  // what the functions below share
  const diagram = { cv, u, kind };
  diagram.onpointerdown2 = (...args) => onpointerdown2(diagram, ...args);
  diagram.onpointermove2 = (...args) => onpointermove2(diagram, ...args);
  diagram.screenName = diagram.u.key;
  const box = diagram.cv.parentElement.getBoundingClientRect();
  const px = surfacePx(settings, diagram.u.names[0]), sub = (!diagram.u.group && settings.sub && settings.sub[diagram.screenName]) || [0, 0, 1, 1];
  const aspect = (px[0] * sub[2]) / (px[1] * sub[3]);
  diagram.pad = 40; diagram.dpr = devicePixelRatio;
  const maxW = Math.min(box.width - 4 - diagram.pad * 2, 700), maxH = 340;
  diagram.width = maxW; diagram.hh = diagram.width / aspect; if (diagram.hh > maxH) { diagram.hh = maxH; diagram.width = diagram.hh * aspect; }
  diagram.cv.style.width = (diagram.width + diagram.pad * 2) + 'px'; diagram.cv.style.height = (diagram.hh + diagram.pad * 2) + 'px';
  diagram.cv.width = Math.round((diagram.width + diagram.pad * 2) * diagram.dpr); diagram.cv.height = Math.round((diagram.hh + diagram.pad * 2) * diagram.dpr);
  diagram.context = diagram.cv.getContext('2d');
  diagram.cv.oncontextmenu = (event) => event.preventDefault();
  diagram.cv.onpointerdown = diagram.onpointerdown2;
  diagram.cv.onpointermove = diagram.onpointermove2;
  diagram.cv.onpointerup = () => { if (wizard && wizard.drag) { wizard.drag = null; wizPush(diagram.screenName, true); draw(diagram); } };
  draw(diagram);
}

function toPixels(diagram, point) { return [(diagram.pad + point[0] * diagram.width) * diagram.dpr, (diagram.pad + point[1] * diagram.hh) * diagram.dpr]; }

function inv(diagram, event) { const bounds = diagram.cv.getBoundingClientRect(); return [(event.clientX - bounds.left - diagram.pad) / diagram.width, (event.clientY - bounds.top - diagram.pad) / diagram.hh]; }

function mapOfScreen(diagram) { return settings.map[diagram.screenName] = settings.map[diagram.screenName] || {}; }

function draw(diagram) {
  diagram.context.setTransform(1, 0, 0, 1, 0, 0); diagram.context.clearRect(0, 0, diagram.cv.width, diagram.cv.height);
  // the screen itself
  diagram.context.fillStyle = '#0c0c0c'; diagram.context.fillRect(...toPixels(diagram, [0, 0]), diagram.width * diagram.dpr, diagram.hh * diagram.dpr);
  diagram.context.strokeStyle = '#3a3a3a'; diagram.context.lineWidth = diagram.dpr;
  for (let i = 1; i < 8; i++) { diagram.context.beginPath(); diagram.context.moveTo(...toPixels(diagram, [i / 8, 0])); diagram.context.lineTo(...toPixels(diagram, [i / 8, 1])); diagram.context.stroke(); diagram.context.beginPath(); diagram.context.moveTo(...toPixels(diagram, [0, i / 8])); diagram.context.lineTo(...toPixels(diagram, [1, i / 8])); diagram.context.stroke(); }
  diagram.context.strokeStyle = '#7d7d7d'; diagram.context.lineWidth = 2 * diagram.dpr; diagram.context.strokeRect(...toPixels(diagram, [0, 0]), diagram.width * diagram.dpr, diagram.hh * diagram.dpr);
  diagram.context.fillStyle = '#7d7d7d'; diagram.context.font = `600 ${11 * diagram.dpr}px Segoe UI, sans-serif`; diagram.context.textAlign = 'left'; diagram.context.textBaseline = 'bottom';
  diagram.context.fillText(diagram.u.label, ...toPixels(diagram, [0, -0.02]));
  if (diagram.u.group) { diagram.context.strokeStyle = '#555'; diagram.context.setLineDash([4 * diagram.dpr, 4 * diagram.dpr]); for (const nm of diagram.u.names.slice(1)) { const sb = settings.sub[nm]; if (sb) { diagram.context.beginPath(); diagram.context.moveTo(...toPixels(diagram, [sb[0], 0])); diagram.context.lineTo(...toPixels(diagram, [sb[0], 1])); diagram.context.stroke(); } } diagram.context.setLineDash([]); }
  const pins = mapOfScreen(diagram).pins || DEF_PINS();
  // visible shape
  const mask = mapOfScreen(diagram).mask || [];
  if (mask.length) {
    if (mask.length >= 3) { diagram.context.beginPath(); diagram.context.rect(...toPixels(diagram, [0, 0]), diagram.width * diagram.dpr, diagram.hh * diagram.dpr); mask.forEach((point, i) => (i ? diagram.context.lineTo : diagram.context.moveTo).apply(diagram.context, toPixels(diagram, point))); diagram.context.closePath(); diagram.context.fillStyle = 'rgba(0,0,0,0.7)'; diagram.context.fill('evenodd'); }
    diagram.context.strokeStyle = '#4fd1ff'; diagram.context.lineWidth = 2 * diagram.dpr; diagram.context.setLineDash([6 * diagram.dpr, 4 * diagram.dpr]);
    diagram.context.beginPath(); mask.forEach((point, i) => (i ? diagram.context.lineTo : diagram.context.moveTo).apply(diagram.context, toPixels(diagram, point))); if (mask.length > 2) diagram.context.closePath(); diagram.context.stroke(); diagram.context.setLineDash([]);
    if (diagram.kind === 'hidden') for (const point of mask) { const [x, y] = toPixels(diagram, point); diagram.context.beginPath(); diagram.context.arc(x, y, 6 * diagram.dpr, 0, 7); diagram.context.fillStyle = '#4fd1ff'; diagram.context.fill(); }
  }
  // the picture's border
  diagram.context.strokeStyle = '#e0b84a'; diagram.context.lineWidth = (diagram.kind === 'edges' ? 3 : 1.5) * diagram.dpr;
  diagram.context.beginPath(); patchOutline(mapOfScreen(diagram)).forEach((point, i) => (i ? diagram.context.lineTo : diagram.context.moveTo).apply(diagram.context, toPixels(diagram, point))); diagram.context.closePath(); diagram.context.stroke();
  // round handles along each edge: drag them to curve that edge
  if (diagram.kind === 'edges') for (const point of mapHandles(mapOfScreen(diagram)).slice(4)) { const [x, y] = toPixels(diagram, point); diagram.context.beginPath(); diagram.context.arc(x, y, 7 * diagram.dpr, 0, Math.PI * 2); diagram.context.fillStyle = '#e0b84a'; diagram.context.fill(); diagram.context.strokeStyle = '#000'; diagram.context.lineWidth = diagram.dpr; diagram.context.stroke(); }
  if (diagram.kind === 'edges') for (const point of pins) { const [x, y] = toPixels(diagram, point); diagram.context.fillStyle = '#e0b84a'; diagram.context.fillRect(x - 8 * diagram.dpr, y - 8 * diagram.dpr, 16 * diagram.dpr, 16 * diagram.dpr); diagram.context.strokeStyle = '#000'; diagram.context.lineWidth = diagram.dpr; diagram.context.strokeRect(x - 8 * diagram.dpr, y - 8 * diagram.dpr, 16 * diagram.dpr, 16 * diagram.dpr); }
}

function near(diagram, spot, list) { let best = -1, bd = 14 / Math.min(diagram.width, diagram.hh); list.forEach((point, i) => { const distance = Math.hypot((point[0] - spot[0]) * diagram.width, (point[1] - spot[1]) * diagram.hh) / Math.min(diagram.width, diagram.hh); if (distance < bd) { bd = distance; best = i; } }); return best; }

function onpointerdown2(diagram, event) {
  const point = inv(diagram, event);
  if (diagram.kind === 'edges') {
    const i = near(diagram, point, mapHandles(mapOfScreen(diagram))); if (i < 0) return;
    wizard.drag = { i };
  } else {
    const maskPoints = mapOfScreen(diagram).mask || (mapOfScreen(diagram).mask = []);
    const i = near(diagram, point, maskPoints);
    if (event.button === 2) { if (i >= 0) { maskPoints.splice(i, 1); wizPush(diagram.screenName, true); draw(diagram); } return; }
    if (i >= 0) wizard.drag = { i, mask: true };
    else {
      const pt = [clamp(point[0], 0, 1), clamp(point[1], 0, 1)];
      let at = maskPoints.length;
      if (maskPoints.length >= 3) {
        let bd = Infinity;
        for (let k = 0; k < maskPoints.length; k++) { const a = maskPoints[k], b = maskPoints[(k + 1) % maskPoints.length]; const distance = Math.hypot(pt[0] - a[0], pt[1] - a[1]) + Math.hypot(pt[0] - b[0], pt[1] - b[1]) - Math.hypot(a[0] - b[0], a[1] - b[1]); if (distance < bd) { bd = distance; at = k + 1; } }
      }
      maskPoints.splice(at, 0, pt);
      wizard.drag = { i: at, mask: true };
      wizPush(diagram.screenName, false);
    }
  }
  diagram.cv.setPointerCapture(event.pointerId); draw(diagram);
}

function onpointermove2(diagram, event) {
  if (!wizard || !wizard.drag) return;
  const point = inv(diagram, event);
  if (wizard.drag.mask) mapOfScreen(diagram).mask[wizard.drag.i] = [clamp(point[0], 0, 1), clamp(point[1], 0, 1)];
  else moveMapHandle(mapOfScreen(diagram), wizard.drag.i, [clamp(point[0], -0.25, 1.25), clamp(point[1], -0.25, 1.25)]);
  wizPush(diagram.screenName, false); draw(diagram);
}
export function renderMapping() {
  const sec = dom('section', {}, dom('h3', {}, 'Mapping'));
  sec.append(dom('p', { class: 'hint' }, 'Lines the picture up with the real screens, if it spills past an edge, stops short of one, or part of a screen is cut off. A guide takes you through each screen.'),
    dom('div', { class: 'row' }, dom('label', {}, 'Mapping'), dom('button', { class: 'primary', onclick: startWizard }, 'Start mapping')));
  for (const u of displayUnits()) {
    const screenName = u.key, mapping = (settings.map || {})[screenName] || {};
    const what = [mapping.pins ? 'edges adjusted' : '', mapping.mask && mapping.mask.length >= 3 ? 'hidden parts blacked out' : ''].filter(Boolean).join(', ') || 'not mapped';
    sec.append(dom('div', { class: 'row' }, dom('label', {}, u.label), dom('span', { class: 'muted' }, what),
      settings.map && settings.map[screenName] ? dom('button', { onclick: () => { delete settings.map[screenName]; fixGroups(); pushSettings(); renderSetup(); } }, 'Reset') : null));
  }
  return sec;
}
