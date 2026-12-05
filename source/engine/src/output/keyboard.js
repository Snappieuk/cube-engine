// Keys pressed on the canvas window.
import { LEAD, MASTER, PREVIEW, SHELL, SPLIT, WEB, cfg, chan } from './state.js';
import { defs, muted, nav, rt, testOn } from './layerbasics.js';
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
  if (webFocus && rt.get(webFocus) && rt.get(webFocus).web) return webFocus;
  for (let i = defs.length - 1; i >= 0; i--) { const d = defs[i], r = rt.get(d.id); if (!r || !r.loaded || d.visible === false) continue; return r.web ? d.id : null; }
  return null;
}
function webKey(e, type) {
  const webFocus = keyWeb();
  if (!(WEB && webFocus) || arranging()) return false;
  const code = KEYMAP[e.key] || (e.key.length === 1 ? e.key : null);
  if (!code) return true;
  const mods = []; if (e.shiftKey) mods.push('shift'); if (e.ctrlKey) mods.push('control'); if (e.altKey) mods.push('alt');
  window.engineShell.webInput(webFocus, { type, keyCode: code, modifiers: mods });
  if (type === 'keyDown' && e.key.length === 1 && !e.ctrlKey && !e.altKey) window.engineShell.webInput(webFocus, { type: 'char', keyCode: e.key, modifiers: mods });
  e.preventDefault();
  return true;
}
addEventListener('keyup', (e) => { webKey(e, 'keyUp'); });
addEventListener('keydown', (e) => {
  if (PREVIEW) return;
  // Escape leaves mapping, or else gets out of the canvas back to the control panel. Shift+Esc goes to the page.
  if (e.key === 'Escape' && !e.shiftKey) {
    e.preventDefault(); e.stopImmediatePropagation();
    if (document.pointerLockElement) { document.exitPointerLock(); return; }
    if (mapping.on) { chan.postMessage({ t: 'mapEsc' }); return; }
    if (SHELL) window.engineShell.hideCanvas();
    return;
  }
  // Ctrl+L: capture the mouse on 360 content (FPS style), or drag to look. Never sent to games.
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'l' && MASTER) {
    e.preventDefault();
    const next = cfg.lookMode === 'drag' ? 'capture' : 'drag';
    if (next === 'drag' && document.pointerLockElement) document.exitPointerLock();
    chan.postMessage({ t: 'lookMode', mode: next });
    return;
  }
  // Ctrl+Z / Ctrl+Y undo and redo in the control panel, unless a web page has the keyboard
  if ((e.ctrlKey || e.metaKey) && ['z', 'y'].includes(e.key.toLowerCase()) && MASTER && !(SHELL && webFocus && !arranging())) {
    e.preventDefault(); chan.postMessage({ t: 'undo', dir: e.key.toLowerCase() === 'y' || e.shiftKey ? 1 : -1 }); return;
  }
  const dp = MASTER && !arranging() && frontDirect();
  if (dp) { forwardKey(dp, e, 'keydown'); try { dp.contentWindow.focus(); } catch (err) { /* ignore */ } if (!['F11', 'F5'].includes(e.key)) e.preventDefault(); return; }
  if (webKey(e, 'keyDown')) return;
  const fp = MASTER && !arranging() && frontPage();
  if (fp) { forwardKey(fp.r.page.frame, e, 'keydown'); if (!['F11', 'F5'].includes(e.key)) e.preventDefault(); return; }
  const k = e.key.toLowerCase();
  if (!MASTER) return;
  if (!LEAD) { e.preventDefault(); chan.postMessage({ t: 'rkey', to: 'canvas', type: 'down', key: e.key, code: e.code }); return; }
  if (k === 'm') { chan.postMessage({ t: 'mouseMode', mode: arranging() ? 'interact' : 'arrange' }); return; }
  if (k === 't') { commands.test({ on: !testOn }); if (SPLIT) chan.postMessage({ t: 'test', on: testOn }); return; }
  if (k === ' ') { e.preventDefault(); togglePlay(); return; }
  if (['pagedown', 'pageup', 'arrowright', 'arrowleft'].includes(k) && !(topModel() && modelOpts(topModel()).mode === 'walk')) {
    e.preventDefault(); chan.postMessage({ t: 'canvasKey', dir: k === 'pagedown' || k === 'arrowright' ? 1 : -1 }); return;
  }
  keys.add(k); keyNav();
});
addEventListener('keyup', (e) => {
  if (!MASTER) return;
  { const dp = !arranging() && frontDirect(); if (dp) { forwardKey(dp, e, 'keyup'); return; } }
  { const fp = frontPage(); if (fp) { forwardKey(fp.r.page.frame, e, 'keyup'); return; } }
  if (!LEAD) { chan.postMessage({ t: 'rkey', to: 'canvas', type: 'up', key: e.key, code: e.code }); return; }
  keys.delete(e.key.toLowerCase()); keyNav();
});
function keyNav() {
  const t = topModel(); if (!t || modelOpts(t).mode !== 'walk') return;
  const has = (...a) => a.some((x) => keys.has(x));
  nav.owner = t.id; nav.vt = performance.now() + 1e9;
  nav.v = { fwd: (has('w', 'arrowup') ? 1 : 0) - (has('s', 'arrowdown') ? 1 : 0), strafe: (has('d') ? 1 : 0) - (has('a') ? 1 : 0),
    turn: (has('arrowleft', 'q') ? 1 : 0) - (has('arrowright', 'e') ? 1 : 0), rise: (has('r') ? 1 : 0) - (has('c') ? 1 : 0) };
  if (!Object.values(nav.v).some((x) => x)) nav.vt = 0;
}
if (MASTER) document.addEventListener('pointerdown', unlockAudio);
// the first click lets the browser play sound: unmute what was muted only for autoplay, never what the user muted
function unlockAudio() {
  if (!MASTER || muted) return;
  for (const [id, r] of rt) {
    const d = defs.find((x) => x.id === id);
    if (r.video && r.video.muted && !r.userMuted && !(d && d.muted)) r.video.muted = false;
  }
}
