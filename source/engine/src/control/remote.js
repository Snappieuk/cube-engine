// The network remote, for a phone or tablet.
import { clamp } from '../maths.js';
import { canvasDims, presets, presetKeys } from '../shared.js';
import { $, settings, channel, kindOf, layers, library, layerStatus, outputOpen, selectedId, sessionName } from './state.js';
import { pushLayers, updateLayer } from './pushing.js';
import { loadLibrary } from './library.js';
import { addItem } from './additem.js';
import { layerAction, removeLayer, renderLayers } from './layerslist.js';
import { cmd } from './props.js';
import { curStep, goStep, shown, stepCount, stepShow, stepsOn } from './cues.js';
import { openSession } from './sessions.js';
import { setMouseMode } from './header.js';

// It sends commands through the desktop app's server, and this panel sends back what it needs to show.
let remoteT = null;
function remoteState() {
  clearTimeout(remoteT);
  remoteT = setTimeout(() => {
    const sl = [...shown()].reverse().find((l) => l.media === 'slides' && l.visible !== false), st = sl && layerStatus(sl.id);
    const state = {
      open: !!outputOpen(), session: sessionName || '',
      sessions: [...$('sessions').options].map((o) => o.value).filter(Boolean),
      steps: stepsOn() && stepCount() > 1 ? { n: stepCount(), cur: curStep() } : null,
      deck: sl && st && st.slides ? { name: sl.name, at: st.slide || 0, n: st.slides } : null,
      layers: [...shown()].reverse().map((l) => {
        const k = kindOf(l), ls = layerStatus(l.id);
        return { id: l.id, name: l.name || l.type, kind: l.type, on: l.visible !== false, opacity: l.opacity ?? 1, box: (k === 'flat' || k === 'web') && !!l.rect,
          text: l.type === 'text' ? { value: (l.text || {}).value ?? '', size: (l.text || {}).size || 0, color: (l.text || {}).color || '#e6e6e6' } : undefined,
          slides: ls.slides ? { at: ls.slide || 0, n: ls.slides } : undefined, video: ls.playing !== undefined && (l.media === 'video' || l.type === 'youtube' || /\.(mp4|webm|mov|m4v|mkv)$/i.test(l.src || '')) ? { playing: !!ls.playing, muted: !!ls.muted } : undefined };
      }),
      sel: selectedId || null, arrange: settings.canvasMouse === 'arrange',
      places: presetKeys(settings).map((k) => [k, presets(settings)[k].label]),
    };
    const body = JSON.stringify(state);
    if (body === remoteState.last) return;
    remoteState.last = body;
    fetch('/api/remote/send?to=remote', { method: 'POST', body }).catch(() => {});
  }, 250);
}
// the remote's trackpad: a pointer that moves around the canvas
const rc = { u: 0.5, v: 0.5, buttons: 0 };
function rcSend(type, button = 0, deltaY = 0) { channel.postMessage({ t: 'vpointer', to: outputOpen() ? 'canvas' : 'preview', type, cu: rc.u, cv: rc.v, button, buttons: rc.buttons, deltaY, remote: true }); }
{
  const es = new EventSource('/api/remote/events?role=control');
  es.onmessage = (e) => {
    let m; try { m = JSON.parse(e.data); } catch (err) { return; }
    if (m.c === 'hello') { remoteState.last = ''; remoteState(); }
    else if (m.c === 'next') stepShow(1);
    else if (m.c === 'back') stepShow(-1);
    else if (m.c === 'step' && stepsOn()) goStep(+m.n || 1);
    else if (m.c === 'vis' && layers.some((l) => l.id === m.id)) { updateLayer(m.id, { visible: !!m.on }, true); renderLayers(); }
    else if (m.c === 'open') $('openout').click();
    else if (m.c === 'close') $('closeout').click();
    else if (m.c === 'session' && typeof m.name === 'string') openSession(m.name);
    else if (m.c === 'add') { const go = () => { const it = library.find((x) => x.id === m.id); if (it) addItem(it); }; if (library.some((x) => x.id === m.id)) go(); else loadLibrary().then(go); }
    else if (m.c === 'addText') addItem({ kind: 'text', name: String(m.value || 'Text').slice(0, 40), value: String(m.value || 'Text').slice(0, 2000) });
    else if (m.c === 'addVisual') addItem({ kind: 'visual', name: 'Visual' });
    else if (m.c === 'addColour') addItem({ kind: 'colour', name: 'Colour' });
    else if (m.c === 'del' && layers.some((l) => l.id === m.id)) removeLayer(m.id);
    else if (m.c === 'dup') layerAction(m.id, 'dup');
    else if (m.c === 'order') { const i = layers.findIndex((l) => l.id === m.id), j = i + (m.dir > 0 ? 1 : -1); if (i >= 0 && j >= 0 && j < layers.length) { [layers[i], layers[j]] = [layers[j], layers[i]]; pushLayers(); renderLayers(); } }
    else if (m.c === 'select' && layers.some((l) => l.id === m.id)) layerAction(m.id, 'select');
    else if (m.c === 'set') {
      const l = layers.find((x) => x.id === m.id);
      if (l) {
        const patch = {};
        if (m.opacity !== undefined) patch.opacity = clamp(+m.opacity, 0, 1);
        if (m.text && l.type === 'text') { const t = {}; if (typeof m.text.value === 'string') t.value = m.text.value.slice(0, 2000); if (m.text.size !== undefined) t.size = clamp(+m.text.size, 0, 100); if (/^#[0-9a-f]{6}$/i.test(m.text.color || '')) t.color = m.text.color; patch.text = { ...l.text, ...t }; }
        updateLayer(l.id, patch, true);
      }
    }
    else if (m.c === 'nudge') {
      const l = layers.find((x) => x.id === m.id);
      if (l && l.rect) { let [x, y, w, hh] = l.rect; const k = m.ds ? (m.ds > 0 ? 1.1 : 1 / 1.1) : 1; const nw = clamp(w * k, 0.02, 3), nh = nw * hh / w; x += (w - nw) / 2 + (+m.dx || 0); y += (hh - nh) / 2 + (+m.dy || 0); updateLayer(l.id, { rect: [x, y, nw, nh] }, true); }
    }
    else if (m.c === 'place') { const l = layers.find((x) => x.id === m.id), P = presets(settings)[m.place]; if (l && P) updateLayer(l.id, { rect: P.rect.slice() }, true); }
    else if (m.c === 'media' && layers.some((l) => l.id === m.id)) {
      if (m.cmd === 'slide') cmd(m.id, 'slide', { delta: m.delta > 0 ? 1 : -1 });
      else if (m.cmd === 'mute') { const l = layers.find((x) => x.id === m.id); l.muted = !!m.on; cmd(m.id, 'mute', { on: !!m.on }); pushLayers(false); }
      else if (m.cmd === 'toggle' || m.cmd === 'restart') cmd(m.id, m.cmd);
    }
    else if (m.c === 'mode') setMouseMode(m.arrange ? 'arrange' : 'interact');
    else if (m.c === 'uploaded' && typeof m.path === 'string') loadLibrary().then(() => { const it = library.find((x) => x.id === m.path); if (it) addItem(it); });
    else if (m.c === 'ptr') { rc.u = clamp(rc.u + (+m.dx || 0) / 1500, 0, 1); const { W, T } = canvasDims(settings); rc.v = clamp(rc.v + (+m.dy || 0) / (1500 * T / W), 0, 1); rcSend('move'); return; }
    else if (m.c === 'btn') { const b = m.b | 0; if (m.down) { rc.buttons |= (b === 2 ? 2 : 1); rcSend('down', b); } else { rc.buttons &= ~(b === 2 ? 2 : 1); rcSend('up', b); } return; }
    else if (m.c === 'wheel') { rcSend('wheel', 0, +m.dy || 0); return; }
    else if (m.c === 'key' && typeof m.key === 'string') { channel.postMessage({ t: 'rkey', to: outputOpen() ? 'canvas' : 'preview', type: m.up ? 'up' : 'down', key: m.key.slice(0, 20), code: String(m.code || '').slice(0, 20) }); return; }
    remoteState();
  };
  setInterval(remoteState, 1500);
}
