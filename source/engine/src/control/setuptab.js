// The Settings tab.
import { dom } from '../dom.js';
import { LAYOUTS, surfacePx, autoAssign, screenInfo, PERF, rigNames, screenLabel } from '../shared.js';
import { $, settings, status } from './state.js';
import { saveConfig } from './saving.js';
import { pushSettings, pushLayers } from './pushing.js';
import { detected, screenDetails } from './canvaswindow.js';
import { check, displayName, seg } from './props.js';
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
  const layoutSel = dom('select', { onchange: (event) => { settings.layout = event.target.value; pushSettings(); renderSetup(); } },
    Object.entries(LAYOUTS).map(([k, layer]) => dom('option', { value: k, selected: settings.layout === k }, layer.label)));
  const diag = dom('canvas', { width: 480, height: 300, class: 'diag' });
  box.append(renderRigSetup());
  const sec = dom('section', {}, dom('h3', {}, 'Output'), dom('div', { class: 'row' }, dom('label', {}, 'Layout'), layoutSel));
  renderDisplayRows(diag, sec);
  renderQualityRows(sec);
  box.append(sec);
  drawDiagram(diag);
  box.append(renderMapping());
  renderShellSetup(box);
  renderOrientation(box);
  // updates last, at the bottom of Settings
  box.append(dom('section', {}, dom('h3', {}, 'Cues'),
    seg('Cues panel', [['off', 'Hidden'], ['on', 'Shown']], settings.showCues ? 'on' : 'off', (v) => { settings.showCues = v === 'on'; saveConfig(); applyCuesShown(); renderSetup(); pushLayers(); renderCues(); }),
    dom('p', { class: 'hint' }, 'Cues save the canvas as it is so you can step through a running order with Go or a presentation clicker. Show the panel if you want to use them.')));
  if (window.engineShell.onUpdate) { const ub = dom('div', { id: 'updbox' }); fillUpdates(ub); box.append(dom('section', {}, dom('h3', {}, 'Updates'), ub)); }
}

// Which display each screen is on.
function renderDisplayRows(diag, sec) {
  if (settings.layout === 'span') {
    sec.append(dom('p', { class: 'hint' }, 'One borderless canvas window covers all the displays. Tell the engine which display is which.'));
    // two surfaces on one display only works on purpose (split into areas): say so plainly
    const byKey = {};
    for (const [screenName, sc] of Object.entries(settings.screens || {})) if (sc && sc.key && rigNames(settings).includes(screenName)) (byKey[sc.key] = byKey[sc.key] || []).push(screenName);
    const shared = Object.values(byKey).filter((ns) => ns.length > 1 && !ns.every((screenName) => settings.sub && settings.sub[screenName]));
    for (const ns of shared) sec.append(dom('p', { class: 'hint err' }, `${ns.map((screenName) => screenLabel(settings, screenName)).join(' and ')} are both on the same display, so they will show on top of each other. Pick a different display for one of them, or split the display into areas.`));
    const list = detected || [];
    sec.append(dom('div', { class: 'row' }, dom('label', {}, 'Displays'),
      dom('button', { onclick: async () => { await screenDetails(); renderSetup(); } }, list.length ? 'Detect again' : 'Detect displays'),
      list.length ? dom('button', { onclick: () => { const a = autoAssign(list, settings); if (a) { settings.screens = a; pushSettings(); renderSetup(); } } }, 'Assign automatically') : null));
    if (list.length) {
      sec.append(dom('table', { class: 'crop' }, dom('tr', {}, ['Display', 'Size', 'Position', ''].map((heading) => dom('th', {}, heading))),
        list.map((layer, i) => dom('tr', {}, dom('td', {}, displayName(layer, i)), dom('td', {}, `${Math.round(layer.width * layer.devicePixelRatio)}×${Math.round(layer.height * layer.devicePixelRatio)}`),
          dom('td', {}, `${layer.left}, ${layer.top}`), dom('td', {}, layer.isPrimary ? 'main display' : '')))));
    } else sec.append(dom('p', { class: 'hint' }, 'Press Detect displays.'));
    const shareGroups = new Set();
    for (const role of rigNames(settings)) {
      const sx = settings.rig.kind === 'custom' && settings.rig.surfs.find((screen) => screen.n === role);
      const mates = sx && sx.group ? settings.rig.surfs.filter((screen) => screen.group === sx.group) : null;
      if (mates && mates.length > 1) {
        if (shareGroups.has(sx.group)) continue;
        shareGroups.add(sx.group);
        const saved = settings.screens[role];
        const opts = [dom('option', { value: '' }, saved ? `${saved.num || saved.label ? displayName(saved) : 'Saved display'} (${surfacePx(settings, role).join('×')})` : 'Not assigned')];
        list.forEach((layer, i) => opts.push(dom('option', { value: String(i) }, `${displayName(layer, i)}, ${Math.round(layer.width * layer.devicePixelRatio)}×${Math.round(layer.height * layer.devicePixelRatio)}`)));
        const names = 'Covers ' + mates.map((mate) => (mate.label.match(/\((\w+)/) || [])[1] || mate.label).join(', ');
        const outN = (sx.group.match(/^wo(\d+)$/) || [])[1];
        sec.append(dom('div', { class: 'row' }, dom('label', {}, (outN ? `Wall output ${outN}` : 'Wall') + ' display'),
          dom('select', { title: 'Shared by ' + names, onchange: (event) => { if (event.target.value !== '') { const si = screenInfo(list[+event.target.value]); for (const mate of mates) settings.screens[mate.n] = si; pushSettings(); renderSetup(); } } }, opts),
          dom('span', { class: 'dim sharenote' }, names)));
        continue;
      }
      const saved = settings.screens[role];
      const opts = [dom('option', { value: '' }, saved ? `${saved.num || saved.label ? displayName(saved) : 'Saved display'} (${surfacePx(settings, role).join('×')})` : 'Not assigned')];
      list.forEach((layer, i) => opts.push(dom('option', { value: String(i) }, `${displayName(layer, i)}, ${Math.round(layer.width * layer.devicePixelRatio)}×${Math.round(layer.height * layer.devicePixelRatio)}`)));
      sec.append(dom('div', { class: 'row' }, dom('label', {}, screenLabel(settings, role) + ' display'),
        dom('select', { onchange: (event) => { if (event.target.value !== '') { settings.screens[role] = screenInfo(list[+event.target.value]); pushSettings(); renderSetup(); } } }, opts), partSelect(role)));
    }
    sec.append(check('Open on start', !!settings.autoOpen, (v) => { settings.autoOpen = v; pushSettings(); }),
      dom('p', { class: 'hint' }, 'Opens the canvas window when Engine³ starts.'));
    sec.append(diag);
  } else sec.append(diag, cropTable());
}

// The quality choice, what it means in numbers, and the most YouTube may send.
function renderQualityRows(sec) {
  sec.append(dom('div', { class: 'row' }, dom('label', {}, 'Performance'),
    dom('select', { onchange: (event) => { settings.perf = event.target.value; pushSettings(); renderSetup(); } },
      Object.entries(PERF).map(([k, preset]) => dom('option', { value: k, selected: settings.perf === k }, preset.label)))));
  const quality = PERF[settings.perf] || PERF.balanced;
  const percent = (k) => `${Math.round(k * 100)}%`;
  sec.append(dom('p', { class: 'hint' }, (quality.canvas < 1 ? `The whole canvas is drawn at ${percent(quality.canvas)} size. ` : 'Pictures, video and text are drawn at full sharpness. ')
    + (quality.detail < 1 ? `3D models, visuals and 360 pictures are drawn at ${percent(quality.detail)}. ` : '3D models, visuals and 360 pictures are too. ')
    + `${quality.shadow ? 'Shadows on' : 'Shadows off'}, smoothing ${quality.aa ? 'on' : 'off'}. The canvas window reopens to apply changes.`
    + (status && status.render ? ` The main window is drawing ${status.render[0]}×${status.render[1]} at ${status.fps} fps.` : '')));
  sec.append(dom('div', { class: 'row' }, dom('label', {}, 'YouTube quality'),
    dom('select', { onchange: (event) => { settings.ytQuality = event.target.value; pushSettings(); } },
      [['hd1080', 'Up to 1080p'], ['hd1440', 'Up to 1440p'], ['hd2160', 'Up to 4K (recommended)'], ['highres', 'Up to 8K (needs a strong PC)']].map(([k, label]) => dom('option', { value: k, selected: (settings.ytQuality || 'hd2160') === k }, label)))),
    dom('p', { class: 'hint' }, 'The most YouTube may send. Lower it if YouTube videos stutter.'));
}

// Turning or flipping the picture on each display.
function renderOrientation(box) {
  const orient = dom('div', {});
  for (const u of displayUnits()) {
    const firstName = u.names[0], all = (change) => { for (const screenName of u.names) change(screenName); fixGroups(); pushSettings(); };
    orient.append(dom('div', { class: 'row' }, dom('label', {}, u.label),
      dom('select', { onchange: (ev) => all((screenName) => { settings.rot[screenName] = +ev.target.value; }) },
        (u.group ? [0, 180] : [0, 90, 180, 270]).map((degrees) => dom('option', { value: degrees, selected: (settings.rot[firstName] || 0) === degrees }, degrees ? `Rotate ${degrees}°` : 'Normal'))),
      dom('input', { type: 'checkbox', checked: !!settings.flip[firstName], onchange: (ev) => all((screenName) => { settings.flip[screenName] = ev.target.checked; }) }),
      dom('label', { class: 'inline' }, 'Mirror')));
  }
  box.append(dom('section', {}, dom('h3', {}, 'Screen orientation'),
    dom('p', { class: 'hint' }, 'Turn on the test pattern. If a screen is upside down or mirrored, fix it here.'),
    dom('button', { class: 'testbtn', onclick: toggleTest }, status && status.test ? 'Hide test pattern' : 'Show test pattern'), orient));
}
