// The settings: their starting values, and checking saved settings when they are read back.
import { resampleBows } from './mapping.js';
import { surfacePx } from './canvaslayout.js';
export const SURFS = ['ceiling', 'wall', 'floor'];

export const LAYOUTS = {
  span: { label: 'One window across the displays' },
  tiled: { label: 'One output, tiled (a video processor crops it)' },
};
// fractions of one 16:9 output for the tiled layout
export const TILED = { ceiling: [0, 0, 0.5, 0.5], floor: [0.5, 0, 0.5, 0.5], wall: [0, 0.5, 1, 0.5] };
// pixel sizes used until the real displays are detected
export const DEFAULT_PX = { ceiling: [2560, 1440], wall: [3840, 1080], floor: [2560, 1440] };

// A rig is the set of screens the engine draws on. The shape of each screen comes from its resolution,
// so nothing needs measuring. The canvas is all the screens unfolded flat into one picture.
const RIGS = {
  halfcube: { label: 'Room: ceiling, wall and floor' },
  row: { label: 'Screens side by side: monitors or a video wall' },
  curved: { label: 'Room with a curved or split wall: walls, floor and ceiling' },
  custom: { label: 'Custom: screens placed in 3D' },
};
const SURF_NAME = /^[a-z][a-z0-9]{0,15}$/;
// one screen of a custom rig: centre x, y, z, turned by yaw (round), pitch (tilt), roll (degrees), w x h in scene units.
// A curved screen bends round a vertical axis through 'bend' degrees (yaw only). 'trim' names a curved screen whose circle
// this screen is cut to, like a floor under a curved wall.
const SURF_DEFAULT = { n: 's1', label: 'Screen', shape: 'flat', x: 0, y: 1.6, z: 0, yaw: 0, pitch: 0, roll: 0, w: 4, h: 2.25, bend: 90, trim: '' };
function cleanSurf(x) {
  const screen = { ...SURF_DEFAULT };
  if (!x || !SURF_NAME.test(x.n)) return null;
  screen.n = x.n; screen.label = String(x.label || x.n).slice(0, 32);
  screen.shape = x.shape === 'curved' ? 'curved' : 'flat';
  for (const k of ['x', 'y', 'z']) screen[k] = isFinite(+x[k]) ? Math.max(-100, Math.min(100, +x[k])) : 0;
  for (const k of ['yaw', 'pitch', 'roll']) screen[k] = isFinite(+x[k]) ? ((((+x[k] + 180) % 360) + 360) % 360) - 180 : 0;
  for (const k of ['w', 'h']) screen[k] = isFinite(+x[k]) && +x[k] > 0.01 ? Math.min(200, +x[k]) : SURF_DEFAULT[k];
  screen.bend = isFinite(+x.bend) ? Math.max(1, Math.min(350, +x.bend)) : 90;
  screen.trim = SURF_NAME.test(x.trim) ? x.trim : '';
  if (SURF_NAME.test(x.group)) screen.group = x.group;     // screens with the same group share one display, side by side
  if (x.canvas && Array.isArray(x.canvas) && x.canvas.length === 4 && x.canvas.every((v) => isFinite(+v))) screen.canvas = x.canvas.map(Number);
  return screen;
}
export const DEFAULTS = {
  rig: { kind: 'halfcube', count: 3, angle: 0, align: 'centre', dist: 1, scale: {}, walls: 2, arc: 120, floor: true, ceiling: true },
  sub: {},     // part of a display a screen uses: [x, y, w, h] fractions, for one output split between screens
  map: {},     // mapping: corner pins, how far each edge bows, and the visible outline of each screen, in its display area (0..1, y down)
  room: { W: 8.0, H: 2.25, D: 4.5 },
  eye: null,
  layout: 'span',
  screens: {},
  perf: 'balanced',
  autoOpen: false,
  rot: {},
  flip: {},
  volume: 0.8,
  items: {},
  canvas: { layers: [] },
};

// render resolution (fraction of the display), anti-aliasing and shadow quality
export const PERF = {
  // canvas: the size the whole canvas is drawn at, against the displays' own pixels. Pictures, video and text are
  //   cheap to draw, so only Fastest shrinks it.
  // detail: the size the costly things are drawn at before they go on the canvas: 3D models, visuals, 360 pictures.
  best: { label: 'Best quality', canvas: 1, detail: 1, aa: true, shadow: 2048, soft: true },
  balanced: { label: 'Balanced', canvas: 1, detail: 0.75, aa: true, shadow: 1024, soft: false },
  fastest: { label: 'Fastest', canvas: 0.5, detail: 0.5, aa: false, shadow: 0, soft: false },
};

// The plain settings: on or off, a choice from a list, or a number. Each entry takes the saved value, which may be
// missing or wrong, and gives back a value that is safe to use. A list's first choice is the one used when nothing
// good was saved.
const onOff = (saved) => !!saved;
const oneOf = (...choices) => (saved) => (choices.includes(saved) ? saved : choices[0]);
const PLAIN_SETTINGS = {
  roomManual: onOff,   // the room's size was typed in, so it no longer follows the displays
  autoOpen: onOff,
  canvasMouse: oneOf('interact', 'arrange'),
  showCues: onOff,
  showStats: onOff,
  cueLoop: onOff,
  cueSteps: (saved) => Math.max(1, Math.min(99, saved | 0 || 1)),
  cueStep: (saved) => Math.max(1, saved | 0 || 1),
  cueTrans: oneOf('fade', 'cut'),
  cueDur: (saved) => (isFinite(+saved) && +saved > 0 ? +saved : 0.8),
  cueAuto: (saved) => Math.max(0, +saved || 0),
  updateAuto: (saved) => saved !== false,   // check for updates by itself
  lookMode: oneOf('capture', 'drag'),   // 360 content: capture the mouse (FPS) or drag to look
  ytQuality: oneOf('hd2160', 'hd1080', 'hd1440', 'highres'),   // the most YouTube may send
};

export function mergeConfig(saved) {
  saved = saved || {};
  const out = JSON.parse(JSON.stringify(DEFAULTS));
  readPlainSettings(saved, out);
  readRig(saved, out);
  readMapping(saved, out);
  readScreenChoices(saved, out);
  if (isFinite(+saved.volume)) out.volume = Math.min(1, Math.max(0, +saved.volume));
  if (saved.items && typeof saved.items === 'object') out.items = saved.items;
  sizeRoomFromWall(out);
  if (saved.canvas && Array.isArray(saved.canvas.layers)) out.canvas = { layers: saved.canvas.layers, cues: Array.isArray(saved.canvas.cues) ? saved.canvas.cues : [] };
  return out;
}

// The room's size, the viewer's place, and every plain setting.
function readPlainSettings(saved, out) {
  if (saved.room) for (const k of ['W', 'H', 'D']) if (isFinite(+saved.room[k]) && +saved.room[k] > 0) out.room[k] = +saved.room[k];
  for (const [name, read] of Object.entries(PLAIN_SETTINGS)) out[name] = read(saved[name]);
  if (saved.eye && ['x', 'y', 'z'].every((k) => isFinite(+saved.eye[k]))) out.eye = { x: +saved.eye.x, y: +saved.eye.y, z: +saved.eye.z };
  if (LAYOUTS[saved.layout]) out.layout = saved.layout;
  if (PERF[saved.perf]) out.perf = saved.perf;
  else if (saved.quality === 'full') out.perf = 'best';
  if (saved.lan !== undefined) out.lan = !!saved.lan;
}

// The screens and where they stand.
function readRig(saved, out) {
  if (saved.rig && RIGS[saved.rig.kind]) {
    const rig = saved.rig;
    const surfs = [];
    if (Array.isArray(rig.surfs)) for (const x of rig.surfs.slice(0, 16)) { const surf = cleanSurf(x); if (surf && !surfs.some((screen) => screen.n === surf.n)) surfs.push(surf); }
    out.rig = {
      surfs, master: SURF_NAME.test(rig.master) ? rig.master : '',
      basic: ['halfcube', 'onewall', 'row', 'curved'].includes(rig.basic) ? rig.basic : '',   // the Basic layout this came from ('' = changed in Advanced)
      wallOuts: Math.min(6, Math.max(1, Math.round(+rig.wallOuts || 1))),   // displays the half-cube's wrapped wall uses
      kind: rig.kind,
      count: Math.min(6, Math.max(1, Math.round(+rig.count || 3))),
      angle: Math.min(60, Math.max(0, +rig.angle || 0)),
      align: ['centre', 'bottom', 'top'].includes(rig.align) ? rig.align : 'centre',
      dist: Math.min(3, Math.max(0.3, +rig.dist || 1)),
      scale: rig.scale && typeof rig.scale === 'object' ? rig.scale : {},
      walls: Math.min(4, Math.max(1, Math.round(+rig.walls || 2))),
      arc: Math.min(300, Math.max(0, +rig.arc || 0)),
      floor: rig.floor !== false, ceiling: rig.ceiling !== false,
    };
    if (rig.kind === 'custom' && !surfs.length) out.rig.kind = 'halfcube';
  }
}

// Each screen's part of its display, and its mapping.
function readMapping(saved, out) {
  const pt = (point) => Array.isArray(point) && point.length === 2 && point.every((x) => isFinite(+x)) ? [+point[0], +point[1]] : null;
  for (const [k, v] of Object.entries(saved.sub || {})) if (/^[a-z][a-z0-9]{0,15}$/.test(k) && Array.isArray(v) && v.length === 4 && v.every((x) => isFinite(+x))) out.sub[k] = v.map(Number);
  for (const [k, v] of Object.entries(saved.map || {})) {
    if (!/^[a-z][a-z0-9]{0,15}$/.test(k) || !v) continue;
    const mapping = {};
    if (Array.isArray(v.pins) && v.pins.length === 4 && v.pins.every(pt)) mapping.pins = v.pins.map(pt);
    if (Array.isArray(v.bows) && v.bows.length === 4) {
      // 1.7.0 saved one bow per edge and 1.7.2 saved three: both are redrawn as the same curve with today's points
      const edge = (points) => {
        if (pt(points)) return resampleBows([0.75, 1, 0.75].map((scale) => [points[0] * scale, points[1] * scale]));
        if (Array.isArray(points) && points.length >= 1 && points.length <= 9 && points.every(pt)) return resampleBows(points.map(pt));
        return null;
      };
      if (v.bows.every(edge)) mapping.bows = v.bows.map(edge);
    }
    if (Array.isArray(v.mask) && v.mask.length >= 1 && v.mask.every(pt)) mapping.mask = v.mask.map(pt).slice(0, 64);   // used once it has 3 points
    if (mapping.pins || mapping.bows || mapping.mask) out.map[k] = mapping;
  }
}

// Each screen's turn, flip and display.
function readScreenChoices(saved, out) {
  const NAME = /^[a-z][a-z0-9]{0,15}$/;
  for (const [k, v] of Object.entries(saved.rot || {})) if (NAME.test(k) && [0, 90, 180, 270].includes(+v)) out.rot[k] = +v;
  for (const [k, v] of Object.entries(saved.flip || {})) if (NAME.test(k)) out.flip[k] = !!v;
  for (const [k, sc] of Object.entries(saved.screens || {})) if (NAME.test(k) && sc && isFinite(+sc.width) && isFinite(+sc.height)) out.screens[k] = sc;
}

// Unless the room's size was typed in, it follows the wall's display.
// unless the room was set by hand, its shape follows the displays: the wall's shape, and the ceiling's for the depth
function sizeRoomFromWall(out) {
  if (!out.roomManual && out.screens.wall) {
    const pickCp = () => { if (out.screens.ceiling) return surfacePx(out, 'ceiling'); if (out.screens.floor) return surfacePx(out, 'floor'); return [16, 9]; };
    const wp = surfacePx(out, 'wall'), cp = pickCp();
    out.room = { W: 8, H: +(8 * wp[1] / wp[0]).toFixed(4), D: +(8 * cp[1] / cp[0]).toFixed(4) };
  }
}
