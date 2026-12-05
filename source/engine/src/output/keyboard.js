// Keys pressed on the canvas window.
import { LEAD, MASTER, PREVIEW, SHELL, SPLIT, WEB, settings, channel } from './state.js';
import { layerList, muted, nav, layerParts, testOn } from './layerbasics.js';
import { frontDirect } from './directpages.js';
import { forwardKey, frontPage } from './pagecull.js';
import { webFocus } from './webstream.js';
import { arranging } from './pointer.js';
import { modelOpts, topModel } from './models.js';
import { commands, togglePlay } from './commands.js';
import { mapping } from './mapping.js';

const keys = new Set();
const KEYMAP = { ArrowLeft: 'Left', ArrowRight: 'Right', ArrowUp: 'Up', ArrowDown: 'Down', ' ': 'Space', Enter: 'Enter', Backspace: 'Backspace', Tab: 'Tab', Escape: 'Escape', Delete: 'Delete', Home: 'Home', End: 'End', PageUp: 'PageUp', PageDown: 'PageDown' };
// the web page with the keyboard: the one clicked last, or the front layer if that is a web page
function keyWeb() {
  if (webFocus && layerParts.get(webFocus) && layerParts.get(webFocus).web) return webFocus;
  for (let i = layerList.length - 1; i >= 0; i--) { const layer = layerList[i], parts = layerParts.get(layer.id); if (!parts || !parts.loaded || layer.visible === false) continue; return parts.web ? layer.id : null; }
  return null;
}
function webKey(event, type) {
  const focused = keyWeb();
  if (!(WEB && focused) || arranging()) return false;
  const code = KEYMAP[event.key] || (event.key.length === 1 ? event.key : null);
  if (!code) return true;
  const mods = []; if (event.shiftKey) mods.push('shift'); if (event.ctrlKey) mods.push('control'); if (event.altKey) mods.push('alt');
  window.engineShell.webInput(focused, { type, keyCode: code, modifiers: mods });
  if (type === 'keyDown' && event.key.length === 1 && !event.ctrlKey && !event.altKey) window.engineShell.webInput(focused, { type: 'char', keyCode: event.key, modifiers: mods });
  event.preventDefault();
  return true;
}
addEventListener('keyup', (event) => { webKey(event, 'keyUp'); });
addEventListener('keydown', (event) => {
  if (PREVIEW) return;
  // Escape leaves mapping, or else gets out of the canvas back to the control panel. Shift+Esc goes to the page.
  if (event.key === 'Escape' && !event.shiftKey) {
    event.preventDefault(); event.stopImmediatePropagation();
    if (document.pointerLockElement) { document.exitPointerLock(); return; }
    if (mapping.on) { channel.postMessage({ t: 'mapEsc' }); return; }
    if (SHELL) window.engineShell.hideCanvas();
    return;
  }
  // Ctrl+L: capture the mouse on 360 content (FPS style), or drag to look. Never sent to games.
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'l' && MASTER) {
    event.preventDefault();
    const next = settings.lookMode === 'drag' ? 'capture' : 'drag';
    if (next === 'drag' && document.pointerLockElement) document.exitPointerLock();
    channel.postMessage({ t: 'lookMode', mode: next });
    return;
  }
  // Ctrl+Z / Ctrl+Y undo and redo in the control panel, unless a web page has the keyboard
  if ((event.ctrlKey || event.metaKey) && ['z', 'y'].includes(event.key.toLowerCase()) && MASTER && !(SHELL && webFocus && !arranging())) {
    event.preventDefault(); channel.postMessage({ t: 'undo', dir: event.key.toLowerCase() === 'y' || event.shiftKey ? 1 : -1 }); return;
  }
  const dp = MASTER && !arranging() && frontDirect();
  if (dp) { forwardKey(dp, event, 'keydown'); try { dp.contentWindow.focus(); } catch (err) { /* ignore */ } if (!['F11', 'F5'].includes(event.key)) event.preventDefault(); return; }
  if (webKey(event, 'keyDown')) return;
  const fp = MASTER && !arranging() && frontPage();
  if (fp) { forwardKey(fp.r.page.frame, event, 'keydown'); if (!['F11', 'F5'].includes(event.key)) event.preventDefault(); return; }
  const k = event.key.toLowerCase();
  if (!MASTER) return;
  if (!LEAD) { event.preventDefault(); channel.postMessage({ t: 'rkey', to: 'canvas', type: 'down', key: event.key, code: event.code }); return; }
  if (k === 'm') { channel.postMessage({ t: 'mouseMode', mode: arranging() ? 'interact' : 'arrange' }); return; }
  if (k === 't') { commands.test({ on: !testOn }); if (SPLIT) channel.postMessage({ t: 'test', on: testOn }); return; }
  if (k === ' ') { event.preventDefault(); togglePlay(); return; }
  if (['pagedown', 'pageup', 'arrowright', 'arrowleft'].includes(k) && !(topModel() && modelOpts(topModel()).mode === 'walk')) {
    event.preventDefault(); channel.postMessage({ t: 'canvasKey', dir: k === 'pagedown' || k === 'arrowright' ? 1 : -1 }); return;
  }
  keys.add(k); keyNav();
});
addEventListener('keyup', (event) => {
  if (!MASTER) return;
  { const dp = !arranging() && frontDirect(); if (dp) { forwardKey(dp, event, 'keyup'); return; } }
  { const fp = frontPage(); if (fp) { forwardKey(fp.r.page.frame, event, 'keyup'); return; } }
  if (!LEAD) { channel.postMessage({ t: 'rkey', to: 'canvas', type: 'up', key: event.key, code: event.code }); return; }
  keys.delete(event.key.toLowerCase()); keyNav();
});
function keyNav() {
  const model = topModel(); if (!model || modelOpts(model).mode !== 'walk') return;
  const has = (...a) => a.some((x) => keys.has(x));
  nav.owner = model.id; nav.vt = performance.now() + 1e9;
  nav.v = { fwd: (has('w', 'arrowup') ? 1 : 0) - (has('s', 'arrowdown') ? 1 : 0), strafe: (has('d') ? 1 : 0) - (has('a') ? 1 : 0),
    turn: (has('arrowleft', 'q') ? 1 : 0) - (has('arrowright', 'e') ? 1 : 0), rise: (has('r') ? 1 : 0) - (has('c') ? 1 : 0) };
  if (!Object.values(nav.v).some((x) => x)) nav.vt = 0;
}
if (MASTER) document.addEventListener('pointerdown', unlockAudio);
// the first click lets the browser play sound: unmute what was muted only for autoplay, never what the user muted
function unlockAudio() {
  if (!MASTER || muted) return;
  for (const [id, parts] of layerParts) {
    const layer = layerList.find((x) => x.id === id);
    if (parts.video && parts.video.muted && !parts.userMuted && !(layer && layer.muted)) parts.video.muted = false;
  }
}
