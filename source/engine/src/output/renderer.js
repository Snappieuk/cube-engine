// The WebGL renderer and the canvas it draws on.
import * as THREE from 'three';
import { createPerfSampler } from '../perfsample.js';
import { createCanvasCopier } from '../canvascopy.js';
import { $, MASTER, PREVIEW, QUERY } from './state.js';

// the preview keeps its last frame, so the control panel's 3D view can copy it onto the screens
// The canvas itself is drawn without smoothing (anti-aliasing): pictures, videos and visuals have no 3D edges to
// smooth, and it would cost four samples for every pixel of the canvas. Only 3D models are smoothed, in their own pass.
// It has no depth layer either: everything put on the canvas is a flat pass, and the 3D scene has its own depth.
export const renderer = new THREE.WebGLRenderer({ antialias: false, depth: false, stencil: false, powerPreference: 'high-performance', preserveDrawingBuffer: PREVIEW });
export const MODEL_SAMPLES = QUERY.get('aa') !== '0' ? 4 : 0;
renderer.setPixelRatio(1);
// which graphics card is drawing the canvas, for the control panel to show. A software renderer here means the
// graphics card isn't being used at all, and everything will be very slow.
export const GPU_NAME = (() => {
  const gl = renderer.getContext(), info = gl.getExtension('WEBGL_debug_renderer_info');
  return String(info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
})();
// a small copy of the finished picture, sent to the control panel for its preview and Live view (canvascopy.js)
export const canvasCopier = MASTER ? createCanvasCopier(renderer.getContext()) : null;
export const copyChannel = MASTER ? new BroadcastChannel('engine3-canvas-copy') : null;
// how the canvas is keeping up, measured once a second for the Performance tab (the preview is not measured)
export const perfSampler = PREVIEW ? null : createPerfSampler(renderer.getContext());
export let perfSample = null, contextLosses = 0, videoFramesSeen = 0, videoDropsSeen = 0;
renderer.domElement.addEventListener('webglcontextlost', () => { contextLosses++; });
renderer.setClearColor(0x000000, 1);
renderer.autoClear = false;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.shadowMap.autoUpdate = false;
renderer.domElement.id = 'engine-canvas';
$('stage').appendChild(renderer.domElement);
export const overlay = $('overlay');
export const overlayContext = overlay.getContext('2d');
export const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
export const blankTexture = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
blankTexture.needsUpdate = true;

// other parts change these through here
export function setPerfSample(value) { perfSample = value; return value; }
export function setVideoDropsSeen(value) { videoDropsSeen = value; return value; }
export function setVideoFramesSeen(value) { videoFramesSeen = value; return value; }
