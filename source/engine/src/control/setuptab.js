// The Settings tab.
import { h } from '../dom.js';
import { LAYOUTS, surfacePx, autoAssign, screenInfo, PERF, rigNames, surfLabel } from '../shared.js';
import { $, cfg, status } from './state.js';
import { saveConfig } from './saving.js';
import { pushCfg, pushLayers } from './pushing.js';
import { detected, screenDetails } from './canvaswindow.js';
import { check, dispName, seg } from './props.js';
import { renderCues } from './cues.js';
import { displayUnits, fixGroups } from './room.js';
import { renderRigSetup } from './basicsetup.js';
import { partSelect } from './mappingui.js';
import { renderMapping } from './mappingwizard.js';
import { applyCuesShown, fillUpdates } from './updates.js';
import { cropTable, drawDiagram, renderShellSetup, toggleTest } from './outputsetup.js';

export function renderSetup() {
  const box = $('setup');
  box.innerHTML = '';
  const layoutSel = h('select', { onchange: (e) => { cfg.layout = e.target.value; pushCfg(); renderSetup(); } },
    Object.entries(LAYOUTS).map(([k, l]) => h('option', { value: k, selected: cfg.layout === k }, l.label)));
  const diag = h('canvas', { width: 480, height: 300, class: 'diag' });
  box.append(renderRigSetup());
  const sec = h('section', {}, h('h3', {}, 'Output'), h('div', { class: 'row' }, h('label', {}, 'Layout'), layoutSel));
  if (cfg.layout === 'span') {
    sec.append(h('p', { class: 'hint' }, 'One borderless canvas window covers all the displays, like Igloo Core Engine. Tell the engine which display is which.'));
    // two surfaces on one display only works on purpose (split into areas): say so plainly
    const byKey = {};
    for (const [n, sc] of Object.entries(cfg.screens || {})) if (sc && sc.key && rigNames(cfg).includes(n)) (byKey[sc.key] = byKey[sc.key] || []).push(n);
    const shared = Object.values(byKey).filter((ns) => ns.length > 1 && !ns.every((n) => cfg.sub && cfg.sub[n]));
    for (const ns of shared) sec.append(h('p', { class: 'hint err' }, `${ns.map((n) => surfLabel(cfg, n)).join(' and ')} are both on the same display, so they will show on top of each other. Pick a different display for one of them, or split the display into areas.`));
    const list = detected || [];
    sec.append(h('div', { class: 'row' }, h('label', {}, 'Displays'),
      h('button', { onclick: async () => { await screenDetails(); renderSetup(); } }, list.length ? 'Detect again' : 'Detect displays'),
      list.length ? h('button', { onclick: () => { const a = autoAssign(list, cfg); if (a) { cfg.screens = a; pushCfg(); renderSetup(); } } }, 'Assign automatically') : null));
    if (list.length) {
      sec.append(h('table', { class: 'crop' }, h('tr', {}, ['Display', 'Size', 'Position', ''].map((t) => h('th', {}, t))),
        list.map((d, i) => h('tr', {}, h('td', {}, dispName(d, i)), h('td', {}, `${Math.round(d.width * d.devicePixelRatio)}×${Math.round(d.height * d.devicePixelRatio)}`),
          h('td', {}, `${d.left}, ${d.top}`), h('td', {}, d.isPrimary ? 'main display' : '')))));
    } else sec.append(h('p', { class: 'hint' }, 'Press Detect displays.'));
    const shareGroups = new Set();
    for (const role of rigNames(cfg)) {
      const sx = cfg.rig.kind === 'custom' && cfg.rig.surfs.find((q) => q.n === role);
      const mates = sx && sx.group ? cfg.rig.surfs.filter((q) => q.group === sx.group) : null;
      if (mates && mates.length > 1) {
        if (shareGroups.has(sx.group)) continue;
        shareGroups.add(sx.group);
        const saved = cfg.screens[role];
        const opts = [h('option', { value: '' }, saved ? `${saved.num || saved.label ? dispName(saved) : 'Saved display'} (${surfacePx(cfg, role).join('×')})` : 'Not assigned')];
        list.forEach((d, i) => opts.push(h('option', { value: String(i) }, `${dispName(d, i)}, ${Math.round(d.width * d.devicePixelRatio)}×${Math.round(d.height * d.devicePixelRatio)}`)));
        const names = 'Covers ' + mates.map((q) => (q.label.match(/\((\w+)/) || [])[1] || q.label).join(', ');
        const outN = (sx.group.match(/^wo(\d+)$/) || [])[1];
        sec.append(h('div', { class: 'row' }, h('label', {}, (outN ? `Wall output ${outN}` : 'Wall') + ' display'),
          h('select', { title: 'Shared by ' + names, onchange: (e) => { if (e.target.value !== '') { const si = screenInfo(list[+e.target.value]); for (const q of mates) cfg.screens[q.n] = si; pushCfg(); renderSetup(); } } }, opts),
          h('span', { class: 'dim sharenote' }, names)));
        continue;
      }
      const saved = cfg.screens[role];
      const opts = [h('option', { value: '' }, saved ? `${saved.num || saved.label ? dispName(saved) : 'Saved display'} (${surfacePx(cfg, role).join('×')})` : 'Not assigned')];
      list.forEach((d, i) => opts.push(h('option', { value: String(i) }, `${dispName(d, i)}, ${Math.round(d.width * d.devicePixelRatio)}×${Math.round(d.height * d.devicePixelRatio)}`)));
      sec.append(h('div', { class: 'row' }, h('label', {}, surfLabel(cfg, role) + ' display'),
        h('select', { onchange: (e) => { if (e.target.value !== '') { cfg.screens[role] = screenInfo(list[+e.target.value]); pushCfg(); renderSetup(); } } }, opts), partSelect(role)));
    }
    sec.append(check('Open on start', !!cfg.autoOpen, (v) => { cfg.autoOpen = v; pushCfg(); }),
      h('p', { class: 'hint' }, 'Opens the canvas window when Engine³ starts.'));
    sec.append(diag);
  } else sec.append(diag, cropTable());
  sec.append(h('div', { class: 'row' }, h('label', {}, 'Performance'),
    h('select', { onchange: (e) => { cfg.perf = e.target.value; pushCfg(); renderSetup(); } },
      Object.entries(PERF).map(([k, p]) => h('option', { value: k, selected: cfg.perf === k }, p.label)))));
  const P = PERF[cfg.perf] || PERF.balanced;
  const percent = (k) => `${Math.round(k * 100)}%`;
  sec.append(h('p', { class: 'hint' }, (P.canvas < 1 ? `The whole canvas is drawn at ${percent(P.canvas)} size. ` : 'Pictures, video and text are drawn at full sharpness. ')
    + (P.detail < 1 ? `3D models, visuals and 360 pictures are drawn at ${percent(P.detail)}. ` : '3D models, visuals and 360 pictures are too. ')
    + `${P.shadow ? 'Shadows on' : 'Shadows off'}, smoothing ${P.aa ? 'on' : 'off'}. The canvas window reopens to apply changes.`
    + (status && status.render ? ` The main window is drawing ${status.render[0]}×${status.render[1]} at ${status.fps} fps.` : '')));
  sec.append(h('div', { class: 'row' }, h('label', {}, 'YouTube quality'),
    h('select', { onchange: (e) => { cfg.ytQuality = e.target.value; pushCfg(); } },
      [['hd1080', 'Up to 1080p'], ['hd1440', 'Up to 1440p'], ['hd2160', 'Up to 4K (recommended)'], ['highres', 'Up to 8K (needs a strong PC)']].map(([k, t]) => h('option', { value: k, selected: (cfg.ytQuality || 'hd2160') === k }, t)))),
    h('p', { class: 'hint' }, 'The most YouTube may send. Lower it if YouTube videos stutter.'));
  box.append(sec);
  drawDiagram(diag);
  box.append(renderMapping());
  renderShellSetup(box);
  const orient = h('div', {});
  for (const u of displayUnits()) {
    const s = u.names[0], all = (f) => { for (const n of u.names) f(n); fixGroups(); pushCfg(); };
    orient.append(h('div', { class: 'row' }, h('label', {}, u.label),
      h('select', { onchange: (ev) => all((n) => { cfg.rot[n] = +ev.target.value; }) },
        (u.group ? [0, 180] : [0, 90, 180, 270]).map((d) => h('option', { value: d, selected: (cfg.rot[s] || 0) === d }, d ? `Rotate ${d}°` : 'Normal'))),
      h('input', { type: 'checkbox', checked: !!cfg.flip[s], onchange: (ev) => all((n) => { cfg.flip[n] = ev.target.checked; }) }),
      h('label', { class: 'inline' }, 'Mirror')));
  }
  box.append(h('section', {}, h('h3', {}, 'Screen orientation'),
    h('p', { class: 'hint' }, 'Turn on the test pattern. If a screen is upside down or mirrored, fix it here.'),
    h('button', { class: 'testbtn', onclick: toggleTest }, status && status.test ? 'Hide test pattern' : 'Show test pattern'), orient));
  // updates last, at the bottom of Settings
  box.append(h('section', {}, h('h3', {}, 'Cues'),
    seg('Cues panel', [['off', 'Hidden'], ['on', 'Shown']], cfg.showCues ? 'on' : 'off', (v) => { cfg.showCues = v === 'on'; saveConfig(); applyCuesShown(); renderSetup(); pushLayers(); renderCues(); }),
    h('p', { class: 'hint' }, 'Cues save the canvas as it is so you can step through a running order with Go or a presentation clicker. Show the panel if you want to use them.')));
  if (window.cubeShell.onUpdate) { const ub = h('div', { id: 'updbox' }); fillUpdates(ub); box.append(h('section', {}, h('h3', {}, 'Updates'), ub)); }
}
