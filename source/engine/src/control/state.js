// What the control panel knows: settings, library, layers, the selected layer.
import { fromOlderNames, mergeConfig } from '../shared.js';

export const channel = new BroadcastChannel('engine3');
// Engine³ runs inside its desktop app. Opened anywhere else (a browser on this PC), the panel says so and stops.
export const SHELL = !!(window.engineShell && window.engineShell.isShell);
export let shellInfo = null;
export const $ = (id) => document.getElementById(id);
export const fmt = (seconds) => { seconds = Math.max(0, Math.floor(seconds || 0)); return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`; };

export let settings = mergeConfig({});
export let library = [];
export let status = null;           // latest status from the wall window
export let lastSeen = 0;
export let layers = [];             // index 0 = back, last = front
export let selectedId = null;              // selected layer id
export let filter = '';
export let sessionName = '';
export const GROUPS = [['3d', '3D models'], ['360', '360° videos and images'], ['youtube', 'YouTube'], ['flat', 'Flat videos and images'], ['slides', 'Slides'],
  ['web', 'Web pages'], ['volume', 'Volume pages'], ['visuals', 'Visuals'], ['', 'Other']];
export const selectedLayer = () => layers.find((layer) => layer.id === selectedId) || null;
export let previewStatus = {};   // what the preview has loaded, used while the canvas window is closed
export const layerStatus = (id) => (outputOpen() && status && status.layers && status.layers[id]) || previewStatus[id] || {};
export const outputOpen = () => status && lastSeen > 0 && Date.now() - lastSeen < 8000;   // a busy canvas may report late
export const kindOf = (layer) => (shownKind(layer));

// other parts change these through here
export function setSettings(value) { settings = value; return value; }
export function setFilter(value) { filter = value; return value; }
export function setLastSeen(value) { lastSeen = value; return value; }
export function setLayers(value) { value.forEach(fromOlderNames); layers = value; return value; }
export function setLibrary(value) { value.forEach(fromOlderNames); library = value; return value; }
export function setPreviewStatus(value) { previewStatus = value; return value; }
export function setSelectedId(value) { selectedId = value; return value; }
export function setSessionName(value) { sessionName = value; return value; }
export function setShellInfo(value) { shellInfo = value; return value; }
export function setStatus(value) { status = value; return value; }

// How a layer is shown: 'flat' in a box, 'pano' as a surround, or its own kind for a model or a page.
function shownKind(layer) {
  const flatOr = (surround) => (surround ? 'pano' : 'flat');
  switch (layer.type) {
    case 'auto': return layerStatus(layer.id).kind || 'auto';
    case 'youtube': return flatOr(layer.as !== 'flat');
    case 'camera': case 'screen': return flatOr(layer.as === 'pano');
    case 'text': return flatOr(layer.place === 'room');
    case 'colour': return 'flat';
    case 'visual': return flatOr((layer.visual || {}).fill !== 'box');
    default: break;
  }
  if (layer.type !== 'web' || layer.as !== 'pano') return layer.type;
  const reported = layerStatus(layer.id);
  return (reported.loaded ? reported.kind === 'pano' : layer.view === '360') ? 'pano' : layer.type;
}
