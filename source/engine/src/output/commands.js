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
export function ytDuration(r) { if (!r.yt) return 0; try { const p = ytPlayer(r); const t = p && p.getDuration && p.getDuration(); return isFinite(t) && t > 0 && !r.yt.ad ? t : 0; } catch (e) { return 0; } }
// Space: pause or play every video that is showing
export function togglePlay() {
  for (const r of layerParts.values()) if (r.video) { if (r.video.paused) r.video.play().catch(() => {}); else r.video.pause(); }
  if (MASTER) postStatus();
}
export let statusAt = 0;
export function postStatus() {
  if (!MASTER) return;
  statusAt = performance.now();
  // every canvas window says where its screens are, so the preview can mirror each one from its own capture
  const geo = rigOf(settings).geo, map = {};
  for (const v of visible) { const c = geo[v.name] && geo[v.name].canvas; if (c) map[v.name] = [screenPoint(v, c[0], c[1]), screenPoint(v, c[0] + c[2], c[1]), screenPoint(v, c[0], c[1] + c[3])]; }
  channel.postMessage({ t: 'cvlayout', group: GROUP, win: [innerWidth, innerHeight], vis: visible.map((v) => [v.name, v.rect.x, v.rect.y, v.rect.w, v.rect.h]), map });
  if (!LEAD) return;
  const layers = {};
  for (const d of layerList) {
    const r = layerParts.get(d.id);
    if (!r) continue;
    const v = r.video;
    layers[d.id] = {
      loaded: r.loaded, error: r.error, kind: r.kind, aspect: r.aspect, direct: !!r.direct,
      playing: v ? !v.paused : false, time: v ? v.currentTime : 0, duration: ytDuration(r) || (v && isFinite(v.duration) ? v.duration : 0), muted: v ? v.muted : false,
      ad: !!(r.yt && r.yt.ad), title: r.yt ? r.yt.title : undefined, proj: r.yt ? r.yt.proj : undefined, vsize: v ? [v.videoWidth, v.videoHeight] : null,
      slide: r.slides ? r.slides.index : null, slides: r.slides ? r.slides.files.length : null,
      size: r.size0 ? r.size0.toArray().map((x) => +x.toFixed(3)) : null, anim: !!r.mixer,
    };
  }
  channel.postMessage({
    t: 'status', role: ROLE, layers, test: testOn, windows: +QUERY.get('windows') || 1,
    outRes: [Math.round(innerWidth * devicePixelRatio), Math.round(innerHeight * devicePixelRatio)],
    hidden: document.visibilityState === 'hidden',
    render: renderer.getSize(new THREE.Vector2()).toArray(), fps: Math.round(fpsNow), perf: settings.perf, gpu: GPU_NAME, stats: perfSample, pageOnTop: pageOnTop(),
    gamepad: !!([...(navigator.getGamepads ? navigator.getGamepads() : [])].find((p) => p && p.connected)),
  });
}
export function setConfig(c) {
  const geo = () => JSON.stringify({ r: settings.room, g: settings.rig, u: settings.sub, e: settings.eye, l: settings.layout, ro: settings.rot, f: settings.flip, s: settings.screens, p: settings.perf });
  const before = geo();
  setSettings(mergeConfig(c)); setSettingsVersion(settingsVersion + 1);
  computeLayout();
  for (const r of layerParts.values()) if (r.video && MASTER) r.video.volume = settings.volume;
  if (MASTER && before !== geo()) for (const d of layerList) { const r = layerParts.get(d.id); if (d.type === 'volume' && r && r.iframe) r.iframe.src = volumeSrc(d); }
  for (const d of layerList) { const r = layerParts.get(d.id); if (r && d.type === 'web' && r.key !== sourceKey(d)) { disposeLayerParts(r); layerParts.delete(d.id); createLayerParts(d); } }
  placeFrames();
  setStats(settings.showStats);
  setDirty(true);
}
// the window playing the content: the canvas, or the preview while the canvas is closed
// does this window play the content right now? The canvas window always, the preview only while the canvas is closed
function hosting() { return MASTER || !canvasOpen(); }
export function layerCmd(m) {
  const r = layerParts.get(m.id);
  if (!r) return;
  const v = r.video;
  const yp = r.yt && ytPlayer(r);
  if (yp && yp.seekTo) {
    try {
      if (m.cmd === 'seek' && isFinite(m.time)) { yp.seekTo(Math.max(0, m.time), true); postStatus(); return; }
      if (m.cmd === 'restart') { yp.seekTo(0, true); yp.playVideo(); postStatus(); return; }
    } catch (e) { /* fall back to the video element */ }
  }
  switch (m.cmd) {
    case 'toggle': if (v) { if (v.paused) v.play().catch(() => {}); else v.pause(); } break;
    case 'play': if (v) v.play().catch(() => {}); break;
    case 'pause': if (v) v.pause(); break;
    case 'seek': if (v && isFinite(m.time)) v.currentTime = Math.max(0, m.time); break;
    case 'restart': if (v) { v.currentTime = 0; v.play().catch(() => {}); } break;
    case 'mute': r.userMuted = !!m.on; if (v) v.muted = !!m.on; break;
    case 'nav': if (r.web && (!SPLIT || LEAD)) window.engineShell.webNav(r.id, m.action, m.url); break;
    case 'reload': if (r.web) { if (!SPLIT || LEAD) window.engineShell.webNav(r.id, 'reload'); } else if (r.direct && r.iframe) { try { r.iframe.contentWindow.location.reload(); } catch (e) { r.iframe.src = r.iframe.src; } } else if (r.page && r.page.frame) { try { r.page.frame.contentWindow.location.reload(); } catch (e) { r.page.frame.src = r.page.frame.src; } } break;
    case 'slide': if (r.slides) gotoSlide(r, m.index !== undefined ? m.index : r.slides.index + (m.delta || 0)); break;
    default: break;
  }
  setDirty(true);
  postStatus();
}
// a press, move, release or scroll at a point in this window, given to whatever is under it.
// While it runs, fromAfar is set: the mouse can't be locked from another window, so looking around works by dragging.
export let fromAfar = false;
function pointAt(m, p) { fromAfar = true; try { pointAt1(m, p); } finally { fromAfar = false; } }
function pointAt1(m, p) {
  const btns = m.buttons !== undefined ? m.buttons : m.type === 'up' ? 0 : 1;
  // a page shown directly in a frame takes the point itself
  for (let i = layerList.length - 1; i >= 0; i--) {
    const d = layerList[i], r = layerParts.get(d.id);
    if (!r || !r.direct || !r.iframe || d.visible === false) continue;
    const b = r.iframe.getBoundingClientRect();
    if (p[0] < b.left || p[0] > b.right || p[1] < b.top || p[1] > b.bottom) continue;
    framePointer(r.iframe, { type: m.type, x: p[0] - b.left, y: p[1] - b.top, buttons: btns, deltaY: m.deltaY });
    return;
  }
  // everything else (web pages drawn on the canvas included) hears it as a pointer event on this window
  const target = document.elementFromPoint(p[0], p[1]) || document.body;
  const base = { bubbles: true, cancelable: true, clientX: p[0], clientY: p[1], screenX: p[0], screenY: p[1], button: m.button || 0, buttons: btns, movementX: +m.mx || 0, movementY: +m.my || 0 };
  const pe = (type) => new PointerEvent(type, { ...base, pointerId: 77, pointerType: 'mouse', isPrimary: true });
  if (m.type === 'down') target.dispatchEvent(pe('pointerdown'));
  else if (m.type === 'move') target.dispatchEvent(pe('pointermove'));
  else if (m.type === 'up') { target.dispatchEvent(pe('pointerup')); target.dispatchEvent(new MouseEvent((m.button | 0) === 2 ? 'contextmenu' : 'click', base)); }
  else if (m.type === 'wheel') target.dispatchEvent(new WheelEvent('wheel', { ...base, deltaY: m.deltaY || 0 }));
}
// where the network remote's pointer is, shown as a ring so people can follow it
let rcurEl = null, rcurT = null;
function remoteCursor(p) {
  if (!rcurEl) { rcurEl = document.createElement('div'); rcurEl.id = 'rcursor'; rcurEl.style.cssText = 'position:fixed;z-index:60;width:22px;height:22px;margin:-11px 0 0 -11px;border:2px solid #fff;border-radius:50%;box-shadow:0 0 0 2px rgba(0,0,0,.6);pointer-events:none;transition:opacity .3s'; document.body.append(rcurEl); }
  rcurEl.style.left = p[0] + 'px'; rcurEl.style.top = p[1] + 'px'; rcurEl.style.opacity = '1';
  clearTimeout(rcurT); rcurT = setTimeout(() => { if (rcurEl) rcurEl.style.opacity = '0'; }, 3000);
}
export const commands = {
  cue: (m) => startCue(m),
  // a press, drag or release from the control panel's 3D view, at a canvas point: played here as if on the screens
  vpointer: (m) => {
    // to the canvas window when it is open, else to the preview, which is then playing everything itself
    if (m.to === 'preview' ? !PREVIEW : !MASTER) return;
    const p = clientOfCanvas(m.cu, m.cv, m.type === 'down' ? true : m.type === 'move' || m.type === 'up' ? false : undefined);
    if (m.type === 'up') setVpSurf(null);
    if (!p) return;
    if (m.remote) remoteCursor(p);
    pointAt(m, p);
  },
  gsync: (m) => takeSync(m),
  nodeFocus: (m) => { if (PREVIEW) { setNodeFocus(m.id || null); recheckPreview(); } },
  // keys from the network remote, played here as if typed on this PC
  rkey: (m) => {
    if (m.to === 'preview' ? !PREVIEW : !LEAD) return;
    const type = m.type === 'up' ? 'keyup' : 'keydown';
    const kc = { ' ': 32, Enter: 13, Backspace: 8, Escape: 27, Tab: 9, ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40 }[m.key] || (m.key.length === 1 ? m.key.toUpperCase().charCodeAt(0) : 0);
    const ev = { key: m.key, code: m.code || '', keyCode: kc, location: 0, repeat: false };
    // a game or page in front takes the key, as it would from this keyboard
    const fp = !arranging() && frontPage();
    if (PREVIEW || m.key === 'Escape') {   // the preview ignores the keyboard, and Esc from a remote must not close the canvas
      if (fp) { forwardKey(fp.r.page.frame, ev, type); return; }
      if (type === 'keyup') return;
      if (m.key === ' ') { togglePlay(); return; }
      if (['ArrowRight', 'ArrowLeft', 'PageDown', 'PageUp'].includes(m.key)) channel.postMessage({ t: 'canvasKey', dir: m.key === 'ArrowRight' || m.key === 'PageDown' ? 1 : -1 });
      return;
    }
    const k = new KeyboardEvent(type, { key: m.key, code: m.code || '', bubbles: true, cancelable: true });
    try { Object.defineProperty(k, 'keyCode', { get: () => kc }); } catch (e) { /* fine */ }
    dispatchEvent(k);
  },
  mapMode: (m) => { mapping.on = !!m.on; mapping.tool = m.tool === 'mask' ? 'mask' : 'pins'; mapping.focus = Array.isArray(m.focus) ? m.focus : m.focus ? [m.focus] : null; mapping.key = m.key || (mapping.focus && mapping.focus[0]); mapping.label = m.label || ''; mapping.wizard = !!m.wizard; if (mapping.on) { clearTimeout(cursorT); document.body.style.cursor = mapping.wizard ? 'default' : 'crosshair'; } setTestOn(mapping.on ? true : !!m.test); setOverlayKey(''); setDirty(true); if (MASTER) postStatus(); },
  canvasBye: () => { if (PREVIEW) { setCanvasSeen(0); canvasLayouts.clear(); } },
  status: (m) => { if (PREVIEW && (m.role === 'span' || m.role === 'main')) setCanvasSeen(performance.now()); },
  cvlayout: (m) => { if (PREVIEW) canvasLayouts.set(m.group || 0, { win: m.win, vis: new Map(m.vis.map(([n, x, y, w, h]) => [n, [x, y, w, h]])) }); },
  cfg: (m) => { const wasLook = settings.lookMode; const was = settings.canvasMouse; setConfig(m.cfg);
    if (MASTER && wasLook && wasLook !== settings.lookMode) { if (settings.lookMode === 'drag' && document.pointerLockElement) document.exitPointerLock(); toast(settings.lookMode === 'drag' ? 'Drag to look around' : 'Click to lock the mouse, Esc to unlock it'); } if (MASTER && was && was !== settings.canvasMouse) toast(settings.canvasMouse === 'arrange' ? 'Arrange: drag to move, scroll to resize' : 'Interact: clicks go to the content'); },
  state: (m) => setLayers(m.layers || []),
  layerCmd: (m) => { if (hosting()) layerCmd(m); },
  nav: (m) => { if (!hosting()) return; nav.v = { fwd: 0, strafe: 0, turn: 0, rise: 0, ...(m.v || {}) }; nav.vt = performance.now(); if (m.id) nav.owner = m.id; },
  spin: (m) => {
    if (!hosting()) return;
    const r = layerParts.get(m.id); if (!r) return;
    const d = layerList.find((x) => x.id === m.id);
    if (d && modelOpts(d).mode === 'walk') { nav.yaw += (m.dyaw || 0); nav.owner = m.id; setDirty(true); return; }
    r.spin.yaw += m.dyaw || 0; r.spin.pitch = clamp(r.spin.pitch + (m.dpitch || 0), -1.3, 1.3); r.spin.zoom += m.dzoom || 0;
    setDirty(true);
  },
  resetView: (m) => {
    if (!hosting()) return;
    const r = layerParts.get(m.id); const d = layerList.find((x) => x.id === m.id);
    if (!r || !d) return;
    r.spin = { yaw: 0, pitch: 0, zoom: 0, auto: 0 };
    if (r.loaded && modelOpts(d).mode === 'walk') resetWalk(d, r);
    setDirty(true);
  },
  walkStart: (m) => { if (!hosting()) return; const r = layerParts.get(m.id); const d = layerList.find((x) => x.id === m.id); if (r && d && r.loaded) resetWalk(d, r); },
  volume: (m) => { settings.volume = m.v; if (hosting()) for (const r of layerParts.values()) if (r.video) r.video.volume = m.v; },
  test: (m) => { setTestOn(!!m.on); placeFrames(); if (MASTER) postStatus(); setDirty(true); },
  hello: () => { postStatus(); if (MASTER) setDirty(true); },   // a control panel that has just opened needs a fresh copy of the picture
};
channel.onmessage = (e) => { const m = e.data; if (m && commands[m.t]) commands[m.t](m); };

// other parts change these through here
export function setFpsNow(value) { fpsNow = value; return value; }
