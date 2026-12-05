// Telling the control panel what is happening, and doing what it asks.
import { clamp } from '../maths.js';
import * as THREE from 'three';
import { mergeConfig, rigOf } from '../shared.js';
import { GROUP, LEAD, MASTER, PREVIEW, QUERY, ROLE, SPLIT, settings, channel, setSettings, setSettingsVersion, settingsVersion } from './state.js';
import { GPU_NAME, perfSample, renderer } from './renderer.js';
import { computeLayout, visible } from './surfaces.js';
import { layerList, nav, layerParts, setDirty, setTestOn, startCue, testOn } from './layerbasics.js';
import { createLayerParts, disposeLayerParts, sourceKey, toast } from './layerruntime.js';
import { forwardKey, frontPage } from './pagecull.js';
import { canvasLayouts, canvasOpen, recheckPreview, setCanvasSeen, setNodeFocus } from './mirror.js';
import { ytPlayer } from './youtube.js';
import { gotoSlide } from './slides.js';
import { setLayers } from './layerlist.js';
import { arranging, clientOfCanvas, setVpSurf, screenPoint } from './pointer.js';
import { cursorT, setStats } from './statsview.js';
import { modelOpts, resetWalk } from './models.js';
import { volumeSrc, framePointer, placeFrames } from './frames.js';
import { mapping } from './mapping.js';
import { setOverlayKey } from './loop.js';
import { takeSync } from './sync.js';
import { pageOnTop } from './report.js';

export let fpsNow = 0;
export function ytDuration(parts) { if (!parts.yt) return 0; try { const player = ytPlayer(parts); const duration = player && player.getDuration && player.getDuration(); return isFinite(duration) && duration > 0 && !parts.yt.ad ? duration : 0; } catch (error) { return 0; } }
// Space: pause or play every video that is showing
export function togglePlay() {
  for (const parts of layerParts.values()) if (parts.video) { if (parts.video.paused) parts.video.play().catch(() => {}); else parts.video.pause(); }
  if (MASTER) postStatus();
}
export let statusAt = 0;
export function postStatus() {
  if (!MASTER) return;
  statusAt = performance.now();
  // every canvas window says where its screens are, so the preview can mirror each one from its own capture
  const geo = rigOf(settings).geo, map = {};
  for (const v of visible) { const canvasArea = geo[v.name] && geo[v.name].canvas; if (canvasArea) map[v.name] = [screenPoint(v, canvasArea[0], canvasArea[1]), screenPoint(v, canvasArea[0] + canvasArea[2], canvasArea[1]), screenPoint(v, canvasArea[0], canvasArea[1] + canvasArea[3])]; }
  channel.postMessage({ t: 'cvlayout', group: GROUP, win: [innerWidth, innerHeight], vis: visible.map((v) => [v.name, v.rect.x, v.rect.y, v.rect.w, v.rect.h]), map });
  if (!LEAD) return;
  const layers = {};
  for (const layer of layerList) {
    const parts = layerParts.get(layer.id);
    if (!parts) continue;
    const v = parts.video;
    layers[layer.id] = {
      loaded: parts.loaded, error: parts.error, kind: parts.kind, aspect: parts.aspect, direct: !!parts.direct,
      playing: v ? !v.paused : false, time: v ? v.currentTime : 0, duration: ytDuration(parts) || (v && isFinite(v.duration) ? v.duration : 0), muted: v ? v.muted : false,
      ad: !!(parts.yt && parts.yt.ad), title: parts.yt ? parts.yt.title : undefined, proj: parts.yt ? parts.yt.proj : undefined, vsize: v ? [v.videoWidth, v.videoHeight] : null,
      slide: parts.slides ? parts.slides.index : null, slides: parts.slides ? parts.slides.files.length : null,
      size: parts.size0 ? parts.size0.toArray().map((x) => +x.toFixed(3)) : null, anim: !!parts.mixer,
    };
  }
  channel.postMessage({
    t: 'status', role: ROLE, layers, test: testOn, windows: +QUERY.get('windows') || 1,
    outRes: [Math.round(innerWidth * devicePixelRatio), Math.round(innerHeight * devicePixelRatio)],
    hidden: document.visibilityState === 'hidden',
    render: renderer.getSize(new THREE.Vector2()).toArray(), fps: Math.round(fpsNow), perf: settings.perf, gpu: GPU_NAME, stats: perfSample, pageOnTop: pageOnTop(),
    gamepad: !!([...(navigator.getGamepads ? navigator.getGamepads() : [])].find((pad) => pad && pad.connected)),
  });
}
export function setConfig(incoming) {
  const geo = () => JSON.stringify({ r: settings.room, g: settings.rig, u: settings.sub, e: settings.eye, l: settings.layout, ro: settings.rot, f: settings.flip, s: settings.screens, p: settings.perf });
  const before = geo();
  setSettings(mergeConfig(incoming)); setSettingsVersion(settingsVersion + 1);
  computeLayout();
  for (const parts of layerParts.values()) if (parts.video && MASTER) parts.video.volume = settings.volume;
  if (MASTER && before !== geo()) for (const layer of layerList) { const parts = layerParts.get(layer.id); if (layer.type === 'volume' && parts && parts.iframe) parts.iframe.src = volumeSrc(layer); }
  for (const layer of layerList) { const event = layerParts.get(layer.id); if (event && layer.type === 'web' && event.key !== sourceKey(layer)) { disposeLayerParts(event); layerParts.delete(layer.id); createLayerParts(layer); } }
  placeFrames();
  setStats(settings.showStats);
  setDirty(true);
}
// the window playing the content: the canvas, or the preview while the canvas is closed
// does this window play the content right now? The canvas window always, the preview only while the canvas is closed
function hosting() { return MASTER || !canvasOpen(); }
export function layerCmd(message) {
  const parts = layerParts.get(message.id);
  if (!parts) return;
  const v = parts.video;
  const yp = parts.yt && ytPlayer(parts);
  if (yp && yp.seekTo) {
    try {
      if (message.cmd === 'seek' && isFinite(message.time)) { yp.seekTo(Math.max(0, message.time), true); postStatus(); return; }
      if (message.cmd === 'restart') { yp.seekTo(0, true); yp.playVideo(); postStatus(); return; }
    } catch (error) { /* fall back to the video element */ }
  }
  playbackCommand(message, parts, v);
  setDirty(true);
  postStatus();
}

// Play, pause, seek, mute and slide commands for a video or a slide deck.
function playbackCommand(message, parts, v) {
  switch (message.cmd) {
    case 'toggle': if (v) { if (v.paused) v.play().catch(() => {}); else v.pause(); } break;
    case 'play': if (v) v.play().catch(() => {}); break;
    case 'pause': if (v) v.pause(); break;
    case 'seek': if (v && isFinite(message.time)) v.currentTime = Math.max(0, message.time); break;
    case 'restart': if (v) { v.currentTime = 0; v.play().catch(() => {}); } break;
    case 'mute': parts.userMuted = !!message.on; if (v) v.muted = !!message.on; break;
    case 'nav': if (parts.web && (!SPLIT || LEAD)) window.engineShell.webNav(parts.id, message.action, message.url); break;
    case 'reload': if (parts.web) { if (!SPLIT || LEAD) window.engineShell.webNav(parts.id, 'reload'); } else if (parts.direct && parts.iframe) { try { parts.iframe.contentWindow.location.reload(); } catch (error) { parts.iframe.src = parts.iframe.src; } } else if (parts.page && parts.page.frame) { try { parts.page.frame.contentWindow.location.reload(); } catch (error) { parts.page.frame.src = parts.page.frame.src; } } break;
    case 'slide': if (parts.slides) gotoSlide(parts, message.index !== undefined ? message.index : parts.slides.index + (message.delta || 0)); break;
    default: break;
  }
}
// a press, move, release or scroll at a point in this window, given to whatever is under it.
// While it runs, fromAfar is set: the mouse can't be locked from another window, so looking around works by dragging.
export let fromAfar = false;
function pointAt(message, spot) { fromAfar = true; try { pointAt1(message, spot); } finally { fromAfar = false; } }
function pointAt1(event, spot) {
  let btns;
  if (event.buttons !== undefined) btns = event.buttons;
  else if (event.type === 'up') btns = 0;
  else btns = 1;
  // a page shown directly in a frame takes the point itself
  for (let i = layerList.length - 1; i >= 0; i--) {
    const layer = layerList[i], parts = layerParts.get(layer.id);
    if (!parts || !parts.direct || !parts.iframe || layer.visible === false) continue;
    const b = parts.iframe.getBoundingClientRect();
    if (spot[0] < b.left || spot[0] > b.right || spot[1] < b.top || spot[1] > b.bottom) continue;
    framePointer(parts.iframe, { type: event.type, x: spot[0] - b.left, y: spot[1] - b.top, buttons: btns, deltaY: event.deltaY });
    return;
  }
  // everything else (web pages drawn on the canvas included) hears it as a pointer event on this window
  const target = document.elementFromPoint(spot[0], spot[1]) || document.body;
  const base = { bubbles: true, cancelable: true, clientX: spot[0], clientY: spot[1], screenX: spot[0], screenY: spot[1], button: event.button || 0, buttons: btns, movementX: +event.mx || 0, movementY: +event.my || 0 };
  const pe = (type) => new PointerEvent(type, { ...base, pointerId: 77, pointerType: 'mouse', isPrimary: true });
  if (event.type === 'down') target.dispatchEvent(pe('pointerdown'));
  else if (event.type === 'move') target.dispatchEvent(pe('pointermove'));
  else if (event.type === 'up') { target.dispatchEvent(pe('pointerup')); target.dispatchEvent(new MouseEvent((event.button | 0) === 2 ? 'contextmenu' : 'click', base)); }
  else if (event.type === 'wheel') target.dispatchEvent(new WheelEvent('wheel', { ...base, deltaY: event.deltaY || 0 }));
}
// where the network remote's pointer is, shown as a ring so people can follow it
let rcurEl = null, rcurT = null;
function remoteCursor(spot) {
  if (!rcurEl) { rcurEl = document.createElement('div'); rcurEl.id = 'rcursor'; rcurEl.style.cssText = 'position:fixed;z-index:60;width:22px;height:22px;margin:-11px 0 0 -11px;border:2px solid #fff;border-radius:50%;box-shadow:0 0 0 2px rgba(0,0,0,.6);pointer-events:none;transition:opacity .3s'; document.body.append(rcurEl); }
  rcurEl.style.left = spot[0] + 'px'; rcurEl.style.top = spot[1] + 'px'; rcurEl.style.opacity = '1';
  clearTimeout(rcurT); rcurT = setTimeout(() => { if (rcurEl) rcurEl.style.opacity = '0'; }, 3000);
}
export const commands = {
  cue: (message) => startCue(message),
  // a press, drag or release from the control panel's 3D view, at a canvas point: played here as if on the screens
  vpointer: (message) => {
    // to the canvas window when it is open, else to the preview, which is then playing everything itself
    if (message.to === 'preview' ? !PREVIEW : !MASTER) return;
    const pickValue = () => { if (message.type === 'down') return true; if (message.type === 'move' || message.type === 'up') return false; return undefined; };
    const canvas = clientOfCanvas(message.cu, message.cv, pickValue());
    if (message.type === 'up') setVpSurf(null);
    if (!canvas) return;
    if (message.remote) remoteCursor(canvas);
    pointAt(message, canvas);
  },
  gsync: (message) => takeSync(message),
  nodeFocus: (message) => { if (PREVIEW) { setNodeFocus(message.id || null); recheckPreview(); } },
  // keys from the network remote, played here as if typed on this PC
  rkey: (event) => {
    if (event.to === 'preview' ? !PREVIEW : !LEAD) return;
    const type = event.type === 'up' ? 'keyup' : 'keydown';
    const kc = { ' ': 32, Enter: 13, Backspace: 8, Escape: 27, Tab: 9, ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40 }[event.key] || (event.key.length === 1 ? event.key.toUpperCase().charCodeAt(0) : 0);
    const ev = { key: event.key, code: event.code || '', keyCode: kc, location: 0, repeat: false };
    // a game or page in front takes the key, as it would from this keyboard
    const fp = !arranging() && frontPage();
    if (PREVIEW || event.key === 'Escape') {   // the preview ignores the keyboard, and Esc from a remote must not close the canvas
      if (fp) { forwardKey(fp.r.page.frame, ev, type); return; }
      if (type === 'keyup') return;
      if (event.key === ' ') { togglePlay(); return; }
      if (['ArrowRight', 'ArrowLeft', 'PageDown', 'PageUp'].includes(event.key)) channel.postMessage({ t: 'canvasKey', dir: event.key === 'ArrowRight' || event.key === 'PageDown' ? 1 : -1 });
      return;
    }
    const k = new KeyboardEvent(type, { key: event.key, code: event.code || '', bubbles: true, cancelable: true });
    try { Object.defineProperty(k, 'keyCode', { get: () => kc }); } catch (error) { /* fine */ }
    dispatchEvent(k);
  },
  mapMode: (event) => { mapping.on = !!event.on; mapping.tool = event.tool === 'mask' ? 'mask' : 'pins'; if (Array.isArray(event.focus)) mapping.focus = event.focus; else if (event.focus) mapping.focus = [event.focus]; else mapping.focus = null; mapping.key = event.key || (mapping.focus && mapping.focus[0]); mapping.label = event.label || ''; mapping.wizard = !!event.wizard; if (mapping.on) { clearTimeout(cursorT); document.body.style.cursor = mapping.wizard ? 'default' : 'crosshair'; } setTestOn(mapping.on ? true : !!event.test); setOverlayKey(''); setDirty(true); if (MASTER) postStatus(); },
  canvasBye: () => { if (PREVIEW) { setCanvasSeen(0); canvasLayouts.clear(); } },
  status: (message) => { if (PREVIEW && (message.role === 'span' || message.role === 'main')) setCanvasSeen(performance.now()); },
  cvlayout: (message) => { if (PREVIEW) canvasLayouts.set(message.group || 0, { win: message.win, vis: new Map(message.vis.map(([screenName, x, y, width, height]) => [screenName, [x, y, width, height]])) }); },
  cfg: (message) => { const wasLook = settings.lookMode; const was = settings.canvasMouse; setConfig(message.cfg);
    if (MASTER && wasLook && wasLook !== settings.lookMode) { if (settings.lookMode === 'drag' && document.pointerLockElement) document.exitPointerLock(); toast(settings.lookMode === 'drag' ? 'Drag to look around' : 'Click to lock the mouse, Esc to unlock it'); } if (MASTER && was && was !== settings.canvasMouse) toast(settings.canvasMouse === 'arrange' ? 'Arrange: drag to move, scroll to resize' : 'Interact: clicks go to the content'); },
  state: (message) => setLayers(message.layers || []),
  layerCmd: (message) => { if (hosting()) layerCmd(message); },
  nav: (message) => { if (!hosting()) return; nav.v = { fwd: 0, strafe: 0, turn: 0, rise: 0, ...(message.v || {}) }; nav.vt = performance.now(); if (message.id) nav.owner = message.id; },
  spin: (message) => {
    if (!hosting()) return;
    const parts = layerParts.get(message.id); if (!parts) return;
    const layer = layerList.find((x) => x.id === message.id);
    if (layer && modelOpts(layer).mode === 'walk') { nav.yaw += (message.dyaw || 0); nav.owner = message.id; setDirty(true); return; }
    parts.spin.yaw += message.dyaw || 0; parts.spin.pitch = clamp(parts.spin.pitch + (message.dpitch || 0), -1.3, 1.3); parts.spin.zoom += message.dzoom || 0;
    setDirty(true);
  },
  resetView: (message) => {
    if (!hosting()) return;
    const parts = layerParts.get(message.id); const layer = layerList.find((x) => x.id === message.id);
    if (!parts || !layer) return;
    parts.spin = { yaw: 0, pitch: 0, zoom: 0, auto: 0 };
    if (parts.loaded && modelOpts(layer).mode === 'walk') resetWalk(layer, parts);
    setDirty(true);
  },
  walkStart: (message) => { if (!hosting()) return; const parts = layerParts.get(message.id); const layer = layerList.find((x) => x.id === message.id); if (parts && layer && parts.loaded) resetWalk(layer, parts); },
  volume: (message) => { settings.volume = message.v; if (hosting()) for (const parts of layerParts.values()) if (parts.video) parts.video.volume = message.v; },
  test: (message) => { setTestOn(!!message.on); placeFrames(); if (MASTER) postStatus(); setDirty(true); },
  hello: () => { postStatus(); if (MASTER) setDirty(true); },   // a control panel that has just opened needs a fresh copy of the picture
};
channel.onmessage = (event) => { const message = event.data; if (message && commands[message.t]) commands[message.t](message); };

// other parts change these through here
export function setFpsNow(value) { fpsNow = value; return value; }
