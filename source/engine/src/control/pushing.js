// Sending settings and layers to the canvas.
import { mergeConfig, MODEL_DEFAULTS } from '../shared.js';
import { settings, channel, layers } from './state.js';
import { reopenCanvasSoon, saveConfig } from './saving.js';
import { noteChange } from './undo.js';
import { renderLayers } from './layerslist.js';
import { renderProps } from './props.js';
import { shown } from './cues.js';
import { roomSync } from './room.js';

export function pushSettings() { noteChange(); if (!settings.roomManual) settings.room = mergeConfig(settings).room; channel.postMessage({ t: 'cfg', cfg: { ...settings, canvas: { layers } } }); saveConfig(); reopenCanvasSoon(); try { roomSync(); } catch (e) { /* not set up yet */ } }   // both 3D views follow every change
export function pushLayers(rerender = true) {
  noteChange();
  channel.postMessage({ t: 'state', layers: shown() });
  saveConfig();
  if (rerender) { renderLayers(); renderProps(); }
}
export function updateLayer(id, patch, rerender = false) {
  const l = layers.find((x) => x.id === id);
  if (!l) return;
  for (const [k, v] of Object.entries(patch)) {
    if (k === 'model') l.model = { ...MODEL_DEFAULTS, ...(l.model || {}), ...v }; else l[k] = v;
  }
  pushLayers(rerender);
}
