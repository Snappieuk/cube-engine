// The node editor for visual layers, a small TouchDesigner. Operators sit in a network, wired output (right)
// to input (left). Each family has its own colour: TOPs (pictures), CHOPs (numbers), SOPs (3D shapes), MATs and COMPs.
// Dragging a CHOP's output onto another operator drives one of its settings, like exporting in TouchDesigner.
// Drag empty space to pan, scroll to zoom, Tab or right-click for the operator menu.
import { OPS, OP_CATS, FAMS, PORT, nodeName, freshName, defaultsOf, insOf } from './ops.js';

const h = (tag, attrs = {}, ...kids) => {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') el.className = v;
    else if (k === 'style') el.style.cssText = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (v !== false && v !== null && v !== undefined) el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat()) if (c !== null && c !== undefined && c !== false) el.append(c.nodeType ? c : document.createTextNode(String(c)));
  return el;
};
const NW = 176, TH = 88, HEAD = 30;   // box width, picture height and title height, in editor units
const FAMC = Object.fromEntries(FAMS.map(([f, , c]) => [f, c]));
const bodyH = (op) => Math.max(TH, op.ins.length * 18 + 8);
const portY = (op, k) => { const n = op.ins.length, bh = bodyH(op); return HEAD + (n === 1 ? bh / 2 : bh * (k + 0.5) / n); };
const fits = (from, op) => op.ins.findIndex((t) => t === OPS[from.type].out);
const opOf = (n) => (OPS[n.type] ? { ...OPS[n.type], ins: insOf(n) } : OPS.out);   // the box as it is now, with its current inputs

// a few ready-made networks
const EXAMPLES = [
  ['Rocket', 'A little wireframe rocket flying all round the room, across the walls, floor and ceiling. Three Wander numbers move it, and it turns to face where it is going', () => ({
    nodes: [
      { type: 'tube', x: 0, y: 0, params: { r: 0.22, h: 1.1, cols: 14, rows: 4 } },
      { type: 'cone', x: 0, y: 150, params: { r: 0.22, h: 0.5, cols: 14, rows: 3 } },
      { type: 'xformsop', x: 230, y: 150, params: { ty: 0.8 } },
      { type: 'merge', x: 460, y: 60, params: {} },
      { type: 'box', x: 0, y: 300, params: { sx: 0.02, sy: 0.45, sz: 0.3 } },
      { type: 'xformsop', x: 230, y: 300, params: { tx: 0.3, ty: -0.4 } },
      { type: 'copy', x: 460, y: 300, params: { n: 4, ry: 90, tx: 0, ty: 0, tz: 0, s: 1 } },
      { type: 'merge', x: 690, y: 150, params: {} },
      { type: 'constmat', x: 690, y: 330, params: { col: '#d8f4ff', alpha: 1, wire: 1 } },
      { type: 'geo', x: 920, y: 150, params: { s: 0.6, face: 1, spiny: 90 } },
      { type: 'noisechop', x: 690, y: 480, params: { speed: 0.18, amp: 4.5, offset: 0, seed: 3 } },
      { type: 'noisechop', x: 690, y: 630, params: { speed: 0.15, amp: 3, offset: 0, seed: 17 } },
      { type: 'noisechop', x: 690, y: 780, params: { speed: 0.18, amp: 4.5, offset: 0, seed: 41 } },
      { type: 'cam', x: 920, y: 400, params: { tx: 0, ty: 0, tz: 0, fov: 70 } },
      { type: 'render', x: 1150, y: 150, params: { view: 0, ambient: 0.3 } },
      { type: 'feedback', x: 1380, y: 150, params: { amount: 0.86, zoom: 0, mode: 0 } },
      { type: 'stars', x: 1380, y: 330, params: { amount: 0.35 } },
      { type: 'mix', x: 1610, y: 220, params: { count: 2, mode: 1, amount: 1 } },
    ],
    links: [[0, 3, 0], [1, 2, 0], [2, 3, 1], [3, 7, 0], [4, 5, 0], [5, 6, 0], [6, 7, 1], [7, 9, 0], [8, 9, 1], [9, 14, 0], [13, 14, 3], [14, 15, 0], [15, 17, 0], [16, 17, 1],
      [10, 9, 'tx'], [11, 9, 'ty'], [12, 9, 'tz']], out: 17,
  })],
  ['Nebula', 'A gas cloud in deep space: warped noise recoloured in purple and orange, with stars showing through', () => ({
    nodes: [
      { type: 'noise', x: 0, y: 0, params: { scale: 1.4, speed: 0.12, detail: 6, contrast: 1.7, c1: '#000000', c2: '#ffffff' } },
      { type: 'warp', x: 230, y: 0, params: { amount: 0.14, scale: 2, speed: 0.2 } },
      { type: 'ramp', x: 460, y: 0, params: { offset: -0.05, repeat: 1, cycle: 0, c1: '#020108', c2: '#5b1f8a', c3: '#ff9a4a' } },
      { type: 'stars', x: 460, y: 170, params: { amount: 0.55, scale: 1.2 } },
      { type: 'mix', x: 690, y: 60, params: { count: 2, mode: 1, amount: 1 } },
      { type: 'levels', x: 920, y: 60, params: { contrast: 1.2, gain: 1.05 } },
    ],
    links: [[0, 1, 0], [1, 2, 0], [2, 4, 0], [3, 4, 1], [4, 5, 0]], out: 5,
  })],
  ['Liquid metal', 'A ball melting and rippling, lit by a warm and a cold light, leaving soft trails', () => ({
    nodes: [
      { type: 'sphere', x: 0, y: 0, params: { r: 1, rows: 64, cols: 128 } },
      { type: 'noisesop', x: 230, y: 0, params: { amp: 0.35, freq: 1.3, speed: 0.6 } },
      { type: 'phong', x: 230, y: 170, params: { col: '#c9d2dc', spec: '#ffffff', emit: '#05070a', shine: 140, wire: 0 } },
      { type: 'geo', x: 460, y: 0, params: { spiny: 18, spinx: 6 } },
      { type: 'cam', x: 460, y: 200, params: { tz: 1.9, fov: 50 } },
      { type: 'light', x: 460, y: 340, params: { kind: 0, tx: 4, ty: 3, tz: 3, col: '#ffb070', dimmer: 1.3 } },
      { type: 'light', x: 460, y: 480, params: { kind: 0, tx: -4, ty: -2, tz: 2, col: '#5aa8ff', dimmer: 1.1 } },
      { type: 'render', x: 690, y: 0, params: { view: 0, ambient: 0.05, bg: '#000000' } },
      { type: 'feedback', x: 920, y: 0, params: { amount: 0.55, zoom: 0.004, mode: 0 } },
    ],
    links: [[0, 1, 0], [1, 3, 0], [2, 3, 1], [3, 7, 0], [4, 7, 3], [5, 7, 4], [6, 7, 5], [7, 8, 0]], out: 8,
  })],
  ['Ring storm', 'Two dozen rings copied and twisted round each other. A Wave keeps changing the twist, so the shape never settles', () => ({
    nodes: [
      { type: 'torus', x: 0, y: 0, params: { r: 1.3, thick: 0.035, rows: 8, cols: 64 } },
      { type: 'copy', x: 230, y: 0, params: { n: 24, rx: 7.5, ry: 15, rz: 0, tx: 0, ty: 0, tz: 0, s: 0.97 } },
      { type: 'glslmat', x: 230, y: 170, params: {} },
      { type: 'geo', x: 460, y: 0, params: { spinx: 8, spiny: 20 } },
      { type: 'cam', x: 460, y: 200, params: { tz: 2.1 } },
      { type: 'render', x: 690, y: 0, params: { view: 0, ambient: 0.2 } },
      { type: 'feedback', x: 920, y: 0, params: { amount: 0.85, zoom: 0.008, rotate: 0.3, mode: 0 } },
      { type: 'hsv', x: 1150, y: 0, params: { cycle: 0.05, sat: 1.3 } },
      { type: 'lfo', x: 0, y: 200, params: { wave: 0, rate: 0.04, amp: 9, offset: 7.5 } },
    ],
    links: [[0, 1, 0], [1, 3, 0], [2, 3, 1], [3, 5, 0], [4, 5, 3], [5, 6, 0], [6, 7, 0], [8, 1, 'rx']], out: 7,
  })],
  ['Neon grid', 'A glowing 3D lattice flying past, with its colours turning and a blurred copy added on top for glow', () => ({
    nodes: [
      { type: 'lattice', x: 0, y: 0, params: { scale: 2.4, speed: 1.2, width: 1.2, c1: '#000000', c2: '#ff3cac' } },
      { type: 'hsv', x: 230, y: 0, params: { cycle: 0.08, sat: 1.2 } },
      { type: 'blur', x: 460, y: 170, params: { size: 14 } },
      { type: 'mix', x: 690, y: 0, params: { count: 2, mode: 1, amount: 1.0 } },
      { type: 'feedback', x: 920, y: 0, params: { amount: 0.6, zoom: 0.01, mode: 0 } },
    ],
    links: [[0, 1, 0], [1, 3, 0], [1, 2, 0], [2, 3, 1], [3, 4, 0]], out: 4,
  })],
  ['Plasma', 'A classic plasma written as shader code, with a slow colour cycle and a soft glow', () => ({
    nodes: [
      { type: 'code', x: 0, y: 0, params: { code: `// Plasma: overlapping sine waves turned into colour
vec3 art(vec3 P, vec2 uv, float t) {
  vec3 p = P * 2.5;
  float v = sin(p.x * 2.0 + t) + sin(p.y * 3.0 - t * 1.3) + sin(p.z * 2.5 + t * 0.7)
          + sin(length(p.xy) * 4.0 - t * 2.0) + sin(fbm(p + t * 0.2) * 9.0);
  vec3 c = 0.5 + 0.5 * cos(v * 1.2 + vec3(0.0, 0.7, 1.5) + t * 0.2);
  return pow(c, vec3(1.8)) * 0.9;   // deeper, less candy-coloured
}
` } },
      { type: 'blur', x: 230, y: 170, params: { size: 10 } },
      { type: 'mix', x: 460, y: 0, params: { count: 2, mode: 3, amount: 0.6 } },
      { type: 'levels', x: 690, y: 0, params: { contrast: 1.1, gamma: 1.0 } },
    ],
    links: [[0, 2, 0], [0, 1, 0], [1, 2, 1], [2, 3, 0]], out: 3,
  })],
  ['Galaxy', 'A hundred small boxes copied into a widening spiral, rendered in 3D over a star field with trails', () => ({
    nodes: [
      { type: 'box', x: 0, y: 0, params: { sx: 0.04, sy: 0.04, sz: 0.04 } },
      { type: 'xformsop', x: 230, y: 0, params: { tx: 0.25 } },
      { type: 'copy', x: 460, y: 0, params: { n: 100, ry: 11, s: 1.022, tx: 0, ty: 0, tz: 0 } },
      { type: 'constmat', x: 460, y: 170, params: { col: '#ffe2b8', alpha: 1, wire: 0 } },
      { type: 'geo', x: 690, y: 0, params: { rx: 70, spiny: 12 } },
      { type: 'cam', x: 690, y: 200, params: { tz: 2.4, ty: 0.6 } },
      { type: 'render', x: 920, y: 0, params: { view: 0 } },
      { type: 'feedback', x: 1150, y: 0, params: { amount: 0.8, zoom: 0.003, mode: 0 } },
      { type: 'stars', x: 920, y: 200, params: { amount: 0.4 } },
      { type: 'mix', x: 1380, y: 60, params: { count: 2, mode: 1, amount: 1 } },
    ],
    links: [[0, 1, 0], [1, 2, 0], [2, 4, 0], [3, 4, 1], [4, 6, 0], [5, 6, 3], [6, 7, 0], [7, 9, 0], [8, 9, 1]], out: 9,
  })],
  ['Audio', 'The sound level, smoothed, making a pattern grow and shrink', () => ({
    nodes: [
      { type: 'shapes', x: 0, y: 0, params: { shape: 0, count: 8 } },
      { type: 'transform', x: 230, y: 0, params: {} },
      { type: 'audioin', x: 0, y: 190, params: { gain: 3 } },
      { type: 'lag', x: 230, y: 190, params: { up: 0.05, down: 0.4 } },
      { type: 'math', x: 460, y: 190, params: { comb: 0, from0: 0, from1: 1, to0: 1, to1: 2.5 } },
    ],
    links: [[0, 1, 0], [2, 3, 0], [3, 4, 0], [4, 1, 'scale']], out: 1,
  })],
  ['Aurora over stars', 'A night sky: the northern lights over a field of stars', () => ({
    nodes: [
      { type: 'stars', x: 0, y: 0, params: {} },
      { type: 'aurora', x: 0, y: 170, params: {} },
      { type: 'mix', x: 230, y: 60, params: { mode: 1, amount: 1 } },
    ],
    links: [[0, 2, 0], [1, 2, 1]], out: 2,
  })],
  ['Wireframe planet', 'A wireframe ball in front of stars', () => ({
    nodes: [
      { type: 'sphere', x: 0, y: 0, params: { rows: 24, cols: 48 } },
      { type: 'constmat', x: 0, y: 170, params: { col: '#9ad0ff', wire: 1 } },
      { type: 'geo', x: 230, y: 0, params: { spiny: 15 } },
      { type: 'cam', x: 230, y: 200, params: { tz: 3.2 } },
      { type: 'render', x: 460, y: 0, params: {} },
      { type: 'stars', x: 460, y: 200, params: {} },
      { type: 'mix', x: 700, y: 60, params: { mode: 3, amount: 1 } },
    ],
    links: [[0, 2, 0], [1, 2, 1], [2, 4, 0], [3, 4, 3], [5, 6, 0], [4, 6, 1]], out: 6,
  })],
  ['Follow the mouse', 'A circle that follows the mouse on the canvas, leaving trails', () => ({
    nodes: [
      { type: 'shapes', x: 0, y: 0, params: { shape: 4, count: 3, width: 0.1 } },
      { type: 'transform', x: 230, y: 0, params: { scale: 2 } },
      { type: 'mousein', x: 0, y: 190, params: { axis: 0, range: 1 } },
      { type: 'mousein', x: 0, y: 340, params: { axis: 1, range: 1 } },
      { type: 'feedback', x: 460, y: 0, params: { amount: 0.92 } },
    ],
    links: [[0, 1, 0], [2, 1, 'x'], [3, 1, 'y'], [1, 4, 0]], out: 4,
  })],
  ['Glitch', 'Cells broken into blocks and pushed around by fast noise', () => ({
    nodes: [
      { type: 'cells', x: 0, y: 0, params: {} },
      { type: 'pixelate', x: 230, y: 0, params: { size: 80 } },
      { type: 'noise', x: 230, y: 170, params: { scale: 6, speed: 2 } },
      { type: 'displace', x: 460, y: 0, params: { amount: 0.15 } },
      { type: 'edges', x: 690, y: 0, params: { keep: 1, strength: 3 } },
    ],
    links: [[0, 1, 0], [1, 3, 0], [2, 3, 1], [3, 4, 0]], out: 4,
  })],
  ['Custom surface', 'A twisted ring coloured by a few lines of shader code', () => ({
    nodes: [
      { type: 'torus', x: 0, y: 0, params: { rows: 32, cols: 96 } },
      { type: 'twist', x: 230, y: 0, params: { angle: 270, axis: 0 } },
      { type: 'glslmat', x: 230, y: 170, params: {} },
      { type: 'geo', x: 460, y: 0, params: { spiny: 20, spinx: 10 } },
      { type: 'cam', x: 460, y: 200, params: { tz: 3.5 } },
      { type: 'render', x: 700, y: 0, params: {} },
    ],
    links: [[0, 1, 0], [1, 3, 0], [2, 3, 1], [3, 5, 0], [4, 5, 3]], out: 5,
  })],
];

// host: the element to fill. api: { graph(), save(graph, final), select(id), selected(), thumbs() -> Promise<{thumbs, chops, errors}>, name() }
export function createNodeEditor(host, api) {
  const E = { pan: [40, 40], zoom: 1, drag: null, menu: null, boxes: new Map(), mouse: [200, 200], multi: new Set(), space: false };
  host.innerHTML = '';
  const area = h('div', { class: 'ne-area', tabindex: 0 });
  const world = h('div', { class: 'ne-world' });
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); svg.setAttribute('class', 'ne-links');
  world.append(svg);
  area.append(world);
  const title = h('span', { class: 'ne-title' });
  const bar = h('div', { class: 'ne-bar' }, title, h('span', { class: 'sp' }),
    h('button', { onclick: () => exportFile(), title: 'Save this network as a file, to keep or use in another visual' }, 'Save to file'),
    h('button', { onclick: () => picker.click(), title: 'Open a network saved with Save to file' }, 'Open file'),
    h('button', { onclick: (e) => { const r = e.target.getBoundingClientRect(); openExamples(r.left, r.bottom + 4); } }, 'Examples'),
    h('button', { onclick: (e) => { const r = e.target.getBoundingClientRect(); const a = area.getBoundingClientRect(); openAdd(r.left, r.bottom + 4, null, toWorld(a.left + a.width / 2, a.top + a.height / 2)); } }, '+ Add a box'),
    h('button', { onclick: () => fit(), title: 'Show every operator' }, 'Fit'));
  const tip = h('div', { class: 'ne-tip' }, 'Right-click or Tab adds a box. Drag across empty space to select several. Hold Space or the middle button and drag to move around. Scroll to zoom.');
  const marquee = h('div', { class: 'ne-marquee', hidden: true });
  const picker = h('input', { type: 'file', accept: '.json,.cubenodes', hidden: true });
  picker.addEventListener('change', () => { const f = picker.files[0]; picker.value = ''; if (f) importFile(f); });
  // a panel on the right, beside the network: what the canvas shows, and how the editor works
  const help = h('div', { class: 'ne-help' },
    h('div', { class: 'ne-shead' }, h('span', {}, 'How it works'), h('button', { class: 'mini', onclick: () => { help.hidden = true; try { localStorage.setItem('cubeNodesHelp', '1'); } catch (e) { /* fine */ } } }, 'Hide')),
    h('ol', {},
      h('li', {}, 'Each box makes something or changes it. Purple boxes are pictures, green are numbers, blue are 3D shapes.'),
      h('li', {}, 'Drag from the dot on the right of a box to the dot on the left of another to connect them. Things flow from left to right.'),
      h('li', {}, 'Whatever is connected to Out is what shows on the canvas.'),
      h('li', {}, 'To make something move, connect a green box such as Wave to another box and pick the setting it should change.'),
      h('li', {}, 'Right-click or press Tab on empty space to add a box. Click a box to change its settings on the right.')),
    h('p', {}, 'Examples adds finished networks you can pull apart.'));
  try { help.hidden = localStorage.getItem('cubeNodesHelp') === '1'; } catch (e) { /* show it */ }
  bar.insertBefore(h('button', { onclick: () => { help.hidden = !help.hidden; try { localStorage.setItem('cubeNodesHelp', help.hidden ? '1' : ''); } catch (e) { /* fine */ } }, title: 'Show or hide how the node editor works' }, 'Help'), bar.children[2]);
  area.append(marquee, tip);
  const viewCv = h('canvas', { width: 480, height: 240 });
  const viewNote = h('div', { class: 'ne-vnote', hidden: true }, 'Nothing is connected to Out yet');
  const view = h('div', { class: 'ne-view' }, h('div', { class: 'ne-shead' }, h('span', {}, 'On the canvas')), h('div', { class: 'ne-vpic' }, viewCv, viewNote));
  const side = h('div', { class: 'ne-side' }, view, help);
  const split = h('div', { class: 'ne-split', title: 'Drag to make the picture bigger or smaller' });
  const setSideW = (w) => { const max = host.clientWidth > 500 ? host.clientWidth - 300 : 1200; side.style.width = Math.round(Math.max(200, Math.min(max, w))) + 'px'; };
  try { setSideW(+localStorage.getItem('cubeNodesSideW') || 360); } catch (e) { setSideW(360); }
  split.addEventListener('pointerdown', (e) => {
    e.preventDefault(); split.setPointerCapture(e.pointerId);
    const x0 = e.clientX, w0 = side.offsetWidth;
    const mv = (ev) => setSideW(w0 + x0 - ev.clientX);
    const up = () => { split.removeEventListener('pointermove', mv); split.removeEventListener('pointerup', up); try { localStorage.setItem('cubeNodesSideW', side.offsetWidth); } catch (err) { /* fine */ } };
    split.addEventListener('pointermove', mv); split.addEventListener('pointerup', up);
  });
  host.append(bar, h('div', { class: 'ne-main' }, area, split, side), picker);

  const G = () => api.graph() || { nodes: [], links: [], next: 1 };
  const save = (final) => api.save(G(), final);
  const toWorld = (x, y) => { const r = area.getBoundingClientRect(); return [(x - r.left - E.pan[0]) / E.zoom, (y - r.top - E.pan[1]) / E.zoom]; };
  const applyView = () => { world.style.transform = `translate(${E.pan[0]}px, ${E.pan[1]}px) scale(${E.zoom})`; };
  const newId = (g) => { const id = 'n' + (g.next || g.nodes.length + 1); g.next = (g.next || g.nodes.length + 1) + 1; return g.nodes.some((n) => n.id === id) ? newId(g) : id; };
  const defaults = defaultsOf;

  function portPos(n, kind, k) {   // a port's centre, in editor units
    const op = opOf(n);
    if (kind === 'out') return [n.x + NW, n.y + HEAD + bodyH(op) / 2];
    if (kind === 'top') return [n.x + NW / 2, n.y];
    return [n.x, n.y + portY(op, k)];
  }
  const curve = (a, b) => { const dx = Math.max(40, Math.abs(b[0] - a[0]) * 0.5); return `M${a[0]},${a[1]} C${a[0] + dx},${a[1]} ${b[0] - dx},${b[1]} ${b[0]},${b[1]}`; };
  const curveTop = (a, b) => { const dx = Math.max(40, Math.abs(b[0] - a[0]) * 0.4), dy = Math.max(40, Math.abs(b[1] - a[1]) * 0.5); return `M${a[0]},${a[1]} C${a[0] + dx},${a[1]} ${b[0]},${b[1] - dy} ${b[0]},${b[1]}`; };

  function render() {
    const g = G();
    title.textContent = (api.name() || 'Visual') + ' · node editor';
    // keep each box's picture canvas, so redrawing the network doesn't blank the pictures
    const keepCv = new Map([...E.boxes].map(([id, b]) => [id, b.cv]));
    for (const el of [...world.querySelectorAll('.ne-node')]) el.remove();
    E.boxes.clear();
    const sel = api.selected();
    for (const n of g.nodes) {
      if (!OPS[n.type]) continue;
      const op = opOf(n), bh = bodyH(op);
      const cv = keepCv.get(n.id) || h('canvas', { width: 128, height: Math.round(128 * bh / NW), class: 'ne-pic' });
      const ins = op.ins.map((t, k) => h('span', { class: 'ne-port in', 'data-k': k, 'data-t': t, style: `top:${portY(op, k) - 7}px;--pc:${PORT[t][1]}`, title: (op.inNames ? op.inNames[k] + ': ' : op.ins.length > 1 ? 'Input ' + (k + 1) + ': ' : 'Input: ') + PORT[t][0] }));
      const outp = op.out ? h('span', { class: 'ne-port out', style: `top:${HEAD + bh / 2 - 7}px;--pc:${PORT[op.out][1]}`, title: 'Output: ' + PORT[op.out][0] + '. Drag from here to connect.' }) : null;
      const box = h('div', { class: `ne-node fam-${op.fam}` + (n.id === sel || E.multi.has(n.id) ? ' on' : ''), style: `left:${n.x}px;top:${n.y}px;width:${NW}px;--fc:${FAMC[op.fam]}`, 'data-id': n.id },
        h('div', { class: 'ne-head' }, h('span', { class: 'ne-name' }, nodeName(n)), h('span', { class: 'ne-tag' }, n.type === 'out' ? ((n.params && (n.params.show | 0)) ? 'hidden' : 'canvas') : op.kind)),
        h('div', { class: 'ne-body', style: `height:${bh}px` }, cv), ...ins, outp);
      world.append(box);
      E.boxes.set(n.id, { box, cv, n, op });
      if (op.out === 'CAM' || op.out === 'LIGHT') drawIcon(cv, op.out);
    }
    drawLinks();
  }
  function drawLinks(temp) {
    const g = G(), byId = new Map(g.nodes.map((n) => [n.id, n]));
    let html = '';
    for (const l of g.links) {
      const a = byId.get(l.from), b = byId.get(l.to); if (!a || !b || !OPS[a.type] || !OPS[b.type]) continue;
      const col = PORT[OPS[a.type].out || 'TOP'][1];
      if (l.param) {
        const p = portPos(b, 'top'), lab = (OPS[b.type].params.find((x) => x.k === l.param) || {}).label || l.param;
        html += `<path class="drive" style="stroke:${col}" d="${curveTop(portPos(a, 'out'), p)}"/><text x="${p[0] + 6}" y="${p[1] - 6}" fill="${col}">${lab.replace(/</g, '&lt;')}</text>`;
      } else html += `<path style="stroke:${col}" d="${curve(portPos(a, 'out'), portPos(b, 'in', l.port | 0))}"/>`;
    }
    if (temp) html += `<path class="temp" d="${curve(temp[0], temp[1])}"/>`;
    svg.innerHTML = html;
  }
  function drawIcon(cv, kind) {
    const c = cv.getContext('2d'), W = cv.width, H = cv.height;
    c.fillStyle = '#101010'; c.fillRect(0, 0, W, H);
    c.strokeStyle = '#9a9a9a'; c.lineWidth = 2;
    if (kind === 'CAM') { c.strokeRect(W / 2 - 22, H / 2 - 12, 30, 24); c.beginPath(); c.moveTo(W / 2 + 8, H / 2); c.lineTo(W / 2 + 24, H / 2 - 11); c.lineTo(W / 2 + 24, H / 2 + 11); c.closePath(); c.stroke(); }
    else { c.beginPath(); c.arc(W / 2, H / 2, 9, 0, 7); c.stroke(); for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; c.beginPath(); c.moveTo(W / 2 + Math.cos(a) * 15, H / 2 + Math.sin(a) * 15); c.lineTo(W / 2 + Math.cos(a) * 22, H / 2 + Math.sin(a) * 22); c.stroke(); } }
  }
  function drawChop(cv, ch) {
    const c = cv.getContext('2d'), W = cv.width, H = cv.height, hs = ch.hist.length ? ch.hist : [ch.v];
    c.fillStyle = '#080a09'; c.fillRect(0, 0, W, H);
    let lo = Math.min(...hs), hi = Math.max(...hs); if (hi - lo < 1e-6) { lo -= 1; hi += 1; }
    const pad = (hi - lo) * 0.15; lo -= pad; hi += pad;
    const y = (v) => H - (v - lo) / (hi - lo) * H;
    if (lo < 0 && hi > 0) { c.strokeStyle = '#25332a'; c.lineWidth = 1; c.beginPath(); c.moveTo(0, y(0)); c.lineTo(W, y(0)); c.stroke(); }
    const k = W / 128;
    c.strokeStyle = '#5aa872'; c.lineWidth = 1.5 * k; c.beginPath();
    hs.forEach((v, i) => { const x = W - (hs.length - 1 - i) * (W / 119); if (i) c.lineTo(x, y(v)); else c.moveTo(x, y(v)); });
    c.stroke();
    c.fillStyle = '#c4d6c9'; c.font = `600 ${Math.round(13 * k)}px Consolas, monospace`; c.textAlign = 'right';
    c.fillText(ch.v.toFixed(Math.abs(ch.v) >= 100 ? 1 : 3), W - 5 * k, 15 * k);
  }

  // ---- adding operators
  function addNode(type, x, y, from) {
    const g = G(), op = OPS[type];
    const n = { id: newId(g), type, name: freshName(g, type), x: Math.round(x), y: Math.round(y), params: defaults(type) };
    g.nodes.push(n);
    const k = from ? fits(from, op) : -1;
    if (from && k >= 0) {
      g.links.push({ from: from.id, to: n.id, port: k });
      // put it between the operator and the one wire it fed, when the new one passes the same kind on
      const fed = g.links.filter((l) => l.from === from.id && l.to !== n.id && !l.param);
      if (fed.length === 1 && op.out === OPS[from.type].out) fed[0].from = n.id;
      // push what comes after the new one to its right so wires run forwards
      const down = new Set(), todo = [n.id];
      while (todo.length) { const id = todo.pop(); for (const l of g.links) if (l.from === id && !down.has(l.to)) { down.add(l.to); todo.push(l.to); } }
      const minX = Math.min(...g.nodes.filter((m) => down.has(m.id)).map((m) => m.x));
      const need = n.x + NW + 70 - minX;
      if (down.size && need > 0) for (const m of g.nodes) if (down.has(m.id)) m.x += need;
    }
    save(true); api.select(n.id); render();
  }
  function closeMenu() { if (E.menu) { E.menu.remove(); E.menu = null; } }
  function placeMenu(x, y) {
    document.body.append(E.menu);
    const r = E.menu.getBoundingClientRect();
    E.menu.style.left = Math.max(4, Math.min(x, innerWidth - r.width - 4)) + 'px';
    E.menu.style.top = Math.max(4, Math.min(y, innerHeight - r.height - 4)) + 'px';
  }
  // the operator menu, with a tab for each family and a search box
  function openAdd(x, y, from, at) {
    closeMenu();
    const pos = at || toWorld(x, y);
    const ok = (type, op) => !from || fits(from, op) >= 0;
    const fams = FAMS.filter(([f]) => Object.entries(OPS).some(([type, op]) => op.fam === f && ok(type, op)));
    if (!fams.length) return;
    let fam = from && fams.some(([f]) => f === OPS[from.type].fam) ? OPS[from.type].fam : fams[0][0];
    const search = h('input', { type: 'text', class: 'ne-search', placeholder: 'Search' });
    const tabs = h('div', { class: 'ne-ftabs' });
    const list = h('div', { class: 'ne-mlist' });
    const fill = () => {
      const q = search.value.trim().toLowerCase();
      tabs.replaceChildren(...fams.map(([f, label, c]) => h('button', { class: f === fam && !q ? 'on' : '', style: `--fc:${c}`, title: 'TouchDesigner calls these ' + f + 's', onclick: () => { fam = f; search.value = ''; fill(); search.focus(); } }, label)));
      list.replaceChildren();
      for (const [f] of (q ? fams : [[fam]])) for (const [cat, label] of OP_CATS) {
        const ops = Object.entries(OPS).filter(([type, op]) => op.fam === f && op.cat === cat && ok(type, op) && (!q || (op.name + ' ' + (op.desc || '') + ' ' + type).toLowerCase().includes(q)));
        if (!ops.length) continue;
        if (!q) list.append(h('div', { class: 'ne-mcat' }, label));
        list.append(h('div', { class: 'ne-mgrid' }, ops.map(([type, op]) => h('button', { style: `--fc:${FAMC[op.fam]}`, onclick: () => { closeMenu(); addNode(type, pos[0], pos[1] - 40, from); } }, h('i'), h('span', {}, h('b', {}, op.name), h('small', {}, op.desc || ''))))));
      }
      if (!list.children.length) list.append(h('div', { class: 'ne-mcat' }, 'Nothing matches'));
    };
    search.addEventListener('input', fill);
    search.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Escape') closeMenu();
      if (e.key === 'Enter') { const b = list.querySelector('button'); if (b) b.click(); }
    });
    E.menu = h('div', { class: 'ctx ne-menu' }, h('div', { class: 'ctxhead' }, h('span', { class: 'ctxname' }, from ? 'Add after ' + nodeName(from) : 'Add a box')), tabs, search, list);
    fill();
    placeMenu(x, y);
    search.focus();
  }
  function openExamples(x, y) {
    closeMenu();
    E.menu = h('div', { class: 'ctx ne-ex' }, h('div', { class: 'ctxhead' }, h('span', { class: 'ctxname' }, 'Add an example')),
      ...EXAMPLES.map(([label, desc, make]) => h('button', { class: 'ctxitem tall', onclick: () => { closeMenu(); addExample(make()); } }, h('span', {}, h('b', {}, label), h('small', {}, desc)))),
      h('div', { class: 'ne-mcat' }, 'The example is connected to Out. Your other boxes stay where they are.'));
    placeMenu(x, y);
  }
  function addExample(ex) {
    const g = G();
    const xs = g.nodes.map((n) => n.x), ys = g.nodes.map((n) => n.y);
    const x0 = g.nodes.length ? Math.min(...xs) : 0, y0 = g.nodes.length ? Math.max(...ys) + 220 : 0;
    const made = ex.nodes.map((d) => { const n = { id: newId(g), type: d.type, name: freshName(g, d.type), x: x0 + d.x, y: y0 + d.y, params: { ...defaults(d.type), ...d.params } }; g.nodes.push(n); return n; });
    for (const [a, b, p] of ex.links) g.links.push(typeof p === 'string' ? { from: made[a].id, to: made[b].id, param: p } : { from: made[a].id, to: made[b].id, port: p });
    const out = g.nodes.find((n) => n.type === 'out');
    if (out) {
      g.links = g.links.filter((l) => !(l.to === out.id && !l.param));
      g.links.push({ from: made[ex.out].id, to: out.id, port: 0 });
      out.x = made[ex.out].x + 240; out.y = made[ex.out].y;
    }
    save(true); render(); fit();
  }
  // which setting a CHOP should drive
  function openDrive(x, y, chop, n) {
    closeMenu();
    const g = G(), op = OPS[n.type];
    const nums = op.params.filter((p) => p.type === 'num' && !p.hidden);
    if (!nums.length) return;
    E.menu = h('div', { class: 'ctx' }, h('div', { class: 'ctxhead', style: `--c:${FAMC.CHOP}` }, h('span', { class: 'ctxname' }, `Which setting of ${nodeName(n)} should ${nodeName(chop)} change?`)),
      ...nums.map((p) => {
        const on = g.links.find((l) => l.to === n.id && l.param === p.k);
        return h('button', { class: 'ctxitem', onclick: () => { closeMenu(); g.links = g.links.filter((l) => !(l.to === n.id && l.param === p.k)); g.links.push({ from: chop.id, to: n.id, param: p.k }); save(true); drawLinks(); api.select(n.id); } },
          h('span', {}, p.label), on ? h('kbd', {}, nodeName(g.nodes.find((m) => m.id === on.from) || {})) : null);
      }));
    placeMenu(x, y);
  }
  function nodeMenu(x, y, n) {
    closeMenu();
    const g = G();
    const act = (label, fn, danger) => h('button', { class: 'ctxitem' + (danger ? ' danger' : ''), onclick: () => { closeMenu(); fn(); } }, h('span', {}, label));
    const list = [];
    list.push(act('Duplicate', () => { const c = JSON.parse(JSON.stringify(n)); c.id = newId(g); c.name = freshName(g, n.type); c.x += 30; c.y += 30; g.nodes.push(c); save(true); api.select(c.id); render(); }));
    list.push(act('Disconnect inputs', () => { g.links = g.links.filter((l) => l.to !== n.id || l.param); save(true); render(); }));
    if (g.links.some((l) => l.to === n.id && l.param)) list.push(act('Stop numbers changing its settings', () => { g.links = g.links.filter((l) => !(l.to === n.id && l.param)); save(true); render(); api.select(n.id); }));
    list.push(act('Copy', () => { if (!E.multi.has(n.id)) setSel([n.id]); copySel(); }));
    if (n.type !== 'out' || outCount() > 1) list.push(h('div', { class: 'ctxsep' }), act(E.multi.size > 1 && E.multi.has(n.id) ? `Delete ${E.multi.size} boxes` : 'Delete', () => { if (!E.multi.has(n.id)) setSel([n.id]); removeSelected(); }, true));
    E.menu = h('div', { class: 'ctx' }, h('div', { class: 'ctxhead', style: `--c:${FAMC[OPS[n.type].fam]}` }, h('span', { class: 'ctxname' }, nodeName(n)), h('span', { class: 'tag' }, OPS[n.type].kind)), ...list);
    placeMenu(x, y);
  }
  function outCount() { return G().nodes.filter((n) => n.type === 'out').length; }
  function removeNode(id, batch) {
    const g = G(), n = g.nodes.find((x) => x.id === id);
    if (!n || (n.type === 'out' && outCount() < 2)) return;
    // join what fed it to what it fed, so deleting a filter keeps the chain going
    const op = OPS[n.type];
    const inL = g.links.find((l) => l.to === id && !l.param && (l.port | 0) === 0), outs = g.links.filter((l) => l.from === id && !l.param);
    g.links = g.links.filter((l) => l.to !== id && l.from !== id);
    if (inL && op.ins[0] === op.out) for (const o of outs) g.links.push({ from: inL.from, to: o.to, port: o.port });
    g.nodes = g.nodes.filter((x) => x.id !== id);
    if (api.selected() === id) api.select(null);
    if (!batch) { save(true); render(); }
  }
  function fit() {
    const g = G(); if (!g.nodes.length) return;
    const xs = g.nodes.map((n) => n.x), ys = g.nodes.map((n) => n.y);
    const x0 = Math.min(...xs) - 40, y0 = Math.min(...ys) - 50, x1 = Math.max(...xs) + NW + 40, y1 = Math.max(...g.nodes.map((n) => n.y + HEAD + bodyH(opOf(n)))) + 40;
    const r = area.getBoundingClientRect();
    E.zoom = Math.max(0.3, Math.min(1.4, Math.min(r.width / (x1 - x0), r.height / (y1 - y0))));
    E.pan = [(r.width - (x1 - x0) * E.zoom) / 2 - x0 * E.zoom, (r.height - (y1 - y0) * E.zoom) / 2 - y0 * E.zoom];
    applyView();
  }

  // ---- selecting several boxes
  function markSel() { const one = api.selected(); for (const [id, b] of E.boxes) b.box.classList.toggle('on', E.multi.has(id) || id === one); }
  function setSel(ids, focus) { E.multi = new Set(ids); api.select(focus !== undefined ? focus : ids.length === 1 ? ids[0] : null); markSel(); }
  function removeSelected() {
    let keepOut = outCount() - 1;   // at least one Out stays
    const ids = [...E.multi].filter((id) => { const n = G().nodes.find((x) => x.id === id); if (n && n.type === 'out') { if (keepOut <= 0) return false; keepOut--; } return !!n; });
    if (!ids.length && api.selected()) ids.push(api.selected());
    for (const id of ids) removeNode(id, true);
    E.multi.clear(); save(true); render();
  }
  // copy and paste, inside this network or into another visual's
  function copySel() {
    const g = G(), ids = new Set([...E.multi, api.selected()].filter(Boolean));
    const nodes = g.nodes.filter((n) => ids.has(n.id));
    if (!nodes.length) return;
    const clip = JSON.stringify({ nodes, links: g.links.filter((l) => ids.has(l.from) && ids.has(l.to)) });
    try { localStorage.setItem('cubeNodesClip', clip); } catch (e) { /* too big */ }
    E.clip = clip;
  }
  function paste(at) {
    let clip = E.clip; try { clip = localStorage.getItem('cubeNodesClip') || clip; } catch (e) { /* use ours */ }
    if (!clip) return;
    const c = JSON.parse(clip), g = G(), map = new Map();
    const x0 = Math.min(...c.nodes.map((n) => n.x)), y0 = Math.min(...c.nodes.map((n) => n.y));
    const w = at || toWorld(E.mouse[0], E.mouse[1]);
    for (const n of c.nodes) { if (!OPS[n.type]) continue; const m = { ...JSON.parse(JSON.stringify(n)), id: newId(g), name: freshName(g, n.type), x: Math.round(w[0] + n.x - x0), y: Math.round(w[1] + n.y - y0) }; map.set(n.id, m.id); g.nodes.push(m); }
    for (const l of c.links) if (map.has(l.from) && map.has(l.to)) g.links.push({ ...l, from: map.get(l.from), to: map.get(l.to) });
    save(true); E.multi = new Set(map.values()); api.select(null); render();
  }
  function exportFile() {
    const g = G();
    const blob = new Blob([JSON.stringify({ cubeEngine: 'node network', version: 1, graph: g }, null, 1)], { type: 'application/json' });
    const a = h('a', { href: URL.createObjectURL(blob), download: (api.name() || 'visual').replace(/[^\w\- ]+/g, '') + '.cubenodes' });
    document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }
  async function importFile(f) {
    let data; try { data = JSON.parse(await f.text()); } catch (e) { data = null; }
    const g = data && (data.graph || data);
    if (!g || !Array.isArray(g.nodes) || !Array.isArray(g.links) || !g.nodes.some((n) => OPS[n.type])) { if (api.ask) api.ask('That file is not a saved node network.'); return; }
    if (api.ask && !(await api.ask('Replace this network with the one in the file? Save to file first if you want to keep this one.', 'Replace'))) return;
    const cur = G();
    cur.nodes = g.nodes.filter((n) => OPS[n.type]); cur.links = g.links; cur.next = g.next || cur.nodes.length + 1;
    if (!cur.nodes.some((n) => n.type === 'out')) cur.nodes.push({ id: 'out', type: 'out', x: 600, y: 80, params: {} });
    E.multi.clear(); api.select(null); save(true); render(); fit();
  }

  // ---- pointer
  area.addEventListener('pointerdown', (e) => {
    closeMenu(); area.focus();
    if (e.button === 2) return;
    const port = e.target.closest('.ne-port'), box = e.target.closest('.ne-node');
    const g = G();
    if (port && box) {
      const n = g.nodes.find((x) => x.id === box.dataset.id);
      if (port.classList.contains('out')) E.drag = { mode: 'wire', from: n, a: portPos(n, 'out') };
      else {   // pick up the wire already in this input and move it
        const k = +port.dataset.k, l = g.links.find((x) => x.to === n.id && !x.param && (x.port | 0) === k);
        if (l) { g.links = g.links.filter((x) => x !== l); const from = g.nodes.find((x) => x.id === l.from); E.drag = { mode: 'wire', from, a: portPos(from, 'out'), moved: true }; save(false); drawLinks(); }
      }
      if (E.drag && E.drag.mode === 'wire') area.dataset.wire = OPS[E.drag.from.type].out;
    } else if (box) {
      const n = g.nodes.find((x) => x.id === box.dataset.id);
      if (e.shiftKey || e.ctrlKey || e.metaKey) { const m = new Set(E.multi); if (api.selected()) m.add(api.selected()); if (m.has(n.id)) m.delete(n.id); else m.add(n.id); setSel([...m], n.id); return; }
      if (!E.multi.has(n.id)) setSel([n.id]); else { api.select(n.id); markSel(); }
      const w = toWorld(e.clientX, e.clientY);
      const group = g.nodes.filter((m) => E.multi.has(m.id)).map((m) => ({ m, off: [w[0] - m.x, w[1] - m.y] }));
      E.drag = { mode: 'move', n, group };
    } else if (e.button === 1 || E.space || e.altKey) { e.preventDefault(); E.drag = { mode: 'pan', x: e.clientX, y: e.clientY, pan: E.pan.slice() }; }
    else E.drag = { mode: 'box', x: e.clientX, y: e.clientY, add: e.shiftKey || e.ctrlKey || e.metaKey };
    if (E.drag) area.setPointerCapture(e.pointerId);
  });
  area.addEventListener('pointermove', (e) => {
    E.mouse = [e.clientX, e.clientY];
    const d = E.drag; if (!d) return;
    if (d.mode === 'pan') { E.pan = [d.pan[0] + e.clientX - d.x, d.pan[1] + e.clientY - d.y]; applyView(); }
    else if (d.mode === 'move') {
      const w = toWorld(e.clientX, e.clientY);
      for (const { m, off } of d.group) { m.x = Math.round(w[0] - off[0]); m.y = Math.round(w[1] - off[1]); const b = E.boxes.get(m.id); if (b) { b.box.style.left = m.x + 'px'; b.box.style.top = m.y + 'px'; } }
      d.moved = true; drawLinks();
    } else if (d.mode === 'box') {
      const r = area.getBoundingClientRect(), x0 = Math.min(d.x, e.clientX), y0 = Math.min(d.y, e.clientY);
      d.moved = d.moved || Math.abs(e.clientX - d.x) + Math.abs(e.clientY - d.y) > 4;
      Object.assign(marquee.style, { left: x0 - r.left + 'px', top: y0 - r.top + 'px', width: Math.abs(e.clientX - d.x) + 'px', height: Math.abs(e.clientY - d.y) + 'px' });
      marquee.hidden = !d.moved;
    }
    else if (d.mode === 'wire') { d.moved = true; drawLinks([d.a, toWorld(e.clientX, e.clientY)]); }
  });
  area.addEventListener('pointerup', (e) => {
    const d = E.drag; E.drag = null; if (!d) return;
    delete area.dataset.wire;
    if (d.mode === 'move' && d.moved) save(true);
    if (d.mode === 'box') {
      marquee.hidden = true;
      if (!d.moved) { if (!d.add) setSel([]); return; }
      const a = toWorld(Math.min(d.x, e.clientX), Math.min(d.y, e.clientY)), b = toWorld(Math.max(d.x, e.clientX), Math.max(d.y, e.clientY));
      const hit = G().nodes.filter((n) => OPS[n.type] && n.x < b[0] && n.x + NW > a[0] && n.y < b[1] && n.y + HEAD + bodyH(opOf(n)) > a[1]).map((n) => n.id);
      const ids = d.add ? [...new Set([...E.multi, ...hit])] : hit;
      setSel(ids);
      return;
    }
    if (d.mode === 'wire') {
      const el = document.elementFromPoint(e.clientX, e.clientY), port = el && el.closest('.ne-port.in'), box = el && el.closest('.ne-node');
      const g = G(), kind = OPS[d.from.type].out;
      const target = box && g.nodes.find((x) => x.id === box.dataset.id);
      if (port && target && target.id !== d.from.id) {
        const k = +port.dataset.k;
        if (insOf(target)[k] === kind) {
          g.links = g.links.filter((l) => !(l.to === target.id && !l.param && (l.port | 0) === k));
          g.links.push({ from: d.from.id, to: target.id, port: k });
          save(true);
        }
        drawLinks();
      } else if (target && target.id !== d.from.id && kind === 'CHOP' && !insOf(target).includes('CHOP')) { drawLinks(); openDrive(e.clientX, e.clientY, d.from, target); }
      else if (target && target.id !== d.from.id) {   // dropped on an operator: use its first free input of the right kind
        const ks = insOf(target).map((t, k) => (t === kind ? k : -1)).filter((k) => k >= 0);
        const k = ks.find((j) => !g.links.some((l) => l.to === target.id && !l.param && (l.port | 0) === j)) ?? ks[0];
        if (k !== undefined) { g.links = g.links.filter((l) => !(l.to === target.id && !l.param && (l.port | 0) === k)); g.links.push({ from: d.from.id, to: target.id, port: k }); save(true); }
        else if (kind === 'CHOP') openDrive(e.clientX, e.clientY, d.from, target);
        drawLinks();
      } else if (d.moved && !box) { drawLinks(); openAdd(e.clientX, e.clientY, d.from); }
      else drawLinks();
    }
  });
  area.addEventListener('wheel', (e) => {
    e.preventDefault();
    const r = area.getBoundingClientRect(), mx = e.clientX - r.left, my = e.clientY - r.top;
    const z = Math.max(0.25, Math.min(2.5, E.zoom * (e.deltaY < 0 ? 1.1 : 1 / 1.1)));
    E.pan = [mx - (mx - E.pan[0]) * z / E.zoom, my - (my - E.pan[1]) * z / E.zoom]; E.zoom = z; applyView();
  }, { passive: false });
  area.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    const box = e.target.closest('.ne-node');
    if (box) nodeMenu(e.clientX, e.clientY, G().nodes.find((x) => x.id === box.dataset.id));
    else openAdd(e.clientX, e.clientY, null);
  });
  area.addEventListener('dblclick', (e) => { if (!e.target.closest('.ne-node')) openAdd(e.clientX, e.clientY, null); });
  area.addEventListener('keydown', (e) => {
    if ((e.key === 'Delete' || e.key === 'Backspace') && (api.selected() || E.multi.size)) { e.preventDefault(); removeSelected(); }
    if (e.key === ' ') { E.space = true; area.classList.add('panning'); e.preventDefault(); }
    const mod = e.ctrlKey || e.metaKey, k = e.key.toLowerCase();
    if (mod && k === 'a') { e.preventDefault(); setSel(G().nodes.map((n) => n.id)); }
    if (mod && k === 'c') { e.preventDefault(); copySel(); }
    if (mod && k === 'v') { e.preventDefault(); paste(); }
    if (mod && k === 'd') { e.preventDefault(); copySel(); const n = G().nodes.find((x) => E.multi.has(x.id) || x.id === api.selected()); if (n) paste([n.x + 30, n.y + 30]); }
    if (e.key === 'Tab') {
      e.preventDefault();
      const r = area.getBoundingClientRect(), inside = E.mouse[0] > r.left && E.mouse[0] < r.right && E.mouse[1] > r.top && E.mouse[1] < r.bottom;
      const at = inside ? E.mouse : [r.left + r.width / 2, r.top + r.height / 2];
      openAdd(at[0], at[1], null, toWorld(at[0], at[1]));
    }
  });
  area.addEventListener('keyup', (e) => { if (e.key === ' ') { E.space = false; area.classList.remove('panning'); } });
  const outside = (e) => { if (E.menu && !E.menu.contains(e.target)) closeMenu(); };
  addEventListener('pointerdown', outside, true);

  // ---- live pictures and numbers
  let busy = false;
  const timer = setInterval(async () => {
    if (busy || !host.isConnected || host.offsetParent === null) return;
    busy = true;
    try {
      const big = true;
      const vw = Math.min(1024, Math.round(view.offsetWidth * Math.min(2, devicePixelRatio || 1)) & ~1);
      // thumbnails at the size they are shown, for the boxes that are on screen
      const dpr = Math.min(2, devicePixelRatio || 1), tw = Math.max(96, Math.min(384, Math.round(NW * E.zoom * dpr / 32) * 32)), th = tw / 2;
      const ar = area.getBoundingClientRect(), seen = [];
      for (const [id, b] of E.boxes) { const r = b.box.getBoundingClientRect(); if (r.right > ar.left && r.left < ar.right && r.bottom > ar.top && r.top < ar.bottom) seen.push(id); }
      const res = await api.thumbs(big ? vw : 0, big ? vw / 2 : 0, seen, tw, th);
      { const g = G(), outs = g.nodes.filter((n) => n.type === 'out'); viewNote.hidden = outs.some((o) => g.links.some((l) => l.to === o.id && !l.param)); }
      if (res && res.big) {
        const t = res.big; if (viewCv.width !== t.w) { viewCv.width = t.w; viewCv.height = t.h; }
        const ctx = viewCv.getContext('2d'), img = ctx.createImageData(t.w, t.h);
        for (let y = 0; y < t.h; y++) img.data.set(t.data.subarray((t.h - 1 - y) * t.w * 4, (t.h - y) * t.w * 4), y * t.w * 4);
        ctx.putImageData(img, 0, 0);
      }
      if (res) for (const [id, b] of E.boxes) {
        const err = res.errors && res.errors[id];
        b.box.classList.toggle('err', !!err); b.box.title = err || '';
        const ch = res.chops && res.chops[id];
        if (ch) { if (b.cv.width !== tw) { b.cv.width = tw; b.cv.height = Math.round(tw * b.cv.clientHeight / Math.max(1, b.cv.clientWidth)); } drawChop(b.cv, ch); continue; }
        const t = res.thumbs[id];
        if (!t) continue;
        if (b.cv.width !== t.w || b.cv.height !== t.h) { b.cv.width = t.w; b.cv.height = t.h; }
        const ctx = b.cv.getContext('2d'), img = ctx.createImageData(t.w, t.h);
        for (let y = 0; y < t.h; y++) img.data.set(t.data.subarray((t.h - 1 - y) * t.w * 4, (t.h - y) * t.w * 4), y * t.w * 4);   // the picture comes upside down
        ctx.putImageData(img, 0, 0);
      }
    } catch (err) { /* the preview is not ready */ }
    busy = false;
  }, 200);

  applyView(); render();
  setTimeout(fit, 30);
  return { render, fit, destroy: () => { clearInterval(timer); removeEventListener('pointerdown', outside, true); closeMenu(); host.innerHTML = ''; } };
}
