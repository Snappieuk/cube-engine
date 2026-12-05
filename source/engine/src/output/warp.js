// Mapped screens: each is drawn flat, then bent to its shape by a mesh.
import * as THREE from 'three';
import { rigOf, patchPoint } from '../shared.js';
import { settings, settingsVersion } from './state.js';

// ---- mapped screens
// A screen whose corners or edges have been moved in mapping is first drawn flat into a picture of its own, exactly
// as an unmapped screen is drawn onto the canvas. The finished picture is then stretched over a grid of triangles
// in the shape of the mapping. The graphics card stretches a picture over triangles for almost nothing, so mapping
// costs the same however many layers the screen has and however many points shape its edges.
const WARP_STEPS = 48;   // triangles along each side of the grid: enough for a curved edge to look smooth
export const warpMat = new THREE.ShaderMaterial({
  uniforms: { uPicture: { value: null } },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
  fragmentShader: `precision highp float; uniform sampler2D uPicture; varying vec2 vUv; void main(){ gl_FragColor = vec4(texture2D(uPicture, vUv).rgb, 1.0); }`,
  depthTest: false, depthWrite: false,
});
export const warpCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);   // not used by the material, which places the grid itself
const flatPictures = new Map();   // screen name -> { target, mesh, shapedAt: the settings version its grid was shaped at }
function warpGrid() {
  const points = WARP_STEPS + 1, uv = new Float32Array(points * points * 2), index = [];
  for (let row = 0; row < points; row++) for (let col = 0; col < points; col++) uv.set([col / WARP_STEPS, row / WARP_STEPS], (row * points + col) * 2);
  for (let row = 0; row < WARP_STEPS; row++) for (let col = 0; col < WARP_STEPS; col++) {
    const at = row * points + col;
    index.push(at, at + 1, at + points, at + 1, at + points + 1, at + points);
  }
  const grid = new THREE.BufferGeometry();
  grid.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  grid.setAttribute('position', new THREE.BufferAttribute(new Float32Array(points * points * 3), 3));
  grid.setIndex(index);
  return grid;
}
// moves the grid's points to where the mapping puts them on the display
function shapeWarpGrid(grid, pins, bows) {
  const position = grid.getAttribute('position'), points = WARP_STEPS + 1;
  for (let row = 0; row < points; row++) for (let col = 0; col < points; col++) {
    const point = patchPoint(pins, bows, col / WARP_STEPS, row / WARP_STEPS);
    position.setXYZ(row * points + col, point[0] * 2 - 1, point[1] * 2 - 1, 0);
  }
  position.needsUpdate = true;
}
// The flat picture and shaped grid for a mapped screen, made or resized as needed.
export function flatPictureFor(name, width, height, pins, bows) {
  let picture = flatPictures.get(name);
  if (!picture) {
    const mesh = new THREE.Mesh(warpGrid(), warpMat);
    mesh.frustumCulled = false;
    picture = { target: new THREE.WebGLRenderTarget(width, height, { depthBuffer: false }), mesh, shapedAt: -1 };
    flatPictures.set(name, picture);
  }
  if (picture.target.width !== width || picture.target.height !== height) picture.target.setSize(width, height);
  if (picture.shapedAt !== settingsVersion) { shapeWarpGrid(picture.mesh.geometry, pins, bows); picture.shapedAt = settingsVersion; }
  return picture;
}
export function freeFlatPicturesExcept(namesInUse) {
  for (const [name, picture] of flatPictures) {
    if (namesInUse.has(name)) continue;
    picture.target.dispose(); picture.mesh.geometry.dispose(); flatPictures.delete(name);
  }
}
// a curved screen (part of a cylinder), as against a flat one
export function curvedSurface(screenName) { return rigOf(settings).geo[screenName].shape === 'cyl'; }
// new video frames, as each playing video gets them
export let videoFresh = false, lastVideoDraw = 0, lastPvDraw = 0, dirtyLater = false;
export function hookVideo(v) {
  if (v.__e3Hooked || !v.requestVideoFrameCallback) { if (!v.requestVideoFrameCallback) videoFresh = true; return; }
  v.__e3Hooked = true;
  const cb = () => { videoFresh = true; v.requestVideoFrameCallback(cb); };
  v.requestVideoFrameCallback(cb);
}

// other parts change these through here
export function setDirtyLater(value) { dirtyLater = value; return value; }
export function setLastPvDraw(value) { lastPvDraw = value; return value; }
export function setLastVideoDraw(value) { lastVideoDraw = value; return value; }
export function setVideoFresh(value) { videoFresh = value; return value; }
