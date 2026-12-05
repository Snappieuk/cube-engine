// Display setup, Advanced: the room model and the selected screen's settings.
import { clamp } from '../maths.js';
import { dom } from '../dom.js';
import { viewerOf, surfacePx, rigMaster, screenBand, halfCubeTemplate, groupSubs } from '../shared.js';
import { $, settings, channel, layers } from './state.js';
import { saveConfig } from './saving.js';
import { pushSettings } from './pushing.js';
import { check, seg, slider } from './props.js';
import { renderSetup } from './setuptab.js';
import { ROOM_COL, TEMPLATES, addScreen, deleteScreen, duplicateScreen, editScreen, ensureCustom, room, roomPush, roomScreens,
  roomSync, useTemplate } from './room.js';
import { contentApi, liveCanvas } from './roomview.js';
import { loadMod } from './importing.js';

export function renderModel() {
  const sec = dom('section', { class: 'roomsec' });
  sec.append(dom('div', { class: 'ph roomhead' }, dom('span', {}, 'Room model'), dom('span', { class: 'sp' }), dom('span', { class: 'dim' }, 'Start from'),
    TEMPLATES.map(([, title, rig]) => dom('button', { class: 'mini', onclick: () => useTemplate(rig) }, title))));
  if (!room.el) {
    room.el = dom('div', { class: 'roomview' });
    room.loading = true;
    loadMod('/engine/roomedit.js').then(({ mountRoomEditor }) => {
      room.loading = false;
      room.ed = mountRoomEditor(room.el, contentApi());
      if (room.content) room.ed.setContent(liveCanvas());
      roomSync(); room.ed.select(room.sel); room.ed.setSnap(room.snap); room.ed.setMode(room.mode);
      setTimeout(() => room.ed.frame(), 30);
      if (room.el.isConnected) renderRoomProps();
    }).catch((error) => { room.el.textContent = 'The 3D view could not start: ' + error.message; });
  } else if (room.ed) setTimeout(roomSync, 0);
  const segBtns = (opts, cur, pick) => dom('div', { class: 'seg' }, opts.map(([mode, label]) => dom('button', { class: cur() === mode ? 'on' : '', onclick: (event) => { pick(mode); event.target.parentNode.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b === event.target)); } }, label)));
  const tools = dom('div', { class: 'roomtools' },
    segBtns([['translate', 'Move'], ['rotate', 'Turn']], () => room.mode, (mode) => { room.mode = mode; room.ed && room.ed.setMode(mode); }),
    dom('button', { class: 'toggle' + (room.content ? ' on' : ''), title: 'Show the live canvas on the screens', onclick: (event) => { room.content = !room.content; event.target.classList.toggle('on', room.content); room.ed && room.ed.setContent(room.content ? liveCanvas() : null); } }, 'Content'),
    dom('button', { class: 'toggle' + (room.snap ? ' on' : ''), title: 'Snap moves to 5 cm and turns to 5°', onclick: (event) => { room.snap = !room.snap; event.target.classList.toggle('on', room.snap); room.ed && room.ed.setSnap(room.snap); } }, 'Snap'),
    dom('span', { class: 'sp' }),
    dom('div', { class: 'seg views' }, [['fit', 'Fit'], ['front', 'Front'], ['top', 'Top'], ['side', 'Side'], ['viewer', 'Viewer']].map(([k, label]) => dom('button', { onclick: () => room.ed && (k === 'fit' ? room.ed.frame() : room.ed.view(k)) }, label))));
  const keys = dom('div', { class: 'roomkeys' }, 'Click a screen to pick it. Drag empty space to look around.');
  const side = dom('div', { class: 'roomside' }, dom('div', { id: 'roomprops' }));
  const grip = dom('div', { class: 'roomgrip', title: 'Drag to resize the model' });
  grip.addEventListener('pointerdown', (event) => {
    grip.setPointerCapture(event.pointerId);
    const y0 = event.clientY, h0 = room.el.getBoundingClientRect().height;
    grip.onpointermove = (ev) => { room.h = clamp(Math.round(h0 + ev.clientY - y0), 220, 2000); applyRoomH(); };
    grip.onpointerup = () => { grip.onpointermove = null; try { localStorage.setItem('e3.roomH', String(room.h)); } catch (err) { /* ignore */ } };
  });
  applyRoomH();
  sec.append(dom('div', { class: 'roomwrap' }, dom('div', { class: 'roomleft' }, tools, room.el, keys), side), grip);
  setTimeout(renderRoomProps, 0);
  return sec;
}
// older half-cube setups had one flat wall: move them to the box with the wall wrapping round three sides
export function migrateHalfCube() {
  if (settings.rig.kind === 'custom') {
    // earlier names for the wrapped wall's sides
    settings.rig.surfs = settings.rig.surfs.map((x) => { const wallMatch = x.group && x.label.match(/^Wall (left|back|right)(?: · out (\d+))?$/); return wallMatch ? { ...x, label: `Wall (${wallMatch[1]}${wallMatch[2] ? `, output ${wallMatch[2]}` : ''})` } : x; });
    return;
  }
  if (settings.rig.kind !== 'halfcube') return;
  const wallPx = settings.screens.wall ? surfacePx(settings, 'wall') : [3840, 1080], ceilPx = settings.screens.ceiling ? surfacePx(settings, 'ceiling') : [2560, 1440];
  const template = halfCubeTemplate(wallPx, ceilPx);
  settings.rig = { ...settings.rig, kind: 'custom', surfs: template.surfs, master: template.master, basic: 'halfcube' };
  if (!settings.eye) settings.eye = template.eye;
  if (settings.screens.wall) { settings.screens.wl = settings.screens.wall; settings.screens.wr = settings.screens.wall; }
  for (const k of ['wl', 'wr']) { if (settings.rot && settings.rot.wall) settings.rot[k] = settings.rot.wall; if (settings.flip && settings.flip.wall) settings.flip[k] = settings.flip.wall; }
  settings.sub = { ...(settings.sub || {}), ...groupSubs(settings) };
  setTimeout(() => { channel.postMessage({ t: 'cfg', cfg: { ...settings, canvas: { layers } } }); saveConfig(); }, 0);
}
function turnSel(degrees) {
  const x = roomScreens().find((screen) => screen.n === room.sel); if (!x) return;
  editScreen(x.n, { yaw: ((((x.yaw + degrees) + 180) % 360) + 360) % 360 - 180 }, 'panel');
}
function turnPic(screenName, degrees) { settings.rot[screenName] = (((settings.rot[screenName] || 0) + degrees) % 360 + 360) % 360; pushSettings(); renderRoomProps(); }
addEventListener('keydown', (event) => {
  // Q / E turn the picked screen by 15° (90° with Shift) while the pointer is over a 3D view
  if (event.ctrlKey || event.metaKey || event.altKey || !room.sel || room.sel === '@eye') return;
  const target = event.target; if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')) return;
  if (!document.querySelector('.roomview:hover')) return;
  const k = event.key.toLowerCase();
  if (k === 'q' || k === 'e') { event.preventDefault(); turnSel((k === 'q' ? -1 : 1) * (event.shiftKey ? 90 : 15)); }
});
function applyRoomH() {
  if (!room.h) { try { room.h = +localStorage.getItem('e3.roomH') || 460; } catch (error) { room.h = 460; } }
  if (room.el) room.el.style.height = room.h + 'px';
  const side = document.querySelector('.roomside'); if (side) side.style.maxHeight = (room.h + 50) + 'px';
}
export function renderRoomProps() {
  // what the functions below share
  const panel = {};
  const box = $('roomprops');
  if (!box) return;
  // keep a field the user is typing in
  if (box.contains(document.activeElement) && document.activeElement.tagName === 'INPUT') return;
  box.innerHTML = '';
  const surfs = roomScreens(), master = rigMaster(settings);
  box.append(dom('div', { class: 'ph' }, dom('span', {}, 'Screens'), dom('span', { class: 'sp' }), dom('span', { class: 'dim' }, `${surfs.length}`)));
  const list = dom('div', { class: 'roomlist' });
  surfs.forEach((x, i) => list.append(dom('div', { class: 'layer' + (room.sel === x.n ? ' on' : ''), style: `--c:${ROOM_COL[i % ROOM_COL.length]}`, onclick: () => pickScreen(panel, x.n) },
    dom('span', { class: 'lname' }, x.label), x.n === master ? dom('span', { class: 'tag main', title: 'Main screen' }, 'MAIN') : null,
    dom('span', { class: 'tag' }, shapeBadge(x)))));
  list.append(dom('div', { class: 'layer' + (room.sel === '@eye' ? ' on' : ''), style: '--c:var(--sel)', onclick: () => pickScreen(panel, '@eye') },
    dom('span', { class: 'lname' }, 'Viewer'), dom('span', { class: 'tag' }, settings.eye ? 'SET' : 'AUTO')));
  box.append(list, dom('div', { class: 'roomadd' }, dom('span', {}, 'Add'),
    ...[['flat', 'Flat'], ['curved', 'Curved'], ['floor', 'Floor'], ['ceiling', 'Ceiling']].map(([k, label]) => dom('button', { title: 'Add a ' + label.toLowerCase() + ' screen in front of the viewer', onclick: () => addScreen(k) }, label))));
  if (room.sel === '@eye') {
    const viewer = viewerOf(settings), set = (k, v) => { const eye = settings.eye || { x: viewer[0], y: viewer[1], z: viewer[2] }; const pickEye = () => { if (k === 0) return [v, eye.y, eye.z]; if (k === 1) return [eye.x, v, eye.z]; return [eye.x, eye.y, v]; }; editScreen('@eye', { eye: pickEye() }, 'slider'); };
    box.append(dom('div', { class: 'ophead', style: '--c:var(--sel)' }, dom('span', { class: 'tag' }, 'VIEW'), dom('span', { class: 'ptitle' }, 'Viewer')),
      dom('div', { class: 'roomrows' },
        check('Automatic', !settings.eye, (v) => { if (v) settings.eye = null; else settings.eye = { x: viewer[0], y: viewer[1], z: viewer[2] }; roomSync(); roomPush(true); renderRoomProps(); }),
        slider('Across', -15, 15, 0.01, viewer[0], (v) => set(0, v), '', 2),
        slider('Height', 0, 6, 0.01, viewer[1], (v) => set(1, v), '', 2),
        slider('Forward/back', -15, 15, 0.01, viewer[2], (v) => set(2, v), '', 2),
        dom('p', { class: 'hint' }, 'Where the audience stands. 360° and 3D look right from here.')));
    return;
  }
  panel.i = surfs.findIndex((screen) => screen.n === room.sel); panel.x = surfs[panel.i];
  if (!panel.x) { box.append(dom('p', { class: 'hint pad' }, 'Pick a screen in the model or the list.')); return; }
  renderScreenProps(panel, box, surfs, master);
}

// The selected screen's name, size, place and shape.
function renderScreenProps(panel, box, surfs, master) {
  const name = dom('input', { type: 'text', value: panel.x.label, maxlength: 32 });
  name.addEventListener('change', () => { if (name.value.trim()) { name.blur(); setScreenValue(panel, { label: name.value.trim() }); renderSetup(); } });
  const curvedOnes = surfs.filter((screen) => screen.shape === 'curved' && screen.n !== panel.x.n);
  const area = areaAspect(panel.x.n);
  box.append(dom('div', { class: 'ophead', style: `--c:${ROOM_COL[panel.i % ROOM_COL.length]}` }, dom('span', { class: 'tag' }, panel.x.shape === 'curved' ? 'CURVED' : 'FLAT'), dom('span', { class: 'ptitle' }, panel.x.label)));
  box.append(dom('div', { class: 'roomrows' }, ...[
    dom('div', { class: 'row' }, dom('label', {}, 'Name'), name),
    seg('Shape', [['flat', 'Flat'], ['curved', 'Curved']], panel.x.shape, (v) => setP(panel, v === 'curved' ? { shape: v, pitch: 0, roll: 0 } : { shape: v })),
    slider('Width', 0.1, 30, 0.01, panel.x.w, (v) => setScreenValue(panel, { w: v }), '', 2),
    slider('Height', 0.1, 30, 0.01, panel.x.h, (v) => setScreenValue(panel, { h: v }), '', 2),
    dom('div', { class: 'row' }, dom('label', {}, ''), dom('button', { title: 'Make the width match the shape of the display picture on this screen', disabled: !area, onclick: () => setP(panel, { w: +(panel.x.h * area).toFixed(3) }) }, 'Match display shape')),
    panel.x.shape === 'curved' ? slider('Bend', 1, 350, 1, panel.x.bend, (v) => setScreenValue(panel, { bend: v }), '°') : null,
    dom('div', { class: 'row quick' }, dom('label', {}, 'Turn'),
      ...[[-90, '⟲ 90°'], [-15, '−15°'], [15, '+15°'], [90, '90° ⟳']].map(([degrees, label]) => dom('button', { title: 'Turn the screen round (Q and E over the model)', onclick: () => turnSel(degrees) }, label))),
    panel.x.shape === 'flat' ? dom('div', { class: 'row quick' }, dom('label', {}, 'Face'),
      ...[[0, 'Upright'], [90, 'Down'], [-90, 'Up']].map(([degrees, label]) => dom('button', { class: Math.round(panel.x.pitch) === degrees ? 'on' : '', title: tiltHint(degrees), onclick: () => setP(panel, { pitch: degrees, roll: 0 }) }, label))) : null,
    dom('div', { class: 'row quick' }, dom('label', {}, 'Picture'),
      dom('button', { title: 'Rotate the picture on this display', onclick: () => turnPic(panel.x.n, -90) }, '⟲'),
      dom('button', { title: 'Rotate the picture on this display', onclick: () => turnPic(panel.x.n, 90) }, '⟳'),
      dom('button', { class: settings.flip[panel.x.n] ? 'on' : '', title: 'Mirror the picture on this display', onclick: () => { settings.flip[panel.x.n] = !settings.flip[panel.x.n]; pushSettings(); renderRoomProps(); } }, 'Mirror'),
      dom('span', { class: 'dim' }, `${settings.rot[panel.x.n] || 0}°`)),
    dom('div', { class: 'sub fold' + (room.fine ? ' open' : ''), onclick: () => { room.fine = !room.fine; renderRoomProps(); } }, (room.fine ? '▾ ' : '▸ ') + 'Fine-tune'),
    ...(room.fine ? [
      slider('Across', -15, 15, 0.01, panel.x.x, (v) => setScreenValue(panel, { x: v }), '', 2),
      slider('Up', -5, 10, 0.01, panel.x.y, (v) => setScreenValue(panel, { y: v }), '', 2),
      slider('Forward/back', -15, 15, 0.01, panel.x.z, (v) => setScreenValue(panel, { z: v }), '', 2),
      slider('Turn', -180, 180, 1, panel.x.yaw, (v) => setScreenValue(panel, { yaw: v }), '°'),
      panel.x.shape === 'flat' ? slider('Tilt', -90, 90, 1, panel.x.pitch, (v) => setScreenValue(panel, { pitch: v }), '°') : null,
      panel.x.shape === 'flat' ? slider('Roll', -180, 180, 1, panel.x.roll, (v) => setScreenValue(panel, { roll: v }), '°') : null,
      panel.x.shape === 'flat' && curvedOnes.length ? dom('div', { class: 'row' }, dom('label', {}, 'Cut to'),
        dom('select', { title: 'Cuts off the parts outside a curved screen, like floor corners behind a curved wall', onchange: (event) => setP(panel, { trim: event.target.value }) }, dom('option', { value: '' }, 'Nothing'),
          curvedOnes.map((curvedOne) => dom('option', { value: curvedOne.n, selected: panel.x.trim === curvedOne.n }, `Inside ${curvedOne.label}`)))) : null] : []),
    dom('div', { class: 'acts' },
      dom('button', { disabled: panel.x.n === master, title: 'The main screen leads: flat content and slides go here first', onclick: () => { ensureCustom(); settings.rig = { ...settings.rig, master: panel.x.n }; roomPush(true); renderSetup(); } }, panel.x.n === master ? 'Main' : 'Make main'),
      dom('button', { onclick: () => duplicateScreen(panel.x.n) }, 'Duplicate'),
      dom('button', { disabled: surfs.length <= 1, onclick: () => deleteScreen(panel.x.n) }, 'Delete')),
  ].filter(Boolean)));
}

function pickScreen(panel, screenName) { room.sel = screenName; room.ed && room.ed.select(screenName); renderRoomProps(); }

function setScreenValue(panel, patch) { return editScreen(panel.x.n, patch, 'slider'); }

function setP(panel, patch) { return editScreen(panel.x.n, patch, 'panel'); }
// width / height of the picture this screen shows (its part of its display, turned if the screen is rotated)
function areaAspect(screenName) {
  if (!settings.screens[screenName]) return 0;
  const pixels = surfacePx(settings, screenName), part = (settings.sub && settings.sub[screenName]) || [0, 0, 1, 1];
  const width = pixels[0] * part[2], hh = pixels[1] * part[3];
  return ((settings.rot && settings.rot[screenName]) || 0) % 180 === 90 ? hh / width : width / hh;
}

function shapeBadge(screen) {
  if (screen.shape === 'curved') return 'CURVED';
  const band = screenBand(screen);
  if (band === 'top') return 'CEILING';
  return band === 'bottom' ? 'FLOOR' : 'FLAT';
}

function tiltHint(degrees) {
  if (degrees === 0) return 'Stand it up like a wall';
  return degrees === 90 ? 'Face down, like a ceiling' : 'Face up, like a floor';
}
