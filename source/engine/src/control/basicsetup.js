// Display setup, Basic: a layout and a few settings.
import { dom } from '../dom.js';
import { surfacePx, autoAssign, rigNames, screenLabel, halfCubeTemplate } from '../shared.js';
import { settings } from './state.js';
import { pushSettings } from './pushing.js';
import { detected } from './canvaswindow.js';
import { check, seg, slider } from './props.js';
import { drawPreview, sizePreview } from './preview.js';
import { renderSetup } from './setuptab.js';
import { fixGroups, room } from './room.js';
import { renderModel } from './roomprops.js';

const BASIC = [['halfcube', 'Room: the wall wraps round three sides'], ['onewall', 'Room: one back wall'], ['row', 'Screens side by side'], ['curved', 'Curved or split wall, with floor and ceiling']];
function basicOf() { const pickValue = () => { if (settings.rig.kind === 'row' || settings.rig.kind === 'curved') return settings.rig.kind; if (settings.rig.kind === 'custom') return ''; return 'halfcube'; }; return settings.rig.basic || (pickValue()); }
// the pixel size of the half-cube's wall display(s) and ceiling, from whatever is assigned
function wallPxOf(wallOutputs) {
  const x = settings.rig.kind === 'custom' && settings.rig.surfs.find((screen) => (screen.group === 'wall' || screen.group === 'wo1' || screen.n === 'wall') && settings.screens[screen.n]);
  if (x) return surfacePx(settings, x.n);
  if (wallOutputs > 1) return [1920, 1080];
  return [3840, 1080];
}
export function setBasic(kind, outs) {
  const wallOutputs = outs || settings.rig.wallOuts || 1;
  const half = kind === 'halfcube' || kind === 'onewall';
  const make = () => halfCubeTemplate(wallPxOf(kind === 'onewall' ? 1 : wallOutputs), settings.screens.ceiling ? surfacePx(settings, 'ceiling') : [2560, 1440], kind === 'onewall', wallOutputs);
  if (half) {
    const template = make();
    settings.rig = { ...settings.rig, kind: 'custom', surfs: template.surfs, master: template.master, basic: kind, wallOuts: wallOutputs }; settings.eye = template.eye;
  } else { settings.rig = { ...settings.rig, kind, basic: kind }; settings.eye = null; }
  settings.sub = {};
  const keep = new Set(rigNames(settings));
  for (const k of Object.keys(settings.screens)) if (!keep.has(k)) delete settings.screens[k];
  // parts that share a display: if one of them has it, they all do
  for (const x of (settings.rig.kind === 'custom' ? settings.rig.surfs : [])) {
    if (!x.group || settings.screens[x.n]) continue;
    const mate = settings.rig.surfs.find((screen) => screen.group === x.group && settings.screens[screen.n]);
    if (mate) settings.screens[x.n] = settings.screens[mate.n];
  }
  if (detected && !rigNames(settings).every((screenName) => settings.screens[screenName])) { const a = autoAssign(detected, settings); if (a) settings.screens = a; }
  if (half) { const template = make(); settings.rig = { ...settings.rig, surfs: template.surfs }; settings.eye = template.eye; }   // reshape from the real displays
  fixGroups();
  room.sel = null;
  pushSettings(); sizePreview(); drawPreview(); renderSetup();
}
let setupAdv = (() => { try { return localStorage.getItem('e3.setupAdv') === '1'; } catch (error) { return false; } })();
export function renderRigSetup() {
  const wrap = dom('div', {});
  const tabs = dom('div', { class: 'seg setmode' }, [['basic', 'Basic'], ['adv', 'Advanced']].map(([k, label]) => dom('button', { class: (k === 'adv') === setupAdv ? 'on' : '', onclick: () => { setupAdv = k === 'adv'; try { localStorage.setItem('e3.setupAdv', setupAdv ? '1' : '0'); } catch (error) { /* ignore */ } renderSetup(); } }, label)));
  wrap.append(dom('section', { class: 'sethead' }, dom('h3', {}, 'Display setup', tabs)));
  wrap.append(setupAdv ? renderModel() : renderBasic());
  return wrap;
}
function renderBasic() {
  const parts = settings.rig, b = basicOf();
  const setRig = (patch, rerender = true) => { settings.rig = { ...settings.rig, ...patch }; pushSettings(); sizePreview(); drawPreview(); if (rerender) renderSetup(); };
  const sec = dom('section', {});
  sec.append(dom('div', { class: 'row' }, dom('label', {}, 'Layout'),
    dom('select', { onchange: (event) => setBasic(event.target.value) },
      !b ? dom('option', { value: '', selected: true }, 'Custom (made in Advanced)') : null,
      BASIC.map(([k, label]) => dom('option', { value: k, selected: b === k }, label)))));
  if (!b) sec.append(dom('p', { class: 'hint' }, 'These screens were shaped in Advanced. Picking a layout here replaces them.'));
  else if (b === 'halfcube') {
    const wallOutputs = parts.wallOuts || 1;
    sec.append(dom('div', { class: 'row' }, dom('label', {}, 'Wall outputs'),
      dom('div', { class: 'seg' }, [1, 2, 3, 4].map((count) => dom('button', { class: count === wallOutputs ? 'on' : '', onclick: () => setBasic('halfcube', count) }, String(count))))),
    dom('p', { class: 'hint' }, `A room with an open front. The wall runs round the left, back and right as one strip${wallOutputs > 1 ? `, split evenly across ${wallOutputs} displays` : ' on one display'}. The ceiling and floor each have their own display. The room\'s proportions are worked out from the display resolutions.`));
  }
  else if (b === 'onewall') sec.append(dom('p', { class: 'hint' }, 'A single back wall on the wall output, with the ceiling and floor coming forward from its top and bottom edges.'));
  else if (b === 'row') {
    sec.append(dom('div', { class: 'row' }, dom('label', {}, 'Screens'),
      dom('div', { class: 'seg' }, [1, 2, 3, 4, 5, 6].map((count) => dom('button', { class: count === parts.count ? 'on' : '', onclick: () => { settings.screens = {}; setRig({ count: count }); } }, String(count))))),
    slider('Turned in', 0, 60, 1, parts.angle, (v) => setRig({ angle: v }, false), '°'),
    seg('Line up', [['centre', 'Centres'], ['bottom', 'Bottoms'], ['top', 'Tops']], parts.align, (v) => setRig({ align: v })),
    slider('Viewing distance', 30, 300, 5, Math.round(parts.dist * 100), (v) => setRig({ dist: v / 100 }, false), '%'));
    for (const screenName of rigNames(settings)) sec.append(slider(`${screenLabel(settings, screenName)} size`, 50, 200, 1, Math.round(((parts.scale || {})[screenName] || 1) * 100), (v) => setRig({ scale: { ...(settings.rig.scale || {}), [screenName]: v / 100 } }, false), '%'));
    sec.append(dom('p', { class: 'hint' }, 'Screens are taken to be the same height, each as wide as its shape. Change a size only if one screen really is bigger.'));
  } else if (b === 'curved') {
    sec.append(dom('div', { class: 'row' }, dom('label', {}, 'Wall parts'),
      dom('div', { class: 'seg' }, [1, 2, 3, 4].map((count) => dom('button', { class: count === parts.walls ? 'on' : '', onclick: () => setRig({ walls: count }) }, String(count))))),
    slider('Curve', 0, 300, 5, parts.arc, (v) => setRig({ arc: v }, false), '°'),
    check('Floor', parts.floor !== false, (v) => setRig({ floor: v })),
    check('Ceiling', parts.ceiling !== false, (v) => setRig({ ceiling: v })),
    slider('Viewing distance', 30, 300, 5, Math.round(parts.dist * 100), (v) => setRig({ dist: v / 100 }, false), '%'));
    for (const screenName of rigNames(settings)) sec.append(slider(`${screenLabel(settings, screenName)} size`, 50, 200, 1, Math.round(((parts.scale || {})[screenName] || 1) * 100), (v) => setRig({ scale: { ...(settings.rig.scale || {}), [screenName]: v / 100 } }, false), '%'));
  }
  sec.append(dom('p', { class: 'hint' }, 'Advanced shows the screens as a 3D model you can reshape freely.'));
  return sec;
}
