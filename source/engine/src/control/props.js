// The Parameters panel and the controls it is built from.
import { clamp } from '../maths.js';
import { h } from '../dom.js';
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
  return h('div', { class: 'row' }, h('label', {}, label),
    h('div', { class: 'seg' }, options.map(([v, text]) => h('button', { class: v === value ? 'on' : '', onclick: () => onpick(v) }, text))));
}
export function slider(label, min, max, step, value, oninput, suffix = '', digits = 0) {
  const fill = h('div', { class: 'fill' }), txt = h('span', { class: 'fv' });
  const field = h('div', { class: 'field', tabindex: 0, title: 'Drag to change. Double-click to type a value.' }, fill, txt);
  let v = +value;
  const set = (nv, emit) => {
    nv = clamp(Math.round(nv / step) * step, min, max);
    v = +nv.toFixed(6);
    fill.style.width = ((v - min) / (max - min) * 100) + '%';
    txt.textContent = v.toFixed(digits) + suffix;
    if (emit) oninput(v);
  };
  set(v, false);
  field.addEventListener('pointerdown', (e) => {
    if (e.target.tagName === 'INPUT') return;
    field.setPointerCapture(e.pointerId);
    const r = field.getBoundingClientRect();
    const upd = (ev) => set(min + clamp((ev.clientX - r.left) / r.width, 0, 1) * (max - min), true);
    upd(e);
    field.onpointermove = upd;
    field.onpointerup = () => { field.onpointermove = null; };
  });
  field.addEventListener('dblclick', () => {
    const inp = h('input', { type: 'text', class: 'fedit', value: v.toFixed(digits) });
    field.append(inp); inp.focus(); inp.select();
    const done = (ok) => { if (!inp.isConnected) return; const val = inp.value; inp.remove(); if (ok && isFinite(parseFloat(val))) set(parseFloat(val), true); };
    inp.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') done(true); if (e.key === 'Escape') done(false); });
    inp.addEventListener('blur', () => done(true));
  });
  field.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') { e.preventDefault(); e.stopPropagation(); set(v - step, true); }
    if (e.key === 'ArrowRight' || e.key === 'ArrowUp') { e.preventDefault(); e.stopPropagation(); set(v + step, true); }
  });
  return h('div', { class: 'row' }, h('label', {}, label), field);
}
// a display as Windows numbers it (Settings > Display), with its model name when there is one
export function displayName(d, i) {
  if (d.num) return `Display ${d.num}` + (d.label && !/^Display \d+$/.test(d.label) ? ` · ${d.label}` : '');
  return d.label || `Display ${(i ?? 0) + 1}`;
}
export function check(label, value, onchange) {   // an On / Off pair, the same as every other switch in Parameters
  const row = seg(label, [['on', 'On'], ['off', 'Off']], value ? 'on' : 'off', (v) => {
    value = v === 'on';
    row.querySelectorAll('.seg button').forEach((b, i) => b.classList.toggle('on', (i === 0) === value));
    onchange(value);
  });
  return row;
}
export function cmd(id, c, extra = {}) { channel.postMessage({ t: 'layerCmd', id, cmd: c, ...extra }); }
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
  const l = selectedLayer();
  $('tab-nodes').hidden = !(l && l.type === 'visual');
  if (!l) { box.append(h('p', { class: 'hint' }, 'Select a layer to change it.')); return; }
  const st = layerStatus(l.id);
  const kind = kindOf(l);
  const [ft, fc] = famOf(kind, l.media, l.type === 'text' ? 'text' : undefined);
  box.append(h('div', { class: 'ophead ' + fc }, h('span', { class: 'tag' }, ft), h('span', { class: 'ptitle' }, l.name),
    h('button', { class: 'qhelp', title: 'Help for this kind of layer', onclick: () => openHelp(helpIdOf(l, kind)) }, '?')));
  if (st.error && !(l.type === 'visual' && l.visual && l.visual.style === 'custom' && !l.visual.graph)) box.append(h('p', { class: 'hint err' }, String(st.error).split('\nDetails:\n')[0]));
  if (nodesOpen() && nodeEdFor !== l.id) { if (hasGraph(l)) openNodes(); else showTab('canvas'); }
  if (nodesOpen() && nodeSel && l.type === 'visual' && l.visual && l.visual.graph) {
    const n = l.visual.graph.nodes.find((x) => x.id === nodeSel);
    if (n) { box.innerHTML = ''; renderNodeProps(box, l, n); showNodeErrors(); return; }
  }
  if (stepsOn()) box.append(stepsRow(l));
  if ((kind === 'pano' && l.type !== 'text') || kind === 'model') box.append(more('capture', captureRow(l)));
  if (l.type === 'web') renderPageProps(box, l, st);

  if (l.type === 'auto' || ((l.type === 'pano' || l.type === 'flat') && l.media !== 'slides')) {
    box.append(seg('Show as', [['pano', '360°'], ['flat', 'Flat']], kind, (v) => updateLayer(l.id, { type: v, rect: l.rect || presets(settings).main.rect.slice() }, true)));
  }
  if (l.type === 'youtube') {
    const fmtv = l.as === 'flat' ? 'flat' : l.proj === 'auto' && l.stereo === 'auto' ? 'auto'
      : l.proj === 'eac' ? (l.stereo === 'sbs' || l.stereo === 'tb' ? 'eac3d' : 'eac') : l.stereo === 'tb' ? '3d' : 'equi';
    const F = { auto: { as: 'pano', proj: 'auto', stereo: 'auto' }, equi: { as: 'pano', proj: 'equirect', stereo: 'mono' },
      eac: { as: 'pano', proj: 'eac', stereo: 'mono' }, '3d': { as: 'pano', proj: 'equirect', stereo: 'tb' },
      eac3d: { as: 'pano', proj: 'eac', stereo: 'sbs' }, flat: { as: 'flat' } };
    box.append(h('div', { class: 'row' }, h('label', {}, 'Format'),
      h('div', { class: 'chips' }, [['auto', 'Auto'], ['equi', '360 (2:1)'], ['eac', '360 (16:9)'], ['3d', '3D 360'], ['eac3d', '3D 360 (16:9)'], ['flat', 'Non-360']]
        .map(([k, t]) => h('button', { class: k === fmtv ? 'on' : '', onclick: () => updateLayer(l.id, F[k], true) }, t)))));
    box.append(h('div', { class: 'row' }, h('label', {}, 'Resolution'),
      h('div', { class: 'chips' }, [['', 'Auto'], ['hd720', '720p'], ['hd1080', '1080p'], ['hd1440', '1440p'], ['hd2160', '4K'], ['highres', '8K']]
        .map(([k, t]) => h('button', { class: k === (l.ytQuality || '') ? 'on' : '', onclick: () => updateLayer(l.id, { ytQuality: k || undefined }, true) }, t)))),
      h('p', { class: 'hint' }, 'The most this video may use. Auto follows YouTube quality in Settings. Lower it if this video stutters, or if it is shown small.'));
    if (l.as !== 'flat') box.append(seg('Rotate picture', [['auto', 'Auto'], ['0', '0°'], ['1', '90°'], ['2', '180°'], ['3', '270°']], l.rot === undefined ? 'auto' : String(l.rot),
      (v) => updateLayer(l.id, { rot: v === 'auto' ? undefined : +v }, true)),
    h('p', { class: 'hint' }, 'If the picture is on its side or upside down, turn it here. Auto turns YouTube\'s 3D cubemaps the right way.'));
    if (st.loaded) {
      const pr = resolveProj(l, st.aspect || 2, st.proj);
      const what = st.ad ? 'Advert playing on the wall. The video starts after it.'
        : l.as === 'flat' ? 'Showing as a flat video.'
        : `Showing as ${pr.proj === 'eac' ? 'YouTube cubemap' : 'equirectangular'}${pr.stereo === 'tb' ? ', 3D top and bottom, left eye' : pr.stereo === 'sbs' ? ', 3D side by side, left eye' : ''}${pr.rot ? `, turned ${pr.rot * 90}°` : ''}.`;
      box.append(h('p', { class: 'hint' }, (st.vsize ? `Stream ${st.vsize[0]}×${st.vsize[1]}. ` : '') + what));
    }
    box.append(h('p', { class: 'hint' }, 'If the picture looks folded or doubled, pick the format by hand. Most YouTube 360 videos are "360 (16:9)" while they stream. Adverts play on the wall before the video, just like on YouTube.'));
  }
  // a video file with more pixels than the canvas can show takes more work to play than it needs to
  if (l.media === 'video' && l.type !== 'youtube' && st.vsize && status && status.render && st.vsize[0] * st.vsize[1] > OVERSIZED_VIDEO * status.render[0] * status.render[1]) {
    box.append(h('p', { class: 'hint warn' }, `This video is ${st.vsize[0]}×${st.vsize[1]}, which is more than the screens can show (${status.render[0]}×${status.render[1]}). It takes more work to play than it needs to. A smaller copy of the file would play more smoothly.`));
  }
  // media transport
  if (l.media === 'video') {
    const tr = h('div', { class: 'transport' },
      h('button', { class: 'big', onclick: () => cmd(l.id, 'toggle') }, st.playing ? '❚❚ Pause' : '▶ Play'),
      h('button', { onclick: () => cmd(l.id, 'restart') }, '⟲ Restart'));
    const seek = h('input', { type: 'range', min: 0, max: Math.max(1, st.duration || 1), step: 0.1, value: st.time || 0, id: 'seek' });
    seek.addEventListener('pointerdown', () => { seek.dataset.drag = '1'; });
    seek.addEventListener('change', () => { cmd(l.id, 'seek', { time: +seek.value }); delete seek.dataset.drag; });
    box.append(tr, h('div', { class: 'row' }, h('span', { class: 'val', id: 'tcur' }, fmt(st.time)), seek, h('span', { class: 'val' }, fmt(st.duration))),
      check('Loop', l.loop !== false, (v) => updateLayer(l.id, { loop: v })),
      check('Mute', !!st.muted, (v) => { l.muted = v; cmd(l.id, 'mute', { on: v }); pushLayers(false); }),
      slider('Volume', 0, 100, 1, Math.round(settings.volume * 100), (v) => { settings.volume = v / 100; channel.postMessage({ t: 'volume', v: settings.volume }); saveConfig(); }, '%'));
  }
  if (l.media === 'slides') {
    box.append(h('div', { class: 'transport' },
      h('button', { onclick: () => cmd(l.id, 'slide', { delta: -1 }) }, '◀ Previous'),
      h('span', { class: 'muted' }, st.slides ? `Slide ${st.slide + 1} of ${st.slides}` : ''),
      h('button', { onclick: () => cmd(l.id, 'slide', { delta: 1 }) }, 'Next ▶')));
  }
  if (OWN_PARAMETERS[l.type]) OWN_PARAMETERS[l.type](box, l);
  // where a flat layer sits, the same rows for every kind of layer
  if (kind === 'flat' || kind === 'web') {
    const P = presets(settings);
    box.append(head('Place'), h('div', { class: 'row' }, h('label', {}, 'Place on'),
      h('div', { class: 'chips' }, presetKeys(settings).map((k) => h('button', { onclick: () => updateLayer(l.id, { rect: P[k].rect.slice() }, true) }, P[k].label)))));
    if (kind === 'flat' && !['text', 'colour', 'visual'].includes(l.type)) {
      box.append(seg('Size', [['fit', 'Fit'], ['fill', 'Fill'], ['stretch', 'Stretch']], l.fit || 'fit', (v) => updateLayer(l.id, { fit: v }, true)),
        check('Glow', !!l.glow, (v) => updateLayer(l.id, { glow: v })));
    }
    if (!st.direct) box.append(slider('Opacity', 0, 100, 1, Math.round((l.opacity ?? 1) * 100), (v) => updateLayer(l.id, { opacity: v / 100 }), '%'));
    if (kind === 'web' && st.direct) {
      box.append(h('div', { class: 'transport' }, h('button', { onclick: () => cmd(l.id, 'reload') }, '⟳ Reload page')));
    } else if (kind === 'web') {
      const urlIn = h('input', { type: 'text', value: l.url || '', class: 'urlin' });
      urlIn.addEventListener('keydown', (e) => { if (e.key === 'Enter') cmd(l.id, 'nav', { action: 'load', url: urlIn.value }); });
      box.append(h('div', { class: 'row' }, h('label', {}, 'Address'), urlIn),
        h('div', { class: 'transport' },
          h('button', { onclick: () => cmd(l.id, 'nav', { action: 'back' }) }, '◀ Back'),
          h('button', { onclick: () => cmd(l.id, 'nav', { action: 'forward' }) }, 'Forward ▶'),
          h('button', { onclick: () => cmd(l.id, 'reload') }, '⟳ Reload')),
        slider('Zoom', 25, 400, 5, l.zoom || 100, (v) => updateLayer(l.id, { zoom: v }), '%'),
        h('p', { class: 'hint' }, 'Raise the zoom to make the page\'s text bigger.'));
    } else box.append(h('p', { class: 'hint' }, 'Drag the box in the preview to move it, or drag a corner to resize. It can fold across the corners onto the floor or ceiling.'));
  }
  if (kind === 'pano' && l.as !== 'game' && l.type !== 'text') {
    const prj = resolveProj(l, st.aspect || 2);
    const auto = prj.proj === 'eac' || l.type === 'youtube' ? [360, 180] : panoCoverage(prj.eyeAspect);
    const hf = l.hfov || auto[0], vf = l.vfov || auto[1];
    box.append(head('Aim'), slider('Aim left/right', -180, 180, 1, l.yaw || 0, (v) => updateLayer(l.id, { yaw: v }), '°'),
      slider('Aim up/down', -45, 45, 1, l.pitch || 0, (v) => updateLayer(l.id, { pitch: v }), '°'),
      h('div', { class: 'row' }, h('label', {}, 'Field of view'),
        h('div', { class: 'seg' }, h('button', { class: l.fov ? '' : 'on', onclick: () => updateLayer(l.id, { fov: undefined }, true) }, 'Auto'))),
      slider('', 30, 400, 5, l.fov || 100, (v) => updateLayer(l.id, { fov: v }), '%'),
      h('p', { class: 'hint' }, 'Auto suits the screens you have. Higher values fit more of the picture on at once.'));
    if (l.type !== 'web' && l.type !== 'visual') box.append(
      h('p', { class: 'hint' }, 'Drag in the preview to turn the 360° picture. Put a 3D model above it to use it as the model\'s surroundings.'),
      more('cover', slider('Covers across', 30, 360, 1, hf, (v) => updateLayer(l.id, { hfov: v }), '°'),
        slider('Covers up/down', 10, 180, 1, vf, (v) => updateLayer(l.id, { vfov: v }), '°'),
        h('div', { class: 'transport' }, h('button', { onclick: () => updateLayer(l.id, { hfov: null, vfov: null }, true) }, 'Detect from picture shape')),
        h('p', { class: 'hint' }, 'How much of the view the picture covers. A full 360° picture is 360° × 180°. A phone panorama usually covers about 360° × 60°. Any part it doesn\'t cover is shown as black.')));
  }
  if (kind === 'model') renderModelProps(box, l, st);
  if (['flat', 'pano', 'web'].includes(kind) && l.type !== 'colour' && !st.direct) renderAdjust(box, l, kind);   // a page shown direct is drawn by the browser, so colour changes don't reach it
  if (kind === 'volume') box.append(h('p', { class: 'hint' }, 'While a volume page is visible it fills the back wall, ceiling and floor. Click on the displays to play it.'));
}
