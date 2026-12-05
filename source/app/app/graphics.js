// What is known about the graphics card, for the Performance tab of the control panel.
'use strict';
const { app, ipcMain } = require('electron');
const { displays, physOf } = require('./displays');

let controlWindow = () => null;   // the control panel's window, given by main.js in setup()
// What is known about the graphics card, for the Performance tab: the cards in the PC, which Chromium features run
// on the card, each display's refresh rate and scaling, and any time the graphics process had to be restarted.
const graphicsRestarts = [];
app.on('child-process-gone', (_e, details) => {
  if (details.type !== 'GPU') return;
  graphicsRestarts.push({ at: Date.now(), reason: details.reason });
  const win = controlWindow();
  if (win && !win.isDestroyed()) win.webContents.send('shell:graphics-restarted', { at: Date.now(), reason: details.reason });
});
ipcMain.handle('shell:graphics', async () => {
  let cards = [];
  try { cards = ((await app.getGPUInfo('basic')).gpuDevice || []).map((d) => ({ vendorId: d.vendorId, deviceId: d.deviceId, active: !!d.active })); } catch (e) { /* not available */ }
  const shown = displays().map((d) => { const phys = physOf(d); return { label: d.label || '', width: phys.width, height: phys.height, scale: d.devicePixelRatio || 1, refresh: d.refresh || 0 }; });
  return { cards, features: app.getGPUFeatureStatus(), displays: shown, restarts: graphicsRestarts.slice(-20) };
});

function setup(options) { controlWindow = options.controlWindow; }
module.exports = { setup };
