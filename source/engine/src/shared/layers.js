// Layers: making one from a library item, and how its picture is projected.
import { presets } from './displays.js';

export function contentUrl(rel) { return '/content/' + rel.split('/').map(encodeURIComponent).join('/'); }

export function screenKey(display) { return `${display.left},${display.top},${display.width}x${display.height}`; }
export const MODEL_DEFAULTS = {
  mode: 'showcase', size: 2.4, height: 1.3, distance: 3.2, autoRotate: true,
  scale: 1, speed: 1.6, light: 'studio', ground: true, exposure: 1,
};
export const MODEL_EXT = ['.glb', '.gltf', '.obj', '.fbx', '.stl', '.ply'];

// Volume pages were called cube builds before 2.1. Their layers had the type 'cube' and their files sat in a folder
// called cube. Saved canvases, sessions and older app versions still use the old names, so they are renamed here.
export function fromOlderNames(x) {
  if (!x || typeof x !== 'object') return x;
  if (x.type === 'cube') x.type = 'volume';
  if (x.kind === 'cube') x.kind = 'volume';
  if (x.folder === 'cube') x.folder = 'volume';
  for (const k of ['src', 'id', 'path']) if (typeof x[k] === 'string' && x[k].startsWith('cube/')) x[k] = 'volume/' + x[k].slice(5);
  return x;
}

let _idc = 0;
export function newId() { return 'L' + Date.now().toString(36) + (++_idc).toString(36) + Math.floor(Math.random() * 1e4).toString(36); }

// turn a library item into a new layer definition
export function layerFromItem(item, settings) {
  const base = { id: newId(), name: item.name, src: item.src || null, url: item.url || null, files: item.files || null, media: item.media, visible: true, opacity: 1 };
  const presetList = presets(settings);
  switch (item.kind) {
    case 'pano': return { ...base, type: 'pano', yaw: 0, pitch: 0, loop: true };
    case 'model': return { ...base, type: 'model', model: { ...MODEL_DEFAULTS } };
    case 'volume': return { ...base, type: 'volume' };
    case 'web': return { ...base, type: 'web', rect: presetList.main.rect.slice() };
    case 'web360': return { ...base, type: 'web', as: 'pano', yaw: 0, pitch: 0, rect: presetList.main.rect.slice() };
    case 'text': return { ...base, type: 'text', rect: [0.1, presetList.main.rect[1] + presetList.main.rect[3] * 0.3, 0.8, presetList.main.rect[3] * 0.4], fit: 'stretch', text: { value: item.value || 'Title', align: 'center', size: 0, bold: true, color: '#e6e6e6', panel: false } };
    case 'visual': return { ...base, src: null, type: 'visual', rect: presetList.whole.rect.slice(), fit: 'stretch', yaw: 0, pitch: 0, visual: { style: 'flow', fill: 'room', c1: '#0a1428', c2: '#2a6db0', c3: '#f0a860', speed: 50, scale: 50, intensity: 60, ...(item.graph ? { graph: item.graph } : {}) } };
    case 'colour': return { ...base, type: 'colour', rect: presetList.whole.rect.slice(), fit: 'stretch', colour: { mode: 'gradient', c1: '#1a2a44', c2: '#050505', angle: 180 } };
    case 'camera': return { ...base, type: 'camera', media: 'live', device: item.device || null, deviceLabel: item.deviceLabel || null, as: 'flat', rect: presetList.main.rect.slice(), fit: 'fit' };
    case 'screen': return { ...base, type: 'screen', media: 'live', source: item.source, as: 'flat', rect: presetList.main.rect.slice(), fit: 'fit' };
    case 'youtube': return { ...base, type: 'youtube', media: 'video', yt: item.yt, as: 'pano', proj: 'auto', stereo: 'auto', yaw: 0, pitch: 0, loop: true, autoName: true, rect: presetList.main.rect.slice(), fit: 'fit', glow: false };
    case 'slides': return { ...base, type: 'flat', media: 'slides', rect: (presetList[item.place] || presetList.main).rect.slice(), fit: presetList[item.place] && item.place !== 'wall' && item.place !== 'main' ? 'stretch' : 'fit', glow: false, slide: 0 };
    case 'flat': return { ...base, type: 'flat', rect: presetList.main.rect.slice(), fit: 'fit', glow: false, loop: true };
    default: return { ...base, type: 'auto', rect: presetList.main.rect.slice(), fit: 'fit', glow: false, loop: true, yaw: 0, pitch: 0 };
  }
}

// how much of the view a panorama covers, guessed from its shape (degrees across, degrees up/down)
export function panoCoverage(aspect) {
  if (!isFinite(aspect) || aspect <= 0) return [360, 180];
  if (Math.abs(aspect - 2) < 0.05) return [360, 180];          // full 360 (equirectangular)
  if (aspect > 2) return [360, Math.max(10, 360 / aspect)];     // wide panorama all the way round
  if (aspect >= 0.9) return [Math.min(360, 180 * aspect), 180]; // 180 degree video/photo and similar
  return [180, 180];
}

// how a 360 picture is packed. 'auto' guesses from the shape: YouTube streams 360 video as a cubemap in a 16:9 frame,
// a square 360 frame is usually 3D with the two eyes stacked top and bottom.
export function resolveProj(layer, aspect, seen) {
  // seen: what the engine worked out from the picture itself ({ proj, stereo, rot }), or an older plain projection name
  const seenProj = typeof seen === 'string' ? { proj: seen } : (seen || {});
  let proj = layer.proj && layer.proj !== 'auto' ? layer.proj : 'equirect';
  let stereo = layer.stereo && layer.stereo !== 'auto' ? layer.stereo : 'mono';
  if (!layer.proj || layer.proj === 'auto') {
    if (layer.type === 'youtube' && aspect > 1.65 && aspect < 1.85) proj = seenProj.proj || 'eac';
    else if (layer.type === 'youtube' && seenProj.proj) proj = seenProj.proj;
  }
  if (!layer.stereo || layer.stereo === 'auto') {
    if (seenProj.stereo) stereo = seenProj.stereo;
    else if (proj === 'equirect' && aspect > 0.9 && aspect < 1.1 && (layer.type === 'youtube' || layer.folder360)) stereo = 'tb';
  }
  let eyeAspect;
  if (stereo === 'tb') eyeAspect = aspect * 2;
  else if (stereo === 'sbs') eyeAspect = aspect / 2;
  else eyeAspect = aspect;
  // turn: quarter turns the picture is rotated by. YouTube's 3D cubemaps have each eye turned a quarter turn
  // anticlockwise, so they read as narrower than tall.
  let rot;
  if (layer.rot !== undefined && layer.rot !== 'auto') rot = +layer.rot || 0;
  else if (seenProj.rot !== undefined) rot = seenProj.rot;
  else if (proj === 'eac' && eyeAspect < 1) rot = 1;
  else rot = 0;
  rot = ((rot % 4) + 4) % 4;
  return { proj, stereo, eyeAspect, rot };
}
export function youtubeId(url) {
  const match = String(url || '').match(/(?:youtu\.be\/|youtube(?:-nocookie)?\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/|v\/))([A-Za-z0-9_-]{11})/);
  if (match) return match[1];
  return /^[A-Za-z0-9_-]{11}$/.test(String(url || '').trim()) ? String(url).trim() : null;
}

// cues as steps: a layer shows in the steps listed in its 'steps', or in every step when it has none
export function inStep(layer, step) { return !Array.isArray(layer.steps) || !layer.steps.length || layer.steps.includes(step); }
