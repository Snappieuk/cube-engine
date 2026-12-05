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
  const o = { ...SURF_DEFAULT };
  if (!x || !SURF_NAME.test(x.n)) return null;
  o.n = x.n; o.label = String(x.label || x.n).slice(0, 32);
  o.shape = x.shape === 'curved' ? 'curved' : 'flat';
  for (const k of ['x', 'y', 'z']) o[k] = isFinite(+x[k]) ? Math.max(-100, Math.min(100, +x[k])) : 0;
  for (const k of ['yaw', 'pitch', 'roll']) o[k] = isFinite(+x[k]) ? ((((+x[k] + 180) % 360) + 360) % 360) - 180 : 0;
  for (const k of ['w', 'h']) o[k] = isFinite(+x[k]) && +x[k] > 0.01 ? Math.min(200, +x[k]) : SURF_DEFAULT[k];
  o.bend = isFinite(+x.bend) ? Math.max(1, Math.min(350, +x.bend)) : 90;
  o.trim = SURF_NAME.test(x.trim) ? x.trim : '';
  if (SURF_NAME.test(x.group)) o.group = x.group;     // screens with the same group share one display, side by side
  if (x.canvas && Array.isArray(x.canvas) && x.canvas.length === 4 && x.canvas.every((v) => isFinite(+v))) o.canvas = x.canvas.map(Number);
  return o;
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

export function mergeConfig(c) {
  c = c || {};
  const out = JSON.parse(JSON.stringify(DEFAULTS));
  if (c.room) for (const k of ['W', 'H', 'D']) if (isFinite(+c.room[k]) && +c.room[k] > 0) out.room[k] = +c.room[k];
  for (const [name, read] of Object.entries(PLAIN_SETTINGS)) out[name] = read(c[name]);
  if (c.eye && ['x', 'y', 'z'].every((k) => isFinite(+c.eye[k]))) out.eye = { x: +c.eye.x, y: +c.eye.y, z: +c.eye.z };
  if (LAYOUTS[c.layout]) out.layout = c.layout;
  if (PERF[c.perf]) out.perf = c.perf;
  else if (c.quality === 'full') out.perf = 'best';
  if (c.lan !== undefined) out.lan = !!c.lan;
  if (c.rig && RIGS[c.rig.kind]) {
    const r = c.rig;
    const surfs = [];
    if (Array.isArray(r.surfs)) for (const x of r.surfs.slice(0, 16)) { const o = cleanSurf(x); if (o && !surfs.some((screen) => screen.n === o.n)) surfs.push(o); }
    out.rig = {
      surfs, master: SURF_NAME.test(r.master) ? r.master : '',
      basic: ['halfcube', 'onewall', 'row', 'curved'].includes(r.basic) ? r.basic : '',   // the Basic layout this came from ('' = changed in Advanced)
      wallOuts: Math.min(6, Math.max(1, Math.round(+r.wallOuts || 1))),   // displays the half-cube's wrapped wall uses
      kind: r.kind,
      count: Math.min(6, Math.max(1, Math.round(+r.count || 3))),
      angle: Math.min(60, Math.max(0, +r.angle || 0)),
      align: ['centre', 'bottom', 'top'].includes(r.align) ? r.align : 'centre',
      dist: Math.min(3, Math.max(0.3, +r.dist || 1)),
      scale: r.scale && typeof r.scale === 'object' ? r.scale : {},
      walls: Math.min(4, Math.max(1, Math.round(+r.walls || 2))),
      arc: Math.min(300, Math.max(0, +r.arc || 0)),
      floor: r.floor !== false, ceiling: r.ceiling !== false,
    };
    if (r.kind === 'custom' && !surfs.length) out.rig.kind = 'halfcube';
  }
  const pt = (p) => Array.isArray(p) && p.length === 2 && p.every((x) => isFinite(+x)) ? [+p[0], +p[1]] : null;
  for (const [k, v] of Object.entries(c.sub || {})) if (/^[a-z][a-z0-9]{0,15}$/.test(k) && Array.isArray(v) && v.length === 4 && v.every((x) => isFinite(+x))) out.sub[k] = v.map(Number);
  for (const [k, v] of Object.entries(c.map || {})) {
    if (!/^[a-z][a-z0-9]{0,15}$/.test(k) || !v) continue;
    const mapping = {};
    if (Array.isArray(v.pins) && v.pins.length === 4 && v.pins.every(pt)) mapping.pins = v.pins.map(pt);
    if (Array.isArray(v.bows) && v.bows.length === 4) {
      // 1.7.0 saved one bow per edge and 1.7.2 saved three: both are redrawn as the same curve with today's points
      const edge = (e) => (pt(e) ? resampleBows([0.75, 1, 0.75].map((scale) => [e[0] * scale, e[1] * scale]))
        : Array.isArray(e) && e.length >= 1 && e.length <= 9 && e.every(pt) ? resampleBows(e.map(pt)) : null);
      if (v.bows.every(edge)) mapping.bows = v.bows.map(edge);
    }
    if (Array.isArray(v.mask) && v.mask.length >= 1 && v.mask.every(pt)) mapping.mask = v.mask.map(pt).slice(0, 64);   // used once it has 3 points
    if (mapping.pins || mapping.bows || mapping.mask) out.map[k] = mapping;
  }
  const NAME = /^[a-z][a-z0-9]{0,15}$/;
  for (const [k, v] of Object.entries(c.rot || {})) if (NAME.test(k) && [0, 90, 180, 270].includes(+v)) out.rot[k] = +v;
  for (const [k, v] of Object.entries(c.flip || {})) if (NAME.test(k)) out.flip[k] = !!v;
  for (const [k, sc] of Object.entries(c.screens || {})) if (NAME.test(k) && sc && isFinite(+sc.width) && isFinite(+sc.height)) out.screens[k] = sc;
  if (isFinite(+c.volume)) out.volume = Math.min(1, Math.max(0, +c.volume));
  if (c.items && typeof c.items === 'object') out.items = c.items;
  // unless the room was set by hand, its shape follows the displays: the wall's shape, and the ceiling's for the depth
  if (!out.roomManual && out.screens.wall) {
    const wp = surfacePx(out, 'wall'), cp = out.screens.ceiling ? surfacePx(out, 'ceiling') : out.screens.floor ? surfacePx(out, 'floor') : [16, 9];
    out.room = { W: 8, H: +(8 * wp[1] / wp[0]).toFixed(4), D: +(8 * cp[1] / cp[0]).toFixed(4) };
  }
  if (c.canvas && Array.isArray(c.canvas.layers)) out.canvas = { layers: c.canvas.layers, cues: Array.isArray(c.canvas.cues) ? c.canvas.cues : [] };
  return out;
}
