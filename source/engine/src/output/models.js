// 3D models: placing them and walking through them.
import { clamp } from '../maths.js';
import * as THREE from 'three';
import { MODEL_DEFAULTS } from '../shared.js';
import { EYE, LEAD, SPLIT, channel } from './state.js';
import { roomGroup, setSkyTurn, world } from './scene.js';
import { layerList, nav, layerParts, setDirty } from './layerbasics.js';
import { commands } from './commands.js';

export function modelOpts(d) { return { ...MODEL_DEFAULTS, ...(d.model || {}) }; }
export function resetWalk(d, r) {
  const m = modelOpts(d);
  const s = m.scale;
  const c = r.center0.clone().multiplyScalar(s), min = r.box.min.clone().multiplyScalar(s), max = r.box.max.clone().multiplyScalar(s);
  const eyeModel = new THREE.Vector3(c.x, min.y + EYE.y, max.z + 2.0);
  nav.pos.set(eyeModel.x - EYE.x, min.y, eyeModel.z - EYE.z);
  nav.yaw = 0;
  nav.owner = d.id;
  setDirty(true);
}
export function applyModel(d, r) {
  const m = modelOpts(d);
  if (!r.pivot) return;
  if (m.mode === 'walk') {
    if (r.pivot.parent !== world) world.add(r.pivot);
    r.pivot.position.set(0, 0, 0); r.pivot.rotation.set(0, 0, 0);
    r.inner.position.set(0, 0, 0); r.inner.rotation.set(0, 0, 0);
    r.inner.scale.setScalar(m.scale);
  } else {
    if (r.pivot.parent !== roomGroup) roomGroup.add(r.pivot);
    const maxDim = Math.max(r.size0.x, r.size0.y, r.size0.z) || 1;
    const k = m.size / maxDim;
    r.inner.scale.setScalar(k);
    r.inner.position.copy(r.center0).multiplyScalar(-k);
    const dist = clamp(m.distance + r.spin.zoom, 0.6, 60);
    r.pivot.position.set(EYE.x, m.height, EYE.z - dist);
    r.pivot.rotation.set(r.spin.pitch, r.spin.yaw + r.spin.auto, 0, 'YXZ');
  }
  r.pivot.visible = d.visible !== false;
}
// master only: move things on (auto-rotate, animations, walking)
export function stepMaster(dt) {
  let moving = false;
  for (const d of layerList) {
    const r = layerParts.get(d.id);
    if (!r || r.kind !== 'model' || !r.loaded || d.visible === false) continue;
    const m = modelOpts(d);
    if (m.mode !== 'walk' && m.autoRotate) { r.spin.auto += dt * 0.35; moving = true; }
    if (r.mixer) { r.mixer.update(dt); moving = true; }
  }
  if (performance.now() - nav.vt > 450) nav.v = { fwd: 0, strafe: 0, turn: 0, rise: 0 };
  const owner = walkOwner();
  if (owner) {
    const m = modelOpts(owner);
    const gp = readGamepad();
    const v = { fwd: nav.v.fwd + gp.fwd, strafe: nav.v.strafe + gp.strafe, turn: nav.v.turn + gp.turn, rise: nav.v.rise + gp.rise };
    if (v.fwd || v.strafe || v.turn || v.rise) {
      nav.yaw += v.turn * 1.4 * dt;
      const sp = m.speed * dt;
      nav.pos.add(new THREE.Vector3(v.strafe, 0, -v.fwd).applyAxisAngle(new THREE.Vector3(0, 1, 0), nav.yaw).multiplyScalar(sp));
      nav.pos.y += v.rise * sp;
      moving = true;
    }
  } else {
    const gp = readGamepad();
    const t = topModel();
    if (t && (gp.spinX || gp.spinY || gp.fwd)) {
      const r = layerParts.get(t.id);
      if (r) { r.spin.yaw -= gp.spinX * dt * 1.5; r.spin.pitch = clamp(r.spin.pitch + gp.spinY * dt, -1.3, 1.3); r.spin.zoom -= gp.fwd * dt * 2; moving = true; }
    }
  }
  return moving;
}
function walkOwner() { return layerList.find((d) => d.id === nav.owner && d.type === 'model' && d.visible !== false && modelOpts(d).mode === 'walk') || null; }
export function applyNav() {
  if (!walkOwner()) { world.matrix.identity(); setSkyTurn(0); }
  else { world.matrix.copy(new THREE.Matrix4().makeRotationY(nav.yaw).setPosition(nav.pos)).invert(); setSkyTurn(-nav.yaw); }
  world.matrixWorldNeedsUpdate = true;
}
// run a command here and, when the canvas is several windows, in the others too
export function share(name, m) { commands[name](m); if (SPLIT) channel.postMessage({ t: name, ...m }); }
let gpButtons = [];
function readGamepad() {
  const out = { fwd: 0, strafe: 0, turn: 0, rise: 0, spinX: 0, spinY: 0 };
  if (!LEAD) return out;   // the others follow the lead's position
  const pads = navigator.getGamepads ? navigator.getGamepads() : [];
  const p = [...pads].find((x) => x && x.connected);
  if (!p) return out;
  const dz = (v) => (Math.abs(v) < 0.15 ? 0 : v);
  out.strafe = dz(p.axes[0] || 0); out.fwd = -dz(p.axes[1] || 0);
  out.turn = -dz(p.axes[2] || 0); out.spinY = dz(p.axes[3] || 0); out.spinX = out.turn;
  const lt = p.buttons[6] ? p.buttons[6].value : 0, rt2 = p.buttons[7] ? p.buttons[7].value : 0;
  out.rise = rt2 - lt;
  const pressed = p.buttons.map((b) => b.pressed);
  if (pressed[0] && !gpButtons[0]) { const t = topModel(); if (t) share('resetView', { id: t.id }); }
  gpButtons = pressed;
  return out;
}
export function topModel() { for (let i = layerList.length - 1; i >= 0; i--) if (layerList[i].type === 'model' && layerList[i].visible !== false) return layerList[i]; return null; }
