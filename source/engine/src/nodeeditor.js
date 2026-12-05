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
  const editor = { pan: [40, 40], zoom: 1, drag: null, menu: null, boxes: new Map(), mouse: [200, 200], multi: new Set(), space: false };
  host.innerHTML = '';
  const area = dom('div', { class: 'ne-area', tabindex: 0 });
  const world = dom('div', { class: 'ne-world' });
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); svg.setAttribute('class', 'ne-links');
  world.append(svg);
  area.append(world);
  const title = dom('span', { class: 'ne-title' });
  const bar = dom('div', { class: 'ne-bar' }, title, dom('span', { class: 'sp' }),
    api.toLibrary ? dom('button', { onclick: () => api.toLibrary({ engine3: 'node network', version: 1, name: api.name() || 'Visual', graph: currentGraph() }, viewCv), title: 'Keep this network in the library, in Visuals, so it can be added again like any other content' }, 'Save to library') : null,
    dom('button', { onclick: (event) => { const bounds = event.target.getBoundingClientRect(); openFileMenu(bounds.left, bounds.bottom + 4); }, title: 'Save this network as a file, or open one' }, 'File'),
    dom('button', { onclick: (event) => { const bounds = event.target.getBoundingClientRect(); openExamples(bounds.left, bounds.bottom + 4); }, title: 'The visuals from Sample content, to add here and pull apart' }, 'Samples'),
    dom('button', { onclick: (event) => { const bounds = event.target.getBoundingClientRect(); const a = area.getBoundingClientRect(); openAdd(bounds.left, bounds.bottom + 4, null, toWorld(a.left + a.width / 2, a.top + a.height / 2)); } }, '+ Add a box'),
    dom('button', { onclick: () => fit(), title: 'Show every operator' }, 'Fit'));
  const tip = dom('div', { class: 'ne-tip' }, 'Right-click or Tab adds a box. Drag across empty space to select several. Hold Space or the middle button and drag to move around. Scroll to zoom.');
  const marquee = dom('div', { class: 'ne-marquee', hidden: true });
  const picker = dom('input', { type: 'file', accept: '.json,.e3nodes,.cubenodes', hidden: true });
  picker.addEventListener('change', () => { const file = picker.files[0]; picker.value = ''; if (file) importFile(file); });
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
  area.append(marquee, tip);
  const viewCv = dom('canvas', { width: 480, height: 240 });
  const viewNote = dom('div', { class: 'ne-vnote', hidden: true }, 'Nothing is connected to Out yet');
  const view = dom('div', { class: 'ne-view' }, dom('div', { class: 'ne-shead' }, dom('span', {}, 'On the canvas')), dom('div', { class: 'ne-vpic' }, viewCv, viewNote));
  const side = dom('div', { class: 'ne-side' }, view, help);
  const split = dom('div', { class: 'ne-split', title: 'Drag to make the picture bigger or smaller' });
  const setSideW = (width) => { const max = host.clientWidth > 500 ? host.clientWidth - 300 : 1200; side.style.width = Math.round(Math.max(200, Math.min(max, width))) + 'px'; };
  try { setSideW(+localStorage.getItem('e3.nodesSideW') || 360); } catch (error) { setSideW(360); }
  split.addEventListener('pointerdown', (event) => {
    event.preventDefault(); split.setPointerCapture(event.pointerId);
    const x0 = event.clientX, w0 = side.offsetWidth;
    const mv = (ev) => setSideW(w0 + x0 - ev.clientX);
    const up = () => { split.removeEventListener('pointermove', mv); split.removeEventListener('pointerup', up); try { localStorage.setItem('e3.nodesSideW', side.offsetWidth); } catch (err) { /* fine */ } };
    split.addEventListener('pointermove', mv); split.addEventListener('pointerup', up);
  });
  host.append(bar, dom('div', { class: 'ne-main' }, area, split, side), picker);

  const currentGraph = () => api.graph() || { nodes: [], links: [], next: 1 };
  const save = (final) => api.save(currentGraph(), final);
  const toWorld = (x, y) => { const bounds = area.getBoundingClientRect(); return [(x - bounds.left - editor.pan[0]) / editor.zoom, (y - bounds.top - editor.pan[1]) / editor.zoom]; };
  const applyView = () => { world.style.transform = `translate(${editor.pan[0]}px, ${editor.pan[1]}px) scale(${editor.zoom})`; };
  const newId = (graph) => { const id = 'n' + (graph.next || graph.nodes.length + 1); graph.next = (graph.next || graph.nodes.length + 1) + 1; return graph.nodes.some((node) => node.id === id) ? newId(graph) : id; };
  const defaults = defaultsOf;

  function portPos(node, kind, k) {   // a port's centre, in editor units
    const op = opOf(node);
    if (kind === 'out') return [node.x + NW, node.y + HEAD + bodyH(op) / 2];
    if (kind === 'top') return [node.x + NW / 2, node.y];
    return [node.x, node.y + portY(op, k)];
  }
  const curve = (a, b) => { const dx = Math.max(40, Math.abs(b[0] - a[0]) * 0.5); return `M${a[0]},${a[1]} C${a[0] + dx},${a[1]} ${b[0] - dx},${b[1]} ${b[0]},${b[1]}`; };
  const curveTop = (a, b) => { const dx = Math.max(40, Math.abs(b[0] - a[0]) * 0.4), dy = Math.max(40, Math.abs(b[1] - a[1]) * 0.5); return `M${a[0]},${a[1]} C${a[0] + dx},${a[1]} ${b[0]},${b[1] - dy} ${b[0]},${b[1]}`; };

  function render() {
    const graph = currentGraph();
    title.textContent = (api.name() || 'Visual') + ' · node editor';
    // keep each box's picture canvas, so redrawing the network doesn't blank the pictures
    const keepCv = new Map([...editor.boxes].map(([id, b]) => [id, b.cv]));
    for (const el of [...world.querySelectorAll('.ne-node')]) el.remove();
    editor.boxes.clear();
    const selectedId = api.selected();
    for (const node of graph.nodes) {
      if (!OPS[node.type]) continue;
      const op = opOf(node), bh = bodyH(op);
      const cv = keepCv.get(node.id) || dom('canvas', { width: 128, height: Math.round(128 * bh / NW), class: 'ne-pic' });
      const ins = op.ins.map((input, k) => dom('span', { class: 'ne-port in', 'data-k': k, 'data-t': input, style: `top:${portY(op, k) - 7}px;--pc:${PORT[input][1]}`, title: (op.inNames ? op.inNames[k] + ': ' : op.ins.length > 1 ? 'Input ' + (k + 1) + ': ' : 'Input: ') + PORT[input][0] }));
      const outp = op.out ? dom('span', { class: 'ne-port out', style: `top:${HEAD + bh / 2 - 7}px;--pc:${PORT[op.out][1]}`, title: 'Output: ' + PORT[op.out][0] + '. Drag from here to connect.' }) : null;
      const box = dom('div', { class: `ne-node fam-${op.fam}` + (node.id === selectedId || editor.multi.has(node.id) ? ' on' : ''), style: `left:${node.x}px;top:${node.y}px;width:${NW}px;--fc:${FAMC[op.fam]}`, 'data-id': node.id },
        dom('div', { class: 'ne-head' }, dom('span', { class: 'ne-name' }, nodeName(node)), dom('span', { class: 'ne-tag' }, node.type === 'out' ? ((node.params && (node.params.show | 0)) ? 'hidden' : 'canvas') : op.kind)),
        dom('div', { class: 'ne-body', style: `height:${bh}px` }, cv), ...ins, outp);
      world.append(box);
      editor.boxes.set(node.id, { box, cv, n: node, op });
      if (op.out === 'CAM' || op.out === 'LIGHT') drawIcon(cv, op.out);
    }
    drawLinks();
  }
  function drawLinks(temp) {
    const graph = currentGraph(), byId = new Map(graph.nodes.map((node) => [node.id, node]));
    let html = '';
    for (const link of graph.links) {
      const a = byId.get(link.from), b = byId.get(link.to); if (!a || !b || !OPS[a.type] || !OPS[b.type]) continue;
      const col = PORT[OPS[a.type].out || 'TOP'][1];
      if (link.param) {
        const pos = portPos(b, 'top'), lab = (OPS[b.type].params.find((x) => x.k === link.param) || {}).label || link.param;
        html += `<path class="drive" style="stroke:${col}" d="${curveTop(portPos(a, 'out'), pos)}"/><text x="${pos[0] + 6}" y="${pos[1] - 6}" fill="${col}">${lab.replace(/</g, '&lt;')}</text>`;
      } else html += `<path style="stroke:${col}" d="${curve(portPos(a, 'out'), portPos(b, 'in', link.port | 0))}"/>`;
    }
    if (temp) html += `<path class="temp" d="${curve(temp[0], temp[1])}"/>`;
    svg.innerHTML = html;
  }
  function drawIcon(cv, kind) {
    const context = cv.getContext('2d'), width = cv.width, height = cv.height;
    context.fillStyle = '#101010'; context.fillRect(0, 0, width, height);
    context.strokeStyle = '#9a9a9a'; context.lineWidth = 2;
    if (kind === 'CAM') { context.strokeRect(width / 2 - 22, height / 2 - 12, 30, 24); context.beginPath(); context.moveTo(width / 2 + 8, height / 2); context.lineTo(width / 2 + 24, height / 2 - 11); context.lineTo(width / 2 + 24, height / 2 + 11); context.closePath(); context.stroke(); }
    else { context.beginPath(); context.arc(width / 2, height / 2, 9, 0, 7); context.stroke(); for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; context.beginPath(); context.moveTo(width / 2 + Math.cos(a) * 15, height / 2 + Math.sin(a) * 15); context.lineTo(width / 2 + Math.cos(a) * 22, height / 2 + Math.sin(a) * 22); context.stroke(); } }
  }
  function drawChop(cv, ch) {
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
  function addNode(type, x, y, from) {
    const graph = currentGraph(), op = OPS[type];
    const node = { id: newId(graph), type, name: freshName(graph, type), x: Math.round(x), y: Math.round(y), params: defaults(type) };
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
    save(true); api.select(node.id); render();
  }
  function closeMenu() { if (editor.menu) { editor.menu.remove(); editor.menu = null; } }
  function placeMenu(x, y) {
    document.body.append(editor.menu);
    const bounds = editor.menu.getBoundingClientRect();
    editor.menu.style.left = Math.max(4, Math.min(x, innerWidth - bounds.width - 4)) + 'px';
    editor.menu.style.top = Math.max(4, Math.min(y, innerHeight - bounds.height - 4)) + 'px';
  }
  // the operator menu, with a tab for each family and a search box
  function openAdd(x, y, from, at) {
    closeMenu();
    const pos = at || toWorld(x, y);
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
        list.append(dom('div', { class: 'ne-mgrid' }, ops.map(([type, op]) => dom('button', { style: `--fc:${FAMC[op.fam]}`, onclick: () => { closeMenu(); addNode(type, pos[0], pos[1] - 40, from); } }, dom('i'), dom('span', {}, dom('b', {}, op.name), dom('small', {}, op.desc || ''))))));
      }
      if (!list.children.length) list.append(dom('div', { class: 'ne-mcat' }, 'Nothing matches'));
    };
    search.addEventListener('input', fill);
    search.addEventListener('keydown', (event) => {
      event.stopPropagation();
      if (event.key === 'Escape') closeMenu();
      if (event.key === 'Enter') { const b = list.querySelector('button'); if (b) b.click(); }
    });
    editor.menu = dom('div', { class: 'ctx ne-menu' }, dom('div', { class: 'ctxhead' }, dom('span', { class: 'ctxname' }, from ? 'Add after ' + nodeName(from) : 'Add a box')), tabs, search, list);
    fill();
    placeMenu(x, y);
    search.focus();
  }
  function openFileMenu(x, y) {
    closeMenu();
    editor.menu = dom('div', { class: 'ctx' },
      dom('button', { class: 'ctxitem', onclick: () => { closeMenu(); exportFile(); } }, 'Save to file'),
      dom('button', { class: 'ctxitem', onclick: () => { closeMenu(); picker.click(); } }, 'Open file'));
    placeMenu(x, y);
  }
  function openExamples(x, y) {
    closeMenu();
    editor.menu = dom('div', { class: 'ctx ne-ex' }, dom('div', { class: 'ctxhead' }, dom('span', { class: 'ctxname' }, 'Add a sample')),
      ...EXAMPLES.map(([label, desc, make]) => dom('button', { class: 'ctxitem tall', onclick: () => { closeMenu(); addExample(make()); } }, dom('span', {}, dom('b', {}, label), dom('small', {}, desc)))),
      dom('div', { class: 'ne-mcat' }, 'The sample is connected to Out. Your other boxes stay where they are.'));
    placeMenu(x, y);
  }
  function addExample(ex) {
    const graph = currentGraph();
    const xs = graph.nodes.map((node) => node.x), ys = graph.nodes.map((node) => node.y);
    const x0 = graph.nodes.length ? Math.min(...xs) : 0, y0 = graph.nodes.length ? Math.max(...ys) + 220 : 0;
    const made = ex.nodes.map((layer) => { const node = { id: newId(graph), type: layer.type, name: freshName(graph, layer.type), x: x0 + layer.x, y: y0 + layer.y, params: { ...defaults(layer.type), ...layer.params } }; graph.nodes.push(node); return node; });
    for (const [a, b, port] of ex.links) graph.links.push(typeof port === 'string' ? { from: made[a].id, to: made[b].id, param: port } : { from: made[a].id, to: made[b].id, port: port });
    const out = graph.nodes.find((node) => node.type === 'out');
    if (out) {
      graph.links = graph.links.filter((link) => !(link.to === out.id && !link.param));
      graph.links.push({ from: made[ex.out].id, to: out.id, port: 0 });
      out.x = made[ex.out].x + 240; out.y = made[ex.out].y;
    }
    save(true); render(); fit();
  }
  // which setting a CHOP should drive
  function openDrive(x, y, chop, node) {
    closeMenu();
    const graph = currentGraph(), op = OPS[node.type];
    const nums = op.params.filter((param) => param.type === 'num' && !param.hidden);
    if (!nums.length) return;
    editor.menu = dom('div', { class: 'ctx' }, dom('div', { class: 'ctxhead', style: `--c:${FAMC.CHOP}` }, dom('span', { class: 'ctxname' }, `Which setting of ${nodeName(node)} should ${nodeName(chop)} change?`)),
      ...nums.map((param) => {
        const on = graph.links.find((link) => link.to === node.id && link.param === param.k);
        return dom('button', { class: 'ctxitem', onclick: () => { closeMenu(); graph.links = graph.links.filter((link) => !(link.to === node.id && link.param === param.k)); graph.links.push({ from: chop.id, to: node.id, param: param.k }); save(true); drawLinks(); api.select(node.id); } },
          dom('span', {}, param.label), on ? dom('kbd', {}, nodeName(graph.nodes.find((message) => message.id === on.from) || {})) : null);
      }));
    placeMenu(x, y);
  }
  function nodeMenu(x, y, node) {
    closeMenu();
    const graph = currentGraph();
    const act = (label, fn, danger) => dom('button', { class: 'ctxitem' + (danger ? ' danger' : ''), onclick: () => { closeMenu(); fn(); } }, dom('span', {}, label));
    const list = [];
    list.push(act('Duplicate', () => { const copy = JSON.parse(JSON.stringify(node)); copy.id = newId(graph); copy.name = freshName(graph, node.type); copy.x += 30; copy.y += 30; graph.nodes.push(copy); save(true); api.select(copy.id); render(); }));
    list.push(act('Disconnect inputs', () => { graph.links = graph.links.filter((link) => link.to !== node.id || link.param); save(true); render(); }));
    if (graph.links.some((link) => link.to === node.id && link.param)) list.push(act('Stop numbers changing its settings', () => { graph.links = graph.links.filter((link) => !(link.to === node.id && link.param)); save(true); render(); api.select(node.id); }));
    list.push(act('Copy', () => { if (!editor.multi.has(node.id)) setSelectedId([node.id]); copySel(); }));
    if (node.type !== 'out' || outCount() > 1) list.push(dom('div', { class: 'ctxsep' }), act(editor.multi.size > 1 && editor.multi.has(node.id) ? `Delete ${editor.multi.size} boxes` : 'Delete', () => { if (!editor.multi.has(node.id)) setSelectedId([node.id]); removeSelected(); }, true));
    editor.menu = dom('div', { class: 'ctx' }, dom('div', { class: 'ctxhead', style: `--c:${FAMC[OPS[node.type].fam]}` }, dom('span', { class: 'ctxname' }, nodeName(node)), dom('span', { class: 'tag' }, OPS[node.type].kind)), ...list);
    placeMenu(x, y);
  }
  function outCount() { return currentGraph().nodes.filter((node) => node.type === 'out').length; }
  function removeNode(id, batch) {
    const graph = currentGraph(), node = graph.nodes.find((x) => x.id === id);
    if (!node || (node.type === 'out' && outCount() < 2)) return;
    // join what fed it to what it fed, so deleting a filter keeps the chain going
    const op = OPS[node.type];
    const inL = graph.links.find((link) => link.to === id && !link.param && (link.port | 0) === 0), outs = graph.links.filter((link) => link.from === id && !link.param);
    graph.links = graph.links.filter((link) => link.to !== id && link.from !== id);
    if (inL && op.ins[0] === op.out) for (const out of outs) graph.links.push({ from: inL.from, to: out.to, port: out.port });
    graph.nodes = graph.nodes.filter((x) => x.id !== id);
    if (api.selected() === id) api.select(null);
    if (!batch) { save(true); render(); }
  }
  function fit() {
    const graph = currentGraph(); if (!graph.nodes.length) return;
    const xs = graph.nodes.map((node) => node.x), ys = graph.nodes.map((node) => node.y);
    const x0 = Math.min(...xs) - 40, y0 = Math.min(...ys) - 50, x1 = Math.max(...xs) + NW + 40, y1 = Math.max(...graph.nodes.map((node) => node.y + HEAD + bodyH(opOf(node)))) + 40;
    const bounds = area.getBoundingClientRect();
    editor.zoom = Math.max(0.3, Math.min(1.4, Math.min(bounds.width / (x1 - x0), bounds.height / (y1 - y0))));
    editor.pan = [(bounds.width - (x1 - x0) * editor.zoom) / 2 - x0 * editor.zoom, (bounds.height - (y1 - y0) * editor.zoom) / 2 - y0 * editor.zoom];
    applyView();
  }

  // ---- selecting several boxes
  function markSel() { const one = api.selected(); for (const [id, b] of editor.boxes) b.box.classList.toggle('on', editor.multi.has(id) || id === one); }
  function setSelectedId(ids, focus) { editor.multi = new Set(ids); api.select(focus !== undefined ? focus : ids.length === 1 ? ids[0] : null); markSel(); }
  function removeSelected() {
    let keepOut = outCount() - 1;   // at least one Out stays
    const ids = [...editor.multi].filter((id) => { const node = currentGraph().nodes.find((x) => x.id === id); if (node && node.type === 'out') { if (keepOut <= 0) return false; keepOut--; } return !!node; });
    if (!ids.length && api.selected()) ids.push(api.selected());
    for (const id of ids) removeNode(id, true);
    editor.multi.clear(); save(true); render();
  }
  // copy and paste, inside this network or into another visual's
  function copySel() {
    const graph = currentGraph(), ids = new Set([...editor.multi, api.selected()].filter(Boolean));
    const nodes = graph.nodes.filter((node) => ids.has(node.id));
    if (!nodes.length) return;
    const clip = JSON.stringify({ nodes, links: graph.links.filter((link) => ids.has(link.from) && ids.has(link.to)) });
    try { localStorage.setItem('e3.nodesClip', clip); } catch (error) { /* too big */ }
    editor.clip = clip;
  }
  function paste(at) {
    let clip = editor.clip; try { clip = localStorage.getItem('e3.nodesClip') || clip; } catch (error) { /* use ours */ }
    if (!clip) return;
    const clipped = JSON.parse(clip), graph = currentGraph(), map = new Map();
    const x0 = Math.min(...clipped.nodes.map((node) => node.x)), y0 = Math.min(...clipped.nodes.map((node) => node.y));
    const width = at || toWorld(editor.mouse[0], editor.mouse[1]);
    for (const node of clipped.nodes) { if (!OPS[node.type]) continue; const message = { ...JSON.parse(JSON.stringify(node)), id: newId(graph), name: freshName(graph, node.type), x: Math.round(width[0] + node.x - x0), y: Math.round(width[1] + node.y - y0) }; map.set(node.id, message.id); graph.nodes.push(message); }
    for (const link of clipped.links) if (map.has(link.from) && map.has(link.to)) graph.links.push({ ...link, from: map.get(link.from), to: map.get(link.to) });
    save(true); editor.multi = new Set(map.values()); api.select(null); render();
  }
  function exportFile() {
    const graph = currentGraph();
    const blob = new Blob([JSON.stringify({ engine3: 'node network', version: 1, graph: graph }, null, 1)], { type: 'application/json' });
    const a = dom('a', { href: URL.createObjectURL(blob), download: (api.name() || 'visual').replace(/[^\w\- ]+/g, '') + '.e3nodes' });
    document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }
  async function importFile(file) {
    let data; try { data = JSON.parse(await file.text()); } catch (error) { data = null; }
    const graph = data && (data.graph || data);
    if (!graph || !Array.isArray(graph.nodes) || !Array.isArray(graph.links) || !graph.nodes.some((node) => OPS[node.type])) { if (api.ask) api.ask('That file is not a saved node network.'); return; }
    if (api.ask && !(await api.ask('Replace this network with the one in the file? Use File, Save to file first if you want to keep this one.', 'Replace'))) return;
    const cur = currentGraph();
    cur.nodes = graph.nodes.filter((node) => OPS[node.type]); cur.links = graph.links; cur.next = graph.next || cur.nodes.length + 1;
    if (!cur.nodes.some((node) => node.type === 'out')) cur.nodes.push({ id: 'out', type: 'out', x: 600, y: 80, params: {} });
    editor.multi.clear(); api.select(null); save(true); render(); fit();
  }

  // ---- pointer
  area.addEventListener('pointerdown', (event) => {
    closeMenu(); area.focus();
    if (event.button === 2) return;
    const port = event.target.closest('.ne-port'), box = event.target.closest('.ne-node');
    const graph = currentGraph();
    if (port && box) {
      const node = graph.nodes.find((x) => x.id === box.dataset.id);
      if (port.classList.contains('out')) editor.drag = { mode: 'wire', from: node, a: portPos(node, 'out') };
      else {   // pick up the wire already in this input and move it
        const k = +port.dataset.k, link = graph.links.find((x) => x.to === node.id && !x.param && (x.port | 0) === k);
        if (link) { graph.links = graph.links.filter((x) => x !== link); const from = graph.nodes.find((x) => x.id === link.from); editor.drag = { mode: 'wire', from, a: portPos(from, 'out'), moved: true }; save(false); drawLinks(); }
      }
      if (editor.drag && editor.drag.mode === 'wire') area.dataset.wire = OPS[editor.drag.from.type].out;
    } else if (box) {
      const node = graph.nodes.find((x) => x.id === box.dataset.id);
      if (event.shiftKey || event.ctrlKey || event.metaKey) { const set = new Set(editor.multi); if (api.selected()) set.add(api.selected()); if (set.has(node.id)) set.delete(node.id); else set.add(node.id); setSelectedId([...set], node.id); return; }
      if (!editor.multi.has(node.id)) setSelectedId([node.id]); else { api.select(node.id); markSel(); }
      const worldPoint = toWorld(event.clientX, event.clientY);
      const group = graph.nodes.filter((message) => editor.multi.has(message.id)).map((messy) => ({ m: messy, off: [worldPoint[0] - messy.x, worldPoint[1] - messy.y] }));
      editor.drag = { mode: 'move', n: node, group };
    } else if (event.button === 1 || editor.space || event.altKey) { event.preventDefault(); editor.drag = { mode: 'pan', x: event.clientX, y: event.clientY, pan: editor.pan.slice() }; }
    else editor.drag = { mode: 'box', x: event.clientX, y: event.clientY, add: event.shiftKey || event.ctrlKey || event.metaKey };
    if (editor.drag) area.setPointerCapture(event.pointerId);
  });
  area.addEventListener('pointermove', (event) => {
    editor.mouse = [event.clientX, event.clientY];
    const drag = editor.drag; if (!drag) return;
    if (drag.mode === 'pan') { editor.pan = [drag.pan[0] + event.clientX - drag.x, drag.pan[1] + event.clientY - drag.y]; applyView(); }
    else if (drag.mode === 'move') {
      const worldPoint = toWorld(event.clientX, event.clientY);
      for (const { m: message, off } of drag.group) { message.x = Math.round(worldPoint[0] - off[0]); message.y = Math.round(worldPoint[1] - off[1]); const b = editor.boxes.get(message.id); if (b) { b.box.style.left = message.x + 'px'; b.box.style.top = message.y + 'px'; } }
      drag.moved = true; drawLinks();
    } else if (drag.mode === 'box') {
      const bounds = area.getBoundingClientRect(), x0 = Math.min(drag.x, event.clientX), y0 = Math.min(drag.y, event.clientY);
      drag.moved = drag.moved || Math.abs(event.clientX - drag.x) + Math.abs(event.clientY - drag.y) > 4;
      Object.assign(marquee.style, { left: x0 - bounds.left + 'px', top: y0 - bounds.top + 'px', width: Math.abs(event.clientX - drag.x) + 'px', height: Math.abs(event.clientY - drag.y) + 'px' });
      marquee.hidden = !drag.moved;
    }
    else if (drag.mode === 'wire') { drag.moved = true; drawLinks([drag.a, toWorld(event.clientX, event.clientY)]); }
  });
  area.addEventListener('pointerup', (event) => {
    const drag = editor.drag; editor.drag = null; if (!drag) return;
    delete area.dataset.wire;
    if (drag.mode === 'move' && drag.moved) save(true);
    if (drag.mode === 'box') {
      marquee.hidden = true;
      if (!drag.moved) { if (!drag.add) setSelectedId([]); return; }
      const a = toWorld(Math.min(drag.x, event.clientX), Math.min(drag.y, event.clientY)), b = toWorld(Math.max(drag.x, event.clientX), Math.max(drag.y, event.clientY));
      const hit = currentGraph().nodes.filter((node) => OPS[node.type] && node.x < b[0] && node.x + NW > a[0] && node.y < b[1] && node.y + HEAD + bodyH(opOf(node)) > a[1]).map((node) => node.id);
      const ids = drag.add ? [...new Set([...editor.multi, ...hit])] : hit;
      setSelectedId(ids);
      return;
    }
    if (drag.mode === 'wire') {
      const el = document.elementFromPoint(event.clientX, event.clientY), port = el && el.closest('.ne-port.in'), box = el && el.closest('.ne-node');
      const graph = currentGraph(), kind = OPS[drag.from.type].out;
      const target = box && graph.nodes.find((x) => x.id === box.dataset.id);
      if (port && target && target.id !== drag.from.id) {
        const k = +port.dataset.k;
        if (insOf(target)[k] === kind) {
          graph.links = graph.links.filter((link) => !(link.to === target.id && !link.param && (link.port | 0) === k));
          graph.links.push({ from: drag.from.id, to: target.id, port: k });
          save(true);
        }
        drawLinks();
      } else if (target && target.id !== drag.from.id && kind === 'CHOP' && !insOf(target).includes('CHOP')) { drawLinks(); openDrive(event.clientX, event.clientY, drag.from, target); }
      else if (target && target.id !== drag.from.id) {   // dropped on an operator: use its first free input of the right kind
        const ks = insOf(target).map((input, k) => (input === kind ? k : -1)).filter((k) => k >= 0);
        const k = ks.find((j) => !graph.links.some((link) => link.to === target.id && !link.param && (link.port | 0) === j)) ?? ks[0];
        if (k !== undefined) { graph.links = graph.links.filter((link) => !(link.to === target.id && !link.param && (link.port | 0) === k)); graph.links.push({ from: drag.from.id, to: target.id, port: k }); save(true); }
        else if (kind === 'CHOP') openDrive(event.clientX, event.clientY, drag.from, target);
        drawLinks();
      } else if (drag.moved && !box) { drawLinks(); openAdd(event.clientX, event.clientY, drag.from); }
      else drawLinks();
    }
  });
  area.addEventListener('wheel', (event) => {
    event.preventDefault();
    const bounds = area.getBoundingClientRect(), mx = event.clientX - bounds.left, my = event.clientY - bounds.top;
    const z = Math.max(0.25, Math.min(2.5, editor.zoom * (event.deltaY < 0 ? 1.1 : 1 / 1.1)));
    editor.pan = [mx - (mx - editor.pan[0]) * z / editor.zoom, my - (my - editor.pan[1]) * z / editor.zoom]; editor.zoom = z; applyView();
  }, { passive: false });
  area.addEventListener('contextmenu', (event) => {
    event.preventDefault();
    const box = event.target.closest('.ne-node');
    if (box) nodeMenu(event.clientX, event.clientY, currentGraph().nodes.find((x) => x.id === box.dataset.id));
    else openAdd(event.clientX, event.clientY, null);
  });
  area.addEventListener('dblclick', (event) => { if (!event.target.closest('.ne-node')) openAdd(event.clientX, event.clientY, null); });
  area.addEventListener('keydown', (event) => {
    if ((event.key === 'Delete' || event.key === 'Backspace') && (api.selected() || editor.multi.size)) { event.preventDefault(); removeSelected(); }
    if (event.key === ' ') { editor.space = true; area.classList.add('panning'); event.preventDefault(); }
    const mod = event.ctrlKey || event.metaKey, k = event.key.toLowerCase();
    if (mod && k === 'a') { event.preventDefault(); setSelectedId(currentGraph().nodes.map((node) => node.id)); }
    if (mod && k === 'c') { event.preventDefault(); copySel(); }
    if (mod && k === 'v') { event.preventDefault(); paste(); }
    if (mod && k === 'd') { event.preventDefault(); copySel(); const node = currentGraph().nodes.find((x) => editor.multi.has(x.id) || x.id === api.selected()); if (node) paste([node.x + 30, node.y + 30]); }
    if (event.key === 'Tab') {
      event.preventDefault();
      const bounds = area.getBoundingClientRect(), inside = editor.mouse[0] > bounds.left && editor.mouse[0] < bounds.right && editor.mouse[1] > bounds.top && editor.mouse[1] < bounds.bottom;
      const at = inside ? editor.mouse : [bounds.left + bounds.width / 2, bounds.top + bounds.height / 2];
      openAdd(at[0], at[1], null, toWorld(at[0], at[1]));
    }
  });
  area.addEventListener('keyup', (event) => { if (event.key === ' ') { editor.space = false; area.classList.remove('panning'); } });
  const outside = (event) => { if (editor.menu && !editor.menu.contains(event.target)) closeMenu(); };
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
      const dpr = Math.min(2, devicePixelRatio || 1), tw = Math.max(96, Math.min(384, Math.round(NW * editor.zoom * dpr / 32) * 32)), th = tw / 2;
      const ar = area.getBoundingClientRect(), seen = [];
      for (const [id, b] of editor.boxes) { const bounds = b.box.getBoundingClientRect(); if (bounds.right > ar.left && bounds.left < ar.right && bounds.bottom > ar.top && bounds.top < ar.bottom) seen.push(id); }
      const res = await api.thumbs(big ? vw : 0, big ? vw / 2 : 0, seen, tw, th);
      { const graph = currentGraph(), outs = graph.nodes.filter((node) => node.type === 'out'); viewNote.hidden = outs.some((out) => graph.links.some((link) => link.to === out.id && !link.param)); }
      if (res && res.big) {
        const bigPicture = res.big; if (viewCv.width !== bigPicture.w) { viewCv.width = bigPicture.w; viewCv.height = bigPicture.h; }
        const ctx = viewCv.getContext('2d'), img = ctx.createImageData(bigPicture.w, bigPicture.h);
        for (let y = 0; y < bigPicture.h; y++) img.data.set(bigPicture.data.subarray((bigPicture.h - 1 - y) * bigPicture.w * 4, (bigPicture.h - y) * bigPicture.w * 4), y * bigPicture.w * 4);
        ctx.putImageData(img, 0, 0);
      }
      if (res && api.errors) api.errors(res.errors || {});
      if (res) for (const [id, b] of editor.boxes) {
        const err = res.errors && res.errors[id];
        b.box.classList.toggle('err', !!err); b.box.title = err ? err.split('\nDetails:\n')[0] : '';
        const ch = res.chops && res.chops[id];
        if (ch) { if (b.cv.width !== tw) { b.cv.width = tw; b.cv.height = Math.round(tw * b.cv.clientHeight / Math.max(1, b.cv.clientWidth)); } drawChop(b.cv, ch); continue; }
        const thumb = res.thumbs[id];
        if (!thumb) continue;
        if (b.cv.width !== thumb.w || b.cv.height !== thumb.h) { b.cv.width = thumb.w; b.cv.height = thumb.h; }
        const ctx = b.cv.getContext('2d'), img = ctx.createImageData(thumb.w, thumb.h);
        for (let y = 0; y < thumb.h; y++) img.data.set(thumb.data.subarray((thumb.h - 1 - y) * thumb.w * 4, (thumb.h - y) * thumb.w * 4), y * thumb.w * 4);   // the picture comes upside down
        ctx.putImageData(img, 0, 0);
      }
    } catch (err) { /* the preview is not ready */ }
    busy = false;
  }, 200);

  applyView(); render();
  setTimeout(fit, 30);
  return { render, fit, destroy: () => { clearInterval(timer); removeEventListener('pointerdown', outside, true); closeMenu(); host.innerHTML = ''; } };
}
