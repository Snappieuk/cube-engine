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
    const sl = [...shown()].reverse().find((layer) => layer.media === 'slides' && layer.visible !== false), st = sl && layerStatus(sl.id);
    const state = {
      open: !!outputOpen(), session: sessionName || '',
      sessions: [...$('sessions').options].map((option) => option.value).filter(Boolean),
      steps: stepsOn() && stepCount() > 1 ? { n: stepCount(), cur: curStep() } : null,
      deck: sl && st && st.slides ? { name: sl.name, at: st.slide || 0, n: st.slides } : null,
      layers: [...shown()].reverse().map((layer) => {
        const k = kindOf(layer), ls = layerStatus(layer.id);
        return { id: layer.id, name: layer.name || layer.type, kind: layer.type, on: layer.visible !== false, opacity: layer.opacity ?? 1, box: (k === 'flat' || k === 'web') && !!layer.rect,
          text: layer.type === 'text' ? { value: (layer.text || {}).value ?? '', size: (layer.text || {}).size || 0, color: (layer.text || {}).color || '#e6e6e6' } : undefined,
          slides: ls.slides ? { at: ls.slide || 0, n: ls.slides } : undefined, video: ls.playing !== undefined && (layer.media === 'video' || layer.type === 'youtube' || /\.(mp4|webm|mov|m4v|mkv)$/i.test(layer.src || '')) ? { playing: !!ls.playing, muted: !!ls.muted } : undefined };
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
  es.onmessage = (event) => {
    let message; try { message = JSON.parse(event.data); } catch (err) { return; }
    if (message.c === 'hello') { remoteState.last = ''; remoteState(); }
    else if (message.c === 'next') stepShow(1);
    else if (message.c === 'back') stepShow(-1);
    else if (message.c === 'step' && stepsOn()) goStep(+message.n || 1);
    else if (message.c === 'vis' && layers.some((layer) => layer.id === message.id)) { updateLayer(message.id, { visible: !!message.on }, true); renderLayers(); }
    else if (message.c === 'open') $('openout').click();
    else if (message.c === 'close') $('closeout').click();
    else if (message.c === 'session' && typeof message.name === 'string') openSession(message.name);
    else if (message.c === 'add') { const go = () => { const it = library.find((x) => x.id === message.id); if (it) addItem(it); }; if (library.some((x) => x.id === message.id)) go(); else loadLibrary().then(go); }
    else if (message.c === 'addText') addItem({ kind: 'text', name: String(message.value || 'Text').slice(0, 40), value: String(message.value || 'Text').slice(0, 2000) });
    else if (message.c === 'addVisual') addItem({ kind: 'visual', name: 'Visual' });
    else if (message.c === 'addColour') addItem({ kind: 'colour', name: 'Colour' });
    else if (message.c === 'del' && layers.some((layer) => layer.id === message.id)) removeLayer(message.id);
    else if (message.c === 'dup') layerAction(message.id, 'dup');
    else if (message.c === 'order') { const i = layers.findIndex((layer) => layer.id === message.id), j = i + (message.dir > 0 ? 1 : -1); if (i >= 0 && j >= 0 && j < layers.length) { [layers[i], layers[j]] = [layers[j], layers[i]]; pushLayers(); renderLayers(); } }
    else if (message.c === 'select' && layers.some((layer) => layer.id === message.id)) layerAction(message.id, 'select');
    else if (message.c === 'set') {
      const layer = layers.find((x) => x.id === message.id);
      if (layer) {
        const patch = {};
        if (message.opacity !== undefined) patch.opacity = clamp(+message.opacity, 0, 1);
        if (message.text && layer.type === 'text') { const textPatch = {}; if (typeof message.text.value === 'string') textPatch.value = message.text.value.slice(0, 2000); if (message.text.size !== undefined) textPatch.size = clamp(+message.text.size, 0, 100); if (/^#[0-9a-f]{6}$/i.test(message.text.color || '')) textPatch.color = message.text.color; patch.text = { ...layer.text, ...textPatch }; }
        updateLayer(layer.id, patch, true);
      }
    }
    else if (message.c === 'nudge') {
      const layer = layers.find((x) => x.id === message.id);
      if (layer && layer.rect) { let [x, y, width, hh] = layer.rect; const k = zoomStep(message.ds); const nw = clamp(width * k, 0.02, 3), nh = nw * hh / width; x += (width - nw) / 2 + (+message.dx || 0); y += (hh - nh) / 2 + (+message.dy || 0); updateLayer(layer.id, { rect: [x, y, nw, nh] }, true); }
    }
    else if (message.c === 'place') { const layer = layers.find((x) => x.id === message.id), place = presets(settings)[message.place]; if (layer && place) updateLayer(layer.id, { rect: place.rect.slice() }, true); }
    else if (message.c === 'media' && layers.some((layer) => layer.id === message.id)) {
      if (message.cmd === 'slide') cmd(message.id, 'slide', { delta: message.delta > 0 ? 1 : -1 });
      else if (message.cmd === 'mute') { const layer = layers.find((x) => x.id === message.id); layer.muted = !!message.on; cmd(message.id, 'mute', { on: !!message.on }); pushLayers(false); }
      else if (message.cmd === 'toggle' || message.cmd === 'restart') cmd(message.id, message.cmd);
    }
    else if (message.c === 'mode') setMouseMode(message.arrange ? 'arrange' : 'interact');
    else if (message.c === 'uploaded' && typeof message.path === 'string') loadLibrary().then(() => { const it = library.find((x) => x.id === message.path); if (it) addItem(it); });
    else if (message.c === 'ptr') { rc.u = clamp(rc.u + (+message.dx || 0) / 1500, 0, 1); const { W: canvasWidth, T: canvasHeight } = canvasDims(settings); rc.v = clamp(rc.v + (+message.dy || 0) / (1500 * canvasHeight / canvasWidth), 0, 1); rcSend('move'); return; }
    else if (message.c === 'btn') { const b = message.b | 0; if (message.down) { rc.buttons |= (b === 2 ? 2 : 1); rcSend('down', b); } else { rc.buttons &= ~(b === 2 ? 2 : 1); rcSend('up', b); } return; }
    else if (message.c === 'wheel') { rcSend('wheel', 0, +message.dy || 0); return; }
    else if (message.c === 'key' && typeof message.key === 'string') { channel.postMessage({ t: 'rkey', to: outputOpen() ? 'canvas' : 'preview', type: message.up ? 'up' : 'down', key: message.key.slice(0, 20), code: String(message.code || '').slice(0, 20) }); return; }
    remoteState();
  };
  setInterval(remoteState, 1500);
}

function zoomStep(change) {
  if (!change) return 1;
  return change > 0 ? 1.1 : 1 / 1.1;
}
