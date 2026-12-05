// The Parameters panel and the controls it is built from.
import { clamp } from '../maths.js';
import { dom } from '../dom.js';
import { presets, panoCoverage, resolveProj, presetKeys } from '../shared.js';
import { $, settings, channel, fmt, kindOf, layerStatus, selectedLayer, status } from './state.js';
import { saveConfig } from './saving.js';
import { pushLayers, updateLayer } from './pushing.js';
import { famOf } from './library.js';
import { captureRow, head, more, renderAdjust, renderColourProps, renderLiveProps, renderModelProps,
  renderPageProps, renderTextProps, renderVisualProps } from './propskinds.js';
import { hasGraph, nodeEdFor, nodeSel, nodesOpen, openNodes, renderNodeProps } from './nodes.js';
import { stepsOn, stepsRow } from './cues.js';
import { helpIdOf, openHelp } from './help.js';
import { showNodeErrors } from './codeerrors.js';
import { showTab } from './header.js';

// The parameters only one kind of layer has. The rows every kind shares are in renderProps.
const OWN_PARAMETERS = { text: renderTextProps, colour: renderColourProps, visual: renderVisualProps, camera: renderLiveProps, screen: renderLiveProps };

export function seg(label, options, value, onpick) {
  return dom('div', { class: 'row' }, dom('label', {}, label),
    dom('div', { class: 'seg' }, options.map(([v, text]) => dom('button', { class: v === value ? 'on' : '', onclick: () => onpick(v) }, text))));
}
export function slider(label, min, max, step, value, oninput, suffix = '', digits = 0) {
  const fill = dom('div', { class: 'fill' }), txt = dom('span', { class: 'fv' });
  const field = dom('div', { class: 'field', tabindex: 0, title: 'Drag to change. Double-click to type a value.' }, fill, txt);
  let v = +value;
  const set = (nv, emit) => {
    nv = clamp(Math.round(nv / step) * step, min, max);
    v = +nv.toFixed(6);
    fill.style.width = ((v - min) / (max - min) * 100) + '%';
    txt.textContent = v.toFixed(digits) + suffix;
    if (emit) oninput(v);
  };
  set(v, false);
  field.addEventListener('pointerdown', (event) => {
    if (event.target.tagName === 'INPUT') return;
    field.setPointerCapture(event.pointerId);
    const bounds = field.getBoundingClientRect();
    const upd = (ev) => set(min + clamp((ev.clientX - bounds.left) / bounds.width, 0, 1) * (max - min), true);
    upd(event);
    field.onpointermove = upd;
    field.onpointerup = () => { field.onpointermove = null; };
  });
  field.addEventListener('dblclick', () => {
    const inp = dom('input', { type: 'text', class: 'fedit', value: v.toFixed(digits) });
    field.append(inp); inp.focus(); inp.select();
    const done = (ok) => { if (!inp.isConnected) return; const val = inp.value; inp.remove(); if (ok && isFinite(parseFloat(val))) set(parseFloat(val), true); };
    inp.addEventListener('keydown', (event) => { event.stopPropagation(); if (event.key === 'Enter') done(true); if (event.key === 'Escape') done(false); });
    inp.addEventListener('blur', () => done(true));
  });
  field.addEventListener('keydown', (event) => {
    if (event.key === 'ArrowLeft' || event.key === 'ArrowDown') { event.preventDefault(); event.stopPropagation(); set(v - step, true); }
    if (event.key === 'ArrowRight' || event.key === 'ArrowUp') { event.preventDefault(); event.stopPropagation(); set(v + step, true); }
  });
  return dom('div', { class: 'row' }, dom('label', {}, label), field);
}
// a display as Windows numbers it (Settings > Display), with its model name when there is one
export function displayName(layer, i) {
  if (layer.num) return `Display ${layer.num}` + (layer.label && !/^Display \d+$/.test(layer.label) ? ` · ${layer.label}` : '');
  return layer.label || `Display ${(i ?? 0) + 1}`;
}
export function check(label, value, onchange) {   // an On / Off pair, the same as every other switch in Parameters
  const row = seg(label, [['on', 'On'], ['off', 'Off']], value ? 'on' : 'off', (v) => {
    value = v === 'on';
    row.querySelectorAll('.seg button').forEach((b, i) => b.classList.toggle('on', (i === 0) === value));
    onchange(value);
  });
  return row;
}
export function cmd(id, command, extra = {}) { channel.postMessage({ t: 'layerCmd', id, cmd: command, ...extra }); }
// Parameters is rebuilt when something changes, but never under the mouse or while typing in it:
// a drag on a slider, or text being typed, would be cut off. The rebuild waits until the mouse is let go.
let propsHold = false, propsPending = false;
function propsBusy() {
  const a = document.activeElement, box = $('props');
  return propsHold || !!(a && box.contains(a) && (a.tagName === 'TEXTAREA' || (a.tagName === 'INPUT' && a.type === 'text')));
}
function flushProps() { setTimeout(() => { if (propsPending && !propsBusy()) renderProps(); }, 0); }
$('props').addEventListener('pointerdown', () => { propsHold = true; }, true);
addEventListener('pointerup', () => { if (propsHold) { propsHold = false; flushProps(); } }, true);
addEventListener('pointercancel', () => { if (propsHold) { propsHold = false; flushProps(); } }, true);
$('props').addEventListener('focusout', flushProps);
const OVERSIZED_VIDEO = 1.5;   // a video with this many times the canvas's pixels gets a warning in its settings
export function renderProps(force) {
  if (!force && propsBusy()) { propsPending = true; return; }
  propsPending = false;
  const box = $('props');
  box.innerHTML = '';
  const layer = selectedLayer();
  $('tab-nodes').hidden = !(layer && layer.type === 'visual');
  if (!layer) { box.append(dom('p', { class: 'hint' }, 'Select a layer to change it.')); return; }
  const st = layerStatus(layer.id);
  const kind = kindOf(layer);
  const [ft, fc] = famOf(kind, layer.media, layer.type === 'text' ? 'text' : undefined);
  box.append(dom('div', { class: 'ophead ' + fc }, dom('span', { class: 'tag' }, ft), dom('span', { class: 'ptitle' }, layer.name),
    dom('button', { class: 'qhelp', title: 'Help for this kind of layer', onclick: () => openHelp(helpIdOf(layer, kind)) }, '?')));
  if (st.error && !(layer.type === 'visual' && layer.visual && layer.visual.style === 'custom' && !layer.visual.graph)) box.append(dom('p', { class: 'hint err' }, String(st.error).split('\nDetails:\n')[0]));
  if (nodesOpen() && nodeEdFor !== layer.id) { if (hasGraph(layer)) openNodes(); else showTab('canvas'); }
  if (nodesOpen() && nodeSel && layer.type === 'visual' && layer.visual && layer.visual.graph) {
    const node = layer.visual.graph.nodes.find((x) => x.id === nodeSel);
    if (node) { box.innerHTML = ''; renderNodeProps(box, layer, node); showNodeErrors(); return; }
  }
  if (stepsOn()) box.append(stepsRow(layer));
  if ((kind === 'pano' && layer.type !== 'text') || kind === 'model') box.append(more('capture', captureRow(layer)));
  if (layer.type === 'web') renderPageProps(box, layer, st);

  if (layer.type === 'auto' || ((layer.type === 'pano' || layer.type === 'flat') && layer.media !== 'slides')) {
    box.append(seg('Show as', [['pano', '360°'], ['flat', 'Flat']], kind, (v) => updateLayer(layer.id, { type: v, rect: layer.rect || presets(settings).main.rect.slice() }, true)));
  }
  renderYouTubeProps(box, layer, st);
  renderPlaybackProps(box, layer, st);
  if (OWN_PARAMETERS[layer.type]) OWN_PARAMETERS[layer.type](box, layer);
  renderPlaceProps(box, layer, st, kind);
  renderSurroundProps(box, layer, st, kind);
  if (kind === 'model') renderModelProps(box, layer, st);
  if (['flat', 'pano', 'web'].includes(kind) && layer.type !== 'colour' && !st.direct) renderAdjust(box, layer, kind);   // a page shown direct is drawn by the browser, so colour changes don't reach it
  if (kind === 'volume') box.append(dom('p', { class: 'hint' }, 'While a volume page is visible it fills the back wall, ceiling and floor. Click on the displays to play it.'));
}

// A YouTube layer's format and resolution.
function renderYouTubeProps(box, layer, st) {
  if (layer.type === 'youtube') {
    const fmtv = formatKey(layer);
    const formats = { auto: { as: 'pano', proj: 'auto', stereo: 'auto' }, equi: { as: 'pano', proj: 'equirect', stereo: 'mono' },
      eac: { as: 'pano', proj: 'eac', stereo: 'mono' }, '3d': { as: 'pano', proj: 'equirect', stereo: 'tb' },
      eac3d: { as: 'pano', proj: 'eac', stereo: 'sbs' }, flat: { as: 'flat' } };
    box.append(dom('div', { class: 'row' }, dom('label', {}, 'Format'),
      dom('div', { class: 'chips' }, [['auto', 'Auto'], ['equi', '360 (2:1)'], ['eac', '360 (16:9)'], ['3d', '3D 360'], ['eac3d', '3D 360 (16:9)'], ['flat', 'Non-360']]
        .map(([k, label]) => dom('button', { class: k === fmtv ? 'on' : '', onclick: () => updateLayer(layer.id, formats[k], true) }, label)))));
    box.append(dom('div', { class: 'row' }, dom('label', {}, 'Resolution'),
      dom('div', { class: 'chips' }, [['', 'Auto'], ['hd720', '720p'], ['hd1080', '1080p'], ['hd1440', '1440p'], ['hd2160', '4K'], ['highres', '8K']]
        .map(([k, label]) => dom('button', { class: k === (layer.ytQuality || '') ? 'on' : '', onclick: () => updateLayer(layer.id, { ytQuality: k || undefined }, true) }, label)))),
      dom('p', { class: 'hint' }, 'The most this video may use. Auto follows YouTube quality in Settings. Lower it if this video stutters, or if it is shown small.'));
    if (layer.as !== 'flat') box.append(seg('Rotate picture', [['auto', 'Auto'], ['0', '0°'], ['1', '90°'], ['2', '180°'], ['3', '270°']], layer.rot === undefined ? 'auto' : String(layer.rot),
      (v) => updateLayer(layer.id, { rot: v === 'auto' ? undefined : +v }, true)),
    dom('p', { class: 'hint' }, 'If the picture is on its side or upside down, turn it here. Auto turns YouTube\'s 3D cubemaps the right way.'));
    if (st.loaded) {
      const pr = resolveProj(layer, st.aspect || 2, st.proj);
      let what;
      const pickText = () => { if (pr.stereo === 'tb') return ', 3D top and bottom, left eye'; if (pr.stereo === 'sbs') return ', 3D side by side, left eye'; return ''; };
      if (st.ad) what = 'Advert playing on the wall. The video starts after it.';
      else if (layer.as === 'flat') what = 'Showing as a flat video.';
      else what = `Showing as ${pr.proj === 'eac' ? 'YouTube cubemap' : 'equirectangular'}${pickText()}${pr.rot ? `, turned ${pr.rot * 90}°` : ''}.`;
      box.append(dom('p', { class: 'hint' }, (st.vsize ? `Stream ${st.vsize[0]}×${st.vsize[1]}. ` : '') + what));
    }
    box.append(dom('p', { class: 'hint' }, 'If the picture looks folded or doubled, pick the format by hand. Most YouTube 360 videos are "360 (16:9)" while they stream. Adverts play on the wall before the video, just like on YouTube.'));
  }
}

// Play, pause and seek for a video, and the buttons for a slide deck.
// a video file with more pixels than the canvas can show takes more work to play than it needs to
function renderPlaybackProps(box, layer, st) {
  if (layer.media === 'video' && layer.type !== 'youtube' && st.vsize && status && status.render && st.vsize[0] * st.vsize[1] > OVERSIZED_VIDEO * status.render[0] * status.render[1]) {
    box.append(dom('p', { class: 'hint warn' }, `This video is ${st.vsize[0]}×${st.vsize[1]}, which is more than the screens can show (${status.render[0]}×${status.render[1]}). It takes more work to play than it needs to. A smaller copy of the file would play more smoothly.`));
  }
  // media transport
  if (layer.media === 'video') {
    const tr = dom('div', { class: 'transport' },
      dom('button', { class: 'big', onclick: () => cmd(layer.id, 'toggle') }, st.playing ? '❚❚ Pause' : '▶ Play'),
      dom('button', { onclick: () => cmd(layer.id, 'restart') }, '⟲ Restart'));
    const seek = dom('input', { type: 'range', min: 0, max: Math.max(1, st.duration || 1), step: 0.1, value: st.time || 0, id: 'seek' });
    seek.addEventListener('pointerdown', () => { seek.dataset.drag = '1'; });
    seek.addEventListener('change', () => { cmd(layer.id, 'seek', { time: +seek.value }); delete seek.dataset.drag; });
    box.append(tr, dom('div', { class: 'row' }, dom('span', { class: 'val', id: 'tcur' }, fmt(st.time)), seek, dom('span', { class: 'val' }, fmt(st.duration))),
      check('Loop', layer.loop !== false, (v) => updateLayer(layer.id, { loop: v })),
      check('Mute', !!st.muted, (v) => { layer.muted = v; cmd(layer.id, 'mute', { on: v }); pushLayers(false); }),
      slider('Volume', 0, 100, 1, Math.round(settings.volume * 100), (v) => { settings.volume = v / 100; channel.postMessage({ t: 'volume', v: settings.volume }); saveConfig(); }, '%'));
  }
  if (layer.media === 'slides') {
    box.append(dom('div', { class: 'transport' },
      dom('button', { onclick: () => cmd(layer.id, 'slide', { delta: -1 }) }, '◀ Previous'),
      dom('span', { class: 'muted' }, st.slides ? `Slide ${st.slide + 1} of ${st.slides}` : ''),
      dom('button', { onclick: () => cmd(layer.id, 'slide', { delta: 1 }) }, 'Next ▶')));
  }
}

// Where a flat layer sits. The same rows for every kind of layer.
// where a flat layer sits, the same rows for every kind of layer
function renderPlaceProps(box, layer, st, kind) {
  if (kind === 'flat' || kind === 'web') {
    const presetList = presets(settings);
    box.append(head('Place'), dom('div', { class: 'row' }, dom('label', {}, 'Place on'),
      dom('div', { class: 'chips' }, presetKeys(settings).map((k) => dom('button', { onclick: () => updateLayer(layer.id, { rect: presetList[k].rect.slice() }, true) }, presetList[k].label)))));
    if (kind === 'flat' && !['text', 'colour', 'visual'].includes(layer.type)) {
      box.append(seg('Size', [['fit', 'Fit'], ['fill', 'Fill'], ['stretch', 'Stretch']], layer.fit || 'fit', (v) => updateLayer(layer.id, { fit: v }, true)),
        check('Glow', !!layer.glow, (v) => updateLayer(layer.id, { glow: v })));
    }
    if (!st.direct) box.append(slider('Opacity', 0, 100, 1, Math.round((layer.opacity ?? 1) * 100), (v) => updateLayer(layer.id, { opacity: v / 100 }), '%'));
    if (kind === 'web' && st.direct) {
      box.append(dom('div', { class: 'transport' }, dom('button', { onclick: () => cmd(layer.id, 'reload') }, '⟳ Reload page')));
    } else if (kind === 'web') {
      const urlIn = dom('input', { type: 'text', value: layer.url || '', class: 'urlin' });
      urlIn.addEventListener('keydown', (event) => { if (event.key === 'Enter') cmd(layer.id, 'nav', { action: 'load', url: urlIn.value }); });
      box.append(dom('div', { class: 'row' }, dom('label', {}, 'Address'), urlIn),
        dom('div', { class: 'transport' },
          dom('button', { onclick: () => cmd(layer.id, 'nav', { action: 'back' }) }, '◀ Back'),
          dom('button', { onclick: () => cmd(layer.id, 'nav', { action: 'forward' }) }, 'Forward ▶'),
          dom('button', { onclick: () => cmd(layer.id, 'reload') }, '⟳ Reload')),
        slider('Zoom', 25, 400, 5, layer.zoom || 100, (v) => updateLayer(layer.id, { zoom: v }), '%'),
        dom('p', { class: 'hint' }, 'Raise the zoom to make the page\'s text bigger.'));
    } else box.append(dom('p', { class: 'hint' }, 'Drag the box in the preview to move it, or drag a corner to resize. It can fold across the corners onto the floor or ceiling.'));
  }
}

// How a 360 layer is projected and how much of the room it covers.
function renderSurroundProps(box, layer, st, kind) {
  if (kind === 'pano' && layer.as !== 'game' && layer.type !== 'text') {
    const prj = resolveProj(layer, st.aspect || 2);
    const auto = prj.proj === 'eac' || layer.type === 'youtube' ? [360, 180] : panoCoverage(prj.eyeAspect);
    const hf = layer.hfov || auto[0], vf = layer.vfov || auto[1];
    box.append(head('Aim'), slider('Aim left/right', -180, 180, 1, layer.yaw || 0, (v) => updateLayer(layer.id, { yaw: v }), '°'),
      slider('Aim up/down', -45, 45, 1, layer.pitch || 0, (v) => updateLayer(layer.id, { pitch: v }), '°'),
      dom('div', { class: 'row' }, dom('label', {}, 'Field of view'),
        dom('div', { class: 'seg' }, dom('button', { class: layer.fov ? '' : 'on', onclick: () => updateLayer(layer.id, { fov: undefined }, true) }, 'Auto'))),
      slider('', 30, 400, 5, layer.fov || 100, (v) => updateLayer(layer.id, { fov: v }), '%'),
      dom('p', { class: 'hint' }, 'Auto suits the screens you have. Higher values fit more of the picture on at once.'));
    if (layer.type !== 'web' && layer.type !== 'visual') box.append(
      dom('p', { class: 'hint' }, 'Drag in the preview to turn the 360° picture. Put a 3D model above it to use it as the model\'s surroundings.'),
      more('cover', slider('Covers across', 30, 360, 1, hf, (v) => updateLayer(layer.id, { hfov: v }), '°'),
        slider('Covers up/down', 10, 180, 1, vf, (v) => updateLayer(layer.id, { vfov: v }), '°'),
        dom('div', { class: 'transport' }, dom('button', { onclick: () => updateLayer(layer.id, { hfov: null, vfov: null }, true) }, 'Detect from picture shape')),
        dom('p', { class: 'hint' }, 'How much of the view the picture covers. A full 360° picture is 360° × 180°. A phone panorama usually covers about 360° × 60°. Any part it doesn\'t cover is shown as black.')));
  }
}

// Which of the YouTube formats a layer's settings add up to.
function formatKey(layer) {
  if (layer.as === 'flat') return 'flat';
  if (layer.proj === 'auto' && layer.stereo === 'auto') return 'auto';
  if (layer.proj === 'eac') return layer.stereo === 'sbs' || layer.stereo === 'tb' ? 'eac3d' : 'eac';
  return layer.stereo === 'tb' ? '3d' : 'equi';
}
