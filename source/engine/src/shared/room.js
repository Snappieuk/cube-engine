// The room: its screens, their shapes and where they stand.
import { D2R } from '../maths.js';
import { DEFAULTS, SURFS } from './settings.js';
import { surfacePx } from './canvaslayout.js';

export function viewerOf(settings) {
  if (settings.eye) return [settings.eye.x, settings.eye.y, settings.eye.z];
  return rigOf(settings).eye.slice();
}
// the screens of the rig, in a fixed order
export function rigNames(settings) {
  const rig = settings.rig || DEFAULTS.rig;
  if (rig.kind === 'custom') return rig.surfs.map((x) => x.n);
  if (rig.kind === 'row') return Array.from({ length: rig.count }, (_, i) => 's' + (i + 1));
  if (rig.kind === 'curved') {
    const wallCount = rig.walls || 2;
    return [...(rig.ceiling !== false ? ['ceiling'] : []), ...Array.from({ length: wallCount }, (_, i) => 'w' + (i + 1)), ...(rig.floor !== false ? ['floor'] : [])];
  }
  return SURFS;
}
// the screen that leads: the wall, or the middle screen of a row
export function rigMaster(settings) {
  const rig = settings.rig || DEFAULTS.rig;
  if (rig.kind === 'custom') return rigOf(settings).master;
  if (rig.kind === 'row') return 's' + (Math.floor((rig.count - 1) / 2) + 1);
  if (rig.kind === 'curved') return 'w' + (Math.floor(((rig.walls || 2) - 1) / 2) + 1);
  return 'wall';
}
export function screenLabel(settings, screenName) {
  const rig = settings.rig || DEFAULTS.rig;
  if (rig.kind === 'custom') { const x = rig.surfs.find((screen) => screen.n === screenName); return x ? x.label : screenName; }
  if (rig.kind === 'curved' && /^w\d$/.test(screenName)) {
    const i = +screenName.slice(1) - 1, k = rig.walls || 2;
    if (k === 1) return 'Wall';
    if (k === 2) return ['Wall L', 'Wall R'][i];
    if (k === 3) return ['Wall L', 'Wall C', 'Wall R'][i];
    return 'Wall ' + (i + 1);
  }
  if (rig.kind !== 'row') return screenName.charAt(0).toUpperCase() + screenName.slice(1);
  const i = +screenName.slice(1) - 1;
  if (rig.count === 2) return ['Left', 'Right'][i];
  if (rig.count === 3) return ['Left', 'Centre', 'Right'][i];
  return 'Screen ' + (i + 1);
}
const _rigCache = { key: '', rig: null };
// geometry of every screen: O lower-left corner, U along its width, V up its height (all in scene units),
// and where it sits on the canvas: [u, v, w, h] with v measured from the top
export function rigOf(settings) {
  const key = JSON.stringify([settings.rig, settings.room, settings.screens, settings.sub, settings.rot]);
  if (_rigCache.key === key) return _rigCache.rig;
  const rig = settings.rig || DEFAULTS.rig;
  let out;
  if (rig.kind === 'custom') out = customRig(settings, rig);
  else if (rig.kind === 'curved') out = curvedRig(settings, rig);
  else if (rig.kind === 'row') out = rowRig(settings, rig);
  else out = threeSurfaceRig(settings);
  for (const screenName of out.names) if (!out.geo[screenName].shape) out.geo[screenName].shape = 'plane';
  _rigCache.key = key; _rigCache.rig = out;
  return out;
}
// A room with a ceiling, one wall and a floor, each with its own display.
function threeSurfaceRig(settings) {
  const geo = {};
  const { W: roomWidth, H: roomHeight, D: roomDepth } = settings.room;
  const canvasHeight = 2 * roomDepth + roomHeight;
  geo.ceiling = { O: [-roomWidth / 2, roomHeight, 0], U: [roomWidth, 0, 0], V: [0, 0, roomDepth], canvas: [0, 0, 1, roomDepth / canvasHeight] };
  geo.wall = { O: [-roomWidth / 2, 0, 0], U: [roomWidth, 0, 0], V: [0, roomHeight, 0], canvas: [0, roomDepth / canvasHeight, 1, roomHeight / canvasHeight] };
  geo.floor = { O: [-roomWidth / 2, 0, roomDepth], U: [roomWidth, 0, 0], V: [0, 0, -roomDepth], canvas: [0, (roomDepth + roomHeight) / canvasHeight, 1, roomDepth / canvasHeight] };
  return { kind: 'halfcube', names: SURFS, master: 'wall', geo, W: roomWidth, T: canvasHeight, eye: [0, Math.min(1.6, roomHeight * 0.85), 0.6 * roomDepth], top: roomHeight };
}
// Screens side by side: monitors or a video wall.
function rowRig(settings, rig) {
  const geo = {};
  const names = rigNames(settings);
  // screens in a row are usually the same height (a 27" 16:9 and a 49" 32:9 are both about 34 cm tall), whatever their
  // resolution. So each is one unit tall and as wide as its shape, times its size setting.
  // The whole row is then scaled to 8 units across, like the half-cube's wall.
  const px = names.map((screenName) => {
    const pixels = surfacePx(settings, screenName), k = +(rig.scale && rig.scale[screenName]) || 1;
    const rot = ((settings.rot && settings.rot[screenName]) || 0) % 180 === 90;
    const aspect = rot ? pixels[1] / pixels[0] : pixels[0] / pixels[1];
    return [aspect * k, k];
  });
  const scale = 8 / px.reduce((a, pixelSize) => a + pixelSize[0], 0);
  const size = px.map((pixelSize) => [pixelSize[0] * scale, pixelSize[1] * scale]);
  const mainIndex = names.indexOf(rigMaster(settings));
  const eyeY = 1.6, maxH = Math.max(...size.map((z) => z[1]));
  const yOf = (height) => {
    if (rig.align === 'bottom') return eyeY - maxH / 2;
    if (rig.align === 'top') return eyeY + maxH / 2 - height;
    return eyeY - height / 2;
  };
  const a = rig.angle * Math.PI / 180;
  const [mw, mh] = size[mainIndex];
  geo[names[mainIndex]] = { O: [-mw / 2, yOf(mh), 0], U: [mw, 0, 0], V: [0, mh, 0] };
  // screens to the right hinge on the right edge and turn in towards the viewer, the same to the left
  let ex = mw / 2, ez = 0;
  for (let i = mainIndex + 1; i < names.length; i++) {
    const ang = a * (i - mainIndex), [width, height] = size[i];
    const acrossVector = [Math.cos(ang) * width, 0, Math.sin(ang) * width];
    geo[names[i]] = { O: [ex, yOf(height), ez], U: acrossVector, V: [0, height, 0] };
    ex += acrossVector[0]; ez += acrossVector[2];
  }
  ex = -mw / 2; ez = 0;
  for (let i = mainIndex - 1; i >= 0; i--) {
    const ang = a * (mainIndex - i), [width, height] = size[i];
    const dx = Math.cos(ang) * width, dz = Math.sin(ang) * width;
    geo[names[i]] = { O: [ex - dx, yOf(height), ez + dz], U: [dx, 0, -dz], V: [0, height, 0] };
    ex -= dx; ez += dz;
  }
  // the canvas: the screens unfolded side by side, keeping their heights
  const totalWidth = 8;
  const topY = Math.max(...names.map((screenName) => geo[screenName].O[1] + geo[screenName].V[1]));
  const botY = Math.min(...names.map((screenName) => geo[screenName].O[1]));
  const totalHeight = topY - botY;
  let u = 0;
  names.forEach((screenName, i) => {
    const geometry = geo[screenName], [width, height] = size[i];
    geometry.canvas = [u / totalWidth, (topY - (geometry.O[1] + height)) / totalHeight, width / totalWidth, height / totalHeight];
    u += width;
  });
  const fz = Math.max(0, ...names.map((screenName) => Math.max(geo[screenName].O[2], geo[screenName].O[2] + geo[screenName].U[2])));
  return { kind: 'row', names, master: names[mainIndex], geo, W: totalWidth, T: totalHeight, eye: [0, eyeY, fz + 2.7 * rig.dist], top: topY };
}
// the pixel shape of a screen's area (its part of a display, turned if the screen is rotated)
function areaPx(settings, screenName) {
  const pixels = surfacePx(settings, screenName), part = (settings.sub && settings.sub[screenName]) || [0, 0, 1, 1];
  const width = pixels[0] * part[2], height = pixels[1] * part[3];
  return ((settings.rot && settings.rot[screenName]) || 0) % 180 === 90 ? [height, width] : [width, height];
}
// A room whose wall is split into parts and may be curved into an arc, with a floor and ceiling.
// The wall parts are the same height, each as wide as its shape. The wall is unrolled 8 units long.
// Curved: the wall is part of a circle around the viewer. The floor and ceiling are flat, and their corners that
// fall behind the curved wall are blacked out.
function curvedRig(settings, rig) {
  const names = rigNames(settings), walls = names.filter((screenName) => /^w\d$/.test(screenName));
  const wpx = walls.map((screenName) => { const pixels = areaPx(settings, screenName), k = +(rig.scale && rig.scale[screenName]) || 1; return [pixels[0] / pixels[1] * k, k]; });
  const Lw = 8, scale = Lw / wpx.reduce((a, size) => a + size[0], 0);
  const wallHeight = Math.max(...wpx.map((size) => size[1])) * scale;
  const arcAngle = Math.max(0, rig.arc) * Math.PI / 180;
  const geo = {};
  let x = 0, minX = Infinity, maxX = -Infinity;
  const curved = arcAngle > 0.02;
  const radius = curved ? Lw / arcAngle : 0;
  walls.forEach((screenName, i) => {
    const width = wpx[i][0] * scale, height = wpx[i][1] * scale;
    if (curved) {
      const a0 = (x / Lw - 0.5) * arcAngle, a1 = ((x + width) / Lw - 0.5) * arcAngle;
      geo[screenName] = { shape: 'cyl', cyl: { cx: 0, cz: radius, R: radius, a0, a1, y0: (wallHeight - height) / 2, h: height } };
      for (const a of [a0, a1, (a0 + a1) / 2]) { minX = Math.min(minX, radius * Math.sin(a)); maxX = Math.max(maxX, radius * Math.sin(a)); }
    } else {
      geo[screenName] = { shape: 'plane', O: [-Lw / 2 + x, (wallHeight - height) / 2, 0], U: [width, 0, 0], V: [0, height, 0] };
      minX = Math.min(minX, -Lw / 2 + x); maxX = Math.max(maxX, -Lw / 2 + x + width);
    }
    geo[screenName].len = width; geo[screenName].hgt = height;
    x += width;
  });
  if (curved && arcAngle >= Math.PI) { minX = -radius; maxX = radius; }
  const Wf = maxX - minX;
  // the floor and ceiling cover the space in front of the wall: as wide as the wall spreads, as deep as their shape
  const cut = curved ? { cx: 0, cz: radius, R: radius } : null;
  const flat = (screenName, y, down) => {
    const pixels = areaPx(settings, screenName), k = +(rig.scale && rig.scale[screenName]) || 1;
    const floorDepth = Wf * pixels[1] / pixels[0] * k;
    const z0 = curved ? Math.min(0, radius - radius * Math.cos(Math.min(arcAngle, Math.PI) / 2)) : 0;
    geo[screenName] = down
      ? { shape: 'plane', O: [minX, y, z0 + floorDepth], U: [Wf, 0, 0], V: [0, 0, -floorDepth], cut, len: Wf, hgt: floorDepth }
      : { shape: 'plane', O: [minX, y, z0], U: [Wf, 0, 0], V: [0, 0, floorDepth], cut, len: Wf, hgt: floorDepth };
  };
  if (names.includes('floor')) flat('floor', 0, true);
  if (names.includes('ceiling')) flat('ceiling', wallHeight, false);
  // the canvas: ceiling on top, the unrolled wall in the middle, floor at the bottom (like the half-cube)
  const Dc = names.includes('ceiling') ? geo.ceiling.hgt : 0, Df = names.includes('floor') ? geo.floor.hgt : 0;
  const totalWidth = Math.max(Lw, Wf), totalHeight = Dc + wallHeight + Df;
  if (Dc) geo.ceiling.canvas = [(totalWidth - Wf) / 2 / totalWidth, 0, Wf / totalWidth, Dc / totalHeight];
  let u = (totalWidth - Lw) / 2;
  walls.forEach((screenName) => { const geometry = geo[screenName]; geometry.canvas = [u / totalWidth, (Dc + (wallHeight - geometry.hgt) / 2) / totalHeight, geometry.len / totalWidth, geometry.hgt / totalHeight]; u += geometry.len; });
  if (Df) geo.floor.canvas = [(totalWidth - Wf) / 2 / totalWidth, (Dc + wallHeight) / totalHeight, Wf / totalWidth, Df / totalHeight];
  const eyeZ = curved ? Math.min(radius, 2.7 * (rig.dist || 1)) : 2.7 * (rig.dist || 1);
  return { kind: 'curved', names, master: rigMaster(settings), geo, W: totalWidth, T: totalHeight, eye: [0, Math.min(1.6, wallHeight * 0.6), eyeZ], top: wallHeight, walls, wallH: wallHeight };
}
// the screen's axes: u along its width, v up its height, nrm out of its face (R = Ry(yaw) Rx(pitch) Rz(roll))
export function screenAxes(x) {
  const cy = Math.cos(x.yaw * D2R), sy = Math.sin(x.yaw * D2R), cp = Math.cos(x.pitch * D2R), sp = Math.sin(x.pitch * D2R);
  const cr = Math.cos(x.roll * D2R), sr = Math.sin(x.roll * D2R);
  const Ry = (v) => [cy * v[0] + sy * v[2], v[1], -sy * v[0] + cy * v[2]];
  const Rx = (v) => [v[0], cp * v[1] - sp * v[2], sp * v[1] + cp * v[2]];
  const Rz = (v) => [cr * v[0] - sr * v[1], sr * v[0] + cr * v[1], v[2]];
  const rotate = (v) => Ry(Rx(Rz(v)));
  return { u: rotate([1, 0, 0]), v: rotate([0, 1, 0]), nrm: rotate([0, 0, 1]) };
}
// the geometry of one custom screen
export function screenGeometry(x) {
  if (x.shape === 'curved') {
    const bendAngle = x.bend * D2R, radius = x.w / bendAngle, nx = Math.sin(x.yaw * D2R), nz = Math.cos(x.yaw * D2R);
    const cx = x.x + nx * radius, cz = x.z + nz * radius, am = Math.atan2(x.x - cx, cz - x.z);
    return { shape: 'cyl', cyl: { cx, cz, R: radius, a0: am - bendAngle / 2, a1: am + bendAngle / 2, y0: x.y - x.h / 2, h: x.h }, len: x.w, hgt: x.h };
  }
  const { u, v } = screenAxes(x);
  const acrossVector = u.map((component) => component * x.w), upVector = v.map((component) => component * x.h);
  return { shape: 'plane', O: [0, 1, 2].map((k) => [x.x, x.y, x.z][k] - acrossVector[k] / 2 - upVector[k] / 2), U: acrossVector, V: upVector, len: x.w, hgt: x.h };
}
// The half-cube: an open-fronted box. One output wraps round three sides (left, back, right), the ceiling and floor
// each have their own. The box's shape comes from the resolutions: the ceiling is W x D, the wall strip is D + W + D long.
export function halfCubeTemplate(wallPx, ceilPx, oneWall, outs = 1) {
  if (oneWall) {
    // the back wall alone on the wall output, with the ceiling and floor reaching out from it
    const roomWidth = 8, roomHeight = roomWidth * wallPx[1] / wallPx[0], roomDepth = roomWidth * ceilPx[1] / ceilPx[0], round3 = (v) => Math.round(v * 1000) / 1000;
    return { master: 'wall', eye: { x: 0, y: round3(Math.min(1.6, roomHeight * 0.85)), z: round3(roomDepth * 0.6) }, surfs: [
      { n: 'ceiling', label: 'Ceiling', shape: 'flat', x: 0, y: round3(roomHeight), z: round3(roomDepth / 2), yaw: 0, pitch: 90, roll: 0, w: roomWidth, h: round3(roomDepth), bend: 90, trim: '' },
      { n: 'wall', label: 'Wall', shape: 'flat', x: 0, y: round3(roomHeight / 2), z: 0, yaw: 0, pitch: 0, roll: 0, w: roomWidth, h: round3(roomHeight), bend: 90, trim: '' },
      { n: 'floor', label: 'Floor', shape: 'flat', x: 0, y: 0, z: round3(roomDepth / 2), yaw: 0, pitch: -90, roll: 0, w: roomWidth, h: round3(roomDepth), bend: 90, trim: '' }] };
  }
  // The wall strip (left, back, right, unrolled) is split evenly across 'outs' displays of the wall's shape.
  // A display can cover parts of two sides: each part is its own screen, and the parts share that display.
  const wallCount = Math.max(1, Math.min(6, Math.round(outs) || 1));
  const wallRun = 8, heightOfRoom = wallRun * wallPx[1] / (wallPx[0] * wallCount), ceilingAspect = ceilPx[0] / ceilPx[1];
  const depthOfRoom = wallRun / (2 + ceilingAspect), widthOfRoom = ceilingAspect * depthOfRoom, rounded = (v) => Math.round(v * 1000) / 1000;
  const sides = [
    { k: 'wl', label: 'left', s0: 0, s1: depthOfRoom, P0: [-widthOfRoom / 2, 0, depthOfRoom], u: [0, 0, -1], yaw: 90 },
    { k: 'wall', label: 'back', s0: depthOfRoom, s1: depthOfRoom + widthOfRoom, P0: [-widthOfRoom / 2, 0, 0], u: [1, 0, 0], yaw: 0 },
    { k: 'wr', label: 'right', s0: depthOfRoom + widthOfRoom, s1: wallRun, P0: [widthOfRoom / 2, 0, 0], u: [0, 0, 1], yaw: -90 },
  ];
  const walls = [];
  for (let offset = 0; offset < wallCount; offset++) {
    const a = offset * wallRun / wallCount, b = (offset + 1) * wallRun / wallCount;
    for (const sd of sides) {
      const p0 = Math.max(a, sd.s0), p1 = Math.min(b, sd.s1);
      if (p1 - p0 < 1e-6) continue;
      const mid = (p0 + p1) / 2 - sd.s0;
      const screenName = wallCount === 1 ? sd.k : sd.k + (offset + 1);
      walls.push({ n: screenName, label: `Wall (${sd.label}${wallCount > 1 ? `, output ${offset + 1}` : ''})`, shape: 'flat',
        x: rounded(sd.P0[0] + sd.u[0] * mid), y: rounded(heightOfRoom / 2), z: rounded(sd.P0[2] + sd.u[2] * mid), yaw: sd.yaw, pitch: 0, roll: 0, w: rounded(p1 - p0), h: rounded(heightOfRoom), bend: 90, trim: '',
        group: wallCount === 1 ? 'wall' : 'wo' + (offset + 1), side: sd.k, mid: (p0 + p1) / 2 });
    }
  }
  // the main screen: the part with the middle of the back wall
  const ctr = depthOfRoom + widthOfRoom / 2, main = walls.find((x) => x.side === 'wall' && Math.abs(x.mid - ctr) <= x.w / 2 + 1e-3) || walls[0];
  for (const x of walls) { delete x.side; delete x.mid; }
  const surfs = [
    { n: 'ceiling', label: 'Ceiling', shape: 'flat', x: 0, y: rounded(heightOfRoom), z: rounded(depthOfRoom / 2), yaw: 0, pitch: 90, roll: 0, w: rounded(widthOfRoom), h: rounded(depthOfRoom), bend: 90, trim: '' },
    ...walls,
    { n: 'floor', label: 'Floor', shape: 'flat', x: 0, y: 0, z: rounded(depthOfRoom / 2), yaw: 0, pitch: -90, roll: 0, w: rounded(widthOfRoom), h: rounded(depthOfRoom), bend: 90, trim: '' },
  ];
  return { surfs, master: main.n, eye: { x: 0, y: rounded(Math.min(1.6, heightOfRoom * 0.6)), z: rounded(depthOfRoom * 0.55) } };
}
// screens that share a display split it left to right in proportion to their widths
export function groupSubs(settings) {
  const out = {};
  if (!settings.rig || settings.rig.kind !== 'custom') return out;
  const groups = {};
  for (const x of settings.rig.surfs) if (x.group) (groups[x.group] = groups[x.group] || []).push(x);
  for (const members of Object.values(groups)) {
    if (members.length < 2) continue;
    const tot = members.reduce((a, x) => a + x.w, 0);
    let u = 0;
    for (const x of members) { out[x.n] = [+(u / tot).toFixed(6), 0, +(x.w / tot).toFixed(6), 1]; u += x.w; }
  }
  return out;
}
// a preset screen's geometry -> a custom screen
function geoToSurf(screenName, label, geometry) {
  if (geometry.shape === 'cyl') {
    const cylinder = geometry.cyl, arcAngle = cylinder.a1 - cylinder.a0, am = (cylinder.a0 + cylinder.a1) / 2;
    return { n: screenName, label, shape: 'curved', x: cylinder.cx + cylinder.R * Math.sin(am), y: cylinder.y0 + cylinder.h / 2, z: cylinder.cz - cylinder.R * Math.cos(am), yaw: -am / D2R, pitch: 0, roll: 0, w: cylinder.R * arcAngle, h: cylinder.h, bend: arcAngle / D2R, trim: '' };
  }
  const lengthOf = (a) => Math.hypot(a[0], a[1], a[2]);
  const width = lengthOf(geometry.U), height = lengthOf(geometry.V), u = geometry.U.map((component) => component / width), v = geometry.V.map((component) => component / height);
  const nrm = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
  // Euler YXZ from the matrix whose columns are u, v, nrm
  const m23 = nrm[1], pitch = Math.asin(Math.max(-1, Math.min(1, -m23)));
  let yaw, roll;
  if (Math.abs(m23) < 0.99999) { yaw = Math.atan2(nrm[0], nrm[2]); roll = Math.atan2(u[1], v[1]); } else { yaw = Math.atan2(-u[2], u[0]); roll = 0; }
  const centre = [0, 1, 2].map((k) => geometry.O[k] + geometry.U[k] / 2 + geometry.V[k] / 2);
  const r3 = (a) => Math.round(a * 1000) / 1000;
  return { n: screenName, label, shape: 'flat', x: r3(centre[0]), y: r3(centre[1]), z: r3(centre[2]), yaw: r3(yaw / D2R), pitch: r3(pitch / D2R), roll: r3(roll / D2R), w: r3(width), h: r3(height), bend: 90, trim: '' };
}
// any rig -> the list of custom screens that draws the same thing
export function rigToScreens(settings) {
  const rg = rigOf(settings);
  if (rg.kind === 'custom') return settings.rig.surfs.map((x) => ({ ...x }));
  const out = rg.names.map((screenName) => geoToSurf(screenName, screenLabel(settings, screenName), rg.geo[screenName]));
  // floors and ceilings cut by a curved wall are trimmed to it
  const cw = out.find((x) => x.shape === 'curved');
  if (cw) for (const x of out) if (rg.geo[x.n].cut) x.trim = cw.n;
  return out;
}
// the kind of place a screen takes on the canvas: 'top' faces down (a ceiling), 'bottom' faces up (a floor), else 'side'
export function screenBand(x) {
  if (x.shape === 'curved') return 'side';
  const normalY = screenAxes(x).nrm[1];
  if (normalY < -0.7) return 'top';
  if (normalY > 0.7) return 'bottom';
  return 'side';
}
function customRig(settings, rig) {
  const surfs = rig.surfs, geo = {};
  for (const x of surfs) geo[x.n] = screenGeometry(x);
  for (const x of surfs) {
    const trimTo = x.trim && surfs.find((screen) => screen.n === x.trim && screen.shape === 'curved');
    if (trimTo && trimTo !== x) { const cylinder = geo[trimTo.n].cyl; geo[x.n].cut = { cx: cylinder.cx, cz: cylinder.cz, R: cylinder.R }; }
  }
  const side = surfs.filter((x) => screenBand(x) === 'side'), top = surfs.filter((x) => screenBand(x) === 'top'), bot = surfs.filter((x) => screenBand(x) === 'bottom');
  // the viewer: in front of the upright screens, at their middle height
  const ups = side.length ? side : surfs;
  const avg = (pick) => ups.reduce((a, x) => a + pick(x), 0) / ups.length;
  const cN = ups.map((x) => (x.shape === 'curved' ? [Math.sin(x.yaw * D2R), 0, Math.cos(x.yaw * D2R)] : screenAxes(x).nrm));
  const nx = cN.reduce((a, normal) => a + normal[0], 0) / ups.length, nz = cN.reduce((a, normal) => a + normal[2], 0) / ups.length;
  const curvedOne = ups.find((x) => x.shape === 'curved');
  let eye = [avg((x) => x.x) + nx * 2.7, side.length ? avg((x) => x.y) : 1.6, avg((x) => x.z) + nz * 2.7];
  if (curvedOne) {
    // inside the curve: towards the middle of its circle, no more than 2.7 units out from the screens
    const cs = ups.filter((x) => x.shape === 'curved'), mean = (pick) => cs.reduce((a, x) => a + pick(x), 0) / cs.length;
    const ox = mean((x) => geo[x.n].cyl.cx), oz = mean((x) => geo[x.n].cyl.cz), sx = mean((x) => x.x), sz = mean((x) => x.z);
    const distance = Math.hypot(ox - sx, oz - sz), k = distance > 2.7 ? 2.7 / distance : 1;
    eye = [sx + (ox - sx) * k, eye[1], sz + (oz - sz) * k];
  }
  // the canvas: upright screens left to right as seen from the viewer, ceilings above, floors below.
  // A screen can also be given its own place on the canvas.
  const az = (x) => Math.atan2(x.x - eye[0], -(x.z - eye[2]));
  side.sort((a, b) => az(a) - az(b));
  const rowW = (row) => row.reduce((a, x) => a + x.w, 0);
  const sideW = rowW(side), topY = side.length ? Math.max(...side.map((x) => x.y + x.h / 2)) : 0, botY = side.length ? Math.min(...side.map((x) => x.y - x.h / 2)) : 0;
  const bandH = topY - botY, topH = top.length ? Math.max(...top.map((x) => x.h)) : 0, botH = bot.length ? Math.max(...bot.map((x) => x.h)) : 0;
  const totalWidth = Math.max(sideW, rowW(top), rowW(bot), 0.01), totalHeight = Math.max(topH + bandH + botH, 0.01);
  const lay = (row, y, rowH, mid) => {
    let u = (totalWidth - rowW(row)) / 2;
    for (const x of row) { const vy = mid ? y + (topY - (x.y + x.h / 2)) : y + (rowH - x.h) / 2; geo[x.n].canvas = [u / totalWidth, vy / totalHeight, x.w / totalWidth, x.h / totalHeight]; u += x.w; }
  };
  lay(top, 0, topH); lay(side, topH, bandH, true); lay(bot, topH + bandH, botH);
  for (const x of surfs) if (x.canvas) geo[x.n].canvas = x.canvas.slice();
  const names = surfs.map((x) => x.n);
  let master = rig.master && names.includes(rig.master) ? rig.master : '';
  if (!master) {
    const pool = side.length ? side : surfs;
    master = pool.slice().sort((a, b) => Math.abs(az(a)) - Math.abs(az(b)) || b.w * b.h - a.w * a.h)[0].n;
  }
  return { kind: 'custom', names, master, geo, W: totalWidth, T: totalHeight, eye, top: topY, side: side.map((x) => x.n), tops: top.map((x) => x.n), bottoms: bot.map((x) => x.n) };
}
