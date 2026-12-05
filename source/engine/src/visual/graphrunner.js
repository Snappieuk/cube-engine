// Runs a graph of nodes: works out each node in order, every frame, and gives the final picture.
import * as THREE from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { OPS, MAT_CODE, insOf } from '../ops.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { BLACK, MOUSE, RAD, explainShader, hexV, linHex, opFragment } from './layer.js';

// smooth 1D and 3D value noise for the CHOPs and SOPs (0..1)
const hash1 = (value) => { const x = Math.sin(value * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
const noise1 = (x) => { const i = Math.floor(x), fraction = x - i, u = fraction * fraction * (3 - 2 * fraction); return hash1(i) * (1 - u) + hash1(i + 1) * u; };
const hash3 = (x, y, z) => { const v = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return v - Math.floor(v); };
function noise3(x, y, z) {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
  const fx = x - ix, fy = y - iy, fz = z - iz, ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy), uz = fz * fz * (3 - 2 * fz);
  const mix = (a, b, amount) => a + (b - a) * amount;
  const corner = (dx, dy, dz) => hash3(ix + dx, iy + dy, iz + dz);
  return mix(mix(mix(corner(0, 0, 0), corner(1, 0, 0), ux), mix(corner(0, 1, 0), corner(1, 1, 0), ux), uy), mix(mix(corner(0, 0, 1), corner(1, 0, 1), ux), mix(corner(0, 1, 1), corner(1, 1, 1), ux), uy), uz);
}
const EQUI = /* glsl */`
precision highp float;
uniform samplerCube uCube; uniform mat3 uRot; varying vec2 vUv;
void main(){
  float lon = (vUv.x - 0.5) * 6.2831853, lat = (vUv.y - 0.5) * 3.14159265;
  vec3 d = uRot * vec3(cos(lat) * sin(lon), sin(lat), -cos(lat) * cos(lon));
  gl_FragColor = vec4(textureCube(uCube, d).rgb, 1.0);
}`;

const MAT_VERT = `varying vec3 vN, vP; varying vec2 vUv;
void main(){ vUv = uv; vec4 wp = modelMatrix * vec4(position, 1.0); vP = wp.xyz; vN = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * viewMatrix * wp; }`;
const MAT_HEAD = `precision highp float;
uniform float uTime; uniform sampler2D uIn0; varying vec3 vN, vP; varying vec2 vUv;
const float PI = 3.14159265;
float lit(vec3 n){ return max(dot(normalize(n), normalize(vec3(0.5, 0.8, 0.6))), 0.0); }
float rim(vec3 n, vec3 p){ return pow(1.0 - max(dot(normalize(n), normalize(cameraPosition - p)), 0.0), 2.0); }
vec4 tex0(vec2 q){ return texture2D(uIn0, q); }
float h31(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float vnoise(vec3 x){ vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(h31(i), h31(i + vec3(1,0,0)), f.x), mix(h31(i + vec3(0,1,0)), h31(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(h31(i + vec3(0,0,1)), h31(i + vec3(1,0,1)), f.x), mix(h31(i + vec3(0,1,1)), h31(i + vec3(1,1,1)), f.x), f.y), f.z); }`;
const MAT_MAIN = `void main(){ vec3 n = normalize(vN); if(!gl_FrontFacing) n = -n; gl_FragColor = vec4(surface(n, vP, vUv, uTime), 1.0); }`;

export function createGraphRunner() {
  // what the functions below share
  const shared = {};
  shared.runner = { mats: new Map(), rts: new Map(), quad: new FullScreenQuad(null), errors: {}, out: null,
    chops: new Map(), sops: new Map(), mat3: new Map(), meshes: new Map(), cams: new Map(), lights: new Map(), scenes: new Map(),
    lastT: null, histT: 0, cookAllUntil: 0, graph: null, nodes: new Map() };
  shared.vert = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
  const compMat = new THREE.ShaderMaterial({ uniforms: { uA: { value: BLACK }, uB: { value: BLACK }, uOp: { value: 1 }, uMode: { value: 0 } }, vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: 'uniform sampler2D uA, uB; uniform float uOp; uniform int uMode; varying vec2 vUv; void main(){ vec3 a = texture2D(uA, vUv).rgb, b = texture2D(uB, vUv).rgb; vec3 o = uMode == 1 ? a + b : uMode == 2 ? 1.0 - (1.0 - a) * (1.0 - b) : b; gl_FragColor = vec4(mix(a, o, uOp), 1.0); }', depthTest: false, depthWrite: false });
  const equiMat = new THREE.ShaderMaterial({ uniforms: { uCube: { value: null }, uRot: { value: new THREE.Matrix3() } }, vertexShader: shared.vert, fragmentShader: EQUI, depthTest: false, depthWrite: false });

  // draws the graph; the picture of the Out node is returned
  shared.runner.run = (renderer, graph, visual, width, height, time, clip, level) => {
    const nodes = new Map((graph.nodes || []).map((node) => [node.id, node])), links = graph.links || [];
    shared.runner.graph = graph; shared.runner.nodes = nodes;
    const dt = shared.runner.lastT === null ? 0 : Math.max(0, Math.min(0.25, time - shared.runner.lastT)); shared.runner.lastT = time;
    const room = visual.fill !== 'box';
    // which node feeds each port, and which CHOP drives each setting
    const feed = new Map(), drive = new Map();
    for (const link of links) {
      const a = nodes.get(link.from); if (!a || !nodes.has(link.to)) continue;
      if (link.param) { if (famOf(shared, a) === 'CHOP') drive.set(link.to + '|' + link.param, a); }
      else feed.set(link.to + '|' + (link.port | 0), a);
    }
    const inputOf = (node, k) => { const a = feed.get(node.id + '|' + k); return a && outOf(shared, a) === insOf(node)[k] ? a : null; };
    // ---- CHOPs
    const val = new Map();
    const paramOf = (node, k) => {
      const driver = drive.get(node.id + '|' + k);
      if (driver) { const v = chop(driver); if (Number.isFinite(v)) return v; }
      const param = OPS[node.type].params.find((x) => x.k === k);
      const v = node.params && node.params[k] !== undefined ? node.params[k] : param ? param.def : 0;
      return param && param.type === 'num' ? +v : v;
    };
    function chop(node) {
      if (val.has(node.id)) return val.get(node.id);
      val.set(node.id, 0);   // a loop reads 0
      let st = shared.runner.chops.get(node.id); if (!st || st.type !== node.type) { st = { type: node.type, v: 0, hist: [] }; shared.runner.chops.set(node.id, st); }
      const inV = (k) => { const a = inputOf(node, k); return a ? chop(a) : null; };
      let v = 0;
      switch (node.type) {
        case 'constant': v = paramOf(node, 'value'); break;
        case 'lfo': {
          const ph = time * paramOf(node, 'rate') + paramOf(node, 'phase'), phase = ph - Math.floor(ph);
          const wv = [Math.sin(ph * 2 * Math.PI), 1 - 4 * Math.abs(((ph + 0.25) % 1 + 1) % 1 - 0.5), phase * 2 - 1, phase < 0.5 ? 1 : -1, phase < 0.1 ? 1 : 0][paramOf(node, 'wave') | 0] || 0;
          v = paramOf(node, 'offset') + paramOf(node, 'amp') * wv; break;
        }
        case 'noisechop': { const x = time * paramOf(node, 'speed') + paramOf(node, 'seed') * 17.31; v = paramOf(node, 'offset') + paramOf(node, 'amp') * ((noise1(x) * 0.7 + noise1(x * 2.1 + 5) * 0.3) * 2 - 1); break; }
        case 'mousein': { const mouseValue = MOUSE[(paramOf(node, 'axis') | 0) ? 1 : 0]; v = (paramOf(node, 'range') | 0) ? mouseValue * 2 - 1 : mouseValue; break; }
        case 'audioin': v = (level || 0) * paramOf(node, 'gain'); break;
        case 'timer': { const span = Math.max(0.1, paramOf(node, 'length')); v = ((time * paramOf(node, 'rate')) % span) / span; break; }
        case 'math': {
          const a = inV(0), b = inV(1), comb = paramOf(node, 'comb') | 0;
          if (a === null && b === null) v = 0;
          else if (a === null || b === null) v = a === null ? b : a;
          else v = [a + b, a - b, a * b, Math.max(a, b), Math.min(a, b)][comb];
          const f0 = paramOf(node, 'from0'), f1 = paramOf(node, 'from1');
          if (f1 !== f0) v = (v - f0) / (f1 - f0) * (paramOf(node, 'to1') - paramOf(node, 'to0')) + paramOf(node, 'to0');
          break;
        }
        case 'lag': { const x = inV(0) ?? 0, rate = x > st.v ? paramOf(node, 'up') : paramOf(node, 'down'); st.v = rate <= 0 ? x : st.v + (x - st.v) * (1 - Math.exp(-dt / rate)); v = st.v; break; }
        case 'speed': { st.v += (inV(0) ?? 0) * dt; const limit = paramOf(node, 'limit'); if (limit > 0) st.v = ((st.v % limit) + limit) % limit; v = st.v; break; }
      }
      if (!Number.isFinite(v)) v = 0;
      st.last = v;
      val.set(node.id, v);
      return v;
    }
    for (const node of nodes.values()) if (famOf(shared, node) === 'CHOP') chop(node);
    shared.runner.histT += dt;
    if (shared.runner.histT >= 1 / 30) { shared.runner.histT = 0; for (const node of nodes.values()) { const st = shared.runner.chops.get(node.id); if (st) { st.hist.push(st.last); if (st.hist.length > 120) st.hist.shift(); } } }

    // ---- SOPs: shapes, rebuilt only when their settings change
    const sopMemo = new Map();
    function sop(node) {
      if (sopMemo.has(node.id)) return sopMemo.get(node.id);
      sopMemo.set(node.id, null);
      const op = OPS[node.type];
      const ins = op.ins.map((_, k) => { const a = inputOf(node, k); return a ? sop(a) : null; });
      const vals = op.params.map((param) => paramOf(node, param.k));
      const key = JSON.stringify([node.type, vals, ins.map((x) => x && x.key), node.type === 'noisesop' && paramOf(node, 'speed') ? Math.round(time * 30) : 0]);
      let event = shared.runner.sops.get(node.id);
      if (!event || event.key !== key) {
        let geo = null;
        try { geo = buildSop(node.type, (k) => vals[op.params.findIndex((param) => param.k === k)], ins.map((x) => x && x.geo), time); } catch (err) { shared.runner.errors[node.id] = String(err.message || err); }
        if (event && event.geo) event.geo.dispose();
        event = geo ? { key, geo } : { key, geo: null };
        shared.runner.sops.set(node.id, event);
      }
      const result = event.geo ? event : null;
      sopMemo.set(node.id, result);
      return result;
    }
    // ---- MATs
    const matMemo = new Map();
    function mat(node) {
      if (matMemo.has(node.id)) return matMemo.get(node.id);
      matMemo.set(node.id, null);
      if (node.type === 'glslmat') { const cm = customMat(node); matMemo.set(node.id, cm); return cm; }
      let material3 = shared.runner.mat3.get(node.id);
      const want = node.type === 'phong' ? 'MeshPhongMaterial' : 'MeshBasicMaterial';
      if (!material3 || material3.type !== want) { if (material3) material3.dispose(); material3 = new THREE[want]({ side: THREE.DoubleSide }); shared.runner.mat3.set(node.id, material3); }
      linHex(material3.color, paramOf(node, 'col'));
      material3.wireframe = (paramOf(node, 'wire') | 0) === 1;
      if (node.type === 'phong') { linHex(material3.specular, paramOf(node, 'spec')); linHex(material3.emissive, paramOf(node, 'emit')); material3.shininess = paramOf(node, 'shine'); }
      else { material3.opacity = paramOf(node, 'alpha'); material3.transparent = material3.opacity < 1; }
      const src = inputOf(node, 0), map = src ? top(src) : null;
      if ((material3.map || null) !== map) { material3.map = map; material3.needsUpdate = true; }
      matMemo.set(node.id, material3);
      return material3;
    }
    // a surface the user writes in GLSL. It is compiled once per change of code, and a broken one shows as dark red.
    function customMat(node) {
      const code = (node.params && node.params.code) || MAT_CODE;
      let entry = shared.runner.mat3.get(node.id);
      if (!entry || entry.code !== code) {
        if (entry && entry.dispose) entry.dispose();
        const material = new THREE.ShaderMaterial({ uniforms: { uTime: { value: 0 }, uIn0: { value: BLACK } }, vertexShader: MAT_VERT, fragmentShader: MAT_HEAD + '\n// ---- your code ----\n' + code + '\n// ---- end of your code ----\n' + MAT_MAIN, side: THREE.DoubleSide });
        material.code = code; material.err = '';
        const prev = renderer.debug.onShaderError;
        renderer.debug.onShaderError = (gl, program, vs, fs) => {
          const log = (gl.getShaderInfoLog(fs) || '') + (gl.getProgramInfoLog(program) || '');
          const src = (gl.getShaderSource(fs) || '').split('\n'), start = src.findIndex((ln) => ln.includes('---- your code ----')) + 2;
          material.err = explainShader(log, start);
        };
        try { const probe = new THREE.WebGLRenderTarget(4, 4), sc = new THREE.Scene(), cam = new THREE.PerspectiveCamera(); sc.add(new THREE.Mesh(pv.ball, material)); const k = renderer.getRenderTarget(); renderer.setRenderTarget(probe); renderer.render(sc, cam); renderer.setRenderTarget(k); probe.dispose(); } catch (err) { material.err = material.err || String(err.message || err); }
        renderer.debug.onShaderError = prev;
        shared.runner.mat3.set(node.id, material); entry = material;
      }
      if (entry.err) { shared.runner.errors[node.id] = entry.err; return shared.runner.badMat || (shared.runner.badMat = new THREE.MeshBasicMaterial({ color: 0x400404 })); }
      entry.uniforms.uTime.value = time;
      const src = inputOf(node, 0); entry.uniforms.uIn0.value = (src && top(src)) || BLACK;
      entry.wireframe = (paramOf(node, 'wire') | 0) === 1;
      return entry;
    }
    // ---- COMPs
    const defMat = shared.runner.defMat || (shared.runner.defMat = new THREE.MeshPhongMaterial({ color: 0xbfbfbf, side: THREE.DoubleSide }));
    function geoComp(node) {
      const input = inputOf(node, 0), shape = input ? sop(input) : null;
      if (!shape) return null;
      const mn = inputOf(node, 1), material = mn ? mat(mn) : defMat;
      let mesh = shared.runner.meshes.get(node.id); if (!mesh) { mesh = new THREE.Mesh(); shared.runner.meshes.set(node.id, mesh); }
      mesh.geometry = shape.geo; mesh.material = material || defMat;
      const pos = new THREE.Vector3(paramOf(node, 'tx'), paramOf(node, 'ty'), paramOf(node, 'tz'));
      if ((paramOf(node, 'face') | 0) === 1) {
        // turn so the shape's up (its Y axis) points the way it is moving, smoothly, rolling with Spin Y
        const prev = mesh.userData.prev, vel = prev ? pos.clone().sub(prev) : null;
        if (vel && vel.lengthSq() > 1e-10) { const vectors = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), vel.normalize()); mesh.userData.face = (mesh.userData.face || vectors.clone()).slerp(vectors, 0.15); }
        mesh.userData.prev = pos.clone();
        const roll = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), (paramOf(node, 'ry') + paramOf(node, 'spiny') * time) * RAD);
        mesh.quaternion.copy(mesh.userData.face || new THREE.Quaternion()).multiply(roll);
      } else mesh.rotation.set((paramOf(node, 'rx') + paramOf(node, 'spinx') * time) * RAD, (paramOf(node, 'ry') + paramOf(node, 'spiny') * time) * RAD, paramOf(node, 'rz') * RAD);
      mesh.position.copy(pos);
      mesh.scale.setScalar(paramOf(node, 's'));
      return mesh;
    }
    function camComp(node) {
      let camera = shared.runner.cams.get(node.id); if (!camera) { camera = new THREE.PerspectiveCamera(50, 1, 0.05, 2000); shared.runner.cams.set(node.id, camera); }
      const a = paramOf(node, 'orbit') * time * RAD, x = paramOf(node, 'tx'), z = paramOf(node, 'tz');
      camera.position.set(x * Math.cos(a) + z * Math.sin(a), paramOf(node, 'ty'), -x * Math.sin(a) + z * Math.cos(a));
      camera.fov = paramOf(node, 'fov'); if (camera.position.lengthSq() > 1e-6) camera.lookAt(0, 0, 0); else camera.rotation.set(0, 0, 0); camera.updateMatrixWorld();   // a camera in the middle looks ahead
      return camera;
    }
    function lightComp(node) {
      const kind = (paramOf(node, 'kind') | 0) ? 'DirectionalLight' : 'PointLight';
      let light = shared.runner.lights.get(node.id); if (!light || light.type !== kind) { light = new THREE[kind](0xffffff, 1); if (light.isPointLight) light.decay = 0; shared.runner.lights.set(node.id, light); }
      linHex(light.color, paramOf(node, 'col')); light.intensity = paramOf(node, 'dimmer') * Math.PI;
      light.position.set(paramOf(node, 'tx'), paramOf(node, 'ty'), paramOf(node, 'tz'));
      return light;
    }
    // ---- TOPs
    const topMemo = new Map();
    const keep = renderer.getRenderTarget();
    function render3d(node) {
      let scene = shared.runner.scenes.get(node.id);
      if (!scene) { scene = { scene: new THREE.Scene(), amb: new THREE.AmbientLight(0xffffff, 0.15), head: new THREE.DirectionalLight(0xffffff, Math.PI), cam: new THREE.PerspectiveCamera(50, 1, 0.05, 2000), cube: null, cubeCam: null }; scene.cam.position.set(0, 0, 5); scene.cam.lookAt(0, 0, 0); shared.runner.scenes.set(node.id, scene); }
      const sc = scene.scene;
      sc.clear();
      sc.background = linHex(new THREE.Color(), paramOf(node, 'bg'));
      scene.amb.intensity = paramOf(node, 'ambient') * Math.PI; sc.add(scene.amb);
      for (let k = 0; k < 3; k++) { const input = inputOf(node, k), mesh = input && geoComp(input); if (mesh) sc.add(mesh); }
      const cn = inputOf(node, 3), cam = cn ? camComp(cn) : scene.cam;
      let lit = false;
      for (let k = 4; k < 6; k++) { const ln = inputOf(node, k); if (ln) { sc.add(lightComp(ln)); lit = true; } }
      if (!lit) { scene.head.position.copy(cam.position).add(new THREE.Vector3(1, 2, 0)); sc.add(scene.head); }
      const view = paramOf(node, 'view') | 0, pano = view === 2 || (view === 0 && room);
      const buffers = rtFor(shared, node.id, width, height, false, !pano);
      buffers.a.scissorTest = false; buffers.cur = 'a';
      if (pano) {
        const size = Math.max(128, Math.min(1024, 2 ** Math.round(Math.log2(height * 0.6))));
        if (!scene.cube || scene.cube.width !== size) { if (scene.cube) scene.cube.dispose(); scene.cube = new THREE.WebGLCubeRenderTarget(size, { type: THREE.HalfFloatType }); scene.cubeCam = new THREE.CubeCamera(0.05, 2000, scene.cube); }
        scene.cubeCam.position.copy(cam.position);
        scene.cubeCam.update(renderer, sc);
        equiMat.uniforms.uCube.value = scene.cube.texture;
        equiMat.uniforms.uRot.value.setFromMatrix4(cam.matrixWorld);
        shared.runner.quad.material = equiMat; renderer.setRenderTarget(buffers.a); shared.runner.quad.render(renderer);
      } else {
        cam.aspect = width / height; cam.updateProjectionMatrix();
        renderer.setRenderTarget(buffers.a); renderer.render(sc, cam);
      }
      return buffers.a.texture;
    }
    function top(node) {
      if (topMemo.has(node.id)) return topMemo.get(node.id);
      topMemo.set(node.id, null);
      const op = OPS[node.type];
      let tex;
      if (node.type === 'render') tex = render3d(node);
      else {
        let material = matFor(shared, renderer, node.type, node.type === 'code' ? (node.params && node.params.code) || '' : '');
        if (material.err) { shared.runner.errors[node.id] = material.err; material = matFor(shared, renderer, 'solid', ''); material.mat.uniforms.u_c1.value.set(0.25, 0.02, 0.02); }
        const nIns = insOf(node).length;
        const ins = [0, 1].map((k) => { const a = k < nIns ? inputOf(node, k) : null; return a ? top(a) : null; });
        const extra = node.type === 'mix' ? Array.from({ length: Math.max(0, nIns - 2) }, (_, k) => { const a = inputOf(node, k + 2); return a ? top(a) : null; }) : [];
        const u = material.mat.uniforms;
        u.uTime.value = time; u.uAspect.value = width / height; u.uLevel.value = level || 0; u.uRoom.value = room ? 1 : 0; u.uRes.value.set(width, height);
        if (u.uC1) { u.uC1.value.copy(hexV(visual.c1 || '#0a1428')); u.uC2.value.copy(hexV(visual.c2 || '#2a6db0')); u.uC3.value.copy(hexV(visual.c3 || '#f0a860')); }
        if (!material.err) for (const param of op.params || []) {
          if (param.type === 'code') continue;
          const v = paramOf(node, param.k);
          if (param.type === 'col') u['u_' + param.k].value.copy(hexV(v)); else u['u_' + param.k].value = param.type === 'seg' ? (v | 0) : +v;
        }
        if (node.type === 'out' && u.u_gain) u.u_gain.value = 0.25 + ((visual.intensity ?? 60) / 100) * 1.25;
        u.uIn0.value = ins[0] || BLACK; u.uIn1.value = ins[1] || BLACK;
        const buffers = rtFor(shared, node.id, width, height, node.type === 'feedback');
        let target;
        if (node.type === 'feedback') { const prevT = buffers[buffers.cur]; const nx = buffers.cur === 'a' ? 'b' : 'a'; u.uPrev.value = prevT.texture; target = buffers[nx]; buffers.cur = nx; }
        else { u.uPrev.value = BLACK; target = buffers.a; buffers.cur = 'a'; }
        if (clip) { target.scissor.set(Math.floor(clip[0] * width), Math.floor(clip[1] * height), Math.ceil((clip[2] - clip[0]) * width) + 2, Math.ceil((clip[3] - clip[1]) * height) + 2); target.scissorTest = true; } else target.scissorTest = false;
        shared.runner.quad.material = material.mat;
        renderer.setRenderTarget(target);
        shared.runner.quad.render(renderer);
        tex = target.texture;
        // a Mix with more than two inputs: each further picture is mixed onto the result so far
        if (extra.some(Boolean)) {
          const foldBuffers = rtFor(shared, node.id + '#fold', width, height, true);
          for (const t2 of extra) {
            if (!t2) continue;
            const nx = foldBuffers.cur === 'a' ? 'b' : 'a';
            u.uIn0.value = tex; u.uIn1.value = t2;
            foldBuffers[nx].scissorTest = target.scissorTest; foldBuffers[nx].scissor.copy(target.scissor);
            renderer.setRenderTarget(foldBuffers[nx]); shared.runner.quad.render(renderer);
            foldBuffers.cur = nx; tex = foldBuffers[nx].texture;
          }
          topMemo.set(node.id, tex);
        }
      }
      topMemo.set(node.id, tex);
      return tex;
    }
    shared.runner.errors = {};
    // every Out that is switched on, laid on top of each other in order (left to right, then top to bottom)
    const outs = [...nodes.values()].filter((node) => node.type === 'out').sort((a, b) => a.x - b.x || a.y - b.y);
    const live = outs.filter((node) => (paramOf(node, 'show') | 0) === 0);
    for (const node of live) top(node);
    let outTex = null;
    if (live.length === 1 && paramOf(live[0], 'opacity') >= 1 && (paramOf(live[0], 'blend') | 0) === 0) outTex = topMemo.get(live[0].id);
    else if (live.length) {
      const composite = rtFor(shared, '__comp', width, height, true);
      let acc = BLACK;
      for (const node of live) {
        const nx = composite.cur === 'a' ? 'b' : 'a';
        compMat.uniforms.uA.value = acc; compMat.uniforms.uB.value = topMemo.get(node.id) || BLACK;
        compMat.uniforms.uOp.value = paramOf(node, 'opacity'); compMat.uniforms.uMode.value = paramOf(node, 'blend') | 0;
        composite[nx].scissorTest = false; shared.runner.quad.material = compMat; renderer.setRenderTarget(composite[nx]); shared.runner.quad.render(renderer);
        composite.cur = nx; acc = composite[nx].texture;
      }
      outTex = acc;
    }
    // while the node editor is watching, everything cooks so every node has a picture
    if (performance.now() < shared.runner.cookAllUntil) for (const node of nodes.values()) {
      const fam = famOf(shared, node);
      if (fam === 'TOP') top(node); else if (fam === 'SOP') sop(node); else if (fam === 'MAT') mat(node); else if (node.type === 'geo') geoComp(node);
    }
    renderer.setRenderTarget(keep);
    // forget what belongs to nodes that are gone
    for (const [id, buffers] of [...shared.runner.rts]) if (!nodes.has(id.split('#')[0]) && id !== '__comp') { buffers.a.dispose(); if (buffers.b) buffers.b.dispose(); shared.runner.rts.delete(id); }
    for (const [id, sopEntry] of [...shared.runner.sops]) if (!nodes.has(id)) { if (sopEntry.geo) sopEntry.geo.dispose(); shared.runner.sops.delete(id); }
    for (const [id, material] of [...shared.runner.mat3]) if (!nodes.has(id)) { material.dispose(); shared.runner.mat3.delete(id); }
    for (const [id, sceneEntry] of [...shared.runner.scenes]) if (!nodes.has(id)) { if (sceneEntry.cube) sceneEntry.cube.dispose(); shared.runner.scenes.delete(id); }
    for (const store of [shared.runner.chops, shared.runner.meshes, shared.runner.cams, shared.runner.lights]) for (const id of [...store.keys()]) if (!nodes.has(id)) store.delete(id);
    shared.runner.out = outTex; shared.runner.topTex = topMemo;
    return shared.runner.out;
  };

  // small pictures of every node for the editor, and the recent values of every CHOP
  let thumbRT = null;
  const copyMat = new THREE.ShaderMaterial({ uniforms: { uT: { value: null } }, vertexShader: shared.vert, fragmentShader: 'uniform sampler2D uT; varying vec2 vUv; void main(){ gl_FragColor = vec4(texture2D(uT, vUv).rgb, 1.0); }', depthTest: false, depthWrite: false });
  const pv = { scene: new THREE.Scene(), cam: new THREE.PerspectiveCamera(35, 2, 0.01, 1000), mesh: new THREE.Mesh(), ball: new THREE.SphereGeometry(1, 32, 20),
    wire: new THREE.MeshBasicMaterial({ color: 0xd0d0d0, wireframe: true }), key: new THREE.DirectionalLight(0xffffff, 2.6), amb: new THREE.AmbientLight(0xffffff, 0.6) };
  pv.scene.background = new THREE.Color(0x101010); pv.scene.add(pv.mesh, pv.key, pv.amb);
  let bigRT = null;
  // every picture is drawn into one atlas and read back in a single readPixels, which keeps big thumbnails cheap.
  // only: the ids the editor can see (others are skipped)
  shared.runner.thumbs = (renderer, tw, th, bw, bh, only) => {
    shared.runner.cookAllUntil = performance.now() + 1500;
    const want = (id) => shared.runner.nodes.has(id) && (!only || only.includes(id));
    const chops = {}, list = [];
    for (const [id] of shared.runner.rts) if (want(id)) list.push({ id, kind: 'top' });
    for (const node of shared.runner.nodes.values()) {
      if (!want(node.id)) continue;
      const family = OPS[node.type] ? OPS[node.type].fam : '';
      if (family === 'CHOP') { const st = shared.runner.chops.get(node.id); if (st) chops[node.id] = { v: st.last || 0, hist: st.hist.slice() }; continue; }
      let geo = null, entry = null;
      if (family === 'SOP') { const sop = shared.runner.sops.get(node.id); geo = sop && sop.geo; entry = pv.wire; }
      else if (family === 'MAT') { geo = pv.ball; entry = shared.runner.mat3.get(node.id); }
      else if (node.type === 'geo') { const me = shared.runner.meshes.get(node.id); if (me && me.geometry) { geo = me.geometry; entry = me.material; } }
      if (geo && entry && !entry.err) list.push({ id: node.id, kind: '3d', geo, m: entry });
    }
    const out = {}, keep = renderer.getRenderTarget();
    if (list.length) {
      const cols = Math.max(1, Math.min(list.length, Math.floor(4096 / tw))), rows = Math.ceil(list.length / cols);
      const sheetWidth = cols * tw, sheetHeight = rows * th;
      if (!thumbRT || thumbRT.width !== sheetWidth || thumbRT.height !== sheetHeight) { if (thumbRT) thumbRT.dispose(); thumbRT = new THREE.WebGLRenderTarget(sheetWidth, sheetHeight, { depthBuffer: true }); }
      renderer.setRenderTarget(thumbRT); renderer.setClearColor(0x000000, 1); renderer.clear();
      const spin = performance.now() / 1000 * 0.5;
      list.forEach((it, i) => {
        const x = (i % cols) * tw, y = Math.floor(i / cols) * th;
        thumbRT.viewport.set(x, y, tw, th); thumbRT.scissor.set(x, y, tw, th); thumbRT.scissorTest = true;
        renderer.setRenderTarget(thumbRT);
        if (it.kind === 'top') { const buffers = shared.runner.rts.get(it.id); copyMat.uniforms.uT.value = (shared.runner.topTex && shared.runner.topTex.get(it.id)) || buffers[buffers.cur].texture; shared.runner.quad.material = copyMat; shared.runner.quad.render(renderer); return; }
        const geo = it.geo; if (!geo.boundingSphere) geo.computeBoundingSphere();
        const bs = geo.boundingSphere, radius = Math.max(0.01, bs.radius);
        pv.mesh.geometry = geo; pv.mesh.material = it.m;
        pv.mesh.position.copy(bs.center).multiplyScalar(-1); pv.mesh.rotation.set(0, 0, 0);
        const distance = radius / Math.sin(17.5 * RAD) * 1.05;
        pv.cam.aspect = tw / th; pv.cam.position.set(Math.sin(spin) * distance * 0.85, distance * 0.35, Math.cos(spin) * distance * 0.85); pv.cam.lookAt(0, 0, 0); pv.cam.updateProjectionMatrix();
        pv.key.position.copy(pv.cam.position).add(new THREE.Vector3(radius, radius * 2, 0));
        renderer.render(pv.scene, pv.cam);
      });
      thumbRT.scissorTest = false; thumbRT.viewport.set(0, 0, sheetWidth, sheetHeight);
      const all = new Uint8Array(sheetWidth * sheetHeight * 4);
      renderer.readRenderTargetPixels(thumbRT, 0, 0, sheetWidth, sheetHeight, all);
      list.forEach((it, i) => {
        const x = (i % cols) * tw, y = Math.floor(i / cols) * th, data = new Uint8Array(tw * th * 4);
        for (let row = 0; row < th; row++) data.set(all.subarray(((y + row) * sheetWidth + x) * 4, ((y + row) * sheetWidth + x + tw) * 4), row * tw * 4);
        out[it.id] = { w: tw, h: th, data };
      });
    }
    pv.mesh.geometry = pv.ball; pv.mesh.material = pv.wire;
    // a bigger picture of what Out shows, for the viewer in the editor
    let big = null;
    if (bw && bh && shared.runner.out) {
      if (!bigRT || bigRT.width !== bw || bigRT.height !== bh) { if (bigRT) bigRT.dispose(); bigRT = new THREE.WebGLRenderTarget(bw, bh, { depthBuffer: false }); }
      copyMat.uniforms.uT.value = shared.runner.out; shared.runner.quad.material = copyMat; renderer.setRenderTarget(bigRT); shared.runner.quad.render(renderer);
      const data = new Uint8Array(bw * bh * 4); renderer.readRenderTargetPixels(bigRT, 0, 0, bw, bh, data); big = { w: bw, h: bh, data };
    }
    renderer.setRenderTarget(keep);
    return { thumbs: out, chops, big };
  };
  shared.runner.dispose = () => {
    for (const buffers of shared.runner.rts.values()) { buffers.a.dispose(); if (buffers.b) buffers.b.dispose(); }
    for (const entry of shared.runner.mats.values()) entry.mat.dispose();
    for (const sop of shared.runner.sops.values()) if (sop.geo) sop.geo.dispose();
    for (const material of shared.runner.mat3.values()) material.dispose();
    for (const sceneEntry of shared.runner.scenes.values()) if (sceneEntry.cube) sceneEntry.cube.dispose();
    shared.runner.quad.dispose(); copyMat.dispose(); equiMat.dispose(); compMat.dispose(); pv.ball.dispose(); pv.wire.dispose(); if (shared.runner.defMat) shared.runner.defMat.dispose(); if (thumbRT) thumbRT.dispose(); if (bigRT) bigRT.dispose();
  };
  return shared.runner;
}

function matFor(shared, renderer, type, code) {
  const key = type === 'code' ? 'code:' + code : type;
  if (shared.runner.mats.has(key)) return shared.runner.mats.get(key);
  const op = OPS[type];
  const uniforms = { uTime: { value: 0 }, uAspect: { value: 1 }, uLevel: { value: 0 }, uRoom: { value: 1 }, uRes: { value: new THREE.Vector2(1, 1) }, uIn0: { value: BLACK }, uIn1: { value: BLACK }, uPrev: { value: BLACK }, uC1: { value: new THREE.Vector3() }, uC2: { value: new THREE.Vector3() }, uC3: { value: new THREE.Vector3() } };
  for (const param of op.params || []) if (param.type !== 'code') uniforms['u_' + param.k] = { value: param.type === 'col' ? hexV(param.def) : param.type === 'seg' ? 0 : param.def };
  const mat = new THREE.ShaderMaterial({ uniforms, vertexShader: shared.vert, fragmentShader: opFragment(type, code), depthTest: false, depthWrite: false });
  let err = '';
  const prev = renderer.debug.onShaderError;
  renderer.debug.onShaderError = (gl, program, vs, fs) => {
    const log = (gl.getShaderInfoLog(fs) || '') + (gl.getProgramInfoLog(program) || '');
    const src = (gl.getShaderSource(fs) || '').split('\n');
    const start = src.findIndex((ln) => ln.includes('---- your code ----')) + 2;
    err = explainShader(log, start);
  };
  try { const probe = new THREE.WebGLRenderTarget(4, 4); const keep = renderer.getRenderTarget(); renderer.setRenderTarget(probe); shared.runner.quad.material = mat; shared.runner.quad.render(renderer); renderer.setRenderTarget(keep); probe.dispose(); } catch (error) { err = err || String(error.message || error); }
  renderer.debug.onShaderError = prev;
  const entry = { mat, err };
  shared.runner.mats.set(key, entry);
  return entry;
}

function rtFor(shared, id, width, height, two, depth) {
  let buffers = shared.runner.rts.get(id);
  if (buffers && (buffers.w !== width || buffers.h !== height || !!buffers.depth !== !!depth)) { buffers.a.dispose(); if (buffers.b) buffers.b.dispose(); buffers = null; }
  if (!buffers) {
    const mk = () => { const target = new THREE.WebGLRenderTarget(width, height, { depthBuffer: !!depth, generateMipmaps: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, type: THREE.HalfFloatType }); target.texture.wrapS = THREE.RepeatWrapping; target.texture.wrapT = THREE.RepeatWrapping; return target; };
    buffers = { a: mk(), b: two ? mk() : null, w: width, h: height, cur: 'a', depth: !!depth };
    shared.runner.rts.set(id, buffers);
  }
  if (two && !buffers.b) buffers.b = new THREE.WebGLRenderTarget(width, height, { depthBuffer: false, generateMipmaps: false, type: THREE.HalfFloatType });
  return buffers;
}

function famOf(shared, node) { return OPS[node.type] ? OPS[node.type].fam : ''; }

function outOf(shared, node) { return OPS[node.type] ? OPS[node.type].out : null; }

// builds a SOP's shape. v(key) reads a setting, ins are the wired shapes
function buildSop(type, v, ins, time) {
  const first = ins[0];
  switch (type) {
    case 'sphere': return new THREE.SphereGeometry(v('r'), v('cols') | 0, v('rows') | 0);
    case 'box': { const divisions = Math.max(1, v('div') | 0); return new THREE.BoxGeometry(v('sx'), v('sy'), v('sz'), divisions, divisions, divisions); }
    case 'torus': return new THREE.TorusGeometry(v('r'), v('thick'), v('rows') | 0, v('cols') | 0);
    case 'grid': return new THREE.PlaneGeometry(v('sx'), v('sy'), v('cols') | 0, v('rows') | 0);
    case 'tube': return new THREE.CylinderGeometry(v('r'), v('r'), v('h'), v('cols') | 0, v('rows') | 0, true);
    case 'circle': return new THREE.CircleGeometry(v('r'), v('div') | 0);
    case 'cone': return new THREE.ConeGeometry(v('r'), v('h'), v('cols') | 0, v('rows') | 0);
    case 'xformsop': {
      if (!first) return null;
      const shaped = first.clone();
      shaped.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(v('tx'), v('ty'), v('tz')), new THREE.Quaternion().setFromEuler(new THREE.Euler(v('rx') * RAD, v('ry') * RAD, v('rz') * RAD)), new THREE.Vector3().setScalar(v('s'))));
      return shaped;
    }
    case 'noisesop': {
      if (!first) return null;
      const shaped = first.clone(); if (!shaped.attributes.normal) shaped.computeVertexNormals();
      const pos = shaped.attributes.position, nor = shaped.attributes.normal, frequency = v('freq'), a = v('amp') * 2, z = time * v('speed');
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i), y = pos.getY(i), width = pos.getZ(i);
        const push = (noise3(x * frequency + z, y * frequency, width * frequency - z * 0.7) - 0.5) * a;
        pos.setXYZ(i, x + nor.getX(i) * push, y + nor.getY(i) * push, width + nor.getZ(i) * push);
      }
      shaped.computeVertexNormals(); return shaped;
    }
    case 'twist': {
      if (!first) return null;
      const shaped = first.clone(); shaped.computeBoundingBox();
      const ax = v('axis') | 0, bb = shaped.boundingBox, lo = bb.min.getComponent(ax), span = Math.max(1e-6, bb.max.getComponent(ax) - lo), ang = v('angle') * RAD;
      const pos = shaped.attributes.position, point = new THREE.Vector3(), axis = new THREE.Vector3().setComponent(ax, 1);
      for (let i = 0; i < pos.count; i++) { point.fromBufferAttribute(pos, i); point.applyAxisAngle(axis, ((point.getComponent(ax) - lo) / span - 0.5) * ang); pos.setXYZ(i, point.x, point.y, point.z); }
      shaped.computeVertexNormals(); return shaped;
    }
    case 'copy': {
      if (!first) return null;
      const copies = Math.max(1, Math.min(100, v('n') | 0)), parts = [];
      for (let i = 0; i < copies; i++) {
        const shaped = first.clone();
        shaped.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(v('tx') * i, v('ty') * i, v('tz') * i), new THREE.Quaternion().setFromEuler(new THREE.Euler(v('rx') * i * RAD, v('ry') * i * RAD, v('rz') * i * RAD)), new THREE.Vector3().setScalar(Math.pow(v('s'), i))));
        parts.push(shaped);
      }
      const merged = mergeGeometries(parts); parts.forEach((part) => part.dispose());
      return merged;
    }
    case 'merge': {
      const [a, b] = ins;
      if (!a && !b) return null;
      if (!a || !b) return (a || b).clone();
      const x = a.index ? a.toNonIndexed() : a.clone(), y = b.index ? b.toNonIndexed() : b.clone();
      for (const geometry of [x, y]) for (const k of Object.keys(geometry.attributes)) if (!['position', 'normal', 'uv'].includes(k)) geometry.deleteAttribute(k);
      const merged = mergeGeometries([x, y]) || x.clone(); x.dispose(); y.dispose();
      return merged;
    }
  }
  return null;
}
