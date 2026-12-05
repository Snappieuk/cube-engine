// The node editor for visual layers, a small TouchDesigner. Operators sit in a network, wired output (right)
// to input (left). Each family has its own colour: TOPs (pictures), CHOPs (numbers), SOPs (3D shapes), MATs and COMPs.
// Dragging a CHOP's output onto another operator drives one of its settings, like exporting in TouchDesigner.
// Drag empty space to pan, scroll to zoom, Tab or right-click for the operator menu.
import { h } from './dom.js';
import { OPS, OP_CATS, FAMS, PORT, nodeName, freshName, defaultsOf, insOf } from './ops.js';
import { EXAMPLES } from './examples.js';

const NW = 176, TH = 88, HEAD = 30;   // box width, picture height and title height, in editor units
const FAMC = Object.fromEntries(FAMS.map(([f, , c]) => [f, c]));
const bodyH = (op) => Math.max(TH, op.ins.length * 18 + 8);
const portY = (op, k) => { const n = op.ins.length, bh = bodyH(op); return HEAD + (n === 1 ? bh / 2 : bh * (k + 0.5) / n); };
const fits = (from, op) => op.ins.findIndex((t) => t === OPS[from.type].out);
const opOf = (n) => (OPS[n.type] ? { ...OPS[n.type], ins: insOf(n) } : OPS.out);   // the box as it is now, with its current inputs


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
    api.toLibrary ? h('button', { onclick: () => api.toLibrary({ engine3: 'node network', version: 1, name: api.name() || 'Visual', graph: G() }, viewCv), title: 'Keep this network in the library, in Visuals, so it can be added again like any other content' }, 'Save to library') : null,
    h('button', { onclick: (event) => { const bounds = event.target.getBoundingClientRect(); openFileMenu(bounds.left, bounds.bottom + 4); }, title: 'Save this network as a file, or open one' }, 'File'),
    h('button', { onclick: (event) => { const bounds = event.target.getBoundingClientRect(); openExamples(bounds.left, bounds.bottom + 4); }, title: 'The visuals from Sample content, to add here and pull apart' }, 'Samples'),
    h('button', { onclick: (event) => { const bounds = event.target.getBoundingClientRect(); const a = area.getBoundingClientRect(); openAdd(bounds.left, bounds.bottom + 4, null, toWorld(a.left + a.width / 2, a.top + a.height / 2)); } }, '+ Add a box'),
    h('button', { onclick: () => fit(), title: 'Show every operator' }, 'Fit'));
  const tip = h('div', { class: 'ne-tip' }, 'Right-click or Tab adds a box. Drag across empty space to select several. Hold Space or the middle button and drag to move around. Scroll to zoom.');
  const marquee = h('div', { class: 'ne-marquee', hidden: true });
  const picker = h('input', { type: 'file', accept: '.json,.e3nodes,.cubenodes', hidden: true });
  picker.addEventListener('change', () => { const f = picker.files[0]; picker.value = ''; if (f) importFile(f); });
  // a panel on the right, beside the network: what the canvas shows, and how the editor works
  const help = h('div', { class: 'ne-help' },
    h('div', { class: 'ne-shead' }, h('span', {}, 'How it works'), h('button', { class: 'mini', onclick: () => { help.hidden = true; try { localStorage.setItem('e3.nodesHelp', '1'); } catch (error) { /* fine */ } } }, 'Hide')),
    h('ol', {},
      h('li', {}, 'Each box makes something or changes it. Purple boxes are pictures, green are numbers, blue are 3D shapes.'),
      h('li', {}, 'Drag from the dot on the right of a box to the dot on the left of another to connect them. Things flow from left to right.'),
      h('li', {}, 'Whatever is connected to Out is what shows on the canvas.'),
      h('li', {}, 'To make something move, connect a green box such as Wave to another box and pick the setting it should change.'),
      h('li', {}, 'Right-click or press Tab on empty space to add a box. Click a box to change its settings on the right.')),
    h('p', {}, 'Samples adds finished networks you can pull apart.'));
  try { help.hidden = localStorage.getItem('e3.nodesHelp') === '1'; } catch (error) { /* show it */ }
  bar.insertBefore(h('button', { onclick: () => { help.hidden = !help.hidden; try { localStorage.setItem('e3.nodesHelp', help.hidden ? '1' : ''); } catch (error) { /* fine */ } }, title: 'Show or hide how the node editor works' }, 'Help'), bar.children[2]);
  area.append(marquee, tip);
  const viewCv = h('canvas', { width: 480, height: 240 });
  const viewNote = h('div', { class: 'ne-vnote', hidden: true }, 'Nothing is connected to Out yet');
  const view = h('div', { class: 'ne-view' }, h('div', { class: 'ne-shead' }, h('span', {}, 'On the canvas')), h('div', { class: 'ne-vpic' }, viewCv, viewNote));
  const side = h('div', { class: 'ne-side' }, view, help);
  const split = h('div', { class: 'ne-split', title: 'Drag to make the picture bigger or smaller' });
  const setSideW = (w) => { const max = host.clientWidth > 500 ? host.clientWidth - 300 : 1200; side.style.width = Math.round(Math.max(200, Math.min(max, w))) + 'px'; };
  try { setSideW(+localStorage.getItem('e3.nodesSideW') || 360); } catch (error) { setSideW(360); }
  split.addEventListener('pointerdown', (event) => {
    event.preventDefault(); split.setPointerCapture(event.pointerId);
    const x0 = event.clientX, w0 = side.offsetWidth;
    const mv = (ev) => setSideW(w0 + x0 - ev.clientX);
    const up = () => { split.removeEventListener('pointermove', mv); split.removeEventListener('pointerup', up); try { localStorage.setItem('e3.nodesSideW', side.offsetWidth); } catch (err) { /* fine */ } };
    split.addEventListener('pointermove', mv); split.addEventListener('pointerup', up);
  });
  host.append(bar, h('div', { class: 'ne-main' }, area, split, side), picker);

  const G = () => api.graph() || { nodes: [], links: [], next: 1 };
  const save = (final) => api.save(G(), final);
  const toWorld = (x, y) => { const bounds = area.getBoundingClientRect(); return [(x - bounds.left - E.pan[0]) / E.zoom, (y - bounds.top - E.pan[1]) / E.zoom]; };
  const applyView = () => { world.style.transform = `translate(${E.pan[0]}px, ${E.pan[1]}px) scale(${E.zoom})`; };
  const newId = (g) => { const id = 'n' + (g.next || g.nodes.length + 1); g.next = (g.next || g.nodes.length + 1) + 1; return g.nodes.some((n) => n.id === id) ? newId(g) : id; };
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
    const g = G();
    title.textContent = (api.name() || 'Visual') + ' · node editor';
    // keep each box's picture canvas, so redrawing the network doesn't blank the pictures
    const keepCv = new Map([...E.boxes].map(([id, b]) => [id, b.cv]));
    for (const el of [...world.querySelectorAll('.ne-node')]) el.remove();
    E.boxes.clear();
    const selectedId = api.selected();
    for (const node of g.nodes) {
      if (!OPS[node.type]) continue;
      const op = opOf(node), bh = bodyH(op);
      const cv = keepCv.get(node.id) || h('canvas', { width: 128, height: Math.round(128 * bh / NW), class: 'ne-pic' });
      const ins = op.ins.map((t, k) => h('span', { class: 'ne-port in', 'data-k': k, 'data-t': t, style: `top:${portY(op, k) - 7}px;--pc:${PORT[t][1]}`, title: (op.inNames ? op.inNames[k] + ': ' : op.ins.length > 1 ? 'Input ' + (k + 1) + ': ' : 'Input: ') + PORT[t][0] }));
      const outp = op.out ? h('span', { class: 'ne-port out', style: `top:${HEAD + bh / 2 - 7}px;--pc:${PORT[op.out][1]}`, title: 'Output: ' + PORT[op.out][0] + '. Drag from here to connect.' }) : null;
      const box = h('div', { class: `ne-node fam-${op.fam}` + (node.id === selectedId || E.multi.has(node.id) ? ' on' : ''), style: `left:${node.x}px;top:${node.y}px;width:${NW}px;--fc:${FAMC[op.fam]}`, 'data-id': node.id },
        h('div', { class: 'ne-head' }, h('span', { class: 'ne-name' }, nodeName(node)), h('span', { class: 'ne-tag' }, node.type === 'out' ? ((node.params && (node.params.show | 0)) ? 'hidden' : 'canvas') : op.kind)),
        h('div', { class: 'ne-body', style: `height:${bh}px` }, cv), ...ins, outp);
      world.append(box);
      E.boxes.set(node.id, { box, cv, n: node, op });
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
    const g = G(), op = OPS[type];
    const node = { id: newId(g), type, name: freshName(g, type), x: Math.round(x), y: Math.round(y), params: defaults(type) };
    g.nodes.push(node);
    const k = from ? fits(from, op) : -1;
    if (from && k >= 0) {
      g.links.push({ from: from.id, to: node.id, port: k });
      // put it between the operator and the one wire it fed, when the new one passes the same kind on
      const fed = g.links.filter((l) => l.from === from.id && l.to !== node.id && !l.param);
      if (fed.length === 1 && op.out === OPS[from.type].out) fed[0].from = node.id;
      // push what comes after the new one to its right so wires run forwards
      const down = new Set(), todo = [node.id];
      while (todo.length) { const id = todo.pop(); for (const l of g.links) if (l.from === id && !down.has(l.to)) { down.add(l.to); todo.push(l.to); } }
      const minX = Math.min(...g.nodes.filter((message) => down.has(message.id)).map((m) => m.x));
      const need = node.x + NW + 70 - minX;
      if (down.size && need > 0) for (const message of g.nodes) if (down.has(message.id)) message.x += need;
    }
    save(true); api.select(node.id); render();
  }
  function closeMenu() { if (E.menu) { E.menu.remove(); E.menu = null; } }
  function placeMenu(x, y) {
    document.body.append(E.menu);
    const bounds = E.menu.getBoundingClientRect();
    E.menu.style.left = Math.max(4, Math.min(x, innerWidth - bounds.width - 4)) + 'px';
    E.menu.style.top = Math.max(4, Math.min(y, innerHeight - bounds.height - 4)) + 'px';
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
    search.addEventListener('keydown', (event) => {
      event.stopPropagation();
      if (event.key === 'Escape') closeMenu();
      if (event.key === 'Enter') { const b = list.querySelector('button'); if (b) b.click(); }
    });
    E.menu = h('div', { class: 'ctx ne-menu' }, h('div', { class: 'ctxhead' }, h('span', { class: 'ctxname' }, from ? 'Add after ' + nodeName(from) : 'Add a box')), tabs, search, list);
    fill();
    placeMenu(x, y);
    search.focus();
  }
  function openFileMenu(x, y) {
    closeMenu();
    E.menu = h('div', { class: 'ctx' },
      h('button', { class: 'ctxitem', onclick: () => { closeMenu(); exportFile(); } }, 'Save to file'),
      h('button', { class: 'ctxitem', onclick: () => { closeMenu(); picker.click(); } }, 'Open file'));
    placeMenu(x, y);
  }
  function openExamples(x, y) {
    closeMenu();
    E.menu = h('div', { class: 'ctx ne-ex' }, h('div', { class: 'ctxhead' }, h('span', { class: 'ctxname' }, 'Add a sample')),
      ...EXAMPLES.map(([label, desc, make]) => h('button', { class: 'ctxitem tall', onclick: () => { closeMenu(); addExample(make()); } }, h('span', {}, h('b', {}, label), h('small', {}, desc)))),
      h('div', { class: 'ne-mcat' }, 'The sample is connected to Out. Your other boxes stay where they are.'));
    placeMenu(x, y);
  }
  function addExample(ex) {
    const g = G();
    const xs = g.nodes.map((n) => n.x), ys = g.nodes.map((n) => n.y);
    const x0 = g.nodes.length ? Math.min(...xs) : 0, y0 = g.nodes.length ? Math.max(...ys) + 220 : 0;
    const made = ex.nodes.map((layer) => { const n = { id: newId(g), type: layer.type, name: freshName(g, layer.type), x: x0 + layer.x, y: y0 + layer.y, params: { ...defaults(layer.type), ...layer.params } }; g.nodes.push(n); return n; });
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
  function openDrive(x, y, chop, node) {
    closeMenu();
    const g = G(), op = OPS[node.type];
    const nums = op.params.filter((param) => param.type === 'num' && !param.hidden);
    if (!nums.length) return;
    E.menu = h('div', { class: 'ctx' }, h('div', { class: 'ctxhead', style: `--c:${FAMC.CHOP}` }, h('span', { class: 'ctxname' }, `Which setting of ${nodeName(node)} should ${nodeName(chop)} change?`)),
      ...nums.map((p) => {
        const on = g.links.find((l) => l.to === node.id && l.param === p.k);
        return h('button', { class: 'ctxitem', onclick: () => { closeMenu(); g.links = g.links.filter((l) => !(l.to === node.id && l.param === p.k)); g.links.push({ from: chop.id, to: node.id, param: p.k }); save(true); drawLinks(); api.select(node.id); } },
          h('span', {}, p.label), on ? h('kbd', {}, nodeName(g.nodes.find((message) => message.id === on.from) || {})) : null);
      }));
    placeMenu(x, y);
  }
  function nodeMenu(x, y, node) {
    closeMenu();
    const g = G();
    const act = (label, fn, danger) => h('button', { class: 'ctxitem' + (danger ? ' danger' : ''), onclick: () => { closeMenu(); fn(); } }, h('span', {}, label));
    const list = [];
    list.push(act('Duplicate', () => { const c = JSON.parse(JSON.stringify(node)); c.id = newId(g); c.name = freshName(g, node.type); c.x += 30; c.y += 30; g.nodes.push(c); save(true); api.select(c.id); render(); }));
    list.push(act('Disconnect inputs', () => { g.links = g.links.filter((l) => l.to !== node.id || l.param); save(true); render(); }));
    if (g.links.some((l) => l.to === node.id && l.param)) list.push(act('Stop numbers changing its settings', () => { g.links = g.links.filter((l) => !(l.to === node.id && l.param)); save(true); render(); api.select(node.id); }));
    list.push(act('Copy', () => { if (!E.multi.has(node.id)) setSelectedId([node.id]); copySel(); }));
    if (node.type !== 'out' || outCount() > 1) list.push(h('div', { class: 'ctxsep' }), act(E.multi.size > 1 && E.multi.has(node.id) ? `Delete ${E.multi.size} boxes` : 'Delete', () => { if (!E.multi.has(node.id)) setSelectedId([node.id]); removeSelected(); }, true));
    E.menu = h('div', { class: 'ctx' }, h('div', { class: 'ctxhead', style: `--c:${FAMC[OPS[node.type].fam]}` }, h('span', { class: 'ctxname' }, nodeName(node)), h('span', { class: 'tag' }, OPS[node.type].kind)), ...list);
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
    const bounds = area.getBoundingClientRect();
    E.zoom = Math.max(0.3, Math.min(1.4, Math.min(bounds.width / (x1 - x0), bounds.height / (y1 - y0))));
    E.pan = [(bounds.width - (x1 - x0) * E.zoom) / 2 - x0 * E.zoom, (bounds.height - (y1 - y0) * E.zoom) / 2 - y0 * E.zoom];
    applyView();
  }

  // ---- selecting several boxes
  function markSel() { const one = api.selected(); for (const [id, b] of E.boxes) b.box.classList.toggle('on', E.multi.has(id) || id === one); }
  function setSelectedId(ids, focus) { E.multi = new Set(ids); api.select(focus !== undefined ? focus : ids.length === 1 ? ids[0] : null); markSel(); }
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
    try { localStorage.setItem('e3.nodesClip', clip); } catch (error) { /* too big */ }
    E.clip = clip;
  }
  function paste(at) {
    let clip = E.clip; try { clip = localStorage.getItem('e3.nodesClip') || clip; } catch (error) { /* use ours */ }
    if (!clip) return;
    const c = JSON.parse(clip), g = G(), map = new Map();
    const x0 = Math.min(...c.nodes.map((n) => n.x)), y0 = Math.min(...c.nodes.map((n) => n.y));
    const w = at || toWorld(E.mouse[0], E.mouse[1]);
    for (const node of c.nodes) { if (!OPS[node.type]) continue; const message = { ...JSON.parse(JSON.stringify(node)), id: newId(g), name: freshName(g, node.type), x: Math.round(w[0] + node.x - x0), y: Math.round(w[1] + node.y - y0) }; map.set(node.id, message.id); g.nodes.push(message); }
    for (const l of c.links) if (map.has(l.from) && map.has(l.to)) g.links.push({ ...l, from: map.get(l.from), to: map.get(l.to) });
    save(true); E.multi = new Set(map.values()); api.select(null); render();
  }
  function exportFile() {
    const g = G();
    const blob = new Blob([JSON.stringify({ engine3: 'node network', version: 1, graph: g }, null, 1)], { type: 'application/json' });
    const a = h('a', { href: URL.createObjectURL(blob), download: (api.name() || 'visual').replace(/[^\w\- ]+/g, '') + '.e3nodes' });
    document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }
  async function importFile(f) {
    let data; try { data = JSON.parse(await f.text()); } catch (error) { data = null; }
    const g = data && (data.graph || data);
    if (!g || !Array.isArray(g.nodes) || !Array.isArray(g.links) || !g.nodes.some((n) => OPS[n.type])) { if (api.ask) api.ask('That file is not a saved node network.'); return; }
    if (api.ask && !(await api.ask('Replace this network with the one in the file? Use File, Save to file first if you want to keep this one.', 'Replace'))) return;
    const cur = G();
    cur.nodes = g.nodes.filter((n) => OPS[n.type]); cur.links = g.links; cur.next = g.next || cur.nodes.length + 1;
    if (!cur.nodes.some((n) => n.type === 'out')) cur.nodes.push({ id: 'out', type: 'out', x: 600, y: 80, params: {} });
    E.multi.clear(); api.select(null); save(true); render(); fit();
  }

  // ---- pointer
  area.addEventListener('pointerdown', (event) => {
    closeMenu(); area.focus();
    if (event.button === 2) return;
    const port = event.target.closest('.ne-port'), box = event.target.closest('.ne-node');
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
      if (event.shiftKey || event.ctrlKey || event.metaKey) { const m = new Set(E.multi); if (api.selected()) m.add(api.selected()); if (m.has(n.id)) m.delete(n.id); else m.add(n.id); setSelectedId([...m], n.id); return; }
      if (!E.multi.has(n.id)) setSelectedId([n.id]); else { api.select(n.id); markSel(); }
      const w = toWorld(event.clientX, event.clientY);
      const group = g.nodes.filter((message) => E.multi.has(message.id)).map((m) => ({ m, off: [w[0] - m.x, w[1] - m.y] }));
      E.drag = { mode: 'move', n, group };
    } else if (event.button === 1 || E.space || event.altKey) { event.preventDefault(); E.drag = { mode: 'pan', x: event.clientX, y: event.clientY, pan: E.pan.slice() }; }
    else E.drag = { mode: 'box', x: event.clientX, y: event.clientY, add: event.shiftKey || event.ctrlKey || event.metaKey };
    if (E.drag) area.setPointerCapture(event.pointerId);
  });
  area.addEventListener('pointermove', (event) => {
    E.mouse = [event.clientX, event.clientY];
    const d = E.drag; if (!d) return;
    if (d.mode === 'pan') { E.pan = [d.pan[0] + event.clientX - d.x, d.pan[1] + event.clientY - d.y]; applyView(); }
    else if (d.mode === 'move') {
      const w = toWorld(event.clientX, event.clientY);
      for (const { m: message, off } of d.group) { message.x = Math.round(w[0] - off[0]); message.y = Math.round(w[1] - off[1]); const b = E.boxes.get(message.id); if (b) { b.box.style.left = message.x + 'px'; b.box.style.top = message.y + 'px'; } }
      d.moved = true; drawLinks();
    } else if (d.mode === 'box') {
      const bounds = area.getBoundingClientRect(), x0 = Math.min(d.x, event.clientX), y0 = Math.min(d.y, event.clientY);
      d.moved = d.moved || Math.abs(event.clientX - d.x) + Math.abs(event.clientY - d.y) > 4;
      Object.assign(marquee.style, { left: x0 - bounds.left + 'px', top: y0 - bounds.top + 'px', width: Math.abs(event.clientX - d.x) + 'px', height: Math.abs(event.clientY - d.y) + 'px' });
      marquee.hidden = !d.moved;
    }
    else if (d.mode === 'wire') { d.moved = true; drawLinks([d.a, toWorld(event.clientX, event.clientY)]); }
  });
  area.addEventListener('pointerup', (event) => {
    const d = E.drag; E.drag = null; if (!d) return;
    delete area.dataset.wire;
    if (d.mode === 'move' && d.moved) save(true);
    if (d.mode === 'box') {
      marquee.hidden = true;
      if (!d.moved) { if (!d.add) setSelectedId([]); return; }
      const a = toWorld(Math.min(d.x, event.clientX), Math.min(d.y, event.clientY)), b = toWorld(Math.max(d.x, event.clientX), Math.max(d.y, event.clientY));
      const hit = G().nodes.filter((node) => OPS[node.type] && node.x < b[0] && node.x + NW > a[0] && node.y < b[1] && node.y + HEAD + bodyH(opOf(node)) > a[1]).map((n) => n.id);
      const ids = d.add ? [...new Set([...E.multi, ...hit])] : hit;
      setSelectedId(ids);
      return;
    }
    if (d.mode === 'wire') {
      const el = document.elementFromPoint(event.clientX, event.clientY), port = el && el.closest('.ne-port.in'), box = el && el.closest('.ne-node');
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
      } else if (target && target.id !== d.from.id && kind === 'CHOP' && !insOf(target).includes('CHOP')) { drawLinks(); openDrive(event.clientX, event.clientY, d.from, target); }
      else if (target && target.id !== d.from.id) {   // dropped on an operator: use its first free input of the right kind
        const ks = insOf(target).map((t, k) => (t === kind ? k : -1)).filter((k) => k >= 0);
        const k = ks.find((j) => !g.links.some((l) => l.to === target.id && !l.param && (l.port | 0) === j)) ?? ks[0];
        if (k !== undefined) { g.links = g.links.filter((l) => !(l.to === target.id && !l.param && (l.port | 0) === k)); g.links.push({ from: d.from.id, to: target.id, port: k }); save(true); }
        else if (kind === 'CHOP') openDrive(event.clientX, event.clientY, d.from, target);
        drawLinks();
      } else if (d.moved && !box) { drawLinks(); openAdd(event.clientX, event.clientY, d.from); }
      else drawLinks();
    }
  });
  area.addEventListener('wheel', (event) => {
    event.preventDefault();
    const bounds = area.getBoundingClientRect(), mx = event.clientX - bounds.left, my = event.clientY - bounds.top;
    const z = Math.max(0.25, Math.min(2.5, E.zoom * (event.deltaY < 0 ? 1.1 : 1 / 1.1)));
    E.pan = [mx - (mx - E.pan[0]) * z / E.zoom, my - (my - E.pan[1]) * z / E.zoom]; E.zoom = z; applyView();
  }, { passive: false });
  area.addEventListener('contextmenu', (event) => {
    event.preventDefault();
    const box = event.target.closest('.ne-node');
    if (box) nodeMenu(event.clientX, event.clientY, G().nodes.find((x) => x.id === box.dataset.id));
    else openAdd(event.clientX, event.clientY, null);
  });
  area.addEventListener('dblclick', (event) => { if (!event.target.closest('.ne-node')) openAdd(event.clientX, event.clientY, null); });
  area.addEventListener('keydown', (event) => {
    if ((event.key === 'Delete' || event.key === 'Backspace') && (api.selected() || E.multi.size)) { event.preventDefault(); removeSelected(); }
    if (event.key === ' ') { E.space = true; area.classList.add('panning'); event.preventDefault(); }
    const mod = event.ctrlKey || event.metaKey, k = event.key.toLowerCase();
    if (mod && k === 'a') { event.preventDefault(); setSelectedId(G().nodes.map((n) => n.id)); }
    if (mod && k === 'c') { event.preventDefault(); copySel(); }
    if (mod && k === 'v') { event.preventDefault(); paste(); }
    if (mod && k === 'd') { event.preventDefault(); copySel(); const node = G().nodes.find((x) => E.multi.has(x.id) || x.id === api.selected()); if (node) paste([node.x + 30, node.y + 30]); }
    if (event.key === 'Tab') {
      event.preventDefault();
      const bounds = area.getBoundingClientRect(), inside = E.mouse[0] > bounds.left && E.mouse[0] < bounds.right && E.mouse[1] > bounds.top && E.mouse[1] < bounds.bottom;
      const at = inside ? E.mouse : [bounds.left + bounds.width / 2, bounds.top + bounds.height / 2];
      openAdd(at[0], at[1], null, toWorld(at[0], at[1]));
    }
  });
  area.addEventListener('keyup', (event) => { if (event.key === ' ') { E.space = false; area.classList.remove('panning'); } });
  const outside = (event) => { if (E.menu && !E.menu.contains(event.target)) closeMenu(); };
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
      for (const [id, b] of E.boxes) { const bounds = b.box.getBoundingClientRect(); if (bounds.right > ar.left && bounds.left < ar.right && bounds.bottom > ar.top && bounds.top < ar.bottom) seen.push(id); }
      const res = await api.thumbs(big ? vw : 0, big ? vw / 2 : 0, seen, tw, th);
      { const g = G(), outs = g.nodes.filter((n) => n.type === 'out'); viewNote.hidden = outs.some((o) => g.links.some((l) => l.to === o.id && !l.param)); }
      if (res && res.big) {
        const t = res.big; if (viewCv.width !== t.w) { viewCv.width = t.w; viewCv.height = t.h; }
        const ctx = viewCv.getContext('2d'), img = ctx.createImageData(t.w, t.h);
        for (let y = 0; y < t.h; y++) img.data.set(t.data.subarray((t.h - 1 - y) * t.w * 4, (t.h - y) * t.w * 4), y * t.w * 4);
        ctx.putImageData(img, 0, 0);
      }
      if (res && api.errors) api.errors(res.errors || {});
      if (res) for (const [id, b] of E.boxes) {
        const err = res.errors && res.errors[id];
        b.box.classList.toggle('err', !!err); b.box.title = err ? err.split('\nDetails:\n')[0] : '';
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
