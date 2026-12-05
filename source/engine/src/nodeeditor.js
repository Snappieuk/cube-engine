// The node editor for visual layers, a small TouchDesigner. Operators sit in a network, wired output (right)
// to input (left). Each family has its own colour: TOPs (pictures), CHOPs (numbers), SOPs (3D shapes), MATs and COMPs.
// Dragging a CHOP's output onto another operator drives one of its settings, like exporting in TouchDesigner.
// Drag empty space to pan, scroll to zoom, Tab or right-click for the operator menu.
import { dom } from './dom.js';
import { OPS, OP_CATS, FAMS, PORT, nodeName, freshName, defaultsOf, insOf } from './ops.js';
import { EXAMPLES } from './examples.js';

const NW = 176, TH = 88, HEAD = 30;   // box width, picture height and title height, in editor units
const FAMC = Object.fromEntries(FAMS.map(([family, , colour]) => [family, colour]));
const bodyH = (op) => Math.max(TH, op.ins.length * 18 + 8);
const portY = (op, k) => { const count = op.ins.length, bh = bodyH(op); return HEAD + (count === 1 ? bh / 2 : bh * (k + 0.5) / count); };
const fits = (from, op) => op.ins.findIndex((input) => input === OPS[from.type].out);
const opOf = (node) => (OPS[node.type] ? { ...OPS[node.type], ins: insOf(node) } : OPS.out);   // the box as it is now, with its current inputs


// host: the element to fill. api: { graph(), save(graph, final), select(id), selected(), thumbs() -> Promise<{thumbs, chops, errors}>, name() }
export function createNodeEditor(host, api) {
  // what the functions below share
  const shared = { host, api };
  shared.onSplitPointerdown = (...args) => onSplitPointerdown(shared, ...args);
  shared.render = (...args) => render(shared, ...args);
  shared.fit = (...args) => fit(shared, ...args);
  shared.onAreaPointerdown = (...args) => onAreaPointerdown(shared, ...args);
  shared.onAreaPointermove = (...args) => onAreaPointermove(shared, ...args);
  shared.onAreaPointerup = (...args) => onAreaPointerup(shared, ...args);
  shared.onAreaWheel = (...args) => onAreaWheel(shared, ...args);
  shared.onAreaContextmenu = (...args) => onAreaContextmenu(shared, ...args);
  shared.onAreaKeydown = (...args) => onAreaKeydown(shared, ...args);
  shared.outside = (...args) => outside(shared, ...args);
  shared.onTimer = (...args) => onTimer(shared, ...args);
  shared.editor = { pan: [40, 40], zoom: 1, drag: null, menu: null, boxes: new Map(), mouse: [200, 200], multi: new Set(), space: false };
  buildNodeEditorPage(shared);

  shared.defaults = defaultsOf;

  listenToNodeEditor(shared);

  // ---- live pictures and numbers
  shared.busy = false;
  const timer = setInterval(shared.onTimer, 200);

  applyView(shared); render(shared);
  setTimeout(shared.fit, 30);
  return { render: shared.render, fit: shared.fit, destroy: () => { clearInterval(timer); removeEventListener('pointerdown', shared.outside, true); closeMenu(shared); shared.host.innerHTML = ''; } };
}

// The node editor's page: the toolbar, the working area, the preview and the help panel.
function buildNodeEditorPage(shared) {
  shared.host.innerHTML = '';
  shared.area = dom('div', { class: 'ne-area', tabindex: 0 });
  shared.world = dom('div', { class: 'ne-world' });
  shared.svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); shared.svg.setAttribute('class', 'ne-links');
  shared.world.append(shared.svg);
  shared.area.append(shared.world);
  shared.title = dom('span', { class: 'ne-title' });
  const bar = dom('div', { class: 'ne-bar' }, shared.title, dom('span', { class: 'sp' }),
    shared.api.toLibrary ? dom('button', { onclick: () => shared.api.toLibrary({ engine3: 'node network', version: 1, name: shared.api.name() || 'Visual', graph: currentGraph(shared) }, shared.viewCv), title: 'Keep this network in the library, in Visuals, so it can be added again like any other content' }, 'Save to library') : null,
    dom('button', { onclick: (event) => { const bounds = event.target.getBoundingClientRect(); openFileMenu(shared, bounds.left, bounds.bottom + 4); }, title: 'Save this network as a file, or open one' }, 'File'),
    dom('button', { onclick: (event) => { const bounds = event.target.getBoundingClientRect(); openExamples(shared, bounds.left, bounds.bottom + 4); }, title: 'The visuals from Sample content, to add here and pull apart' }, 'Samples'),
    dom('button', { onclick: (event) => { const bounds = event.target.getBoundingClientRect(); const a = shared.area.getBoundingClientRect(); openAdd(shared, bounds.left, bounds.bottom + 4, null, toWorld(shared, a.left + a.width / 2, a.top + a.height / 2)); } }, '+ Add a box'),
    dom('button', { onclick: () => fit(shared), title: 'Show every operator' }, 'Fit'));
  const tip = dom('div', { class: 'ne-tip' }, 'Right-click or Tab adds a box. Drag across empty space to select several. Hold Space or the middle button and drag to move around. Scroll to zoom.');
  shared.marquee = dom('div', { class: 'ne-marquee', hidden: true });
  shared.picker = dom('input', { type: 'file', accept: '.json,.e3nodes,.cubenodes', hidden: true });
  shared.picker.addEventListener('change', () => { const file = shared.picker.files[0]; shared.picker.value = ''; if (file) importFile(shared, file); });
  // a panel on the right, beside the network: what the canvas shows, and how the editor works
  const help = dom('div', { class: 'ne-help' },
    dom('div', { class: 'ne-shead' }, dom('span', {}, 'How it works'), dom('button', { class: 'mini', onclick: () => { help.hidden = true; try { localStorage.setItem('e3.nodesHelp', '1'); } catch (error) { /* fine */ } } }, 'Hide')),
    dom('ol', {},
      dom('li', {}, 'Each box makes something or changes it. Purple boxes are pictures, green are numbers, blue are 3D shapes.'),
      dom('li', {}, 'Drag from the dot on the right of a box to the dot on the left of another to connect them. Things flow from left to right.'),
      dom('li', {}, 'Whatever is connected to Out is what shows on the canvas.'),
      dom('li', {}, 'To make something move, connect a green box such as Wave to another box and pick the setting it should change.'),
      dom('li', {}, 'Right-click or press Tab on empty space to add a box. Click a box to change its settings on the right.')),
    dom('p', {}, 'Samples adds finished networks you can pull apart.'));
  try { help.hidden = localStorage.getItem('e3.nodesHelp') === '1'; } catch (error) { /* show it */ }
  bar.insertBefore(dom('button', { onclick: () => { help.hidden = !help.hidden; try { localStorage.setItem('e3.nodesHelp', help.hidden ? '1' : ''); } catch (error) { /* fine */ } }, title: 'Show or hide how the node editor works' }, 'Help'), bar.children[2]);
  shared.area.append(shared.marquee, tip);
  shared.viewCv = dom('canvas', { width: 480, height: 240 });
  shared.viewNote = dom('div', { class: 'ne-vnote', hidden: true }, 'Nothing is connected to Out yet');
  shared.view = dom('div', { class: 'ne-view' }, dom('div', { class: 'ne-shead' }, dom('span', {}, 'On the canvas')), dom('div', { class: 'ne-vpic' }, shared.viewCv, shared.viewNote));
  shared.side = dom('div', { class: 'ne-side' }, shared.view, help);
  shared.split = dom('div', { class: 'ne-split', title: 'Drag to make the picture bigger or smaller' });
  try { setSideW(shared, +localStorage.getItem('e3.nodesSideW') || 360); } catch (error) { setSideW(shared, 360); }
  shared.split.addEventListener('pointerdown', shared.onSplitPointerdown);
  shared.host.append(bar, dom('div', { class: 'ne-main' }, shared.area, shared.split, shared.side), shared.picker);
}

// Mouse, wheel and keys on the node editor.
function listenToNodeEditor(shared) {
  shared.area.addEventListener('pointerdown', shared.onAreaPointerdown);
  shared.area.addEventListener('pointermove', shared.onAreaPointermove);
  shared.area.addEventListener('pointerup', shared.onAreaPointerup);
  shared.area.addEventListener('wheel', shared.onAreaWheel, { passive: false });
  shared.area.addEventListener('contextmenu', shared.onAreaContextmenu);
  shared.area.addEventListener('dblclick', (event) => { if (!event.target.closest('.ne-node')) openAdd(shared, event.clientX, event.clientY, null); });
  shared.area.addEventListener('keydown', shared.onAreaKeydown);
  shared.area.addEventListener('keyup', (event) => { if (event.key === ' ') { shared.editor.space = false; shared.area.classList.remove('panning'); } });
  addEventListener('pointerdown', shared.outside, true);
}

function setSideW(shared, width) { const max = shared.host.clientWidth > 500 ? shared.host.clientWidth - 300 : 1200; shared.side.style.width = Math.round(Math.max(200, Math.min(max, width))) + 'px'; }

function onSplitPointerdown(shared, event) {
  event.preventDefault(); shared.split.setPointerCapture(event.pointerId);
  const x0 = event.clientX, w0 = shared.side.offsetWidth;
  const mv = (ev) => setSideW(shared, w0 + x0 - ev.clientX);
  const up = () => { shared.split.removeEventListener('pointermove', mv); shared.split.removeEventListener('pointerup', up); try { localStorage.setItem('e3.nodesSideW', shared.side.offsetWidth); } catch (err) { /* fine */ } };
  shared.split.addEventListener('pointermove', mv); shared.split.addEventListener('pointerup', up);
}

function currentGraph(shared) { return shared.api.graph() || { nodes: [], links: [], next: 1 }; }

function save(shared, final) { return shared.api.save(currentGraph(shared), final); }

function toWorld(shared, x, y) { const bounds = shared.area.getBoundingClientRect(); return [(x - bounds.left - shared.editor.pan[0]) / shared.editor.zoom, (y - bounds.top - shared.editor.pan[1]) / shared.editor.zoom]; }

function applyView(shared) { shared.world.style.transform = `translate(${shared.editor.pan[0]}px, ${shared.editor.pan[1]}px) scale(${shared.editor.zoom})`; }

function newId(shared, graph) { const id = 'n' + (graph.next || graph.nodes.length + 1); graph.next = (graph.next || graph.nodes.length + 1) + 1; return graph.nodes.some((node) => node.id === id) ? newId(shared, graph) : id; }

function portPos(shared, node, kind, k) {   // a port's centre, in editor units
  const op = opOf(node);
  if (kind === 'out') return [node.x + NW, node.y + HEAD + bodyH(op) / 2];
  if (kind === 'top') return [node.x + NW / 2, node.y];
  return [node.x, node.y + portY(op, k)];
}

function curve(shared, a, b) { const dx = Math.max(40, Math.abs(b[0] - a[0]) * 0.5); return `M${a[0]},${a[1]} C${a[0] + dx},${a[1]} ${b[0] - dx},${b[1]} ${b[0]},${b[1]}`; }

function curveTop(shared, a, b) { const dx = Math.max(40, Math.abs(b[0] - a[0]) * 0.4), dy = Math.max(40, Math.abs(b[1] - a[1]) * 0.5); return `M${a[0]},${a[1]} C${a[0] + dx},${a[1]} ${b[0]},${b[1] - dy} ${b[0]},${b[1]}`; }

function render(shared) {
  const graph = currentGraph(shared);
  shared.title.textContent = (shared.api.name() || 'Visual') + ' · node editor';
  // keep each box's picture canvas, so redrawing the network doesn't blank the pictures
  const keepCv = new Map([...shared.editor.boxes].map(([id, b]) => [id, b.cv]));
  for (const el of [...shared.world.querySelectorAll('.ne-node')]) el.remove();
  shared.editor.boxes.clear();
  const selectedId = shared.api.selected();
  for (const node of graph.nodes) {
    if (!OPS[node.type]) continue;
    const op = opOf(node), bh = bodyH(op);
    const cv = keepCv.get(node.id) || dom('canvas', { width: 128, height: Math.round(128 * bh / NW), class: 'ne-pic' });
    const ins = op.ins.map((input, k) => dom('span', { class: 'ne-port in', 'data-k': k, 'data-t': input, style: `top:${portY(op, k) - 7}px;--pc:${PORT[input][1]}`, title: (inputLabel(op, k)) + PORT[input][0] }));
    const outp = op.out ? dom('span', { class: 'ne-port out', style: `top:${HEAD + bh / 2 - 7}px;--pc:${PORT[op.out][1]}`, title: 'Output: ' + PORT[op.out][0] + '. Drag from here to connect.' }) : null;
    const box = dom('div', { class: `ne-node fam-${op.fam}` + (node.id === selectedId || shared.editor.multi.has(node.id) ? ' on' : ''), style: `left:${node.x}px;top:${node.y}px;width:${NW}px;--fc:${FAMC[op.fam]}`, 'data-id': node.id },
      dom('div', { class: 'ne-head' }, dom('span', { class: 'ne-name' }, nodeName(node)), dom('span', { class: 'ne-tag' }, kindLabel(node, op))),
      dom('div', { class: 'ne-body', style: `height:${bh}px` }, cv), ...ins, outp);
    shared.world.append(box);
    shared.editor.boxes.set(node.id, { box, cv, n: node, op });
    if (op.out === 'CAM' || op.out === 'LIGHT') drawIcon(shared, cv, op.out);
  }
  drawLinks(shared);
}

function drawLinks(shared, temp) {
  const graph = currentGraph(shared), byId = new Map(graph.nodes.map((node) => [node.id, node]));
  let html = '';
  for (const link of graph.links) {
    const a = byId.get(link.from), b = byId.get(link.to); if (!a || !b || !OPS[a.type] || !OPS[b.type]) continue;
    const col = PORT[OPS[a.type].out || 'TOP'][1];
    if (link.param) {
      const pos = portPos(shared, b, 'top'), lab = (OPS[b.type].params.find((x) => x.k === link.param) || {}).label || link.param;
      html += `<path class="drive" style="stroke:${col}" d="${curveTop(shared, portPos(shared, a, 'out'), pos)}"/><text x="${pos[0] + 6}" y="${pos[1] - 6}" fill="${col}">${lab.replace(/</g, '&lt;')}</text>`;
    } else html += `<path style="stroke:${col}" d="${curve(shared, portPos(shared, a, 'out'), portPos(shared, b, 'in', link.port | 0))}"/>`;
  }
  if (temp) html += `<path class="temp" d="${curve(shared, temp[0], temp[1])}"/>`;
  shared.svg.innerHTML = html;
}

function drawIcon(shared, cv, kind) {
  const context = cv.getContext('2d'), width = cv.width, height = cv.height;
  context.fillStyle = '#101010'; context.fillRect(0, 0, width, height);
  context.strokeStyle = '#9a9a9a'; context.lineWidth = 2;
  if (kind === 'CAM') { context.strokeRect(width / 2 - 22, height / 2 - 12, 30, 24); context.beginPath(); context.moveTo(width / 2 + 8, height / 2); context.lineTo(width / 2 + 24, height / 2 - 11); context.lineTo(width / 2 + 24, height / 2 + 11); context.closePath(); context.stroke(); }
  else { context.beginPath(); context.arc(width / 2, height / 2, 9, 0, 7); context.stroke(); for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; context.beginPath(); context.moveTo(width / 2 + Math.cos(a) * 15, height / 2 + Math.sin(a) * 15); context.lineTo(width / 2 + Math.cos(a) * 22, height / 2 + Math.sin(a) * 22); context.stroke(); } }
}

function drawChop(shared, cv, ch) {
  const context = cv.getContext('2d'), width = cv.width, height = cv.height, hs = ch.hist.length ? ch.hist : [ch.v];
  context.fillStyle = '#080a09'; context.fillRect(0, 0, width, height);
  let lo = Math.min(...hs), hi = Math.max(...hs); if (hi - lo < 1e-6) { lo -= 1; hi += 1; }
  const pad = (hi - lo) * 0.15; lo -= pad; hi += pad;
  const y = (v) => height - (v - lo) / (hi - lo) * height;
  if (lo < 0 && hi > 0) { context.strokeStyle = '#25332a'; context.lineWidth = 1; context.beginPath(); context.moveTo(0, y(0)); context.lineTo(width, y(0)); context.stroke(); }
  const k = width / 128;
  context.strokeStyle = '#5aa872'; context.lineWidth = 1.5 * k; context.beginPath();
  hs.forEach((v, i) => { const x = width - (hs.length - 1 - i) * (width / 119); if (i) context.lineTo(x, y(v)); else context.moveTo(x, y(v)); });
  context.stroke();
  context.fillStyle = '#c4d6c9'; context.font = `600 ${Math.round(13 * k)}px Consolas, monospace`; context.textAlign = 'right';
  context.fillText(ch.v.toFixed(Math.abs(ch.v) >= 100 ? 1 : 3), width - 5 * k, 15 * k);
}

// ---- adding operators
function addNode(shared, type, x, y, from) {
  const graph = currentGraph(shared), op = OPS[type];
  const node = { id: newId(shared, graph), type, name: freshName(graph, type), x: Math.round(x), y: Math.round(y), params: shared.defaults(type) };
  graph.nodes.push(node);
  const k = from ? fits(from, op) : -1;
  if (from && k >= 0) {
    graph.links.push({ from: from.id, to: node.id, port: k });
    // put it between the operator and the one wire it fed, when the new one passes the same kind on
    const fed = graph.links.filter((link) => link.from === from.id && link.to !== node.id && !link.param);
    if (fed.length === 1 && op.out === OPS[from.type].out) fed[0].from = node.id;
    // push what comes after the new one to its right so wires run forwards
    const down = new Set(), todo = [node.id];
    while (todo.length) { const id = todo.pop(); for (const link of graph.links) if (link.from === id && !down.has(link.to)) { down.add(link.to); todo.push(link.to); } }
    const minX = Math.min(...graph.nodes.filter((message) => down.has(message.id)).map((messy) => messy.x));
    const need = node.x + NW + 70 - minX;
    if (down.size && need > 0) for (const message of graph.nodes) if (down.has(message.id)) message.x += need;
  }
  save(shared, true); shared.api.select(node.id); render(shared);
}

function closeMenu(shared) { if (shared.editor.menu) { shared.editor.menu.remove(); shared.editor.menu = null; } }

function placeMenu(shared, x, y) {
  document.body.append(shared.editor.menu);
  const bounds = shared.editor.menu.getBoundingClientRect();
  shared.editor.menu.style.left = Math.max(4, Math.min(x, innerWidth - bounds.width - 4)) + 'px';
  shared.editor.menu.style.top = Math.max(4, Math.min(y, innerHeight - bounds.height - 4)) + 'px';
}

// the operator menu, with a tab for each family and a search box
function openAdd(shared, x, y, from, at) {
  closeMenu(shared);
  const pos = at || toWorld(shared, x, y);
  const ok = (type, op) => !from || fits(from, op) >= 0;
  const fams = FAMS.filter(([family]) => Object.entries(OPS).some(([type, op]) => op.fam === family && ok(type, op)));
  if (!fams.length) return;
  let fam = from && fams.some(([family]) => family === OPS[from.type].fam) ? OPS[from.type].fam : fams[0][0];
  const search = dom('input', { type: 'text', class: 'ne-search', placeholder: 'Search' });
  const tabs = dom('div', { class: 'ne-ftabs' });
  const list = dom('div', { class: 'ne-mlist' });
  const fill = () => {
    const query = search.value.trim().toLowerCase();
    tabs.replaceChildren(...fams.map(([family, label, colour]) => dom('button', { class: family === fam && !query ? 'on' : '', style: `--fc:${colour}`, title: 'TouchDesigner calls these ' + family + 's', onclick: () => { fam = family; search.value = ''; fill(); search.focus(); } }, label)));
    list.replaceChildren();
    for (const [family] of (query ? fams : [[fam]])) for (const [cat, label] of OP_CATS) {
      const ops = Object.entries(OPS).filter(([type, op]) => op.fam === family && op.cat === cat && ok(type, op) && (!query || (op.name + ' ' + (op.desc || '') + ' ' + type).toLowerCase().includes(query)));
      if (!ops.length) continue;
      if (!query) list.append(dom('div', { class: 'ne-mcat' }, label));
      list.append(dom('div', { class: 'ne-mgrid' }, ops.map(([type, op]) => dom('button', { style: `--fc:${FAMC[op.fam]}`, onclick: () => { closeMenu(shared); addNode(shared, type, pos[0], pos[1] - 40, from); } }, dom('i'), dom('span', {}, dom('b', {}, op.name), dom('small', {}, op.desc || ''))))));
    }
    if (!list.children.length) list.append(dom('div', { class: 'ne-mcat' }, 'Nothing matches'));
  };
  search.addEventListener('input', fill);
  search.addEventListener('keydown', (event) => {
    event.stopPropagation();
    if (event.key === 'Escape') closeMenu(shared);
    if (event.key === 'Enter') { const b = list.querySelector('button'); if (b) b.click(); }
  });
  shared.editor.menu = dom('div', { class: 'ctx ne-menu' }, dom('div', { class: 'ctxhead' }, dom('span', { class: 'ctxname' }, from ? 'Add after ' + nodeName(from) : 'Add a box')), tabs, search, list);
  fill();
  placeMenu(shared, x, y);
  search.focus();
}

function openFileMenu(shared, x, y) {
  closeMenu(shared);
  shared.editor.menu = dom('div', { class: 'ctx' },
    dom('button', { class: 'ctxitem', onclick: () => { closeMenu(shared); exportFile(shared); } }, 'Save to file'),
    dom('button', { class: 'ctxitem', onclick: () => { closeMenu(shared); shared.picker.click(); } }, 'Open file'));
  placeMenu(shared, x, y);
}

function openExamples(shared, x, y) {
  closeMenu(shared);
  shared.editor.menu = dom('div', { class: 'ctx ne-ex' }, dom('div', { class: 'ctxhead' }, dom('span', { class: 'ctxname' }, 'Add a sample')),
    ...EXAMPLES.map(([label, desc, make]) => dom('button', { class: 'ctxitem tall', onclick: () => { closeMenu(shared); addExample(shared, make()); } }, dom('span', {}, dom('b', {}, label), dom('small', {}, desc)))),
    dom('div', { class: 'ne-mcat' }, 'The sample is connected to Out. Your other boxes stay where they are.'));
  placeMenu(shared, x, y);
}

function addExample(shared, ex) {
  const graph = currentGraph(shared);
  const xs = graph.nodes.map((node) => node.x), ys = graph.nodes.map((node) => node.y);
  const x0 = graph.nodes.length ? Math.min(...xs) : 0, y0 = graph.nodes.length ? Math.max(...ys) + 220 : 0;
  const made = ex.nodes.map((layer) => { const node = { id: newId(shared, graph), type: layer.type, name: freshName(graph, layer.type), x: x0 + layer.x, y: y0 + layer.y, params: { ...shared.defaults(layer.type), ...layer.params } }; graph.nodes.push(node); return node; });
  for (const [a, b, port] of ex.links) graph.links.push(typeof port === 'string' ? { from: made[a].id, to: made[b].id, param: port } : { from: made[a].id, to: made[b].id, port: port });
  const out = graph.nodes.find((node) => node.type === 'out');
  if (out) {
    graph.links = graph.links.filter((link) => !(link.to === out.id && !link.param));
    graph.links.push({ from: made[ex.out].id, to: out.id, port: 0 });
    out.x = made[ex.out].x + 240; out.y = made[ex.out].y;
  }
  save(shared, true); render(shared); fit(shared);
}

// which setting a CHOP should drive
function openDrive(shared, x, y, chop, node) {
  closeMenu(shared);
  const graph = currentGraph(shared), op = OPS[node.type];
  const nums = op.params.filter((param) => param.type === 'num' && !param.hidden);
  if (!nums.length) return;
  shared.editor.menu = dom('div', { class: 'ctx' }, dom('div', { class: 'ctxhead', style: `--c:${FAMC.CHOP}` }, dom('span', { class: 'ctxname' }, `Which setting of ${nodeName(node)} should ${nodeName(chop)} change?`)),
    ...nums.map((param) => {
      const on = graph.links.find((link) => link.to === node.id && link.param === param.k);
      return dom('button', { class: 'ctxitem', onclick: () => { closeMenu(shared); graph.links = graph.links.filter((link) => !(link.to === node.id && link.param === param.k)); graph.links.push({ from: chop.id, to: node.id, param: param.k }); save(shared, true); drawLinks(shared); shared.api.select(node.id); } },
        dom('span', {}, param.label), on ? dom('kbd', {}, nodeName(graph.nodes.find((message) => message.id === on.from) || {})) : null);
    }));
  placeMenu(shared, x, y);
}

function nodeMenu(shared, x, y, node) {
  closeMenu(shared);
  const graph = currentGraph(shared);
  const act = (label, fn, danger) => dom('button', { class: 'ctxitem' + (danger ? ' danger' : ''), onclick: () => { closeMenu(shared); fn(); } }, dom('span', {}, label));
  const list = [];
  list.push(act('Duplicate', () => { const copy = JSON.parse(JSON.stringify(node)); copy.id = newId(shared, graph); copy.name = freshName(graph, node.type); copy.x += 30; copy.y += 30; graph.nodes.push(copy); save(shared, true); shared.api.select(copy.id); render(shared); }));
  list.push(act('Disconnect inputs', () => { graph.links = graph.links.filter((link) => link.to !== node.id || link.param); save(shared, true); render(shared); }));
  if (graph.links.some((link) => link.to === node.id && link.param)) list.push(act('Stop numbers changing its settings', () => { graph.links = graph.links.filter((link) => !(link.to === node.id && link.param)); save(shared, true); render(shared); shared.api.select(node.id); }));
  list.push(act('Copy', () => { if (!shared.editor.multi.has(node.id)) setSelectedId(shared, [node.id]); copySel(shared); }));
  if (node.type !== 'out' || outCount(shared) > 1) list.push(dom('div', { class: 'ctxsep' }), act(shared.editor.multi.size > 1 && shared.editor.multi.has(node.id) ? `Delete ${shared.editor.multi.size} boxes` : 'Delete', () => { if (!shared.editor.multi.has(node.id)) setSelectedId(shared, [node.id]); removeSelected(shared); }, true));
  shared.editor.menu = dom('div', { class: 'ctx' }, dom('div', { class: 'ctxhead', style: `--c:${FAMC[OPS[node.type].fam]}` }, dom('span', { class: 'ctxname' }, nodeName(node)), dom('span', { class: 'tag' }, OPS[node.type].kind)), ...list);
  placeMenu(shared, x, y);
}

function outCount(shared) { return currentGraph(shared).nodes.filter((node) => node.type === 'out').length; }

function removeNode(shared, id, batch) {
  const graph = currentGraph(shared), node = graph.nodes.find((x) => x.id === id);
  if (!node || (node.type === 'out' && outCount(shared) < 2)) return;
  // join what fed it to what it fed, so deleting a filter keeps the chain going
  const op = OPS[node.type];
  const inL = graph.links.find((link) => link.to === id && !link.param && (link.port | 0) === 0), outs = graph.links.filter((link) => link.from === id && !link.param);
  graph.links = graph.links.filter((link) => link.to !== id && link.from !== id);
  if (inL && op.ins[0] === op.out) for (const out of outs) graph.links.push({ from: inL.from, to: out.to, port: out.port });
  graph.nodes = graph.nodes.filter((x) => x.id !== id);
  if (shared.api.selected() === id) shared.api.select(null);
  if (!batch) { save(shared, true); render(shared); }
}

function fit(shared) {
  const graph = currentGraph(shared); if (!graph.nodes.length) return;
  const xs = graph.nodes.map((node) => node.x), ys = graph.nodes.map((node) => node.y);
  const x0 = Math.min(...xs) - 40, y0 = Math.min(...ys) - 50, x1 = Math.max(...xs) + NW + 40, y1 = Math.max(...graph.nodes.map((node) => node.y + HEAD + bodyH(opOf(node)))) + 40;
  const bounds = shared.area.getBoundingClientRect();
  shared.editor.zoom = Math.max(0.3, Math.min(1.4, Math.min(bounds.width / (x1 - x0), bounds.height / (y1 - y0))));
  shared.editor.pan = [(bounds.width - (x1 - x0) * shared.editor.zoom) / 2 - x0 * shared.editor.zoom, (bounds.height - (y1 - y0) * shared.editor.zoom) / 2 - y0 * shared.editor.zoom];
  applyView(shared);
}

// ---- selecting several boxes
function markSel(shared) { const one = shared.api.selected(); for (const [id, b] of shared.editor.boxes) b.box.classList.toggle('on', shared.editor.multi.has(id) || id === one); }

function setSelectedId(shared, ids, focus) { shared.editor.multi = new Set(ids); const pickValue = () => { if (focus !== undefined) return focus; if (ids.length === 1) return ids[0]; return null; }; shared.api.select(pickValue()); markSel(shared); }

function removeSelected(shared) {
  let keepOut = outCount(shared) - 1;   // at least one Out stays
  const ids = [...shared.editor.multi].filter((id) => { const node = currentGraph(shared).nodes.find((x) => x.id === id); if (node && node.type === 'out') { if (keepOut <= 0) return false; keepOut--; } return !!node; });
  if (!ids.length && shared.api.selected()) ids.push(shared.api.selected());
  for (const id of ids) removeNode(shared, id, true);
  shared.editor.multi.clear(); save(shared, true); render(shared);
}

// copy and paste, inside this network or into another visual's
function copySel(shared) {
  const graph = currentGraph(shared), ids = new Set([...shared.editor.multi, shared.api.selected()].filter(Boolean));
  const nodes = graph.nodes.filter((node) => ids.has(node.id));
  if (!nodes.length) return;
  const clip = JSON.stringify({ nodes, links: graph.links.filter((link) => ids.has(link.from) && ids.has(link.to)) });
  try { localStorage.setItem('e3.nodesClip', clip); } catch (error) { /* too big */ }
  shared.editor.clip = clip;
}

function paste(shared, at) {
  let clip = shared.editor.clip; try { clip = localStorage.getItem('e3.nodesClip') || clip; } catch (error) { /* use ours */ }
  if (!clip) return;
  const clipped = JSON.parse(clip), graph = currentGraph(shared), map = new Map();
  const x0 = Math.min(...clipped.nodes.map((node) => node.x)), y0 = Math.min(...clipped.nodes.map((node) => node.y));
  const width = at || toWorld(shared, shared.editor.mouse[0], shared.editor.mouse[1]);
  for (const node of clipped.nodes) { if (!OPS[node.type]) continue; const message = { ...JSON.parse(JSON.stringify(node)), id: newId(shared, graph), name: freshName(graph, node.type), x: Math.round(width[0] + node.x - x0), y: Math.round(width[1] + node.y - y0) }; map.set(node.id, message.id); graph.nodes.push(message); }
  for (const link of clipped.links) if (map.has(link.from) && map.has(link.to)) graph.links.push({ ...link, from: map.get(link.from), to: map.get(link.to) });
  save(shared, true); shared.editor.multi = new Set(map.values()); shared.api.select(null); render(shared);
}

function exportFile(shared) {
  const graph = currentGraph(shared);
  const blob = new Blob([JSON.stringify({ engine3: 'node network', version: 1, graph: graph }, null, 1)], { type: 'application/json' });
  const a = dom('a', { href: URL.createObjectURL(blob), download: (shared.api.name() || 'visual').replace(/[^\w\- ]+/g, '') + '.e3nodes' });
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

async function importFile(shared, file) {
  let data; try { data = JSON.parse(await file.text()); } catch (error) { data = null; }
  const graph = data && (data.graph || data);
  if (!graph || !Array.isArray(graph.nodes) || !Array.isArray(graph.links) || !graph.nodes.some((node) => OPS[node.type])) { if (shared.api.ask) shared.api.ask('That file is not a saved node network.'); return; }
  if (shared.api.ask && !(await shared.api.ask('Replace this network with the one in the file? Use File, Save to file first if you want to keep this one.', 'Replace'))) return;
  const cur = currentGraph(shared);
  cur.nodes = graph.nodes.filter((node) => OPS[node.type]); cur.links = graph.links; cur.next = graph.next || cur.nodes.length + 1;
  if (!cur.nodes.some((node) => node.type === 'out')) cur.nodes.push({ id: 'out', type: 'out', x: 600, y: 80, params: {} });
  shared.editor.multi.clear(); shared.api.select(null); save(shared, true); render(shared); fit(shared);
}

// ---- pointer
function onAreaPointerdown(shared, event) {
  closeMenu(shared); shared.area.focus();
  if (event.button === 2) return;
  const port = event.target.closest('.ne-port'), box = event.target.closest('.ne-node');
  const graph = currentGraph(shared);
  if (port && box) {
    const node = graph.nodes.find((x) => x.id === box.dataset.id);
    if (port.classList.contains('out')) shared.editor.drag = { mode: 'wire', from: node, a: portPos(shared, node, 'out') };
    else {   // pick up the wire already in this input and move it
      const k = +port.dataset.k, link = graph.links.find((x) => x.to === node.id && !x.param && (x.port | 0) === k);
      if (link) { graph.links = graph.links.filter((x) => x !== link); const from = graph.nodes.find((x) => x.id === link.from); shared.editor.drag = { mode: 'wire', from, a: portPos(shared, from, 'out'), moved: true }; save(shared, false); drawLinks(shared); }
    }
    if (shared.editor.drag && shared.editor.drag.mode === 'wire') shared.area.dataset.wire = OPS[shared.editor.drag.from.type].out;
  } else if (box) {
    const node = graph.nodes.find((x) => x.id === box.dataset.id);
    if (event.shiftKey || event.ctrlKey || event.metaKey) { const set = new Set(shared.editor.multi); if (shared.api.selected()) set.add(shared.api.selected()); if (set.has(node.id)) set.delete(node.id); else set.add(node.id); setSelectedId(shared, [...set], node.id); return; }
    if (!shared.editor.multi.has(node.id)) setSelectedId(shared, [node.id]); else { shared.api.select(node.id); markSel(shared); }
    const worldPoint = toWorld(shared, event.clientX, event.clientY);
    const group = graph.nodes.filter((message) => shared.editor.multi.has(message.id)).map((messy) => ({ m: messy, off: [worldPoint[0] - messy.x, worldPoint[1] - messy.y] }));
    shared.editor.drag = { mode: 'move', n: node, group };
  } else if (event.button === 1 || shared.editor.space || event.altKey) { event.preventDefault(); shared.editor.drag = { mode: 'pan', x: event.clientX, y: event.clientY, pan: shared.editor.pan.slice() }; }
  else shared.editor.drag = { mode: 'box', x: event.clientX, y: event.clientY, add: event.shiftKey || event.ctrlKey || event.metaKey };
  if (shared.editor.drag) shared.area.setPointerCapture(event.pointerId);
}

function onAreaPointermove(shared, event) {
  shared.editor.mouse = [event.clientX, event.clientY];
  const drag = shared.editor.drag; if (!drag) return;
  if (drag.mode === 'pan') { shared.editor.pan = [drag.pan[0] + event.clientX - drag.x, drag.pan[1] + event.clientY - drag.y]; applyView(shared); }
  else if (drag.mode === 'move') {
    const worldPoint = toWorld(shared, event.clientX, event.clientY);
    for (const { m: message, off } of drag.group) { message.x = Math.round(worldPoint[0] - off[0]); message.y = Math.round(worldPoint[1] - off[1]); const b = shared.editor.boxes.get(message.id); if (b) { b.box.style.left = message.x + 'px'; b.box.style.top = message.y + 'px'; } }
    drag.moved = true; drawLinks(shared);
  } else if (drag.mode === 'box') {
    const bounds = shared.area.getBoundingClientRect(), x0 = Math.min(drag.x, event.clientX), y0 = Math.min(drag.y, event.clientY);
    drag.moved = drag.moved || Math.abs(event.clientX - drag.x) + Math.abs(event.clientY - drag.y) > 4;
    Object.assign(shared.marquee.style, { left: x0 - bounds.left + 'px', top: y0 - bounds.top + 'px', width: Math.abs(event.clientX - drag.x) + 'px', height: Math.abs(event.clientY - drag.y) + 'px' });
    shared.marquee.hidden = !drag.moved;
  }
  else if (drag.mode === 'wire') { drag.moved = true; drawLinks(shared, [drag.a, toWorld(shared, event.clientX, event.clientY)]); }
}

function onAreaPointerup(shared, event) {
  const drag = shared.editor.drag; shared.editor.drag = null; if (!drag) return;
  delete shared.area.dataset.wire;
  if (drag.mode === 'move' && drag.moved) save(shared, true);
  if (drag.mode === 'box') {
    shared.marquee.hidden = true;
    if (!drag.moved) { if (!drag.add) setSelectedId(shared, []); return; }
    const a = toWorld(shared, Math.min(drag.x, event.clientX), Math.min(drag.y, event.clientY)), b = toWorld(shared, Math.max(drag.x, event.clientX), Math.max(drag.y, event.clientY));
    const hit = currentGraph(shared).nodes.filter((node) => OPS[node.type] && node.x < b[0] && node.x + NW > a[0] && node.y < b[1] && node.y + HEAD + bodyH(opOf(node)) > a[1]).map((node) => node.id);
    const ids = drag.add ? [...new Set([...shared.editor.multi, ...hit])] : hit;
    setSelectedId(shared, ids);
    return;
  }
  if (drag.mode === 'wire') {
    const el = document.elementFromPoint(event.clientX, event.clientY), port = el && el.closest('.ne-port.in'), box = el && el.closest('.ne-node');
    const graph = currentGraph(shared), kind = OPS[drag.from.type].out;
    const target = box && graph.nodes.find((x) => x.id === box.dataset.id);
    if (port && target && target.id !== drag.from.id) {
      const k = +port.dataset.k;
      if (insOf(target)[k] === kind) {
        graph.links = graph.links.filter((link) => !(link.to === target.id && !link.param && (link.port | 0) === k));
        graph.links.push({ from: drag.from.id, to: target.id, port: k });
        save(shared, true);
      }
      drawLinks(shared);
    } else if (target && target.id !== drag.from.id && kind === 'CHOP' && !insOf(target).includes('CHOP')) { drawLinks(shared); openDrive(shared, event.clientX, event.clientY, drag.from, target); }
    else if (target && target.id !== drag.from.id) {   // dropped on an operator: use its first free input of the right kind
      const ks = insOf(target).map((input, k) => (input === kind ? k : -1)).filter((k) => k >= 0);
      const k = ks.find((j) => !graph.links.some((link) => link.to === target.id && !link.param && (link.port | 0) === j)) ?? ks[0];
      if (k !== undefined) { graph.links = graph.links.filter((link) => !(link.to === target.id && !link.param && (link.port | 0) === k)); graph.links.push({ from: drag.from.id, to: target.id, port: k }); save(shared, true); }
      else if (kind === 'CHOP') openDrive(shared, event.clientX, event.clientY, drag.from, target);
      drawLinks(shared);
    } else if (drag.moved && !box) { drawLinks(shared); openAdd(shared, event.clientX, event.clientY, drag.from); }
    else drawLinks(shared);
  }
}

function onAreaWheel(shared, event) {
  event.preventDefault();
  const bounds = shared.area.getBoundingClientRect(), mx = event.clientX - bounds.left, my = event.clientY - bounds.top;
  const z = Math.max(0.25, Math.min(2.5, shared.editor.zoom * (event.deltaY < 0 ? 1.1 : 1 / 1.1)));
  shared.editor.pan = [mx - (mx - shared.editor.pan[0]) * z / shared.editor.zoom, my - (my - shared.editor.pan[1]) * z / shared.editor.zoom]; shared.editor.zoom = z; applyView(shared);
}

function onAreaContextmenu(shared, event) {
  event.preventDefault();
  const box = event.target.closest('.ne-node');
  if (box) nodeMenu(shared, event.clientX, event.clientY, currentGraph(shared).nodes.find((x) => x.id === box.dataset.id));
  else openAdd(shared, event.clientX, event.clientY, null);
}

function onAreaKeydown(shared, event) {
  if ((event.key === 'Delete' || event.key === 'Backspace') && (shared.api.selected() || shared.editor.multi.size)) { event.preventDefault(); removeSelected(shared); }
  if (event.key === ' ') { shared.editor.space = true; shared.area.classList.add('panning'); event.preventDefault(); }
  const mod = event.ctrlKey || event.metaKey, k = event.key.toLowerCase();
  if (mod && k === 'a') { event.preventDefault(); setSelectedId(shared, currentGraph(shared).nodes.map((node) => node.id)); }
  if (mod && k === 'c') { event.preventDefault(); copySel(shared); }
  if (mod && k === 'v') { event.preventDefault(); paste(shared); }
  if (mod && k === 'd') { event.preventDefault(); copySel(shared); const node = currentGraph(shared).nodes.find((x) => shared.editor.multi.has(x.id) || x.id === shared.api.selected()); if (node) paste(shared, [node.x + 30, node.y + 30]); }
  if (event.key === 'Tab') {
    event.preventDefault();
    const bounds = shared.area.getBoundingClientRect(), inside = shared.editor.mouse[0] > bounds.left && shared.editor.mouse[0] < bounds.right && shared.editor.mouse[1] > bounds.top && shared.editor.mouse[1] < bounds.bottom;
    const at = inside ? shared.editor.mouse : [bounds.left + bounds.width / 2, bounds.top + bounds.height / 2];
    openAdd(shared, at[0], at[1], null, toWorld(shared, at[0], at[1]));
  }
}

function outside(shared, event) { if (shared.editor.menu && !shared.editor.menu.contains(event.target)) closeMenu(shared); }

async function onTimer(shared) {
  if (shared.busy || !shared.host.isConnected || shared.host.offsetParent === null) return;
  shared.busy = true;
  try {
    const big = true;
    const vw = Math.min(1024, Math.round(shared.view.offsetWidth * Math.min(2, devicePixelRatio || 1)) & ~1);
    // thumbnails at the size they are shown, for the boxes that are on screen
    const dpr = Math.min(2, devicePixelRatio || 1), tw = Math.max(96, Math.min(384, Math.round(NW * shared.editor.zoom * dpr / 32) * 32)), th = tw / 2;
    const ar = shared.area.getBoundingClientRect(), seen = [];
    for (const [id, b] of shared.editor.boxes) { const bounds = b.box.getBoundingClientRect(); if (bounds.right > ar.left && bounds.left < ar.right && bounds.bottom > ar.top && bounds.top < ar.bottom) seen.push(id); }
    const res = await shared.api.thumbs(big ? vw : 0, big ? vw / 2 : 0, seen, tw, th);
    { const graph = currentGraph(shared), outs = graph.nodes.filter((node) => node.type === 'out'); shared.viewNote.hidden = outs.some((out) => graph.links.some((link) => link.to === out.id && !link.param)); }
    if (res && res.big) {
      const bigPicture = res.big; if (shared.viewCv.width !== bigPicture.w) { shared.viewCv.width = bigPicture.w; shared.viewCv.height = bigPicture.h; }
      const ctx = shared.viewCv.getContext('2d'), img = ctx.createImageData(bigPicture.w, bigPicture.h);
      for (let y = 0; y < bigPicture.h; y++) img.data.set(bigPicture.data.subarray((bigPicture.h - 1 - y) * bigPicture.w * 4, (bigPicture.h - y) * bigPicture.w * 4), y * bigPicture.w * 4);
      ctx.putImageData(img, 0, 0);
    }
    if (res && shared.api.errors) shared.api.errors(res.errors || {});
    if (res) for (const [id, b] of shared.editor.boxes) {
      const err = res.errors && res.errors[id];
      b.box.classList.toggle('err', !!err); b.box.title = err ? err.split('\nDetails:\n')[0] : '';
      const ch = res.chops && res.chops[id];
      if (ch) { if (b.cv.width !== tw) { b.cv.width = tw; b.cv.height = Math.round(tw * b.cv.clientHeight / Math.max(1, b.cv.clientWidth)); } drawChop(shared, b.cv, ch); continue; }
      const thumb = res.thumbs[id];
      if (!thumb) continue;
      if (b.cv.width !== thumb.w || b.cv.height !== thumb.h) { b.cv.width = thumb.w; b.cv.height = thumb.h; }
      const ctx = b.cv.getContext('2d'), img = ctx.createImageData(thumb.w, thumb.h);
      for (let y = 0; y < thumb.h; y++) img.data.set(thumb.data.subarray((thumb.h - 1 - y) * thumb.w * 4, (thumb.h - y) * thumb.w * 4), y * thumb.w * 4);   // the picture comes upside down
      ctx.putImageData(img, 0, 0);
    }
  } catch (err) { /* the preview is not ready */ }
  shared.busy = false;
}

// The text before an input's name on a box.
function inputLabel(op, k) {
  if (op.inNames) return op.inNames[k] + ': ';
  return op.ins.length > 1 ? 'Input ' + (k + 1) + ': ' : 'Input: ';
}

// The word in the corner of a box: its kind, or for an Out whether it is on the canvas.
function kindLabel(node, op) {
  if (node.type !== 'out') return op.kind;
  return (node.params && (node.params.show | 0)) ? 'hidden' : 'canvas';
}
