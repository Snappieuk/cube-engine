// The room model: every screen of a custom rig as a 3D surface you can pick, move, turn, resize and bend.
// Loaded on demand by the control panel's Setup page.
import { D2R } from './maths.js';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { TransformControls } from 'three/examples/jsm/controls/TransformControls.js';
import { screenGeometry, surfacePos } from './shared.js';

const COLOURS = ['#4a7fc1', '#45a85f', '#b9a53c', '#8a62c4', '#c0618f', '#a07ad6', '#4aa8b8', '#c47a3d'];   // the engine's content colours

function faceTexture(x, i, info, picked) {
  const asp = Math.max(0.2, Math.min(6, x.w / x.h));
  const textureWidth = 768, textureHeight = Math.round(Math.max(128, Math.min(1536, textureWidth / asp)));
  const canvas = document.createElement('canvas'); canvas.width = textureWidth; canvas.height = textureHeight;
  const context = canvas.getContext('2d'), col = COLOURS[i % COLOURS.length];
  context.fillStyle = '#262626'; context.fillRect(0, 0, textureWidth, textureHeight);
  // a fine grid like the test pattern, brighter every fourth line
  for (let k = 1; k < 16; k++) {
    context.fillStyle = k % 4 ? 'rgba(255,255,255,0.035)' : 'rgba(255,255,255,0.08)';
    context.fillRect(Math.round(k * textureWidth / 16), 0, 1, textureHeight); context.fillRect(0, Math.round(k * textureHeight / 16), textureWidth, 1);
  }
  // header strip in the screen's colour, like the panel headers
  const bar = Math.max(18, Math.min(textureHeight * 0.16, 44));
  context.fillStyle = '#2a2a2a'; context.fillRect(0, 0, textureWidth, bar);
  context.fillStyle = col; context.fillRect(0, 0, 6, textureHeight);
  context.fillStyle = picked ? '#e0b84a' : 'rgba(255,255,255,0.18)';
  const b = picked ? 6 : 2; context.fillRect(0, 0, textureWidth, b); context.fillRect(0, textureHeight - b, textureWidth, b); context.fillRect(textureWidth - b, 0, b, textureHeight); if (picked) context.fillRect(0, 0, b, textureHeight);
  const font = (width, px) => `${width} ${px}px "Segoe UI", Tahoma, sans-serif`;
  const fit = (text, size, weight, maxW) => { let px = size; do { context.font = font(weight, px); px -= 1; } while (context.measureText(text).width > maxW && px > 8); };
  context.textBaseline = 'middle';
  fit(x.label.toUpperCase(), bar * 0.48, 600, textureWidth * 0.7); context.fillStyle = '#d2d2d2'; context.textAlign = 'left';
  context.fillText(x.label.toUpperCase(), 18, bar / 2 + 1);
  const tag = x.shape === 'curved' ? 'CURVED' : 'FLAT';
  context.font = font(700, bar * 0.36); context.fillStyle = col; context.textAlign = 'right'; context.fillText(tag, textureWidth - 14, bar / 2 + 1);
  // the top edge, so it is clear which way up the picture goes
  context.fillStyle = col; context.beginPath(); context.moveTo(textureWidth / 2 - 14, bar + 4); context.lineTo(textureWidth / 2 + 14, bar + 4); context.lineTo(textureWidth / 2, bar + 16); context.closePath(); context.fill();
  const mid = bar + (textureHeight - bar) / 2;
  fit(x.label, Math.min(96, (textureHeight - bar) * 0.3), 600, textureWidth * 0.8); context.fillStyle = '#e8e8e8'; context.textAlign = 'center'; context.fillText(x.label, textureWidth / 2, mid - (info ? (textureHeight - bar) * 0.08 : 0));
  if (info) { fit(info, Math.min(30, (textureHeight - bar) * 0.12), 400, textureWidth * 0.8); context.fillStyle = '#8a8a8a'; context.fillText(info, textureWidth / 2, mid + (textureHeight - bar) * 0.16); }
  const texture = new THREE.CanvasTexture(canvas); texture.colorSpace = THREE.SRGBColorSpace; texture.anisotropy = 4;
  return texture;
}

// the surface in its own space (centred, unturned), so the group's position and rotation place it
function localGeometry(x, world, cv) {
  const loc = screenGeometry({ ...x, x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0 });
  const steps = 24, pos = [], uv = [], uv1 = [], idx = [];
  for (let j = 0; j <= steps; j++) for (let i = 0; i <= steps; i++) {
    const across = i / steps, up = j / steps;
    pos.push(...surfacePos(loc, across, up));
    if (cv) uv.push(cv[0] + across * cv[2], 1 - (cv[1] + (1 - up) * cv[3])); else uv.push(across, up);
    uv1.push(across, up);   // the screen's own coordinates, for clicks
  }
  // trimmed screens lose the parts outside their curved screen's circle
  const keep = (across, up) => {
    if (!world.cut) return true;
    const position = surfacePos(world, across, up);
    return Math.hypot(position[0] - world.cut.cx, position[2] - world.cut.cz) <= world.cut.R + 1e-3;
  };
  for (let j = 0; j < steps; j++) for (let i = 0; i < steps; i++) {
    if (!keep((i + 0.5) / steps, (j + 0.5) / steps)) continue;
    const a = j * (steps + 1) + i, b = a + 1, cornerC = a + steps + 2, cornerD = a + steps + 1;
    idx.push(a, b, cornerC, a, cornerC, cornerD);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setAttribute('uv1', new THREE.Float32BufferAttribute(uv1, 2));
  geo.setIndex(idx); geo.computeVertexNormals();
  return geo;
}

export function mountRoomEditor(el, api) {
  // what the functions below share
  const shared = { el, api };
  shared.sync = (...args) => sync(shared, ...args);
  shared.onTcObjectChange = (...args) => onTcObjectChange(shared, ...args);
  shared.onCanvasPointerdown = (...args) => onCanvasPointerdown(shared, ...args);
  shared.onCanvasPointermove = (...args) => onCanvasPointermove(shared, ...args);
  shared.onCanvasPointerup = (...args) => onCanvasPointerup(shared, ...args);
  shared.frame = (...args) => frame(shared, ...args);
  shared.view = (...args) => view(shared, ...args);
  shared.loop = (...args) => loop(shared, ...args);
  shared.dispose = (...args) => dispose(shared, ...args);
  buildRoomScene(shared);      // name -> { g, mesh, back, key }

  shared.tc.addEventListener('objectChange', shared.onTcObjectChange);

  // pick a screen (or the viewer) by clicking it
  shared.ray = new THREE.Raycaster();
  shared.cdrag = null;
  shared.renderer.domElement.addEventListener('pointerdown', shared.onCanvasPointerdown, true);
  shared.renderer.domElement.addEventListener('pointermove', shared.onCanvasPointermove);
  addEventListener('pointerup', (event) => { if (!shared.cdrag) return; const cuv = shared.cdrag; shared.cdrag = null; shared.orbit.enabled = true; shared.api.contentUp && shared.api.contentUp(cev(shared, event, cuv)); });
  shared.down = null;
  shared.renderer.domElement.addEventListener('pointerdown', (event) => { shared.down = [event.clientX, event.clientY]; });
  shared.renderer.domElement.addEventListener('pointerup', shared.onCanvasPointerup);

  shared.alive = true; shared.w0 = 0; shared.h0 = 0; shared.need = true; shared.copyAt = 0;
  shared.orbit.addEventListener('change', () => { shared.need = true; });
  shared.tc.addEventListener('change', () => { shared.need = true; });
  requestAnimationFrame(shared.loop);
  return {
    sync: shared.sync, frame: shared.frame, view: shared.view,
    select(screenName) { shared.selectedId = screenName; for (const [k, entry] of shared.groups) entry.edge.visible = k === screenName; sync(shared, shared.state); },
    setMode(newMode) { shared.mode = newMode; attach(shared); },
    // show the live canvas on the screens (a <video> playing the preview's stream), or the labels again
    // src: the preview's canvas. It is copied every frame into a canvas of our own, which feeds the texture.
    setContent(src) {
      if (src === shared.contentVideo) return;
      shared.contentVideo = src;
      if (shared.contentTex) shared.contentTex.dispose();
      shared.contentCopy = src ? document.createElement('canvas') : null;
      shared.contentTex = src ? new THREE.CanvasTexture(shared.contentCopy) : null;
      if (shared.contentTex) { shared.contentTex.colorSpace = THREE.SRGBColorSpace; shared.contentTex.minFilter = THREE.LinearFilter; shared.contentTex.generateMipmaps = false; }
      for (const entry of shared.groups.values()) entry.key = '';
      sync(shared, shared.state);
    },
    setTool(newTool) { shared.tool = newTool; shared.renderer.domElement.style.cursor = ''; for (const entry of shared.groups.values()) entry.key = ''; sync(shared, shared.state); },
    setSnap(on) { shared.tc.setTranslationSnap(on ? 0.05 : null); shared.tc.setRotationSnap(on ? 5 * D2R : null); },
    get dragging() { return shared.tc.dragging; },
    dispose: shared.dispose,
  };
}

// The 3D scene the room editor shows: camera, grid, orbit and move controls, and the viewer marker.
function buildRoomScene(shared) {
  shared.renderer = new THREE.WebGLRenderer({ antialias: true });
  shared.renderer.setPixelRatio(Math.min(2, devicePixelRatio || 1));
  shared.renderer.setClearColor(0x121212);
  shared.el.append(shared.renderer.domElement);
  shared.renderer.domElement.style.display = 'block';
  shared.scene = new THREE.Scene();
  shared.cam = new THREE.PerspectiveCamera(50, 1, 0.05, 500);
  shared.cam.position.set(6, 6, 10);
  shared.scene.add(new THREE.AmbientLight(0xffffff, 1));
  const grid = new THREE.GridHelper(30, 30, 0x3a3a3a, 0x232323); shared.scene.add(grid);
  const axes = new THREE.Group(); shared.scene.add(axes);
  shared.orbit = new OrbitControls(shared.cam, shared.renderer.domElement);
  shared.orbit.enableDamping = true; shared.orbit.target.set(0, 1.2, 0);
  shared.tc = new TransformControls(shared.cam, shared.renderer.domElement);
  shared.tc.setTranslationSnap(0.05); shared.tc.setRotationSnap(5 * D2R); shared.tc.setSize(0.8);
  shared.scene.add(shared.tc.getHelper ? shared.tc.getHelper() : shared.tc);
  shared.tc.addEventListener('dragging-changed', (event) => { shared.orbit.enabled = !event.value; if (!event.value) shared.api.commit && shared.api.commit(); });

  // the viewer: a head and a line to show where it stands
  shared.eyeG = new THREE.Group();
  shared.head = new THREE.Mesh(new THREE.SphereGeometry(0.16, 20, 14), new THREE.MeshBasicMaterial({ color: 0xe0b84a }));
  shared.head.userData.n = '@eye';
  shared.stem = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(0, -1, 0)]), new THREE.LineBasicMaterial({ color: 0xe0b84a, transparent: true, opacity: 0.5 }));
  shared.eyeG.add(shared.head, shared.stem); shared.scene.add(shared.eyeG);

  shared.state = { surfs: [], eye: [0, 1.6, 3], info: {} }; shared.selectedId = null; shared.mode = 'translate';
  shared.tool = 'screens'; shared.contentTex = null; shared.contentVideo = null; shared.contentCopy = null;   // tool: 'screens' moves screens, 'content' works on the picture
  shared.groups = new Map();
}

function place(shared, gp, x) {
  gp.position.set(x.x, x.y, x.z);
  gp.rotation.set(x.pitch * D2R, x.yaw * D2R, x.roll * D2R, 'YXZ');
}

function sync(shared, next) {
  shared.state = next; shared.need = true;
  const seen = new Set();
  shared.state.surfs.forEach((x, i) => {
    seen.add(x.n);
    let group = shared.groups.get(x.n);
    const world = next.geo[x.n] || screenGeometry(x);
    const cvr = shared.contentTex && world.canvas;
    const key = JSON.stringify([!!cvr, cvr || 0, x.shape, x.w, x.h, x.bend, x.label, i, shared.state.info[x.n] || '', shared.selectedId === x.n, world.cut || null, world.cut ? [x.x, x.y, x.z, x.yaw, x.pitch, x.roll] : 0]);
    if (!group) {
      const holder = new THREE.Group();
      const mesh = new THREE.Mesh(undefined, new THREE.MeshBasicMaterial({ side: THREE.FrontSide }));
      const back = new THREE.Mesh(undefined, new THREE.MeshBasicMaterial({ color: 0x1a1a1a, side: THREE.BackSide }));
      const edge = new THREE.LineSegments(undefined, new THREE.LineBasicMaterial({ color: 0xe0b84a }));
      mesh.userData.n = back.userData.n = x.n;
      holder.add(mesh, back, edge); shared.scene.add(holder);
      group = { g: holder, mesh, back, edge, key: '' };
      shared.groups.set(x.n, group);
    }
    if (group.key !== key) {
      group.key = key;
      const geo = localGeometry(x, world, cvr);
      if (group.mesh.geometry) group.mesh.geometry.dispose();
      group.mesh.geometry = geo; group.back.geometry = geo;
      if (group.mesh.material.map && group.mesh.material.map !== shared.contentTex) group.mesh.material.map.dispose();
      group.mesh.material.map = cvr ? shared.contentTex : faceTexture(x, i, shared.state.info[x.n], shared.selectedId === x.n); group.mesh.material.needsUpdate = true;
      if (group.edge.geometry) group.edge.geometry.dispose();
      group.edge.geometry = new THREE.EdgesGeometry(geo, 30);
    }
    group.edge.visible = shared.selectedId === x.n || (!!shared.contentTex && shared.tool === 'screens');
    if (!(shared.tc.dragging && shared.tc.object === group.g)) place(shared, group.g, x);
  });
  for (const [screenName, entry] of shared.groups) if (!seen.has(screenName)) { shared.scene.remove(entry.g); entry.mesh.geometry && entry.mesh.geometry.dispose(); shared.groups.delete(screenName); }
  if (!(shared.tc.dragging && shared.tc.object === shared.eyeG)) shared.eyeG.position.set(...shared.state.eye);
  shared.stem.geometry.setFromPoints([new THREE.Vector3(), new THREE.Vector3(0, -shared.state.eye[1], 0)]);
  shared.head.material.color.set(shared.state.eyeAuto ? 0x8a7a4a : 0xe0b84a);
  attach(shared);
}

function attach(shared) {
  const entry = shared.selectedId === '@eye' ? { g: shared.eyeG } : shared.groups.get(shared.selectedId);
  if (!entry || shared.tool === 'content') { shared.tc.detach(); return; }
  const x = shared.state.surfs.find((screen) => screen.n === shared.selectedId);
  const gizmoMode = shared.selectedId === '@eye' ? 'translate' : shared.mode;
  shared.tc.setMode(gizmoMode);
  shared.tc.setSpace(gizmoMode === 'rotate' ? 'local' : 'world');
  const curved = x && x.shape === 'curved';
  shared.tc.showX = !(gizmoMode === 'rotate' && curved); shared.tc.showZ = !(gizmoMode === 'rotate' && curved); shared.tc.showY = true;
  if (shared.tc.object !== entry.g) shared.tc.attach(entry.g);
}

function onTcObjectChange(shared) {
  const object = shared.tc.object;
  if (object === shared.eyeG) { shared.api.change('@eye', { eye: [object.position.x, Math.max(0, object.position.y), object.position.z] }); return; }
  const found = [...shared.groups].find(([, entry]) => entry.g === object);
  if (!found) return;
  const quaternion = new THREE.Euler().setFromQuaternion(object.quaternion, 'YXZ');
  const round3 = (v) => Math.round(v * 1000) / 1000;
  shared.api.change(found[0], { x: round3(object.position.x), y: round3(object.position.y), z: round3(object.position.z), pitch: round3(quaternion.x / D2R), yaw: round3(quaternion.y / D2R), roll: round3(quaternion.z / D2R) });
}

// working on the picture: a press on a screen goes to the canvas at that point, empty space still orbits
function surfHit(shared, event) {
  const bounds = shared.renderer.domElement.getBoundingClientRect();
  shared.ray.setFromCamera(new THREE.Vector2((event.clientX - bounds.left) / bounds.width * 2 - 1, -(event.clientY - bounds.top) / bounds.height * 2 + 1), shared.cam);
  const hit = shared.ray.intersectObjects([...shared.groups.values()].map((entry) => entry.mesh), false)[0];
  if (!hit || !hit.uv1) return null;
  // the screen's own (s, t) -> the canvas point, from its place on the canvas
  const screenName = hit.object.userData.n, geometry = shared.state.geo && shared.state.geo[screenName] && shared.state.geo[screenName].canvas;
  return geometry ? [geometry[0] + hit.uv1.x * geometry[2], geometry[1] + (1 - hit.uv1.y) * geometry[3]] : null;
}

function cev(shared, event, cuv) { return { cuv, clientX: event.clientX, clientY: event.clientY, button: event.button, pointerId: event.pointerId, preventDefault() {} }; }

function onCanvasPointerdown(shared, event) {
  if (shared.tool !== 'content' || event.button !== 0) return;
  const cuv = surfHit(shared, event); if (!cuv) return;
  shared.orbit.enabled = false; shared.cdrag = cuv;
  try { shared.renderer.domElement.setPointerCapture(event.pointerId); } catch (err) { /* ignore */ }
  shared.api.contentDown && shared.api.contentDown(cev(shared, event, cuv));
}

function onCanvasPointermove(shared, event) {
  if (!shared.cdrag) { if (shared.tool === 'content') shared.renderer.domElement.style.cursor = surfHit(shared, event) ? 'move' : 'grab'; return; }
  const cuv = surfHit(shared, event) || shared.cdrag; shared.cdrag = cuv;
  shared.api.contentMove && shared.api.contentMove(cev(shared, event, cuv));
}

function onCanvasPointerup(shared, event) {
  if (shared.tool === 'content') { shared.down = null; return; }
  if (!shared.down || Math.hypot(event.clientX - shared.down[0], event.clientY - shared.down[1]) > 4 || shared.tc.dragging) { shared.down = null; return; }
  shared.down = null;
  if (shared.tc.axis) return;    // a click on the gizmo itself
  const bounds = shared.renderer.domElement.getBoundingClientRect();
  shared.ray.setFromCamera(new THREE.Vector2((event.clientX - bounds.left) / bounds.width * 2 - 1, -(event.clientY - bounds.top) / bounds.height * 2 + 1), shared.cam);
  const hits = shared.ray.intersectObjects([shared.head, ...[...shared.groups.values()].flatMap((entry) => [entry.mesh, entry.back])], false);
  shared.api.select(hits.length ? hits[0].object.userData.n : null);
}

function frame(shared) {
  shared.cam.fov = 50; shared.cam.updateProjectionMatrix();
  const box = new THREE.Box3();
  for (const entry of shared.groups.values()) box.expandByObject(entry.g);
  box.expandByPoint(shared.eyeG.position);
  if (box.isEmpty()) return;
  const center = box.getCenter(new THREE.Vector3()), sz = box.getSize(new THREE.Vector3()).length();
  shared.orbit.target.copy(center);
  const dir = new THREE.Vector3(0.4, 0.32, 1).normalize();   // from the front, a little above: looking into the room
  shared.cam.position.copy(center).addScaledVector(dir, Math.max(4, sz * 1.1));
  shared.orbit.update();
}

// views from fixed directions
function view(shared, kind) {
  const target = shared.orbit.target.clone(), distance = shared.cam.position.distanceTo(target);
  const dir = { front: [0, 0.15, 1], top: [0, 1, 0.001], side: [1, 0.15, 0], viewer: null }[kind];
  // from the viewer: a wide, roughly human view
  shared.cam.fov = kind === 'viewer' ? 85 : 50; shared.cam.updateProjectionMatrix();
  if (kind === 'viewer') { shared.cam.position.copy(shared.eyeG.position); shared.orbit.target.copy(shared.eyeG.position).add(new THREE.Vector3(0, 0, -1)); }
  else shared.cam.position.copy(target).addScaledVector(new THREE.Vector3(...dir).normalize(), distance);
  shared.orbit.update();
}

function loop(shared) {
  if (!shared.alive) return;
  // hidden (another tab, or Setup on Basic): wait without drawing, and carry on when it comes back
  if (!shared.el.isConnected || !shared.el.clientWidth) { requestAnimationFrame(shared.loop); return; }
  const width = shared.el.clientWidth, height = shared.el.clientHeight;
  if (width !== shared.w0 || height !== shared.h0) { shared.need = true; shared.w0 = width; shared.h0 = height; shared.renderer.setSize(width, height, false); shared.renderer.domElement.style.width = width + 'px'; shared.renderer.domElement.style.height = height + 'px'; shared.cam.aspect = width / Math.max(1, height); shared.cam.updateProjectionMatrix(); }
  // draw only when something changed: the camera moving, an edit, or (at most 15 times a second) the live canvas
  if (shared.orbit.update()) shared.need = true;
  shared.eyeG.visible = shared.cam.position.distanceTo(shared.eyeG.position) > 0.6;   // not in the way when looking from the viewer
  const nowT = performance.now();
  if (shared.contentTex && shared.contentVideo && shared.contentVideo.width && nowT - shared.copyAt > 66) {
    shared.copyAt = nowT; shared.need = true;
    if (shared.contentCopy.width !== shared.contentVideo.width || shared.contentCopy.height !== shared.contentVideo.height) {
      shared.contentCopy.width = shared.contentVideo.width; shared.contentCopy.height = shared.contentVideo.height; shared.contentTex.dispose();
    }
    try { shared.contentCopy.getContext('2d').drawImage(shared.contentVideo, 0, 0); shared.contentTex.needsUpdate = true; } catch (error) { /* the preview is reloading */ }
  }
  if (shared.need || shared.tc.dragging) { shared.need = false; shared.renderer.render(shared.scene, shared.cam); }
  requestAnimationFrame(shared.loop);
}

function dispose(shared) {
  shared.alive = false; shared.tc.detach(); shared.tc.dispose(); shared.orbit.dispose();
  for (const entry of shared.groups.values()) { entry.mesh.geometry && entry.mesh.geometry.dispose(); entry.mesh.material.map && entry.mesh.material.map.dispose(); }
  shared.renderer.dispose(); shared.renderer.domElement.remove();
}
