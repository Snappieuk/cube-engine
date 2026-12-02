// The node editor for visual layers: operators as boxes, wired output to input, each showing a small live picture.
// Drag a box to move it. Drag from an output (right) to an input (left) to wire them; letting go on empty space
// offers operators to add there, already wired. Drag empty space to pan, scroll to zoom. Right-click for more.
import { OPS, OP_CATS, CODE_START } from './ops.js';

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
const NW = 176, TH = 88;   // box width and picture height, in editor units

// host: the element to fill. api: { graph(), save(graph, final), select(id), selected(), thumbs() -> Promise<{thumbs, errors}>, name() }
export function createNodeEditor(host, api) {
  const E = { pan: [40, 40], zoom: 1, drag: null, menu: null, boxes: new Map() };
  host.innerHTML = '';
  const area = h('div', { class: 'ne-area', tabindex: 0 });
  const world = h('div', { class: 'ne-world' });
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); svg.setAttribute('class', 'ne-links');
  world.append(svg);
  area.append(world);
  const title = h('span', { class: 'ne-title' });
  const bar = h('div', { class: 'ne-bar' }, title, h('span', { class: 'sp' }),
    h('button', { onclick: (e) => { const r = e.target.getBoundingClientRect(); openAdd(r.left, r.bottom + 4, null); } }, '+ Add'),
    h('button', { onclick: () => fit(), title: 'Show every node' }, 'Fit'));
  const tip = h('div', { class: 'ne-tip' }, 'Drag from an output (right) to an input (left) to wire. Let go on empty space to add a node there. Right-click for more.');
  host.append(bar, area, tip);

  const G = () => api.graph() || { nodes: [], links: [], next: 1 };
  const save = (final) => api.save(G(), final);
  const toWorld = (x, y) => { const r = area.getBoundingClientRect(); return [(x - r.left - E.pan[0]) / E.zoom, (y - r.top - E.pan[1]) / E.zoom]; };
  const applyView = () => { world.style.transform = `translate(${E.pan[0]}px, ${E.pan[1]}px) scale(${E.zoom})`; };

  function portPos(n, kind, k) {   // a port's centre, in editor units
    const op = OPS[n.type], ins = op.inputs || 0;
    if (kind === 'out') return [n.x + NW, n.y + 30 + TH / 2];
    return [n.x, n.y + 30 + (ins === 1 ? TH / 2 : TH * (k === 0 ? 0.3 : 0.7))];
  }
  const curve = (a, b) => { const dx = Math.max(40, Math.abs(b[0] - a[0]) * 0.5); return `M${a[0]},${a[1]} C${a[0] + dx},${a[1]} ${b[0] - dx},${b[1]} ${b[0]},${b[1]}`; };

  function render() {
    const g = G();
    title.textContent = api.name();
    for (const el of [...world.querySelectorAll('.ne-node')]) el.remove();
    E.boxes.clear();
    const sel = api.selected();
    for (const n of g.nodes) {
      const op = OPS[n.type]; if (!op) continue;
      const cv = h('canvas', { width: 128, height: 64, class: 'ne-pic' });
      const ins = Array.from({ length: op.inputs || 0 }, (_, k) => h('span', { class: 'ne-port in', 'data-k': k, style: `top:${30 + (op.inputs === 1 ? TH / 2 : TH * (k === 0 ? 0.3 : 0.7)) - 7}px`, title: op.inputs === 2 ? (k === 0 ? 'Input 1' : 'Input 2') : 'Input' }));
      const outp = n.type === 'out' ? null : h('span', { class: 'ne-port out', style: `top:${30 + TH / 2 - 7}px`, title: 'Output' });
      const box = h('div', { class: `ne-node cat-${op.cat}` + (n.id === sel ? ' on' : ''), style: `left:${n.x}px;top:${n.y}px;width:${NW}px`, 'data-id': n.id },
        h('div', { class: 'ne-head' }, h('span', {}, op.name), n.type === 'out' ? h('span', { class: 'ne-tag' }, 'canvas') : null),
        h('div', { class: 'ne-body', style: `height:${TH}px` }, cv), ...ins, outp);
      world.append(box);
      E.boxes.set(n.id, { box, cv });
    }
    drawLinks();
  }
  function drawLinks(temp) {
    const g = G(), byId = new Map(g.nodes.map((n) => [n.id, n]));
    let html = '';
    for (const l of g.links) {
      const a = byId.get(l.from), b = byId.get(l.to); if (!a || !b) continue;
      html += `<path d="${curve(portPos(a, 'out'), portPos(b, 'in', l.port | 0))}"/>`;
    }
    if (temp) html += `<path class="temp" d="${curve(temp[0], temp[1])}"/>`;
    svg.innerHTML = html;
  }

  // ---- adding nodes
  function addNode(type, x, y, from) {
    const g = G();
    const op = OPS[type];
    const n = { id: 'n' + (g.next || g.nodes.length + 1), type, x: Math.round(x), y: Math.round(y), params: Object.fromEntries((op.params || []).filter((p) => !p.hidden).map((p) => [p.k, p.type === 'code' ? CODE_START : p.def])) };
    g.next = (g.next || g.nodes.length + 1) + 1;
    g.nodes.push(n);
    if (from && (op.inputs || 0) > 0) {
      g.links.push({ from: from.id, to: n.id, port: 0 });
      // put it between the node and whatever that node fed
      const fed = g.links.filter((l) => l.from === from.id && l.to !== n.id);
      if (fed.length === 1 && type !== 'out') { fed[0].from = n.id; }
      // push the nodes downstream of the new one to its right so wires run forwards
      const down = new Set(), todo = [n.id];
      while (todo.length) { const id = todo.pop(); for (const l of g.links) if (l.from === id && !down.has(l.to)) { down.add(l.to); todo.push(l.to); } }
      const minX = Math.min(...g.nodes.filter((m) => down.has(m.id)).map((m) => m.x));
      const need = n.x + NW + 70 - minX;
      if (down.size && need > 0) for (const m of g.nodes) if (down.has(m.id)) m.x += need;
    }
    save(true); api.select(n.id); render();
  }
  function closeMenu() { if (E.menu) { E.menu.remove(); E.menu = null; } }
  function openAdd(x, y, from, at) {
    closeMenu();
    const pos = at || toWorld(x, y);
    const items = [];
    for (const [cat, label] of OP_CATS) {
      const list = Object.entries(OPS).filter(([, op]) => op.cat === cat && (!from || (op.inputs || 0) > 0));
      if (!list.length) continue;
      items.push(h('div', { class: 'ne-mcat' }, label));
      items.push(h('div', { class: 'ne-mgrid' }, list.map(([type, op]) => h('button', { onclick: () => { closeMenu(); addNode(type, pos[0], pos[1] - 40, from); } }, op.name))));
    }
    E.menu = h('div', { class: 'ctx ne-menu' }, h('div', { class: 'ctxhead' }, h('span', { class: 'ctxname' }, from ? 'Add after ' + OPS[from.type].name : 'Add a node')), ...items);
    document.body.append(E.menu);
    const r = E.menu.getBoundingClientRect();
    E.menu.style.left = Math.max(4, Math.min(x, innerWidth - r.width - 4)) + 'px';
    E.menu.style.top = Math.max(4, Math.min(y, innerHeight - r.height - 4)) + 'px';
  }
  function nodeMenu(x, y, n) {
    closeMenu();
    const g = G();
    const act = (label, fn, danger) => h('button', { class: 'ctxitem' + (danger ? ' danger' : ''), onclick: () => { closeMenu(); fn(); } }, h('span', {}, label));
    const list = [];
    if (n.type !== 'out') list.push(act('Duplicate', () => { const c = JSON.parse(JSON.stringify(n)); c.id = 'n' + (g.next || g.nodes.length + 1); g.next = (g.next || 1) + 1; c.x += 30; c.y += 30; g.nodes.push(c); save(true); api.select(c.id); render(); }));
    list.push(act('Disconnect inputs', () => { g.links = g.links.filter((l) => l.to !== n.id); save(true); render(); }));
    if (n.type !== 'out') list.push(h('div', { class: 'ctxsep' }), act('Delete', () => removeNode(n.id), true));
    E.menu = h('div', { class: 'ctx' }, h('div', { class: 'ctxhead' }, h('span', { class: 'ctxname' }, OPS[n.type].name)), ...list);
    document.body.append(E.menu);
    E.menu.style.left = x + 'px'; E.menu.style.top = y + 'px';
  }
  function removeNode(id) {
    const g = G(), n = g.nodes.find((x) => x.id === id);
    if (!n || n.type === 'out') return;
    // join what fed it to what it fed, so deleting a filter keeps the chain going
    const inL = g.links.find((l) => l.to === id && (l.port | 0) === 0), outs = g.links.filter((l) => l.from === id);
    g.links = g.links.filter((l) => l.to !== id && l.from !== id);
    if (inL) for (const o of outs) g.links.push({ from: inL.from, to: o.to, port: o.port });
    g.nodes = g.nodes.filter((x) => x.id !== id);
    if (api.selected() === id) api.select(null);
    save(true); render();
  }
  function fit() {
    const g = G(); if (!g.nodes.length) return;
    const xs = g.nodes.map((n) => n.x), ys = g.nodes.map((n) => n.y);
    const x0 = Math.min(...xs) - 40, y0 = Math.min(...ys) - 40, x1 = Math.max(...xs) + NW + 40, y1 = Math.max(...ys) + TH + 80;
    const r = area.getBoundingClientRect();
    E.zoom = Math.max(0.3, Math.min(1.4, Math.min(r.width / (x1 - x0), r.height / (y1 - y0))));
    E.pan = [(r.width - (x1 - x0) * E.zoom) / 2 - x0 * E.zoom, (r.height - (y1 - y0) * E.zoom) / 2 - y0 * E.zoom];
    applyView();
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
        const k = +port.dataset.k, l = g.links.find((x) => x.to === n.id && (x.port | 0) === k);
        if (l) { g.links = g.links.filter((x) => x !== l); const from = g.nodes.find((x) => x.id === l.from); E.drag = { mode: 'wire', from, a: portPos(from, 'out'), moved: true }; save(false); drawLinks(); }
      }
    } else if (box) {
      const n = g.nodes.find((x) => x.id === box.dataset.id);
      if (api.selected() !== n.id) { api.select(n.id); for (const [id, b] of E.boxes) b.box.classList.toggle('on', id === n.id); }
      const w = toWorld(e.clientX, e.clientY);
      E.drag = { mode: 'move', n, off: [w[0] - n.x, w[1] - n.y], box };
    } else E.drag = { mode: 'pan', x: e.clientX, y: e.clientY, pan: E.pan.slice() };
    if (E.drag) area.setPointerCapture(e.pointerId);
  });
  area.addEventListener('pointermove', (e) => {
    const d = E.drag; if (!d) return;
    if (d.mode === 'pan') { E.pan = [d.pan[0] + e.clientX - d.x, d.pan[1] + e.clientY - d.y]; applyView(); }
    else if (d.mode === 'move') { const w = toWorld(e.clientX, e.clientY); d.n.x = Math.round(w[0] - d.off[0]); d.n.y = Math.round(w[1] - d.off[1]); d.box.style.left = d.n.x + 'px'; d.box.style.top = d.n.y + 'px'; d.moved = true; drawLinks(); }
    else if (d.mode === 'wire') { d.moved = true; drawLinks([d.a, toWorld(e.clientX, e.clientY)]); }
  });
  area.addEventListener('pointerup', (e) => {
    const d = E.drag; E.drag = null; if (!d) return;
    if (d.mode === 'move' && d.moved) save(true);
    if (d.mode === 'wire') {
      const el = document.elementFromPoint(e.clientX, e.clientY), port = el && el.closest('.ne-port.in'), box = el && el.closest('.ne-node');
      const g = G();
      if (port && box && box.dataset.id !== d.from.id) {
        const k = +port.dataset.k;
        g.links = g.links.filter((l) => !(l.to === box.dataset.id && (l.port | 0) === k));
        g.links.push({ from: d.from.id, to: box.dataset.id, port: k });
        save(true); drawLinks();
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
  area.addEventListener('keydown', (e) => { if ((e.key === 'Delete' || e.key === 'Backspace') && api.selected()) { e.preventDefault(); removeNode(api.selected()); } });
  const outside = (e) => { if (E.menu && !E.menu.contains(e.target)) closeMenu(); };
  addEventListener('pointerdown', outside, true);

  // ---- live pictures
  let busy = false;
  const timer = setInterval(async () => {
    if (busy || !host.isConnected || host.offsetParent === null) return;
    busy = true;
    try {
      const res = await api.thumbs();
      if (res) for (const [id, b] of E.boxes) {
        const t = res.thumbs[id], err = res.errors && res.errors[id];
        b.box.classList.toggle('err', !!err); b.box.title = err || '';
        if (!t) continue;
        const ctx = b.cv.getContext('2d'), img = ctx.createImageData(t.w, t.h);
        for (let y = 0; y < t.h; y++) img.data.set(t.data.subarray((t.h - 1 - y) * t.w * 4, (t.h - y) * t.w * 4), y * t.w * 4);   // the picture comes upside down
        if (b.cv.width !== t.w) { b.cv.width = t.w; b.cv.height = t.h; }
        ctx.putImageData(img, 0, 0);
      }
    } catch (err) { /* the preview is not ready */ }
    busy = false;
  }, 300);

  applyView(); render();
  setTimeout(fit, 30);
  return { render, fit, destroy: () => { clearInterval(timer); removeEventListener('pointerdown', outside, true); closeMenu(); host.innerHTML = ''; } };
}
