// The 3D scene: lights, sky, shadows and the camera for each screen, so the room shows true perspective.
import { clamp } from '../maths.js';
import * as THREE from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { panoCoverage, resolveProj } from '../shared.js';
import { blankTexture, renderer } from './renderer.js';
import { ADJUST, UNFOLD, screenUniforms } from './shaders.js';
import { sceneTargets } from './scenedraw.js';
import { adjustmentsOf, fovK } from './layerbasics.js';
import { textureOf } from './layerlist.js';

export const scene = new THREE.Scene();
export const roomGroup = new THREE.Group();          // showcase models: fixed in the room, in front of the viewer
export const world = new THREE.Group();              // walk-mode models: moved by navigation
world.matrixAutoUpdate = false;
scene.add(roomGroup, world);

export const hemi = new THREE.HemisphereLight(0xdfe8ff, 0x2a2622, 0.6);
export const sun = new THREE.DirectionalLight(0xffffff, 2.2);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.02;
scene.add(hemi, sun, sun.target);

export const pmrem = new THREE.PMREMGenerator(renderer);
export const studioEnv = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
export let panoEnv = null, panoEnvSrc = null;

// The background: a 360 layer, or a studio / outdoor sky behind a 3D model. It is never part of the 3D scene: each
// screen pixel works out which way it faces from the viewer and reads the sky directly (skyDirectMat below).
export let skyTurn = 0;   // how far the sky is turned about the viewer, while walking through a model
// the 360 picture (or a studio / outdoor sky) seen in direction d
const SKYFN = /* glsl */`
  const float PI = 3.14159265359;
  ${ADJUST}
  // 3D (stereo) videos: use the left eye. Top-bottom puts it in the top half, side-by-side in the left half.
  // the picture may be stored turned by quarter turns (anticlockwise): read it the right way round
  vec2 srcRot(vec2 t){
    if(uSrcRot == 1) return vec2(1.0 - t.y, t.x);
    if(uSrcRot == 2) return vec2(1.0 - t.x, 1.0 - t.y);
    if(uSrcRot == 3) return vec2(t.y, 1.0 - t.x);
    return t;
  }
  vec2 eyeUV(vec2 t){ t = srcRot(t); if(uStereo == 1) return vec2(t.x, 0.5 + t.y * 0.5); if(uStereo == 2) return vec2(t.x * 0.5, t.y); return t; }
  vec2 eyeD(vec2 g){ if(uSrcRot == 1 || uSrcRot == 3) g = vec2(g.y, g.x); if(uStereo == 1) return vec2(g.x, g.y * 0.5); if(uStereo == 2) return vec2(g.x * 0.5, g.y); return g; }
  // Equi-angular cubemap, the layout YouTube streams 360 video in (same as ffmpeg's v360 "eac").
  // Top row: left, front, right. Bottom row: down (turned 270), back (turned 90), up (turned 270).
  vec2 eacUV(vec3 e){
    vec3 v = vec3(e.x, -e.y, -e.z);                 // ffmpeg axes: x right, y down, z forward
    float phi = atan(v.x, v.z), theta = asin(clamp(v.y, -1.0, 1.0));
    int dir; float pn;                               // 0 right, 1 left, 2 up, 3 down, 4 front, 5 back
    if(phi >= -PI * 0.25 && phi < PI * 0.25){ dir = 4; pn = phi; }
    else if(phi >= -PI * 0.75 && phi < -PI * 0.25){ dir = 1; pn = phi + PI * 0.5; }
    else if(phi >= PI * 0.25 && phi < PI * 0.75){ dir = 0; pn = phi - PI * 0.5; }
    else { dir = 5; pn = phi + (phi > 0.0 ? -PI : PI); }
    float tt = atan(cos(pn));
    if(theta > tt) dir = 3; else if(theta < -tt) dir = 2;
    float uf, vf;
    if(dir == 0){ uf = -v.z / v.x; vf = v.y / v.x; }
    else if(dir == 1){ uf = -v.z / v.x; vf = -v.y / v.x; }
    else if(dir == 2){ uf = -v.x / v.y; vf = -v.z / v.y; }
    else if(dir == 3){ uf = v.x / v.y; vf = -v.z / v.y; }
    else if(dir == 4){ uf = v.x / v.z; vf = v.y / v.z; }
    else { uf = v.x / v.z; vf = -v.y / v.z; }
    int face, rot;
    if(dir == 0){ face = 2; rot = 0; } else if(dir == 1){ face = 0; rot = 0; } else if(dir == 2){ face = 5; rot = 270; }
    else if(dir == 3){ face = 3; rot = 270; } else if(dir == 4){ face = 1; rot = 0; } else { face = 4; rot = 90; }
    float tmp;
    if(rot == 90){ tmp = uf; uf = -vf; vf = tmp; } else if(rot == 270){ tmp = -uf; uf = vf; vf = tmp; }
    uf = (2.0 / PI) * atan(uf) + 0.5; vf = (2.0 / PI) * atan(vf) + 0.5;
    float fu = float(face - (face / 3) * 3), fv = float(face / 3);
    // the frame has a 2 pixel margin round each row of faces
    return vec2((uf + fu) * (1.0 - 2.0 * uPad.x) / 3.0 + uPad.x, 1.0 - (vf * (0.5 - 2.0 * uPad.y) + uPad.y + 0.5 * fv));
  }
  vec4 skyColor(vec3 d){
    if(uMode == 1 && uZoom != 1.0){
      // field of view: spread the angles round and up, the way the Igloo's cylinder does, so more of the picture fits
      // on the screens while the horizon and upright lines stay straight
      float lo = atan(d.x, -d.z) * uZoom, la = clamp(asin(clamp(d.y, -1.0, 1.0)) * uZoom, -PI * 0.5, PI * 0.5);
      d = vec3(cos(la) * sin(lo), sin(la), -cos(la) * cos(lo));
    }
    if(uMode == 1){
      float cp = cos(uPitch), sp = sin(uPitch);
      vec3 e = vec3(d.x, d.y*cp - d.z*sp, d.y*sp + d.z*cp);
      float lon = atan(e.x, -e.z) + uYaw;
      float lat = asin(clamp(e.y, -1.0, 1.0));
      if(uProj == 1){
        vec3 er = vec3(cos(lat) * sin(lon), sin(lat), -cos(lat) * cos(lon));
        return vec4(textureLod(uTex, eyeUV(eacUV(er)), 0.0).rgb, 1.0);
      }
      if(uProj == 2){
        #ifdef SKY_ALPHA
        if(uAim == 1){
          // text in the room is aimed like a camera: turned left or right first, then tilted up or down
          float cy = cos(uYaw), sy = sin(uYaw);
          vec3 a = vec3(d.x * cy - d.z * sy, d.y, d.z * cy + d.x * sy);
          e = vec3(a.x, a.y * cp - a.z * sp, a.y * sp + a.z * cp);
          lon = atan(e.x, -e.z); lat = asin(clamp(e.y, -1.0, 1.0));
        }
        #endif
        // a game's view: an ordinary flat picture from a camera with a known field of view. Each direction in the room
        // is looked up in it the way the game drew it, so it wraps round the corners. What it doesn't cover is black.
        vec3 g = vec3(cos(lat) * sin(lon), sin(lat), -cos(lat) * cos(lon));
        // Text placed in the room works the same way, with its see-through parts kept (SKY_ALPHA).
        #ifdef SKY_ALPHA
        const float OUT = 0.0;
        #else
        const float OUT = 1.0;
        #endif
        // the picture's position and its rate of change are worked out before any early return, so the edges
        // of the picture pick the right level of detail (a guessed level shows as a faint outline)
        float gz = min(g.z, -0.0001);
        vec2 q = vec2(g.x / -gz / tan(uHf * 0.5), g.y / -gz / tan(uVf * 0.5));
        vec2 t = q * 0.5 + 0.5, tdx = dFdx(t), tdy = dFdy(t);
        if(g.z > -0.0001) return vec4(0.0, 0.0, 0.0, OUT);
        if(abs(q.x) > 1.0 || abs(q.y) > 1.0) return vec4(0.0, 0.0, 0.0, OUT);
        float m = smoothstep(0.0, 0.003, t.x) * smoothstep(1.0, 0.997, t.x) * smoothstep(0.0, 0.003, t.y) * smoothstep(1.0, 0.997, t.y);
        vec4 px = textureGrad(uTex, eyeUV(t), tdx, tdy);
        #ifdef SKY_ALPHA
        return vec4(px.rgb, px.a * m);
        #else
        return vec4(px.rgb * m, 1.0);
        #endif
      }
      float v = lat / uVf + 0.5;
      float vm = smoothstep(0.0, 0.004, v) * smoothstep(1.0, 0.996, v);
      if(v < 0.0 || v > 1.0){ return vec4(0.0, 0.0, 0.0, 1.0); }
      if(uHf < 6.28){              // partial panorama: covers uHf radians across, centred on the front
        float lw = mod(lon + PI, 2.0*PI) - PI;
        float u = lw / uHf + 0.5;
        if(u < 0.0 || u > 1.0){ return vec4(0.0, 0.0, 0.0, 1.0); }
        float um = smoothstep(0.0, 0.004, u) * smoothstep(1.0, 0.996, u);
        return vec4(texture(uTex, eyeUV(vec2(u, v))).rgb * um * vm, 1.0);
      }
      float u1 = fract(lon / (2.0*PI) + 0.5), u2 = fract(lon / (2.0*PI));
      vec2 dx1 = dFdx(vec2(u1, v)), dy1 = dFdy(vec2(u1, v)), dx2 = dFdx(vec2(u2, v)), dy2 = dFdy(vec2(u2, v));
      vec2 dx = abs(dx1.x) < abs(dx2.x) ? dx1 : dx2, dy = abs(dy1.x) < abs(dy2.x) ? dy1 : dy2;
      return vec4(textureGrad(uTex, eyeUV(vec2(u1, v)), eyeD(dx), eyeD(dy)).rgb * vm, 1.0);
    }
    vec3 c;
    if(uMode == 2){            // studio: soft dark grey dome
      float t = smoothstep(-0.3, 0.8, d.y);
      c = mix(vec3(0.10, 0.105, 0.115), vec3(0.025, 0.028, 0.035), t);
    } else {                   // outdoor: daylight sky with a pale horizon
      float t = smoothstep(0.0, 0.6, d.y);
      c = mix(vec3(0.72, 0.80, 0.88), vec3(0.25, 0.47, 0.80), t);
      if(d.y < 0.0) c = mix(vec3(0.72, 0.80, 0.88), vec3(0.34, 0.33, 0.30), smoothstep(0.0, -0.08, d.y));
    }
    return vec4(c, 1.0);
  }
`;
export const skyUniforms = { uTex: { value: blankTexture }, uMode: { value: 0 }, uYaw: { value: 0 }, uPitch: { value: 0 }, uOpacity: { value: 1 }, uHf: { value: Math.PI * 2 }, uVf: { value: Math.PI }, uProj: { value: 0 }, uStereo: { value: 0 }, uPad: { value: new THREE.Vector2() }, uSrcRot: { value: 0 }, uZoom: { value: 1 }, uAdj: { value: new THREE.Vector4(0, 1, 1, 0) } };
// Each screen pixel works out which way it faces from the viewer and reads the sky directly. No sphere, no 3D scene
// and no cube texture, so it is cheap and as sharp as it can be.
// Glass in a model shows what is behind it. The 3D library works that out from a picture it takes of the solid
// things in the scene, and the sky is not one of them, so see-through parts would show black. This sphere carries
// the sky for that picture only. In the scene's own drawing it writes nothing, and the direct pass below draws the sky.
export const glassSky = new THREE.Mesh(new THREE.SphereGeometry(800, 48, 24), new THREE.ShaderMaterial({
  uniforms: skyUniforms, side: THREE.BackSide, depthTest: false, depthWrite: false,
  vertexShader: `varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */`
  precision highp float;
  uniform sampler2D uTex; uniform int uMode; uniform float uYaw, uPitch, uOpacity, uHf, uVf;
  uniform int uProj, uStereo, uSrcRot; uniform vec2 uPad; uniform float uZoom;
  varying vec3 vDir;
  ${SKYFN}
  void main(){
    gl_FragColor = skyColor(normalize(vDir));
    if(uMode == 1) gl_FragColor.rgb = adjust(gl_FragColor.rgb);
  }`,
}));
glassSky.renderOrder = -1000; glassSky.frustumCulled = false;
// the scene's own drawing goes to one of sceneTargets: anything else is the library's picture for glass
glassSky.onBeforeRender = (drawer) => { glassSky.material.colorWrite = ![...sceneTargets.values()].includes(drawer.getRenderTarget()); };
scene.add(glassSky);
export const skyDirectMat = new THREE.ShaderMaterial({
  uniforms: { ...skyUniforms, ...screenUniforms(), uEye: { value: new THREE.Vector3() }, uTurn: { value: 0 } },
  vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.0,1.0); }`,
  fragmentShader: /* glsl */`
  precision highp float;
  uniform sampler2D uTex; uniform int uMode; uniform float uYaw, uPitch, uOpacity, uHf, uVf;
  uniform int uProj, uStereo, uSrcRot; uniform vec2 uPad; uniform float uZoom;
  uniform vec3 uEye; uniform float uTurn;
  varying vec2 vUv;
  ${UNFOLD}
  ${SKYFN}
  void main(){
    vec2 st = stOf(vUv);
    if(!stInside(st)) discard;
    vec3 d = normalize(posOf(st) - uEye);
    float co = cos(uTurn), si = sin(uTurn);
    gl_FragColor = skyColor(vec3(d.x * co - d.z * si, d.y, d.x * si + d.z * co));   // the sky turned about the viewer
    if(uMode == 1) gl_FragColor.rgb = adjust(gl_FragColor.rgb);
  }`,
  depthTest: false, depthWrite: false,
});
export const skyDirectQuad = new FullScreenQuad(skyDirectMat);
// a see-through 360 layer over the one below it: a chroma key and opacity, with its own values
export const skyOverMat = new THREE.ShaderMaterial({
  uniforms: { ...THREE.UniformsUtils.clone(skyUniforms), ...screenUniforms(), uEye: { value: new THREE.Vector3() },
    uKey: { value: new THREE.Vector4(0, 1, 0, 0) }, uKeyT: { value: new THREE.Vector2(0.12, 0.08) }, uAlpha: { value: 1 }, uAim: { value: 0 } },
  vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.0,1.0); }`,
  fragmentShader: /* glsl */`
  precision highp float;
  uniform sampler2D uTex; uniform int uMode; uniform float uYaw, uPitch, uOpacity, uHf, uVf, uAlpha;
  uniform int uProj, uStereo, uSrcRot; uniform vec2 uPad; uniform float uZoom;
  uniform vec3 uEye; uniform vec4 uKey; uniform vec2 uKeyT; uniform int uAim;
  varying vec2 vUv;
  #define SKY_ALPHA
  ${UNFOLD}
  ${SKYFN}
  vec2 cbcr(vec3 c){ return vec2(-0.169 * c.r - 0.331 * c.g + 0.5 * c.b, 0.5 * c.r - 0.419 * c.g - 0.081 * c.b); }
  void main(){
    vec2 st = stOf(vUv);
    if(!stInside(st)) discard;
    vec4 sc = skyColor(normalize(posOf(st) - uEye));
    vec3 col = sc.rgb;
    float a = 1.0;
    if(uKey.w > 0.5){
      a = smoothstep(uKeyT.x, uKeyT.x + uKeyT.y, dot(uKey.rgb, vec3(0.299, 0.587, 0.114)) < 0.08 ? length(col - uKey.rgb) : distance(cbcr(col), cbcr(uKey.rgb)));   // a black key goes by brightness
      float l = dot(col, vec3(0.299, 0.587, 0.114));
      col = mix(vec3(l), col, a);
    }
    gl_FragColor = vec4(adjust(col), a * sc.a * uAlpha);
  }`,
  depthTest: false, depthWrite: false, transparent: true,
});
export const skyOverQuad = new FullScreenQuad(skyOverMat);
export function setSkyUniforms(uniforms, pano) {
  if (uniforms.uAim) uniforms.uAim.value = roomText(pano.d) ? 1 : 0;
    uniforms.uMode.value = 1; uniforms.uTex.value = textureOf(pano.r);
  uniforms.uAdj.value.fromArray(adjustmentsOf(pano.d));
  uniforms.uZoom.value = fovK(pano.d);
  uniforms.uYaw.value = (pano.d.yaw || 0) * Math.PI / 180; uniforms.uPitch.value = (pano.d.pitch || 0) * Math.PI / 180;
  const pr = resolveProj(pano.d, pano.r.aspect, pano.r.yt && pano.r.yt.proj);
  const ptex = textureOf(pano.r), pimg = ptex && ptex.image;
  const pw = pimg && (pimg.videoWidth || pimg.width), ph = pimg && (pimg.videoHeight || pimg.height);
  // the 2 pixel margin, measured in the cubemap's own (unturned) frame
  const ew = eyeSize(pw, pr.stereo === 'sbs'), eh = eyeSize(ph, pr.stereo === 'tb');
  const odd = pr.rot % 2 === 1;
  uniforms.uPad.value.set(ew ? 2 / (odd ? eh : ew) : 0, eh ? 2 / (odd ? ew : eh) : 0);
  uniforms.uSrcRot.value = pr.rot;
  const cov = pr.proj === 'eac' || pano.d.type === 'youtube' ? [360, 180] : panoCoverage(pr.eyeAspect);   // YouTube 360 is always the full sphere
  uniforms.uHf.value = (pano.d.hfov || cov[0]) * Math.PI / 180; uniforms.uVf.value = (pano.d.vfov || cov[1]) * Math.PI / 180;
  uniforms.uProj.value = pr.proj === 'eac' ? 1 : 0; uniforms.uStereo.value = { mono: 0, tb: 1, sbs: 2 }[pr.stereo] || 0;
  if (roomText(pano.d)) {
    // text in the room: its own picture, spread over the chosen angle across, centred where it is aimed
    const a = (pw && ph) ? pw / ph : (pano.r.aspect || 4), hf = clamp(+pano.d.across || 90, 5, 170) * Math.PI / 360;
    uniforms.uHf.value = 2 * hf; uniforms.uVf.value = 2 * Math.atan(Math.tan(hf) / a);
    uniforms.uProj.value = 2; uniforms.uZoom.value = 1; uniforms.uStereo.value = 0; uniforms.uSrcRot.value = 0; uniforms.uPad.value.set(0, 0);
    uniforms.uYaw.value = -(pano.d.yaw || 0) * Math.PI / 180; uniforms.uPitch.value = -(pano.d.pitch || 0) * Math.PI / 180;
  } else if (pano.d.as === 'game') {
    // the game's field of view, measured across (most games) or up and down, and the picture's shape give the rest
    const a = (pw && ph) ? pw / ph : (pano.r.aspect || 16 / 9), fieldOfView = clamp(+pano.d.gfov || 100, 20, 175) * Math.PI / 360;
    const hf = pano.d.gfovAxis === 'v' ? Math.atan(Math.tan(fieldOfView) * a) : fieldOfView;
    uniforms.uHf.value = 2 * hf; uniforms.uVf.value = 2 * Math.atan(Math.tan(hf) / a);
    uniforms.uProj.value = 2; uniforms.uZoom.value = 1; uniforms.uStereo.value = 0; uniforms.uSrcRot.value = 0;
  }
}
export const blendOf = (layer) => (layer.type === 'visual' && layer.visual && layer.visual.blend) || 'normal';
export const roomText = (layer) => layer.type === 'text' && layer.place === 'room';
export const seeThrough = (event) => !!(roomText(event) || (event.key && event.key.on) || (event.opacity ?? 1) < 0.999 || blendOf(event) !== 'normal');
// Add and Screen: black disappears and the bright parts light up what is underneath
export function setBlend(mat, mode) {
  if (mode === 'add') { mat.blending = THREE.AdditiveBlending; }
  else if (mode === 'screen') { mat.blending = THREE.CustomBlending; mat.blendEquation = THREE.AddEquation; mat.blendSrc = THREE.OneMinusDstColorFactor; mat.blendDst = THREE.OneFactor; }
  else mat.blending = THREE.NormalBlending;
}

// ground: shadow catcher + soft stage disc (showcase) or grid (walk)
export const groundShadow = new THREE.Mesh(new THREE.PlaneGeometry(400, 400).rotateX(-Math.PI / 2), new THREE.ShadowMaterial({ opacity: 0.35 }));
groundShadow.receiveShadow = true;
const stageTex = (() => {
  const canvas = document.createElement('canvas'); canvas.width = canvas.height = 256;
  const x = canvas.getContext('2d'); const gradient = x.createRadialGradient(128, 128, 0, 128, 128, 128);
  gradient.addColorStop(0, 'rgba(255,255,255,0.22)'); gradient.addColorStop(0.6, 'rgba(255,255,255,0.07)'); gradient.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = gradient; x.fillRect(0, 0, 256, 256);
  const texture = new THREE.CanvasTexture(canvas); texture.colorSpace = THREE.SRGBColorSpace; return texture;
})();
export const stage = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: stageTex, transparent: true, depthWrite: false }));
stage.position.y = 0.002;
export const grid = new THREE.GridHelper(200, 200, 0x445066, 0x2a3242);
grid.material.transparent = true; grid.material.opacity = 0.35;
roomGroup.add(groundShadow, stage);
world.add(grid);

// a camera that looks through a flat window from where the viewer stands
export function surfaceCamera(cam, pa, pb, pc, pe, near = 0.03, far = 3000) {
  const vr = pb.clone().sub(pa).normalize(), vu = pc.clone().sub(pa).normalize();
  const vn = new THREE.Vector3().crossVectors(vr, vu).normalize();
  const va = pa.clone().sub(pe), vb = pb.clone().sub(pe), vc = pc.clone().sub(pe);
  const distance = -va.dot(vn);
  cam.position.copy(pe);
  cam.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(vr, vu, vn));
  cam.updateMatrixWorld(true);
  cam.projectionMatrix.makePerspective(vr.dot(va) * near / distance, vr.dot(vb) * near / distance, vu.dot(vc) * near / distance, vu.dot(va) * near / distance, near, far);
  cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
}
export const toVector = (a) => new THREE.Vector3(a[0], a[1], a[2]);

// other parts change these through here
export function setPanoEnv(value) { panoEnv = value; return value; }
export function setPanoEnvSrc(value) { panoEnvSrc = value; return value; }
export function setSkyTurn(value) { skyTurn = value; return value; }

// A 3D video holds both eyes' pictures in one frame, so one eye's picture is half of it.
function eyeSize(size, halved) {
  if (!size) return 0;
  return halved ? size / 2 : size;
}
