// The room model: the screens and how they are grouped onto displays.
import { mergeConfig, viewerOf, surfacePx, autoAssign, rigOf, rigNames, rigMaster, screenLabel, rigToScreens, screenAxes,
  halfCubeTemplate, groupSubs, patchPoint, bowsAreFlat, BOW_POSITIONS } from '../shared.js';
import { settings, channel, layers } from './state.js';
import { pushSettings } from './pushing.js';
import { detected } from './canvaswindow.js';
import { displayName } from './props.js';
import { drawPreview, sizePreview } from './preview.js';
import { ask } from './dialog.js';
import { renderSetup } from './setuptab.js';
import { view3d } from './roomview.js';
import { setBasic } from './basicsetup.js';
import { renderRoomProps } from './roomprops.js';
import { DEF_PINS } from './mappingwizard.js';

// Every screen is a surface in 3D: flat or curved, placed, turned and sized freely. Templates only give a starting point.
export const TEMPLATES = [
  ['halfcube', 'Room, three walls', 'halfcube'],
  ['onewall', 'Room, one wall', 'onewall'],
  ['row3', 'Three monitors', { kind: 'row', count: 3, angle: 20 }],
  ['row1', 'One screen', { kind: 'row', count: 1 }],
  ['curved', 'Curved wall', { kind: 'curved', walls: 2, arc: 120, floor: true, ceiling: true }],
];
export const room = { el: null, ed: null, sel: null, mode: 'translate', snap: true, loading: false, fine: false, content: false };
let roomPushT = 0, roomPushTimer = null;
export function roomScreens() { return rigToScreens(settings); }
// the first change to a template rig turns it into a custom one, keeping the screen names (and their displays and mapping)
export function ensureCustom() {
  if (settings.rig.basic) settings.rig = { ...settings.rig, basic: '' };
  if (settings.rig.kind === 'custom') return;
  const surfs = rigToScreens(settings);
  if (!settings.eye) { const rig = rigOf(settings).eye; settings.eye = { x: +rig[0].toFixed(3), y: +rig[1].toFixed(3), z: +rig[2].toFixed(3) }; }
  settings.rig = { ...settings.rig, kind: 'custom', surfs, master: rigMaster(settings) };
}
// Displays as the user sees them: screens that share a display (the half-cube's wrapped wall) are one entry,
// mapped and turned as one picture. key: the map key ('g' + group for a shared display, else the screen's name).
export function displayUnits() {
  const out = [];
  for (const screenName of rigNames(settings)) {
    const x = settings.rig.kind === 'custom' && settings.rig.surfs.find((screen) => screen.n === screenName);
    const mates = x && x.group ? settings.rig.surfs.filter((screen) => screen.group === x.group) : [];
    if (mates.length > 1) {
      if (out.some((u) => u.key === 'g' + x.group)) continue;
      const k = (x.group.match(/^wo(\d+)$/) || [])[1];
      const sides = mates.map((mate) => (mate.label.match(/\((\w+)/) || [])[1] || mate.label).join(', ');
      out.push({ key: 'g' + x.group, names: mates.map((mate) => mate.n), label: k ? `Wall output ${k}` : 'Wall', sides, group: x.group });
    } else out.push({ key: screenName, names: [screenName], label: screenLabel(settings, screenName) });
  }
  return out;
}
// the four corners and the outline set for a whole shared display, passed on to each screen on it
function deriveGroupMaps() {
  for (const u of displayUnits()) {
    if (!u.group) continue;
    const um = settings.map[u.key];
    for (const screenName of u.names) {
      const sb = settings.sub[screenName]; if (!sb) continue;
      if (!um) { delete settings.map[screenName]; continue; }
      // This screen's part of the shared display's patch: its own four corners, and how far each of its edges bows
      // (where the middle of the edge really is, against the straight line between its corners).
      const QUERY = um.pins || DEF_PINS();      // lower-left, lower-right, upper-right, upper-left, in display units, y down
      const bowed = !bowsAreFlat(um.bows);
      const at = (x, y) => patchPoint(QUERY, bowed ? um.bows : null, x, 1 - y);   // x across the display, y down
      const loc = (point) => [(point[0] - sb[0]) / sb[2], (point[1] - sb[1]) / sb[3]];
      const [x0, y0, x1, y1] = [sb[0], sb[1], sb[0] + sb[2], sb[1] + sb[3]];
      const corners = [at(x0, y1), at(x1, y1), at(x1, y0), at(x0, y0)];
      const mapping = {};
      if (um.pins || bowed) mapping.pins = corners.map(loc);
      if (bowed) {
        // the points along each of this screen's edges (bottom, right, top, left): where each really is on the
        // shared patch, against the straight line between this screen's own corners
        const along = [(position) => [x0 + (x1 - x0) * position, y1], (position) => [x1, y1 + (y0 - y1) * position], (position) => [x0 + (x1 - x0) * position, y0], (position) => [x0, y1 + (y0 - y1) * position]];
        const ends = [[0, 1], [1, 2], [3, 2], [0, 3]];   // the corners each edge runs between, in the direction t runs
        mapping.bows = along.map((edge, edgeIndex) => BOW_POSITIONS.map((position) => {
          const on = at(...edge(position)), a = corners[ends[edgeIndex][0]], b = corners[ends[edgeIndex][1]];
          return [(on[0] - (a[0] + (b[0] - a[0]) * position)) / sb[2], (on[1] - (a[1] + (b[1] - a[1]) * position)) / sb[3]];
        }));
      }
      if (um.mask && um.mask.length) mapping.mask = um.mask.map(loc);
      if (mapping.pins || mapping.mask) settings.map[screenName] = mapping; else delete settings.map[screenName];
    }
  }
}
export function fixGroups() {
  if (settings.rig.kind !== 'custom') return;
  const count = {};
  for (const x of settings.rig.surfs) if (x.group) count[x.group] = (count[x.group] || 0) + 1;
  settings.sub = settings.sub || {};
  for (const x of settings.rig.surfs) if (x.group && count[x.group] === 1) delete settings.sub[x.n];
  const gs = groupSubs(settings);
  // a shared display turned 180° or mirrored: its screens swap sides on it
  for (const [screenName, sb] of Object.entries(gs)) {
    const x = settings.rig.surfs.find((screen) => screen.n === screenName);
    const first = settings.rig.surfs.find((screen) => screen.group === x.group);
    if (((settings.rot[first.n] || 0) === 180) !== !!settings.flip[first.n]) sb[0] = +(1 - sb[0] - sb[2]).toFixed(6);
  }
  Object.assign(settings.sub, gs);
  settings.map = settings.map || {};
  deriveGroupMaps();
}
export function roomPush(full) {
  fixGroups();
  // live while dragging: the canvas follows, saved a moment after
  const now = performance.now();
  clearTimeout(roomPushTimer);
  if (full || now - roomPushT > 80) { roomPushT = now; channel.postMessage({ t: 'cfg', cfg: { ...settings, canvas: { layers } } }); }
  roomPushTimer = setTimeout(() => { pushSettings(); sizePreview(); drawPreview(); }, full ? 0 : 400);
}
function roomInfo() {
  const info = {};
  for (const screenName of rigNames(settings)) {
    const sc = settings.screens[screenName];
    info[screenName] = sc ? `${displayName(sc)}, ${surfacePx(settings, screenName).join('×')}` : 'No display yet';
  }
  return info;
}
export function roomSync() {
  const st = { surfs: roomScreens(), geo: rigOf(settings).geo, eye: viewerOf(settings), eyeAuto: !settings.eye, info: roomInfo() };
  for (const ed of [room.ed, view3d.ed]) if (ed) ed.sync(st);
}
// from: 'gizmo' (dragged in the model: the panel follows), 'slider' (the panel is being used: leave it), 'panel' (redraw it)
export function editScreen(screenName, patch, from) {
  const live = from !== 'panel';
  ensureCustom();
  if (screenName === '@eye') { const eye = patch.eye; settings.eye = { x: +eye[0].toFixed(3), y: +eye[1].toFixed(3), z: +eye[2].toFixed(3) }; }
  else settings.rig = { ...settings.rig, surfs: settings.rig.surfs.map((x) => (x.n === screenName ? { ...x, ...patch } : x)) };
  roomSync();
  roomPush(!live);
  if (from === 'gizmo') renderRoomPropsSoon(); else if (from === 'panel') renderRoomProps();
}
let propsT = 0;
function renderRoomPropsSoon() { if (!propsT) propsT = requestAnimationFrame(() => { propsT = 0; renderRoomProps(); }); }
function newName() { const used = new Set(rigNames(settings)); let i = 1; while (used.has('s' + i)) i++; return 's' + i; }
export function addScreen(kind) {
  ensureCustom();
  const viewer = viewerOf(settings), newScreen = newName();
  let x;
  if (kind === 'curved') x = { n: newScreen, label: 'Curved ' + newScreen.slice(1), shape: 'curved', x: viewer[0], y: viewer[1], z: viewer[2] - 3, yaw: 0, pitch: 0, roll: 0, w: 6, h: 2.25, bend: 90, trim: '' };
  else if (kind === 'floor') x = { n: newScreen, label: 'Floor ' + newScreen.slice(1), shape: 'flat', x: viewer[0], y: 0, z: viewer[2] - 1.5, yaw: 0, pitch: -90, roll: 0, w: 4, h: 2.25, bend: 90, trim: '' };
  else if (kind === 'ceiling') x = { n: newScreen, label: 'Ceiling ' + newScreen.slice(1), shape: 'flat', x: viewer[0], y: viewer[1] + 1, z: viewer[2] - 1.5, yaw: 0, pitch: 90, roll: 0, w: 4, h: 2.25, bend: 90, trim: '' };
  else x = { n: newScreen, label: 'Screen ' + newScreen.slice(1), shape: 'flat', x: viewer[0], y: viewer[1], z: viewer[2] - 3, yaw: 0, pitch: 0, roll: 0, w: 4, h: 2.25, bend: 90, trim: '' };
  settings.rig = { ...settings.rig, surfs: [...settings.rig.surfs, x] };
  room.sel = newScreen; roomSync(); room.ed && room.ed.select(newScreen); roomPush(true); renderSetup();
}
export function deleteScreen(screenName) {
  ensureCustom();
  if (settings.rig.surfs.length <= 1) return;
  settings.rig = { ...settings.rig, surfs: settings.rig.surfs.filter((x) => x.n !== screenName).map((x) => (x.trim === screenName ? { ...x, trim: '' } : x)) };
  delete settings.screens[screenName]; if (settings.map) delete settings.map[screenName];
  room.sel = null; roomSync(); room.ed && room.ed.select(null); roomPush(true); renderSetup();
}
export function duplicateScreen(screenName) {
  ensureCustom();
  const x = settings.rig.surfs.find((screen) => screen.n === screenName); if (!x) return;
  const copyName = newName();
  const { u } = screenAxes(x);
  settings.rig = { ...settings.rig, surfs: [...settings.rig.surfs, { ...x, n: copyName, label: x.label + ' copy', x: x.x + u[0] * x.w, y: x.y + u[1] * x.w, z: x.z + u[2] * x.w, canvas: undefined, group: undefined }] };
  room.sel = copyName; roomSync(); room.ed && room.ed.select(copyName); roomPush(true); renderSetup();
}
export async function useTemplate(rig) {
  if (typeof rig === 'string' || rig.kind === 'row' || rig.kind === 'curved') {
    if (settings.rig.kind === 'custom' && !settings.rig.basic && !(await ask('Replace your screens with this template?', { ok: 'Replace' }))) return;
    if (typeof rig === 'string') { setBasic(rig); }
    else { settings.rig = { ...settings.rig, ...rig, basic: rig.kind }; settings.eye = null; setBasic(rig.kind); }
    setTimeout(() => room.ed && room.ed.frame(), 50);
    return;
  }
  if (settings.rig.kind === 'custom' && !(await ask('Replace your screens with this template? Display choices and mapping for screens with new names are cleared.', { ok: 'Replace' }))) return;
  if (rig === 'halfcube' || rig === 'onewall') {
    // shaped from the wall and ceiling displays if they are known, else from the H9's usual 3840x1080 and 2560x1440
    const wallPx = settings.screens.wall ? surfacePx(settings, 'wall') : [3840, 1080];
    const ceilPx = settings.screens.ceiling ? surfacePx(settings, 'ceiling') : [2560, 1440];
    const template = halfCubeTemplate(wallPx, ceilPx, rig === 'onewall');
    settings.rig = { ...settings.rig, kind: 'custom', surfs: template.surfs, master: template.master }; settings.eye = template.eye;
  } else {
    const config = mergeConfig({ ...settings, rig: { ...rig }, eye: null });
    settings.rig = config.rig; settings.eye = null;
  }
  settings.sub = {};
  const keep = new Set(rigNames(settings));
  for (const k of Object.keys(settings.screens)) if (!keep.has(k)) delete settings.screens[k];
  if (detected) { const a = autoAssign(detected, settings); if (a) settings.screens = a; }
  if ((rig === 'halfcube' || rig === 'onewall') && settings.screens.wall && settings.screens.ceiling) {
    // reshape from the real displays
    const template = halfCubeTemplate(surfacePx(settings, 'wall'), surfacePx(settings, 'ceiling'), rig === 'onewall');
    settings.rig = { ...settings.rig, surfs: template.surfs }; settings.eye = template.eye;
  }
  const gs = groupSubs(settings); if (Object.keys(gs).length) settings.sub = { ...settings.sub, ...gs };
  room.sel = null;
  pushSettings(); sizePreview(); drawPreview(); renderSetup();
  setTimeout(() => room.ed && room.ed.frame(), 50);
}
export const ROOM_COL = ['#4a7fc1', '#45a85f', '#b9a53c', '#8a62c4', '#c0618f', '#a07ad6', '#4aa8b8', '#c47a3d'];
