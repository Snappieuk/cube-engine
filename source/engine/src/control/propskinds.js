// Parameters for each kind of layer.
import { dom } from '../dom.js';
import { CODE_START } from '../ops.js';
import { presets, MODEL_DEFAULTS } from '../shared.js';
import { $, settings, channel, fmt, layerStatus, selectedLayer, status } from './state.js';
import { updateLayer } from './pushing.js';
import { resetLayer } from './layerslist.js';
import { check, cmd, seg, slider } from './props.js';
import { closeNodes, editInNodes } from './nodes.js';
import { listCameras, pickScreen } from './pickers.js';
import { ask } from './dialog.js';
import { codeError } from './codeerrors.js';
import { showTab } from './header.js';

const SWATCH = ['#e6e6e6', '#9a9a9a', '#4d7fa8', '#e0b84a', '#c0618f', '#45a85f', '#000000'];
function colourRow(label, value, onpick) {
  const inp = dom('input', { type: 'color', value: value || '#ffffff', class: 'cpick' });
  inp.addEventListener('input', () => onpick(inp.value));
  return dom('div', { class: 'row' }, dom('label', {}, label),
    dom('div', { class: 'swatches' }, SWATCH.map((colour) => dom('button', { class: 'sw' + (colour === value ? ' on' : ''), style: `background:${colour}`, title: colour, onclick: () => onpick(colour, true) })), inp));
}
export function head(text) { return dom('div', { class: 'psub' }, text); }
const moreOpen = new Set();
export function more(key, ...kids) {
  const layer = dom('details', { class: 'more', open: moreOpen.has(key) || undefined }, dom('summary', {}, 'More'), ...kids.flat().filter(Boolean));
  layer.addEventListener('toggle', () => { if (layer.open) moreOpen.add(key); else moreOpen.delete(key); });
  return layer;
}
export function renderTextProps(box, layer) {
  const text = layer.text || {};
  const set = (patch, re) => updateLayer(layer.id, { text: { ...layer.text, ...patch } }, re);
  const ta = dom('textarea', { class: 'txt', rows: 3 }, text.value ?? '');
  ta.addEventListener('input', () => set({ value: ta.value }));
  ta.addEventListener('keydown', (event) => event.stopPropagation());
  const room = layer.place === 'room';
  box.append(head('Text'), dom('div', { class: 'row top' }, dom('label', {}, 'Words'), ta),
    seg('Align', [['left', 'Left'], ['center', 'Centre'], ['right', 'Right']], text.align || 'center', (v) => set({ align: v }, true)),
    ...(room ? [] : [slider('Size', 0, 100, 1, text.size || 0, (v) => set({ size: v }), '%'),
      dom('p', { class: 'hint' }, 'Size 0% makes the words as big as the box allows.')]),
    check('Bold', text.bold !== false, (v) => set({ bold: v })),
    colourRow('Colour', text.color || '#e6e6e6', (colour, re) => set({ color: colour }, re)),
    check('Panel', !!text.panel, (v) => set({ panel: v })),
    seg('Show', [['box', 'In a box'], ['room', 'In the room']], room ? 'room' : 'box', (v) => updateLayer(layer.id, { place: v === 'room' ? 'room' : undefined }, true)));
  if (room) {
    box.append(slider('Width', 5, 170, 1, layer.across || 90, (v) => updateLayer(layer.id, { across: v }), '°'),
      slider('Left/right', -180, 180, 1, layer.yaw || 0, (v) => updateLayer(layer.id, { yaw: v }), '°'),
      slider('Up/down', -85, 85, 1, layer.pitch || 0, (v) => updateLayer(layer.id, { pitch: v }), '°'),
      dom('p', { class: 'hint' }, 'The words are drawn as seen from the viewing position and carry on round corners onto the next wall, floor or ceiling. Drag them in the preview to move them. Width is the angle they cover from where you stand.'));
  } else box.append(dom('p', { class: 'hint' }, 'In the room draws the words as seen from the viewing position. They can then run round a corner onto the next screen.'));
}
export function renderColourProps(box, layer) {
  const colour = layer.colour || {};
  const set = (patch, re) => updateLayer(layer.id, { colour: { ...layer.colour, ...patch } }, re);
  box.append(head('Colour'), seg('Fill', [['solid', 'Solid'], ['gradient', 'Gradient']], colour.mode || 'solid', (v) => set({ mode: v }, true)),
    colourRow(colour.mode === 'gradient' ? 'From' : 'Colour', colour.c1 || '#1a2a44', (picked, re) => set({ c1: picked }, re)));
  if (colour.mode === 'gradient') box.append(colourRow('To', colour.c2 || '#000000', (picked, re) => set({ c2: picked }, re)), slider('Direction', 0, 360, 5, colour.angle ?? 180, (v) => set({ angle: v }), '°'));
  box.append(dom('p', { class: 'hint' }, 'A colour wash behind or over other layers. Lower the opacity to tint what is underneath.'));
}
const VIS_STYLES = [['flow', 'Flow'], ['aurora', 'Aurora'], ['cells', 'Cells'], ['contours', 'Contours'], ['lattice', 'Lattice'], ['stars', 'Stars'], ['custom', 'Your own code']];
const VIS_PALETTES = [
  ['Ocean', '#0a1428', '#2a6db0', '#f0a860'], ['Ember', '#160805', '#a8341c', '#ffc35a'], ['Neon', '#0a0418', '#7b2ff7', '#18e0d0'],
  ['Forest', '#06120a', '#2f7d4a', '#d9e8a0'], ['Mono', '#050505', '#5a5a5a', '#f2f2f2'], ['Candy', '#1a0820', '#e0508a', '#7fd4ff'],
];
export function renderVisualProps(box, layer) {
  const visual = layer.visual || {};
  const set = (patch, re) => updateLayer(layer.id, { visual: { ...layer.visual, ...patch } }, re);
  box.append(head('Visual'));
  if (visual.graph) {
    box.append(dom('div', { class: 'transport' }, dom('button', { onclick: () => editInNodes(layer) }, 'Open node editor'),
      dom('button', { onclick: async () => { if (await ask('Go back to a simple style? The node graph is removed.', { ok: 'Use a style' })) { const v = { ...layer.visual }; delete v.graph; updateLayer(layer.id, { visual: v }, true); closeNodes(); showTab('canvas'); } } }, 'Use a simple style')),
      dom('p', { class: 'hint' }, 'This visual is made from nodes. Its look is set in the node editor.'));
  } else {
    const styleSel = dom('select', { class: 'grow', onchange: (event) => set({ style: event.target.value }, true) }, VIS_STYLES.map(([k, name]) => dom('option', { value: k, selected: (visual.style || 'flow') === k }, name)));
    const pick = (label, key, def) => { const inp = dom('input', { type: 'color', class: 'cpick', value: visual[key] || def, title: label }); inp.addEventListener('input', () => set({ [key]: inp.value })); return inp; };
    box.append(dom('div', { class: 'row' }, dom('label', {}, 'Style'), styleSel),
      dom('div', { class: 'row' }, dom('label', {}, 'Colours'), dom('div', { class: 'palpick grow' }, VIS_PALETTES.map(([name, a, b, colourC]) => dom('button', { title: name, onclick: () => set({ c1: a, c2: b, c3: colourC }, true) }, dom('i', { style: `background:${a}` }), dom('i', { style: `background:${b}` }), dom('i', { style: `background:${colourC}` }))))),
      dom('div', { class: 'row' }, dom('label', {}, ''), pick('Background', 'c1', '#0a1428'), pick('Main', 'c2', '#2a6db0'), pick('Highlight', 'c3', '#f0a860')),
      ...(visual.style === 'custom' ? [] : [slider('Scale', 1, 100, 1, visual.scale ?? 50, (v) => set({ scale: v }), '%')]));
    if (visual.style === 'custom') {   // the whole look written as a shader
      const ta = dom('textarea', { class: 'code', spellcheck: 'false', rows: 14 }); ta.value = visual.code || CODE_START;
      const apply = () => set({ code: ta.value }, true);
      ta.addEventListener('keydown', (event) => { event.stopPropagation(); if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) { event.preventDefault(); apply(); } if (event.key === 'Tab') { event.preventDefault(); ta.setRangeText('  ', ta.selectionStart, ta.selectionEnd, 'end'); } });
      const err = layerStatus(layer.id).error;
      box.append(ta, dom('div', { class: 'transport' }, dom('button', { onclick: apply }, 'Apply'), dom('span', { class: 'muted' }, 'Ctrl+Enter'), dom('button', { onclick: () => { ta.value = CODE_START; apply(); } }, 'Start again')),
        ...(err ? [codeError(err, ta)] : []),
        dom('p', { class: 'hint' }, 'Write art(p, uv, t) returning a colour. Shadertoy shaders with mainImage also work. The node editor has a Shader code box too, for mixing code with other boxes.'));
    }
    box.append(dom('div', { class: 'transport' }, dom('button', { onclick: () => editInNodes(layer) }, 'Open node editor')),
      dom('p', { class: 'hint' }, 'Builds the look from boxes connected together, starting from this style.'));
  }
  box.append(seg('Fill', [['room', 'Whole room'], ['box', 'A box']], visual.fill === 'box' ? 'box' : 'room', (v) => {
    // a new box starts as a frame in the middle of the main screen, so there is something to drag
    const presetList = presets(settings), whole = !layer.rect || JSON.stringify(layer.rect) === JSON.stringify(presetList.whole.rect);
    const rect = presetList.main.rect, small = [rect[0] + rect[2] * 0.25, rect[1] + rect[3] * 0.2, rect[2] * 0.5, rect[3] * 0.6];
    updateLayer(layer.id, { visual: { ...layer.visual, fill: v }, ...(v === 'box' && whole ? { rect: small } : {}) }, true);
  }),
    slider('Speed', 0, 200, 1, visual.speed ?? 50, (v) => set({ speed: v }), '%'),
    slider('Brightness', 0, 100, 1, visual.intensity ?? 60, (v) => set({ intensity: v }), '%'),
    seg('Blend', [['normal', 'Normal'], ['add', 'Add'], ['screen', 'Screen']], visual.blend || 'normal', (v) => set({ blend: v === 'normal' ? undefined : v }, true)));
}
// whether clicking this layer on the canvas locks the mouse, and whether the dot shows while it does
export function captureRow(layer) {
  const on = layer.type === 'visual' ? layer.capture === true : layer.capture !== false;
  return dom('div', {}, seg('Capture on this layer', [['on', 'On'], ['off', 'Off']], on ? 'on' : 'off', (v) => updateLayer(layer.id, { capture: v === 'on' }, true)),
    on ? seg('Show dot', [['on', 'On'], ['off', 'Off']], layer.dot === false ? 'off' : 'on', (v) => updateLayer(layer.id, { dot: v === 'on' ? undefined : false }, true)) : null,
    dom('p', { class: 'hint' }, on ? 'With Capture chosen in the toolbar, clicking this layer locks the mouse so moving it turns the view. Esc unlocks it.' : 'Clicking this layer never locks the mouse, whatever the toolbar says. Drag to turn the view instead.'));
}
export function renderLiveProps(box, layer) {
  box.append(head(layer.type === 'camera' ? 'Camera' : 'Screen capture'));
  if (layer.type === 'camera') {
    const selEl = dom('select', {}, dom('option', { value: '' }, 'Default camera'));
    listCameras().then((cams) => { cams.forEach((camera) => selEl.append(dom('option', { value: camera.deviceId, selected: camera.deviceId === layer.device }, camera.label || 'Camera'))); });
    selEl.addEventListener('change', () => updateLayer(layer.id, { device: selEl.value || null, deviceLabel: selEl.value ? selEl.selectedOptions[0].textContent : null, name: selEl.selectedOptions[0].textContent }, true));
    box.append(dom('div', { class: 'row' }, dom('label', {}, 'Device'), selEl));
  } else box.append(dom('div', { class: 'transport' }, dom('button', { onclick: () => pickScreen(layer.id) }, 'Pick another window or screen')));
  const as = ['pano', 'game'].includes(layer.as) ? layer.as : 'flat';
  box.append(seg('Show as', [['flat', 'Flat'], ['pano', '360°'], ['game', 'Game warp']], as, (v) => updateLayer(layer.id, { as: v, rect: layer.rect || presets(settings).main.rect.slice() }, true)),
    dom('p', { class: 'hint' }, layer.type === 'camera'
      ? 'Webcams and HDMI capture cards both show up here. Pick 360° for a 360 camera in webcam mode.'
      : 'Shows a window or screen live, for example PowerPoint in slide show, a browser or an app. Keep the window open, and not minimised.'));
  if (as !== 'game') return;
  // a game's own view wrapped round the room: it lines up when the field of view matches the game's setting
  box.append(head('Game warp'),
    slider('Game field of view', 40, 170, 1, layer.gfov || 100, (v) => updateLayer(layer.id, { gfov: v }), '°'),
    seg('Measured', [['h', 'Across'], ['v', 'Up and down']], layer.gfovAxis === 'v' ? 'v' : 'h', (v) => updateLayer(layer.id, { gfovAxis: v }, true)),
    dom('p', { class: 'hint' }, 'Set this to the field of view in the game\'s settings. Some games measure it across the picture and some up and down. Check the game\'s settings or try both.'),
    dom('p', { class: 'hint' }, 'To line it up, stand where the room is viewed from and look at a long straight edge in the game, like a horizon or a wall, where it crosses a corner of the room. Move the slider until the edge runs straight round the corner.'),
    slider('Aim left/right', -180, 180, 1, layer.yaw || 0, (v) => updateLayer(layer.id, { yaw: v }), '°'),
    slider('Aim up/down', -45, 45, 1, layer.pitch || 0, (v) => updateLayer(layer.id, { pitch: v }), '°'),
    dom('p', { class: 'hint' }, 'Run the game in borderless windowed mode on a display that isn\'t part of the canvas, and keep it focused so it gets the keyboard and mouse. A wider field of view reaches further round the walls. Parts the game doesn\'t draw, like behind you, stay black.'));
}
export function renderPageProps(box, layer, st) {
  if (layer.as !== 'pano') return;
  const is360 = st.loaded ? st.kind === 'pano' : layer.view === '360';
  const pickValue = () => { if (layer.display === 'direct') return 'flat'; if (layer.display === 'mapped') return '360'; return 'auto'; };
  const v = layer.view || (pickValue());
  box.append(seg('Show as', [['auto', 'Auto'], ['flat', 'Flat game'], ['360', '360']], v, (x) => updateLayer(layer.id, { view: x === 'auto' ? undefined : x, display: undefined }, true)),
    dom('p', { class: 'hint' }, 'Flat game runs fastest and uses the game\'s own controls. 360 spreads it across the screens around you. Auto uses 360 when the screens surround you.'));
  if (is360) box.append(seg('Detail', [['auto', 'Auto'], ['low', 'Low'], ['std', 'Standard'], ['high', 'High'], ['max', 'Max']], layer.res || 'auto', (x) => updateLayer(layer.id, { res: x === 'auto' ? undefined : x }, true)),
    dom('div', { class: 'transport' }, dom('button', { onclick: () => cmd(layer.id, 'reload') }, '⟳ Reload page')));
}
export function renderAdjust(box, event, kind) {
  const a = event.adj || {};
  const setA = (patch) => updateLayer(event.id, { adj: { ...event.adj, ...patch } });
  box.append(head('Adjust'),
    slider('Brightness', -50, 50, 1, a.b || 0, (v) => setA({ b: v })),
    slider('Contrast', -50, 100, 1, a.c || 0, (v) => setA({ c: v })),
    slider('Saturation', -100, 100, 1, a.s || 0, (v) => setA({ s: v })),
    slider('Hue', -180, 180, 1, a.h || 0, (v) => setA({ h: v }), '°'));
  if (kind === 'pano') box.append(slider('Opacity', 0, 100, 1, Math.round((event.opacity ?? 1) * 100), (v) => updateLayer(event.id, { opacity: v / 100 }), '%'));
  if (kind === 'flat' || kind === 'pano') {
    const crop = event.crop || [0, 0, 0, 0];
    const setC = (i, v) => { const newCrop = (event.crop || [0, 0, 0, 0]).slice(); newCrop[i] = v; updateLayer(event.id, { crop: newCrop }); };
    const k = event.key || {};
    const setK = (patch, re) => updateLayer(event.id, { key: { ...event.key, ...patch } }, re);
    box.append(more('adjust',
      kind === 'flat' ? [slider('Crop left', 0, 45, 1, crop[0], (v) => setC(0, v), '%'), slider('Crop top', 0, 45, 1, crop[1], (v) => setC(1, v), '%'),
        slider('Crop right', 0, 45, 1, crop[2], (v) => setC(2, v), '%'), slider('Crop bottom', 0, 45, 1, crop[3], (v) => setC(3, v), '%')] : [],
      check('Chroma key', !!k.on, (v) => setK({ on: v }, true)),
      k.on ? [colourRow('Key colour', k.color || '#00ff00', (cc, re) => setK({ color: cc }, re)),
        slider('Similarity', 1, 50, 1, k.sim ?? 12, (v) => setK({ sim: v }), '%'), slider('Smoothness', 0, 40, 1, k.smooth ?? 8, (v) => setK({ smooth: v }), '%'),
        dom('p', { class: 'hint' }, kind === 'pano' ? 'Makes one colour see-through, so a 360 layer underneath shows through. A black key colour goes by brightness instead, which suits dark backgrounds.' : 'Makes one colour see-through, for a green or blue screen. Put the layer above a 360 or another picture.')] : []));
  }
  box.append(dom('div', { class: 'transport' }, dom('button', { onclick: () => updateLayer(event.id, { adj: null, crop: null, key: null }, true) }, 'Reset adjustments'),
    dom('button', { onclick: () => resetLayer(event), title: 'Puts the layer back to how it was when it was added: the same content with the default place, look and settings' }, 'Reset this layer')));
}

const UNITS = [[1, 'Metres'], [0.01, 'Centimetres'], [0.001, 'Millimetres'], [0.0254, 'Inches'], [0.3048, 'Feet']];
export function renderModelProps(box, layer, st) {
  const message = { ...MODEL_DEFAULTS, ...(layer.model || {}) };
  const setM = (patch, rerender = false) => updateLayer(layer.id, { model: patch }, rerender);
  box.append(seg('Mode', [['showcase', 'Showcase'], ['walk', 'Walk through']], message.mode, (v) => {
    setM({ mode: v }, true);
    if (v === 'walk') setTimeout(() => channel.postMessage({ t: 'walkStart', id: layer.id }), 50);
  }));
  if (message.mode === 'showcase') {
    box.append(slider('Size', 0.2, 12, 0.1, message.size, (v) => setM({ size: v }), ' m', 1),
      slider('Height', 0, 4, 0.05, message.height, (v) => setM({ height: v }), ' m', 2),
      slider('Distance', 0.8, 20, 0.1, message.distance, (v) => setM({ distance: v }), ' m', 1),
      check('Auto-rotate', message.autoRotate, (v) => setM({ autoRotate: v })),
      dom('div', { class: 'transport' }, dom('button', { onclick: () => channel.postMessage({ t: 'resetView', id: layer.id }) }, 'Reset view')),
      dom('p', { class: 'hint' }, 'Drag in the preview to turn the model. Scroll to move it closer or further. Distance is measured from the sweet spot, so under about 2.7 m the model comes out in front of the wall.'));
  } else {
    box.append(dom('div', { class: 'row' }, dom('label', {}, 'Model units'),
      dom('select', { onchange: (event) => { setM({ scale: +event.target.value }); setTimeout(() => channel.postMessage({ t: 'walkStart', id: layer.id }), 50); } },
        UNITS.map(([v, label]) => dom('option', { value: v, selected: Math.abs(message.scale - v) < 1e-9 }, label)))),
      slider('Walk speed', 0.3, 8, 0.1, message.speed, (v) => setM({ speed: v }), ' m/s', 1),
      dom('div', { class: 'transport' }, dom('button', { onclick: () => channel.postMessage({ t: 'walkStart', id: layer.id }) }, 'Back to the start')),
      dom('p', { class: 'hint' }, 'Click the preview, then use W A S D to move, Q and E or the arrow keys to turn, R and C to go up and down. Dragging in the preview also turns. An Xbox controller plugged into the PC that runs the canvas works too.'));
  }
  box.append(seg('Lighting', [['studio', 'Studio'], ['outdoor', 'Outdoor'], ['pano', 'From 360°']], message.light, (v) => setM({ light: v }, true)),
    slider('Brightness', 0.3, 2.5, 0.05, message.exposure, (v) => setM({ exposure: v }), '', 2),
    check(message.mode === 'walk' ? 'Ground grid' : 'Floor shadow', message.ground, (v) => setM({ ground: v })));
  if (st.size) box.append(dom('p', { class: 'hint' }, `Model size in its own units: ${st.size.map((x) => +x.toPrecision(3)).join(' × ')}${st.anim ? '. Its animations are playing.' : ''}`));
  if (status && status.gamepad) box.append(dom('p', { class: 'hint ok' }, 'Controller connected.'));
}
export function updateLive() {
  const layer = selectedLayer();
  if (!layer || layer.media !== 'video') return;
  const st = layerStatus(layer.id), seek = $('seek');
  if (seek && !seek.dataset.drag) { seek.max = Math.max(1, st.duration || 1); seek.value = st.time || 0; }
  const timeLabel = $('tcur'); if (timeLabel) timeLabel.textContent = fmt(st.time);
}
