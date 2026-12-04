// Bridge between the Cube Engine pages and the desktop app.
'use strict';
const { contextBridge, ipcRenderer } = require('electron');

// Frames of the control window get this file too (the preview is one), but only the app's own pages get the bridge.
const own = process.isMainFrame || (/^(localhost|127\.0\.0\.1)$/.test(location.hostname) && location.pathname === '/output');
if (own) contextBridge.exposeInMainWorld('cubeShell', {
  isShell: true,
  displays: () => ipcRenderer.invoke('shell:displays'),
  openCanvas: () => ipcRenderer.invoke('shell:openCanvas'),
  closeCanvas: () => ipcRenderer.invoke('shell:closeCanvas'),
  canvasState: () => ipcRenderer.invoke('shell:canvasState'),
  canvasSources: () => ipcRenderer.invoke('shell:canvasSources'),
  refreshCanvas: () => ipcRenderer.invoke('shell:refreshCanvas'),
  placement: () => ipcRenderer.invoke('shell:placement'),
  onPlacement: (cb) => ipcRenderer.on('shell:placement', (_e, p) => cb(p)),
  setTitleBar: (o) => ipcRenderer.send('shell:titleBar', o),
  hideCanvas: () => ipcRenderer.invoke('shell:hideCanvas'),
  info: () => ipcRenderer.invoke('shell:info'),
  setAutoStart: (on) => ipcRenderer.invoke('shell:setAutoStart', on),
  openContentFolder: () => ipcRenderer.invoke('shell:openContentFolder'),
  showItem: (rel) => ipcRenderer.invoke('shell:showItem', rel),
  sources: () => ipcRenderer.invoke('shell:sources'),
  restart: () => ipcRenderer.invoke('shell:restart'),
  graphics: () => ipcRenderer.invoke('shell:graphics'),
  onGraphicsRestarted: (cb) => ipcRenderer.on('shell:graphics-restarted', (_e, r) => cb(r)),
  onDisplaysChanged: (cb) => ipcRenderer.on('shell:displays-changed', () => cb()),
  // web page layers
  webCreate: (o) => ipcRenderer.invoke('web:create', o),
  webDestroy: (id) => ipcRenderer.invoke('web:destroy', id),
  webStream: (id) => ipcRenderer.invoke('web:stream', id),
  webResize: (id, width, height) => ipcRenderer.invoke('web:resize', { id, width, height }),
  webZoom: (id, zoom) => ipcRenderer.invoke('web:zoom', { id, zoom }),
  webNav: (id, action, url) => ipcRenderer.invoke('web:nav', { id, action, url }),
  webInput: (id, ev) => ipcRenderer.send('web:input', { id, ev }),
  webInvalidate: (id) => ipcRenderer.send('web:invalidate', id),
  onWebFrame: (cb) => ipcRenderer.on('web:frame', (_e, f) => cb(f)),
  webAck: (id) => ipcRenderer.send('web:ack', id),
  // updates
  updateState: () => ipcRenderer.invoke('update:state'),
  checkUpdate: () => ipcRenderer.invoke('update:check'),
  applyEngineUpdate: () => ipcRenderer.invoke('update:applyEngine'),
  applyShellUpdate: () => ipcRenderer.invoke('update:applyShell'),
  updateOk: () => ipcRenderer.send('update:ok'),
  setUpdateAuto: (on) => ipcRenderer.send('update:auto', on),
  onUpdate: (cb) => ipcRenderer.on('update:state', (_e, st) => cb(st)),
});
