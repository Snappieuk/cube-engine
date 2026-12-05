// 3D models: placing them and walking through them.
import { clamp } from '../maths.js';
import * as THREE from 'three';
import { MODEL_DEFAULTS } from '../shared.js';
import { EYE, LEAD, SPLIT, channel } from './state.js';
import { roomGroup, setSkyTurn, world } from './scene.js';
import { layerList, nav, layerParts, setDirty } from './layerbasics.js';
import { commands } from './commands.js';

export function modelOpts(layer) { return { ...MODEL_DEFAULTS, ...(layer.model || {}) }; }
export function resetWalk(layer, parts) {
  const opts = modelOpts(layer);
  const scale = opts.scale;
  const scalar = parts.center0.clone().multiplyScalar(scale), min = parts.box.min.clone().multiplyScalar(scale), max = parts.box.max.clone().multiplyScalar(scale);
  const eyeModel = new THREE.Vector3(scalar.x, min.y + EYE.y, max.z + 2.0);
  nav.pos.set(eyeModel.x - EYE.x, min.y, eyeModel.z - EYE.z);
  nav.yaw = 0;
  nav.owner = layer.id;
  setDirty(true);
}
export function applyModel(layer, parts) {
  const message = modelOpts(layer);
  if (!parts.pivot) return;
  if (message.mode === 'walk') {
    if (parts.pivot.parent !== world) world.add(parts.pivot);
    parts.pivot.position.set(0, 0, 0); parts.pivot.rotation.set(0, 0, 0);
    parts.inner.position.set(0, 0, 0); parts.inner.rotation.set(0, 0, 0);
    parts.inner.scale.setScalar(message.scale);
  } else {
    if (parts.pivot.parent !== roomGroup) roomGroup.add(parts.pivot);
    const maxDim = Math.max(parts.size0.x, parts.size0.y, parts.size0.z) || 1;
    const k = message.size / maxDim;
    parts.inner.scale.setScalar(k);
    parts.inner.position.copy(parts.center0).multiplyScalar(-k);
    const dist = clamp(message.distance + parts.spin.zoom, 0.6, 60);
    parts.pivot.position.set(EYE.x, message.height, EYE.z - dist);
    parts.pivot.rotation.set(parts.spin.pitch, parts.spin.yaw + parts.spin.auto, 0, 'YXZ');
  }
  parts.pivot.visible = layer.visible !== false;
}
// master only: move things on (auto-rotate, animations, walking)
export function stepMaster(dt) {
  let moving = false;
  for (const layer of layerList) {
    const parts = layerParts.get(layer.id);
    if (!parts || parts.kind !== 'model' || !parts.loaded || layer.visible === false) continue;
    const message = modelOpts(layer);
    if (message.mode !== 'walk' && message.autoRotate) { parts.spin.auto += dt * 0.35; moving = true; }
    if (parts.mixer) { parts.mixer.update(dt); moving = true; }
  }
  if (performance.now() - nav.vt > 450) nav.v = { fwd: 0, strafe: 0, turn: 0, rise: 0 };
  const owner = walkOwner();
  if (owner) {
    const opts = modelOpts(owner);
    const gp = readGamepad();
    const v = { fwd: nav.v.fwd + gp.fwd, strafe: nav.v.strafe + gp.strafe, turn: nav.v.turn + gp.turn, rise: nav.v.rise + gp.rise };
    if (v.fwd || v.strafe || v.turn || v.rise) {
      nav.yaw += v.turn * 1.4 * dt;
      const sp = opts.speed * dt;
      nav.pos.add(new THREE.Vector3(v.strafe, 0, -v.fwd).applyAxisAngle(new THREE.Vector3(0, 1, 0), nav.yaw).multiplyScalar(sp));
      nav.pos.y += v.rise * sp;
      moving = true;
    }
  } else {
    const gp = readGamepad();
    const model = topModel();
    if (model && (gp.spinX || gp.spinY || gp.fwd)) {
      const parts = layerParts.get(model.id);
      if (parts) { parts.spin.yaw -= gp.spinX * dt * 1.5; parts.spin.pitch = clamp(parts.spin.pitch + gp.spinY * dt, -1.3, 1.3); parts.spin.zoom -= gp.fwd * dt * 2; moving = true; }
    }
  }
  return moving;
}
function walkOwner() { return layerList.find((layer) => layer.id === nav.owner && layer.type === 'model' && layer.visible !== false && modelOpts(layer).mode === 'walk') || null; }
export function applyNav() {
  if (!walkOwner()) { world.matrix.identity(); setSkyTurn(0); }
  else { world.matrix.copy(new THREE.Matrix4().makeRotationY(nav.yaw).setPosition(nav.pos)).invert(); setSkyTurn(-nav.yaw); }
  world.matrixWorldNeedsUpdate = true;
}
// run a command here and, when the canvas is several windows, in the others too
export function share(name, model) { commands[name](model); if (SPLIT) channel.postMessage({ t: name, ...model }); }
let gpButtons = [];
function readGamepad() {
  const out = { fwd: 0, strafe: 0, turn: 0, rise: 0, spinX: 0, spinY: 0 };
  if (!LEAD) return out;   // the others follow the lead's position
  const pads = navigator.getGamepads ? navigator.getGamepads() : [];
  const pad = [...pads].find((x) => x && x.connected);
  if (!pad) return out;
  const dz = (v) => (Math.abs(v) < 0.15 ? 0 : v);
  out.strafe = dz(pad.axes[0] || 0); out.fwd = -dz(pad.axes[1] || 0);
  out.turn = -dz(pad.axes[2] || 0); out.spinY = dz(pad.axes[3] || 0); out.spinX = out.turn;
  const lt = pad.buttons[6] ? pad.buttons[6].value : 0, rt2 = pad.buttons[7] ? pad.buttons[7].value : 0;
  out.rise = rt2 - lt;
  const pressed = pad.buttons.map((b) => b.pressed);
  if (pressed[0] && !gpButtons[0]) { const model = topModel(); if (model) share('resetView', { id: model.id }); }
  gpButtons = pressed;
  return out;
}
export function topModel() { for (let i = layerList.length - 1; i >= 0; i--) if (layerList[i].type === 'model' && layerList[i].visible !== false) return layerList[i]; return null; }
