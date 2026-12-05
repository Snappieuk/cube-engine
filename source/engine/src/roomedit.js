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
  const W = 768, H = Math.round(Math.max(128, Math.min(1536, W / asp)));
  const canvas = document.createElement('canvas'); canvas.width = W; canvas.height = H;
  const context = canvas.getContext('2d'), col = COLOURS[i % COLOURS.length];
  context.fillStyle = '#262626'; context.fillRect(0, 0, W, H);
  // a fine grid like the test pattern, brighter every fourth line
  for (let k = 1; k < 16; k++) {
    context.fillStyle = k % 4 ? 'rgba(255,255,255,0.035)' : 'rgba(255,255,255,0.08)';
    context.fillRect(Math.round(k * W / 16), 0, 1, H); context.fillRect(0, Math.round(k * H / 16), W, 1);
  }
  // header strip in the screen's colour, like the panel headers
  const bar = Math.max(18, Math.min(H * 0.16, 44));
  context.fillStyle = '#2a2a2a'; context.fillRect(0, 0, W, bar);
  context.fillStyle = col; context.fillRect(0, 0, 6, H);
  context.fillStyle = picked ? '#e0b84a' : 'rgba(255,255,255,0.18)';
  const b = picked ? 6 : 2; context.fillRect(0, 0, W, b); context.fillRect(0, H - b, W, b); context.fillRect(W - b, 0, b, H); if (picked) context.fillRect(0, 0, b, H);
  const font = (w, px) => `${w} ${px}px "Segoe UI", Tahoma, sans-serif`;
  const fit = (t, size, weight, maxW) => { let px = size; do { context.font = font(weight, px); px -= 1; } while (context.measureText(t).width > maxW && px > 8); };
  context.textBaseline = 'middle';
  fit(x.label.toUpperCase(), bar * 0.48, 600, W * 0.7); context.fillStyle = '#d2d2d2'; context.textAlign = 'left';
  context.fillText(x.label.toUpperCase(), 18, bar / 2 + 1);
  const tag = x.shape === 'curved' ? 'CURVED' : 'FLAT';
  context.font = font(700, bar * 0.36); context.fillStyle = col; context.textAlign = 'right'; context.fillText(tag, W - 14, bar / 2 + 1);
  // the top edge, so it is clear which way up the picture goes
  context.fillStyle = col; context.beginPath(); context.moveTo(W / 2 - 14, bar + 4); context.lineTo(W / 2 + 14, bar + 4); context.lineTo(W / 2, bar + 16); context.closePath(); context.fill();
  const mid = bar + (H - bar) / 2;
  fit(x.label, Math.min(96, (H - bar) * 0.3), 600, W * 0.8); context.fillStyle = '#e8e8e8'; context.textAlign = 'center'; context.fillText(x.label, W / 2, mid - (info ? (H - bar) * 0.08 : 0));
  if (info) { fit(info, Math.min(30, (H - bar) * 0.12), 400, W * 0.8); context.fillStyle = '#8a8a8a'; context.fillText(info, W / 2, mid + (H - bar) * 0.16); }
  const t = new THREE.CanvasTexture(canvas); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

// the surface in its own space (centred, unturned), so the group's position and rotation place it
function localGeometry(x, world, cv) {
  const loc = screenGeometry({ ...x, x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0 });
  const N = 24, pos = [], uv = [], uv1 = [], idx = [];
  for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) {
    const s = i / N, t = j / N;
    pos.push(...surfacePos(loc, s, t));
    if (cv) uv.push(cv[0] + s * cv[2], 1 - (cv[1] + (1 - t) * cv[3])); else uv.push(s, t);
    uv1.push(s, t);   // the screen's own coordinates, for clicks
  }
  // trimmed screens lose the parts outside their curved screen's circle
  const keep = (s, t) => {
    if (!world.cut) return true;
    const p = surfacePos(world, s, t);
    return Math.hypot(p[0] - world.cut.cx, p[2] - world.cut.cz) <= world.cut.R + 1e-3;
  };
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    if (!keep((i + 0.5) / N, (j + 0.5) / N)) continue;
    const a = j * (N + 1) + i, b = a + 1, c = a + N + 2, d = a + N + 1;
    idx.push(a, b, c, a, c, d);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setAttribute('uv1', new THREE.Float32BufferAttribute(uv1, 2));
  geo.setIndex(idx); geo.computeVertexNormals();
  return geo;
}

export function mountRoomEditor(el, api) {
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(2, devicePixelRatio || 1));
  renderer.setClearColor(0x121212);
  el.append(renderer.domElement);
  renderer.domElement.style.display = 'block';
  const scene = new THREE.Scene();
  const cam = new THREE.PerspectiveCamera(50, 1, 0.05, 500);
  cam.position.set(6, 6, 10);
  scene.add(new THREE.AmbientLight(0xffffff, 1));
  const grid = new THREE.GridHelper(30, 30, 0x3a3a3a, 0x232323); scene.add(grid);
  const axes = new THREE.Group(); scene.add(axes);
  const orbit = new OrbitControls(cam, renderer.domElement);
  orbit.enableDamping = true; orbit.target.set(0, 1.2, 0);
  const tc = new TransformControls(cam, renderer.domElement);
  tc.setTranslationSnap(0.05); tc.setRotationSnap(5 * D2R); tc.setSize(0.8);
  scene.add(tc.getHelper ? tc.getHelper() : tc);
  tc.addEventListener('dragging-changed', (event) => { orbit.enabled = !event.value; if (!event.value) api.commit && api.commit(); });

  // the viewer: a head and a line to show where it stands
  const eyeG = new THREE.Group();
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.16, 20, 14), new THREE.MeshBasicMaterial({ color: 0xe0b84a }));
  head.userData.n = '@eye';
  const stem = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(0, -1, 0)]), new THREE.LineBasicMaterial({ color: 0xe0b84a, transparent: true, opacity: 0.5 }));
  eyeG.add(head, stem); scene.add(eyeG);

  let state = { surfs: [], eye: [0, 1.6, 3], info: {} }, selectedId = null, mode = 'translate';
  let tool = 'screens', contentTex = null, contentVideo = null, contentCopy = null;   // tool: 'screens' moves screens, 'content' works on the picture
  const groups = new Map();      // name -> { g, mesh, back, key }

  function place(gp, x) {
    gp.position.set(x.x, x.y, x.z);
    gp.rotation.set(x.pitch * D2R, x.yaw * D2R, x.roll * D2R, 'YXZ');
  }
  function sync(next) {
    state = next; need = true;
    const seen = new Set();
    state.surfs.forEach((x, i) => {
      seen.add(x.n);
      let o = groups.get(x.n);
      const world = next.geo[x.n] || screenGeometry(x);
      const cvr = contentTex && world.canvas;
      const key = JSON.stringify([!!cvr, cvr || 0, x.shape, x.w, x.h, x.bend, x.label, i, state.info[x.n] || '', selectedId === x.n, world.cut || null, world.cut ? [x.x, x.y, x.z, x.yaw, x.pitch, x.roll] : 0]);
      if (!o) {
        const g = new THREE.Group();
        const mesh = new THREE.Mesh(undefined, new THREE.MeshBasicMaterial({ side: THREE.FrontSide }));
        const back = new THREE.Mesh(undefined, new THREE.MeshBasicMaterial({ color: 0x1a1a1a, side: THREE.BackSide }));
        const edge = new THREE.LineSegments(undefined, new THREE.LineBasicMaterial({ color: 0xe0b84a }));
        mesh.userData.n = back.userData.n = x.n;
        g.add(mesh, back, edge); scene.add(g);
        o = { g, mesh, back, edge, key: '' };
        groups.set(x.n, o);
      }
      if (o.key !== key) {
        o.key = key;
        const geo = localGeometry(x, world, cvr);
        if (o.mesh.geometry) o.mesh.geometry.dispose();
        o.mesh.geometry = geo; o.back.geometry = geo;
        if (o.mesh.material.map && o.mesh.material.map !== contentTex) o.mesh.material.map.dispose();
        o.mesh.material.map = cvr ? contentTex : faceTexture(x, i, state.info[x.n], selectedId === x.n); o.mesh.material.needsUpdate = true;
        if (o.edge.geometry) o.edge.geometry.dispose();
        o.edge.geometry = new THREE.EdgesGeometry(geo, 30);
      }
      o.edge.visible = selectedId === x.n || (!!contentTex && tool === 'screens');
      if (!(tc.dragging && tc.object === o.g)) place(o.g, x);
    });
    for (const [n, o] of groups) if (!seen.has(n)) { scene.remove(o.g); o.mesh.geometry && o.mesh.geometry.dispose(); groups.delete(n); }
    if (!(tc.dragging && tc.object === eyeG)) eyeG.position.set(...state.eye);
    stem.geometry.setFromPoints([new THREE.Vector3(), new THREE.Vector3(0, -state.eye[1], 0)]);
    head.material.color.set(state.eyeAuto ? 0x8a7a4a : 0xe0b84a);
    attach();
  }
  function attach() {
    const o = selectedId === '@eye' ? { g: eyeG } : groups.get(selectedId);
    if (!o || tool === 'content') { tc.detach(); return; }
    const x = state.surfs.find((screen) => screen.n === selectedId);
    const m = selectedId === '@eye' ? 'translate' : mode;
    tc.setMode(m);
    tc.setSpace(m === 'rotate' ? 'local' : 'world');
    const curved = x && x.shape === 'curved';
    tc.showX = !(m === 'rotate' && curved); tc.showZ = !(m === 'rotate' && curved); tc.showY = true;
    if (tc.object !== o.g) tc.attach(o.g);
  }
  tc.addEventListener('objectChange', () => {
    const g = tc.object;
    if (g === eyeG) { api.change('@eye', { eye: [g.position.x, Math.max(0, g.position.y), g.position.z] }); return; }
    const n = [...groups].find(([, o]) => o.g === g);
    if (!n) return;
    const e = new THREE.Euler().setFromQuaternion(g.quaternion, 'YXZ');
    const r = (v) => Math.round(v * 1000) / 1000;
    api.change(n[0], { x: r(g.position.x), y: r(g.position.y), z: r(g.position.z), pitch: r(e.x / D2R), yaw: r(e.y / D2R), roll: r(e.z / D2R) });
  });

  // pick a screen (or the viewer) by clicking it
  const ray = new THREE.Raycaster();
  // working on the picture: a press on a screen goes to the canvas at that point, empty space still orbits
  const surfHit = (event) => {
    const bounds = renderer.domElement.getBoundingClientRect();
    ray.setFromCamera(new THREE.Vector2((event.clientX - bounds.left) / bounds.width * 2 - 1, -(event.clientY - bounds.top) / bounds.height * 2 + 1), cam);
    const h = ray.intersectObjects([...groups.values()].map((o) => o.mesh), false)[0];
    if (!h || !h.uv1) return null;
    // the screen's own (s, t) -> the canvas point, from its place on the canvas
    const screenName = h.object.userData.n, geometry = state.geo && state.geo[screenName] && state.geo[screenName].canvas;
    return geometry ? [geometry[0] + h.uv1.x * geometry[2], geometry[1] + (1 - h.uv1.y) * geometry[3]] : null;
  };
  let cdrag = null;
  const cev = (event, cuv) => ({ cuv, clientX: event.clientX, clientY: event.clientY, button: event.button, pointerId: event.pointerId, preventDefault() {} });
  renderer.domElement.addEventListener('pointerdown', (event) => {
    if (tool !== 'content' || event.button !== 0) return;
    const cuv = surfHit(event); if (!cuv) return;
    orbit.enabled = false; cdrag = cuv;
    try { renderer.domElement.setPointerCapture(event.pointerId); } catch (err) { /* ignore */ }
    api.contentDown && api.contentDown(cev(event, cuv));
  }, true);
  renderer.domElement.addEventListener('pointermove', (event) => {
    if (!cdrag) { if (tool === 'content') renderer.domElement.style.cursor = surfHit(event) ? 'move' : 'grab'; return; }
    const cuv = surfHit(event) || cdrag; cdrag = cuv;
    api.contentMove && api.contentMove(cev(event, cuv));
  });
  addEventListener('pointerup', (e) => { if (!cdrag) return; const cuv = cdrag; cdrag = null; orbit.enabled = true; api.contentUp && api.contentUp(cev(e, cuv)); });
  let down = null;
  renderer.domElement.addEventListener('pointerdown', (event) => { down = [event.clientX, event.clientY]; });
  renderer.domElement.addEventListener('pointerup', (event) => {
    if (tool === 'content') { down = null; return; }
    if (!down || Math.hypot(event.clientX - down[0], event.clientY - down[1]) > 4 || tc.dragging) { down = null; return; }
    down = null;
    if (tc.axis) return;    // a click on the gizmo itself
    const bounds = renderer.domElement.getBoundingClientRect();
    ray.setFromCamera(new THREE.Vector2((event.clientX - bounds.left) / bounds.width * 2 - 1, -(event.clientY - bounds.top) / bounds.height * 2 + 1), cam);
    const hits = ray.intersectObjects([head, ...[...groups.values()].flatMap((o) => [o.mesh, o.back])], false);
    api.select(hits.length ? hits[0].object.userData.n : null);
  });

  function frame() {
    cam.fov = 50; cam.updateProjectionMatrix();
    const box = new THREE.Box3();
    for (const o of groups.values()) box.expandByObject(o.g);
    box.expandByPoint(eyeG.position);
    if (box.isEmpty()) return;
    const c = box.getCenter(new THREE.Vector3()), sz = box.getSize(new THREE.Vector3()).length();
    orbit.target.copy(c);
    const dir = new THREE.Vector3(0.4, 0.32, 1).normalize();   // from the front, a little above: looking into the room
    cam.position.copy(c).addScaledVector(dir, Math.max(4, sz * 1.1));
    orbit.update();
  }
  // views from fixed directions
  function view(kind) {
    const t = orbit.target.clone(), d = cam.position.distanceTo(t);
    const dir = { front: [0, 0.15, 1], top: [0, 1, 0.001], side: [1, 0.15, 0], viewer: null }[kind];
    // from the viewer: a wide, roughly human view
    cam.fov = kind === 'viewer' ? 85 : 50; cam.updateProjectionMatrix();
    if (kind === 'viewer') { cam.position.copy(eyeG.position); orbit.target.copy(eyeG.position).add(new THREE.Vector3(0, 0, -1)); }
    else cam.position.copy(t).addScaledVector(new THREE.Vector3(...dir).normalize(), d);
    orbit.update();
  }

  let alive = true, w0 = 0, h0 = 0, need = true, copyAt = 0;
  orbit.addEventListener('change', () => { need = true; });
  tc.addEventListener('change', () => { need = true; });
  const loop = () => {
    if (!alive) return;
    // hidden (another tab, or Setup on Basic): wait without drawing, and carry on when it comes back
    if (!el.isConnected || !el.clientWidth) { requestAnimationFrame(loop); return; }
    const width = el.clientWidth, height = el.clientHeight;
    if (width !== w0 || height !== h0) { need = true; w0 = width; h0 = height; renderer.setSize(width, height, false); renderer.domElement.style.width = width + 'px'; renderer.domElement.style.height = height + 'px'; cam.aspect = width / Math.max(1, height); cam.updateProjectionMatrix(); }
    // draw only when something changed: the camera moving, an edit, or (at most 15 times a second) the live canvas
    if (orbit.update()) need = true;
    eyeG.visible = cam.position.distanceTo(eyeG.position) > 0.6;   // not in the way when looking from the viewer
    const nowT = performance.now();
    if (contentTex && contentVideo && contentVideo.width && nowT - copyAt > 66) {
      copyAt = nowT; need = true;
      if (contentCopy.width !== contentVideo.width || contentCopy.height !== contentVideo.height) {
        contentCopy.width = contentVideo.width; contentCopy.height = contentVideo.height; contentTex.dispose();
      }
      try { contentCopy.getContext('2d').drawImage(contentVideo, 0, 0); contentTex.needsUpdate = true; } catch (error) { /* the preview is reloading */ }
    }
    if (need || tc.dragging) { need = false; renderer.render(scene, cam); }
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
  function dispose() {
    alive = false; tc.detach(); tc.dispose(); orbit.dispose();
    for (const o of groups.values()) { o.mesh.geometry && o.mesh.geometry.dispose(); o.mesh.material.map && o.mesh.material.map.dispose(); }
    renderer.dispose(); renderer.domElement.remove();
  }
  return {
    sync, frame, view,
    select(n) { selectedId = n; for (const [k, o] of groups) o.edge.visible = k === n; sync(state); },
    setMode(m) { mode = m; attach(); },
    // show the live canvas on the screens (a <video> playing the preview's stream), or the labels again
    // src: the preview's canvas. It is copied every frame into a canvas of our own, which feeds the texture.
    setContent(src) {
      if (src === contentVideo) return;
      contentVideo = src;
      if (contentTex) contentTex.dispose();
      contentCopy = src ? document.createElement('canvas') : null;
      contentTex = src ? new THREE.CanvasTexture(contentCopy) : null;
      if (contentTex) { contentTex.colorSpace = THREE.SRGBColorSpace; contentTex.minFilter = THREE.LinearFilter; contentTex.generateMipmaps = false; }
      for (const o of groups.values()) o.key = '';
      sync(state);
    },
    setTool(t) { tool = t; renderer.domElement.style.cursor = ''; for (const o of groups.values()) o.key = ''; sync(state); },
    setSnap(on) { tc.setTranslationSnap(on ? 0.05 : null); tc.setRotationSnap(on ? 5 * D2R : null); },
    get dragging() { return tc.dragging; },
    dispose,
  };
}
