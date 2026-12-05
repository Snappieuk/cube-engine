// Sending settings and layers to the canvas.
import { mergeConfig, MODEL_DEFAULTS } from '../shared.js';
import { cfg, chan, layers } from './state.js';
import { reopenCanvasSoon, saveConfig } from './saving.js';
import { noteChange } from './undo.js';
import { renderLayers } from './layerslist.js';
import { renderProps } from './props.js';
import { shown } from './cues.js';
import { roomSync } from './room.js';

export function pushCfg() { noteChange(); if (!cfg.roomManual) cfg.room = mergeConfig(cfg).room; chan.postMessage({ t: 'cfg', cfg: { ...cfg, canvas: { layers } } }); saveConfig(); reopenCanvasSoon(); try { roomSync(); } catch (e) { /* not set up yet */ } }   // both 3D views follow every change
export function pushLayers(rerender = true) {
  noteChange();
  chan.postMessage({ t: 'state', layers: shown() });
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
