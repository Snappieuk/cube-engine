// Display setup, Basic: a layout and a few settings.
import { h } from '../dom.js';
import { surfacePx, autoAssign, rigNames, surfLabel, halfCubeTemplate } from '../shared.js';
import { cfg } from './state.js';
import { pushCfg } from './pushing.js';
import { detected } from './canvaswindow.js';
import { check, seg, slider } from './props.js';
import { drawPreview, sizePreview } from './preview.js';
import { renderSetup } from './setuptab.js';
import { fixGroups, room } from './room.js';
import { renderModel } from './roomprops.js';

const BASIC = [['halfcube', 'Half-cube: the wall wraps round three sides'], ['onewall', 'Half-cube: one back wall'], ['row', 'Screens side by side'], ['curved', 'Curved or split wall, with floor and ceiling']];
function basicOf() { return cfg.rig.basic || (cfg.rig.kind === 'row' || cfg.rig.kind === 'curved' ? cfg.rig.kind : cfg.rig.kind === 'custom' ? '' : 'halfcube'); }
// the pixel size of the half-cube's wall display(s) and ceiling, from whatever is assigned
function wallPxOf(N) {
  const x = cfg.rig.kind === 'custom' && cfg.rig.surfs.find((q) => (q.group === 'wall' || q.group === 'wo1' || q.n === 'wall') && cfg.screens[q.n]);
  return x ? surfacePx(cfg, x.n) : N > 1 ? [1920, 1080] : [3840, 1080];
}
export function setBasic(kind, outs) {
  const N = outs || cfg.rig.wallOuts || 1;
  const half = kind === 'halfcube' || kind === 'onewall';
  const make = () => halfCubeTemplate(wallPxOf(kind === 'onewall' ? 1 : N), cfg.screens.ceiling ? surfacePx(cfg, 'ceiling') : [2560, 1440], kind === 'onewall', N);
  if (half) {
    const t = make();
    cfg.rig = { ...cfg.rig, kind: 'custom', surfs: t.surfs, master: t.master, basic: kind, wallOuts: N }; cfg.eye = t.eye;
  } else { cfg.rig = { ...cfg.rig, kind, basic: kind }; cfg.eye = null; }
  cfg.sub = {};
  const keep = new Set(rigNames(cfg));
  for (const k of Object.keys(cfg.screens)) if (!keep.has(k)) delete cfg.screens[k];
  // parts that share a display: if one of them has it, they all do
  for (const x of (cfg.rig.kind === 'custom' ? cfg.rig.surfs : [])) {
    if (!x.group || cfg.screens[x.n]) continue;
    const mate = cfg.rig.surfs.find((q) => q.group === x.group && cfg.screens[q.n]);
    if (mate) cfg.screens[x.n] = cfg.screens[mate.n];
  }
  if (detected && !rigNames(cfg).every((n) => cfg.screens[n])) { const a = autoAssign(detected, cfg); if (a) cfg.screens = a; }
  if (half) { const t = make(); cfg.rig = { ...cfg.rig, surfs: t.surfs }; cfg.eye = t.eye; }   // reshape from the real displays
  fixGroups();
  room.sel = null;
  pushCfg(); sizePreview(); drawPreview(); renderSetup();
}
let setupAdv = (() => { try { return localStorage.getItem('cube.setupAdv') === '1'; } catch (e) { return false; } })();
export function renderRigSetup() {
  const wrap = h('div', {});
  const tabs = h('div', { class: 'seg setmode' }, [['basic', 'Basic'], ['adv', 'Advanced']].map(([k, t]) => h('button', { class: (k === 'adv') === setupAdv ? 'on' : '', onclick: () => { setupAdv = k === 'adv'; try { localStorage.setItem('cube.setupAdv', setupAdv ? '1' : '0'); } catch (e) { /* ignore */ } renderSetup(); } }, t)));
  wrap.append(h('section', { class: 'sethead' }, h('h3', {}, 'Display setup', tabs)));
  wrap.append(setupAdv ? renderModel() : renderBasic());
  return wrap;
}
function renderBasic() {
  const r = cfg.rig, b = basicOf();
  const setRig = (patch, rerender = true) => { cfg.rig = { ...cfg.rig, ...patch }; pushCfg(); sizePreview(); drawPreview(); if (rerender) renderSetup(); };
  const sec = h('section', {});
  sec.append(h('div', { class: 'row' }, h('label', {}, 'Layout'),
    h('select', { onchange: (e) => setBasic(e.target.value) },
      !b ? h('option', { value: '', selected: true }, 'Custom (made in Advanced)') : null,
      BASIC.map(([k, t]) => h('option', { value: k, selected: b === k }, t)))));
  if (!b) sec.append(h('p', { class: 'hint' }, 'These screens were shaped in Advanced. Picking a layout here replaces them.'));
  else if (b === 'halfcube') {
    const N = r.wallOuts || 1;
    sec.append(h('div', { class: 'row' }, h('label', {}, 'Wall outputs'),
      h('div', { class: 'seg' }, [1, 2, 3, 4].map((n) => h('button', { class: n === N ? 'on' : '', onclick: () => setBasic('halfcube', n) }, String(n))))),
    h('p', { class: 'hint' }, `A room with an open front. The wall runs round the left, back and right as one strip${N > 1 ? `, split evenly across ${N} displays` : ' on one display'}. The ceiling and floor each have their own display. The room\'s proportions are worked out from the display resolutions.`));
  }
  else if (b === 'onewall') sec.append(h('p', { class: 'hint' }, 'A single back wall on the wall output, with the ceiling and floor coming forward from its top and bottom edges.'));
  else if (b === 'row') {
    sec.append(h('div', { class: 'row' }, h('label', {}, 'Screens'),
      h('div', { class: 'seg' }, [1, 2, 3, 4, 5, 6].map((n) => h('button', { class: n === r.count ? 'on' : '', onclick: () => { cfg.screens = {}; setRig({ count: n }); } }, String(n))))),
    slider('Turned in', 0, 60, 1, r.angle, (v) => setRig({ angle: v }, false), '°'),
    seg('Line up', [['centre', 'Centres'], ['bottom', 'Bottoms'], ['top', 'Tops']], r.align, (v) => setRig({ align: v })),
    slider('Viewing distance', 30, 300, 5, Math.round(r.dist * 100), (v) => setRig({ dist: v / 100 }, false), '%'));
    for (const n of rigNames(cfg)) sec.append(slider(`${surfLabel(cfg, n)} size`, 50, 200, 1, Math.round(((r.scale || {})[n] || 1) * 100), (v) => setRig({ scale: { ...(cfg.rig.scale || {}), [n]: v / 100 } }, false), '%'));
    sec.append(h('p', { class: 'hint' }, 'Screens are taken to be the same height, each as wide as its shape. Change a size only if one screen really is bigger.'));
  } else if (b === 'curved') {
    sec.append(h('div', { class: 'row' }, h('label', {}, 'Wall parts'),
      h('div', { class: 'seg' }, [1, 2, 3, 4].map((n) => h('button', { class: n === r.walls ? 'on' : '', onclick: () => setRig({ walls: n }) }, String(n))))),
    slider('Curve', 0, 300, 5, r.arc, (v) => setRig({ arc: v }, false), '°'),
    check('Floor', r.floor !== false, (v) => setRig({ floor: v })),
    check('Ceiling', r.ceiling !== false, (v) => setRig({ ceiling: v })),
    slider('Viewing distance', 30, 300, 5, Math.round(r.dist * 100), (v) => setRig({ dist: v / 100 }, false), '%'));
    for (const n of rigNames(cfg)) sec.append(slider(`${surfLabel(cfg, n)} size`, 50, 200, 1, Math.round(((r.scale || {})[n] || 1) * 100), (v) => setRig({ scale: { ...(cfg.rig.scale || {}), [n]: v / 100 } }, false), '%'));
  }
  sec.append(h('p', { class: 'hint' }, 'Advanced shows the screens as a 3D model you can reshape freely.'));
  return sec;
}
