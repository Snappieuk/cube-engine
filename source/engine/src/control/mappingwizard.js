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
  const screenName = u.key;
  const box = cv.parentElement.getBoundingClientRect();
  const px = surfacePx(settings, u.names[0]), sub = (!u.group && settings.sub && settings.sub[screenName]) || [0, 0, 1, 1];
  const aspect = (px[0] * sub[2]) / (px[1] * sub[3]);
  const pad = 40, dpr = devicePixelRatio;
  const maxW = Math.min(box.width - 4 - pad * 2, 700), maxH = 340;
  let width = maxW, hh = width / aspect; if (hh > maxH) { hh = maxH; width = hh * aspect; }
  cv.style.width = (width + pad * 2) + 'px'; cv.style.height = (hh + pad * 2) + 'px';
  cv.width = Math.round((width + pad * 2) * dpr); cv.height = Math.round((hh + pad * 2) * dpr);
  const context = cv.getContext('2d');
  const toPixels = (point) => [(pad + point[0] * width) * dpr, (pad + point[1] * hh) * dpr];
  const inv = (event) => { const bounds = cv.getBoundingClientRect(); return [(event.clientX - bounds.left - pad) / width, (event.clientY - bounds.top - pad) / hh]; };
  const screenMap = () => (settings.map[screenName] = settings.map[screenName] || {});
  const draw = () => {
    context.setTransform(1, 0, 0, 1, 0, 0); context.clearRect(0, 0, cv.width, cv.height);
    // the screen itself
    context.fillStyle = '#0c0c0c'; context.fillRect(...toPixels([0, 0]), width * dpr, hh * dpr);
    context.strokeStyle = '#3a3a3a'; context.lineWidth = dpr;
    for (let i = 1; i < 8; i++) { context.beginPath(); context.moveTo(...toPixels([i / 8, 0])); context.lineTo(...toPixels([i / 8, 1])); context.stroke(); context.beginPath(); context.moveTo(...toPixels([0, i / 8])); context.lineTo(...toPixels([1, i / 8])); context.stroke(); }
    context.strokeStyle = '#7d7d7d'; context.lineWidth = 2 * dpr; context.strokeRect(...toPixels([0, 0]), width * dpr, hh * dpr);
    context.fillStyle = '#7d7d7d'; context.font = `600 ${11 * dpr}px Segoe UI, sans-serif`; context.textAlign = 'left'; context.textBaseline = 'bottom';
    context.fillText(u.label, ...toPixels([0, -0.02]));
    if (u.group) { context.strokeStyle = '#555'; context.setLineDash([4 * dpr, 4 * dpr]); for (const nm of u.names.slice(1)) { const sb = settings.sub[nm]; if (sb) { context.beginPath(); context.moveTo(...toPixels([sb[0], 0])); context.lineTo(...toPixels([sb[0], 1])); context.stroke(); } } context.setLineDash([]); }
    const pins = screenMap().pins || DEF_PINS();
    // visible shape
    const mask = screenMap().mask || [];
    if (mask.length) {
      if (mask.length >= 3) { context.beginPath(); context.rect(...toPixels([0, 0]), width * dpr, hh * dpr); mask.forEach((point, i) => (i ? context.lineTo : context.moveTo).apply(context, toPixels(point))); context.closePath(); context.fillStyle = 'rgba(0,0,0,0.7)'; context.fill('evenodd'); }
      context.strokeStyle = '#4fd1ff'; context.lineWidth = 2 * dpr; context.setLineDash([6 * dpr, 4 * dpr]);
      context.beginPath(); mask.forEach((point, i) => (i ? context.lineTo : context.moveTo).apply(context, toPixels(point))); if (mask.length > 2) context.closePath(); context.stroke(); context.setLineDash([]);
      if (kind === 'hidden') for (const point of mask) { const [x, y] = toPixels(point); context.beginPath(); context.arc(x, y, 6 * dpr, 0, 7); context.fillStyle = '#4fd1ff'; context.fill(); }
    }
    // the picture's border
    context.strokeStyle = '#e0b84a'; context.lineWidth = (kind === 'edges' ? 3 : 1.5) * dpr;
    context.beginPath(); patchOutline(screenMap()).forEach((point, i) => (i ? context.lineTo : context.moveTo).apply(context, toPixels(point))); context.closePath(); context.stroke();
    // round handles along each edge: drag them to curve that edge
    if (kind === 'edges') for (const point of mapHandles(screenMap()).slice(4)) { const [x, y] = toPixels(point); context.beginPath(); context.arc(x, y, 7 * dpr, 0, Math.PI * 2); context.fillStyle = '#e0b84a'; context.fill(); context.strokeStyle = '#000'; context.lineWidth = dpr; context.stroke(); }
    if (kind === 'edges') for (const point of pins) { const [x, y] = toPixels(point); context.fillStyle = '#e0b84a'; context.fillRect(x - 8 * dpr, y - 8 * dpr, 16 * dpr, 16 * dpr); context.strokeStyle = '#000'; context.lineWidth = dpr; context.strokeRect(x - 8 * dpr, y - 8 * dpr, 16 * dpr, 16 * dpr); }
  };
  const near = (spot, list) => { let best = -1, bd = 14 / Math.min(width, hh); list.forEach((point, i) => { const distance = Math.hypot((point[0] - spot[0]) * width, (point[1] - spot[1]) * hh) / Math.min(width, hh); if (distance < bd) { bd = distance; best = i; } }); return best; };
  cv.oncontextmenu = (event) => event.preventDefault();
  cv.onpointerdown = (event) => {
    const point = inv(event);
    if (kind === 'edges') {
      const i = near(point, mapHandles(screenMap())); if (i < 0) return;
      wizard.drag = { i };
    } else {
      const maskPoints = screenMap().mask || (screenMap().mask = []);
      const i = near(point, maskPoints);
      if (event.button === 2) { if (i >= 0) { maskPoints.splice(i, 1); wizPush(screenName, true); draw(); } return; }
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
        wizPush(screenName, false);
      }
    }
    cv.setPointerCapture(event.pointerId); draw();
  };
  cv.onpointermove = (event) => {
    if (!wizard || !wizard.drag) return;
    const point = inv(event);
    if (wizard.drag.mask) screenMap().mask[wizard.drag.i] = [clamp(point[0], 0, 1), clamp(point[1], 0, 1)];
    else moveMapHandle(screenMap(), wizard.drag.i, [clamp(point[0], -0.25, 1.25), clamp(point[1], -0.25, 1.25)]);
    wizPush(screenName, false); draw();
  };
  cv.onpointerup = () => { if (wizard && wizard.drag) { wizard.drag = null; wizPush(screenName, true); draw(); } };
  draw();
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
