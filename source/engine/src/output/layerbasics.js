// Fading between steps, and small helpers for a layer's place, crop and colour.
import { clamp } from '../maths.js';
import * as THREE from 'three';
import { rigOf, rigMaster, surfacePos } from '../shared.js';
import { EYE, settings, settingsVersion } from './state.js';
import { setLayers } from './layerlist.js';

export let layerList = [];
export const layerParts = new Map();
export let testOn = false;
export let fade = 0;
export const muted = false;
export let dirty = true;
export const nav = { pos: new THREE.Vector3(), yaw: 0, v: { fwd: 0, strafe: 0, turn: 0, rise: 0 }, vt: 0, owner: null };

// layer adjustments, the same on every kind of layer
// cue transitions: dip to black, swap the layers while it is dark, wait for them to load, then come back up
export let cueGen = 0;
// Cues fade to black, swap the layers, wait briefly for them to load, then fade back up. The fade is timed by the
// clock, not by drawn frames, so a cue always finishes on time even if the canvas is busy, hidden or covered.
const sleep = (ms) => new Promise((res) => setTimeout(res, ms));
export async function fadeTo(to, ms, gen) {
  const from = fade, t0 = performance.now();
  for (;;) {
    if (gen !== cueGen) return false;
    const k = Math.min(1, (performance.now() - t0) / Math.max(1, ms));
    fade = from + (to - from) * (k * k * (3 - 2 * k));
    dirty = true;
    if (k >= 1) return true;
    await sleep(16);
  }
}
export async function startCue(message) {
  const gen = ++cueGen;
  if (message.trans !== 'fade') { setLayers(message.layers || []); fade = 1; dirty = true; return; }
  const half = Math.max(50, (message.dur || 0.8) * 500);
  if (!(await fadeTo(0, half * fade, gen))) return;
  setLayers(message.layers || []);
  const t1 = performance.now();
  while (performance.now() - t1 < 4000 && layerList.some((layer) => { const parts = layerParts.get(layer.id); return parts && !parts.loaded && !parts.error; })) { await sleep(60); if (gen !== cueGen) return; }
  await fadeTo(1, half, gen);
}
// Field of view for 360 layers: 100% is true perspective. Auto keeps true perspective when the screens surround the
// viewer (a room), and on flatter setups (a desk, a single wall) fits about 70 degrees top to bottom on the main
// screen, close to what YouTube's own player or the Igloo shows, so the picture does not look zoomed in.
let surroundAt = -1, surroundVal = false;
export function surrounds() {
  if (surroundAt === settingsVersion) return surroundVal;
  surroundAt = settingsVersion;
  // how far round the viewer the screens reach, from the left-most to the right-most edge
  const rg = rigOf(settings), az = [];
  for (const screenName of rg.names) {
    const geometry = rg.geo[screenName];
    for (let k = 0; k <= 8; k++) { const pos = surfacePos(geometry, k / 8, 0.5); if (Math.abs(pos[1] - EYE.y) < 50) az.push(Math.atan2(pos[0] - EYE.x, -(pos[2] - EYE.z))); }
  }
  surroundVal = az.length > 0 && (Math.max(...az) - Math.min(...az)) * 180 / Math.PI >= 150;
  return surroundVal;
}
export function fovK(layer) {
  if (layer.fov) return clamp(layer.fov / 100, 0.3, 4);
  if (surrounds()) return 1;
  const geometry = rigOf(settings).geo[rigMaster(settings)];
  const top = surfacePos(geometry, 0.5, 1), bot = surfacePos(geometry, 0.5, 0);
  const ang = (pair) => Math.atan2(pair[1] - EYE.y, Math.hypot(pair[0] - EYE.x, pair[2] - EYE.z));
  const v = ang(top) - ang(bot);
  return clamp((70 * Math.PI / 180) / Math.max(0.05, v), 1, 4);
}
export function adjustmentsOf(layer) { const a = layer.adj || {}; return [(a.b || 0) / 100, 1 + (a.c || 0) / 100, 1 + (a.s || 0) / 100, (a.h || 0) * Math.PI / 180]; }
export function cropOf(layer) { const crop = layer.crop || [0, 0, 0, 0]; return crop.map((x) => clamp((x || 0) / 100, 0, 0.45)); }
export function hexRgb(hx) { const number = parseInt(String(hx || '#00ff00').replace('#', ''), 16) || 0; return [((number >> 16) & 255) / 255, ((number >> 8) & 255) / 255, (number & 255) / 255]; }

// other parts change these through here
export function setLayerList(value) { layerList = value; return value; }
export function setDirty(value) { dirty = value; return value; }
export function setFade(value) { fade = value; return value; }
export function setTestOn(value) { testOn = value; return value; }
