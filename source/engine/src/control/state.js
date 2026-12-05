// What the control panel knows: settings, library, layers, the selected layer.
import { fromOlderNames, mergeConfig } from '../shared.js';

export const channel = new BroadcastChannel('engine3');
// Engine³ runs inside its desktop app. Opened anywhere else (a browser on this PC), the panel says so and stops.
export const SHELL = !!(window.engineShell && window.engineShell.isShell);
export let shellInfo = null;
export const $ = (id) => document.getElementById(id);
export const fmt = (s) => { s = Math.max(0, Math.floor(s || 0)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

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
export const selectedLayer = () => layers.find((l) => l.id === selectedId) || null;
export let previewStatus = {};   // what the preview has loaded, used while the canvas window is closed
export const layerStatus = (id) => (outputOpen() && status && status.layers && status.layers[id]) || previewStatus[id] || {};
export const outputOpen = () => status && lastSeen > 0 && Date.now() - lastSeen < 8000;   // a busy canvas may report late
export const kindOf = (l) => (l.type === 'auto' ? layerStatus(l.id).kind || 'auto'
  : l.type === 'youtube' ? (l.as === 'flat' ? 'flat' : 'pano')
  : l.type === 'camera' || l.type === 'screen' ? (l.as === 'pano' ? 'pano' : 'flat')
  : l.type === 'text' ? (l.place === 'room' ? 'pano' : 'flat')
  : l.type === 'colour' ? 'flat'
  : l.type === 'visual' ? ((l.visual || {}).fill === 'box' ? 'flat' : 'pano')
  : l.type === 'web' && l.as === 'pano' && (layerStatus(l.id).loaded ? layerStatus(l.id).kind === 'pano' : l.view === '360') ? 'pano' : l.type);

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
