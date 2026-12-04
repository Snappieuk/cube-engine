// Engine³ control panel: library, canvas editor with live preview, layers, sessions, node editor and settings.
import { h } from './dom.js';
import { createPerformanceLog, createPerformanceView, softwareDrawn } from './perfview.js';
import { createNodeEditor } from './nodeeditor.js';
import { OPS, FAMS, nodeName, graphFromVisual, MAT_CODE, CODE_START } from './ops.js';
import { LAYOUTS, contentUrl, newId, mergeConfig, eyeOf, surfacePx, autoAssign, screenInfo, matchScreen,
  canvasDims, presets, layerFromItem, MODEL_DEFAULTS, PERF, panoCoverage, youtubeId, resolveProj,
  rigOf, rigNames, rigMaster, surfLabel, presetKeys, tiledFractions, rigToSurfs, surfAxes, surfBand, halfCubeTemplate, groupSubs, inStep, MODEL_EXT , patchPoint, mapHandles, moveMapHandle, patchOutline, bowsAreFlat, BOW_POSITIONS, canvasDir, roomTextCovers, roomTextMoved } from './shared.js';
import { GETTING_STARTED, LAYER_HELP, SHORTCUTS } from './help.js';

const chan = new BroadcastChannel('cube-engine');
// Engine³ runs inside its desktop app. Opened anywhere else (a browser on this PC), the panel says so and stops.
const SHELL = !!(window.cubeShell && window.cubeShell.isShell);
let shellInfo = null;
const $ = (id) => document.getElementById(id);
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const fmt = (s) => { s = Math.max(0, Math.floor(s || 0)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

// ------------------------------------------------------------ state
let cfg = mergeConfig({});
let library = [];
let status = null;           // latest status from the wall window
let lastSeen = 0;
let layers = [];             // index 0 = back, last = front
let sel = null;              // selected layer id
let filter = '';
let sessionName = '';
const GROUPS = [['3d', '3D models'], ['360', '360° videos and images'], ['youtube', 'YouTube'], ['flat', 'Flat videos and images'], ['slides', 'Slides'],
  ['web', 'Web pages'], ['cube', 'Cube builds'], ['visuals', 'Visuals'], ['', 'Other']];
const selLayer = () => layers.find((l) => l.id === sel) || null;
let pstatus = {};   // what the preview has loaded, used while the canvas window is closed
const lstat = (id) => (outputOpen() && status && status.layers && status.layers[id]) || pstatus[id] || {};
const outputOpen = () => status && lastSeen > 0 && Date.now() - lastSeen < 8000;   // a busy canvas may report late
const kindOf = (l) => (l.type === 'auto' ? lstat(l.id).kind || 'auto'
  : l.type === 'youtube' ? (l.as === 'flat' ? 'flat' : 'pano')
  : l.type === 'camera' || l.type === 'screen' ? (l.as === 'pano' ? 'pano' : 'flat')
  : l.type === 'text' ? (l.place === 'room' ? 'pano' : 'flat')
  : l.type === 'colour' ? 'flat'
  : l.type === 'visual' ? ((l.visual || {}).fill === 'box' ? 'flat' : 'pano')
  : l.type === 'web' && l.as === 'pano' && (lstat(l.id).loaded ? lstat(l.id).kind === 'pano' : l.view === '360') ? 'pano' : l.type);

// ------------------------------------------------------------ pushing state + persistence
let saveTimer = null;
function saveConfig() {
  noteChange();
  clearTimeout(saveTimer);
  $('saved').textContent = 'Saving…';
  saveTimer = setTimeout(async () => {
  if (!SHELL) { document.body.innerHTML = '<p style="font:14px Segoe UI,sans-serif;color:#aaa;padding:40px">Open Engine³ from its desktop app. Phones and tablets on the network can use the remote at /remote.</p>'; return; }
    try {
      cfg.canvas = { layers, cues };
      await fetch('/api/config', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(cfg) });
      $('saved').textContent = 'Saved';
    } catch (e) { $('saved').textContent = 'Could not save (is the engine server running?)'; }
  }, 500);
}
async function saveNow() {
  clearTimeout(saveTimer);
  cfg.canvas = { layers, cues };
  try { await fetch('/api/config', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(cfg) }); $('saved').textContent = 'Saved'; } catch (e) { /* ignore */ }
}
// the desktop app re-creates its canvas window when the layout, displays or performance change
let reopenT = null;
function reopenCanvasSoon() {
  clearTimeout(reopenT);
  reopenT = setTimeout(async () => { const st = await window.cubeShell.canvasState(); if (st.open) { await saveNow(); window.cubeShell.refreshCanvas(); } }, 600);
}
// ------------------------------------------------------------ undo
// Three separate histories, so undoing never mixes them: the canvas content (layers, node networks included),
// the settings, and the library (renames, moves and deletes). Ctrl+Z undoes whichever belongs to the tab on show:
// settings on Settings, the library on Content, and the canvas content on Canvas and Nodes.
const undo = { content: { past: [], future: [], last: null }, layout: { past: [], future: [], last: null }, t: 0, busy: false };
const snapOf = {
  content: () => JSON.stringify(layers),
  layout: () => { const { canvas, ...rest } = cfg; return JSON.stringify(rest); },   // eslint-disable-line no-unused-vars
};
function undoBaseline() { for (const k of ['content', 'layout']) undo[k].last = snapOf[k](); }
function noteChange() {
  if (undo.busy) return;
  clearTimeout(undo.t);
  undo.t = setTimeout(() => {
    for (const k of ['content', 'layout']) {
      const u = undo[k], now = snapOf[k]();
      if (u.last === null) { u.last = now; continue; }
      if (now === u.last) continue;
      u.past.push(u.last); if (u.past.length > 100) u.past.shift();
      u.future = []; u.last = now;
    }
  }, 350);
}
function restoreState(k, json) {
  const st = JSON.parse(json);
  undo.busy = true;
  undo[k].last = json;
  if (k === 'content') {
    layers = st;
    if (!layers.find((l) => l.id === sel)) sel = null;
    chan.postMessage({ t: 'state', layers: shown() });
    saveConfig();
    renderLayers(); renderProps();
    if (nodeEd) { if (layers.some((l) => l.id === nodeEdFor)) nodeEd.render(); else showTab('canvas'); }
  } else {
    Object.assign(cfg, st);
    chan.postMessage({ t: 'cfg', cfg: { ...cfg, canvas: { layers } } });
    saveConfig(); reopenCanvasSoon();      // the canvas window moves to the restored displays
    sizePreview(); drawPreview(); roomSync();
    if ($('page-setup').style.display !== 'none') renderSetup(); else renderRoomProps();
  }
  undo.busy = false;
}
// the library's history: each step knows how to undo and redo itself on disk
const libHist = { past: [], future: [] };
function libDone(step) { libHist.past.push(step); if (libHist.past.length > 50) libHist.past.shift(); libHist.future = []; }
async function libStep(dir) {
  const from = dir < 0 ? libHist.past : libHist.future, to = dir < 0 ? libHist.future : libHist.past;
  const step = from.pop(); if (!step) return;
  try { await (dir < 0 ? step.undo() : step.redo()); to.push(step); await loadLibrary(); impStatus((dir < 0 ? 'Undone: ' : 'Redone: ') + step.label + '.'); }
  catch (e) { impStatus((dir < 0 ? 'Could not undo: ' : 'Could not redo: ') + (e.message || e), true); }
}
function undoStep(dir, area) {
  if (!area && $('page-content').style.display !== 'none') { libStep(dir); return; }
  const k = area || ($('page-setup').style.display !== 'none' || $('page-help').style.display !== 'none' ? 'layout' : 'content');
  const u = undo[k];
  clearTimeout(undo.t);
  // first catch up with anything not recorded yet
  for (const kk of ['content', 'layout']) { const v = undo[kk], now = snapOf[kk](); if (v.last !== null && now !== v.last) { v.past.push(v.last); v.future = []; v.last = now; } }
  const from = dir < 0 ? u.past : u.future, to = dir < 0 ? u.future : u.past;
  if (!from.length) return;
  to.push(u.last);
  restoreState(k, from.pop());
  if (k === 'layout' && roomCheck) renderHelp();
}
addEventListener('keydown', (e) => {
  if (!(e.ctrlKey || e.metaKey)) return;
  const t = e.target;
  if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
  const k = e.key.toLowerCase();
  if (k === 'z' && !e.shiftKey) { e.preventDefault(); undoStep(-1); }
  else if (k === 'y' || (k === 'z' && e.shiftKey)) { e.preventDefault(); undoStep(1); }
});
// ---- tooltips: quicker and easier to read than the system ones. "HEADING|text" shows a heading line.
const tipEl = h('div', { id: 'tip', role: 'tooltip' });
document.body.append(tipEl);
let tipT = null, tipFor = null;
function hideTip() { clearTimeout(tipT); tipT = null; tipFor = null; tipEl.classList.remove('on'); }
addEventListener('pointerover', (e) => {
  const el = e.target.closest && e.target.closest('[title],[data-tip]');
  if (!el || el.dataset.tipoff) { if (!el) hideTip(); return; }
  if (el.hasAttribute('title')) { el.dataset.tip = el.getAttribute('title'); el.removeAttribute('title'); }
  if (el === tipFor) return;
  hideTip(); if (!(el.dataset.tip || '').trim()) return; tipFor = el;
  tipT = setTimeout(() => {
    if (tipFor !== el || !el.isConnected) return;
    const [head, body] = el.dataset.tip.includes('|') ? el.dataset.tip.split('|') : ['', el.dataset.tip];
    tipEl.replaceChildren(...(head ? [h('b', {}, head)] : []), h('span', {}, body));
    tipEl.classList.add('on');
    const r = el.getBoundingClientRect(), t = tipEl.getBoundingClientRect();
    const below = r.bottom + 8 + t.height < innerHeight;
    tipEl.style.left = clamp(r.left + r.width / 2 - t.width / 2, 6, innerWidth - t.width - 6) + 'px';
    tipEl.style.top = (below ? r.bottom + 8 : r.top - t.height - 8) + 'px';
  }, 420);
});
addEventListener('pointerout', (e) => { if (tipFor && (!e.relatedTarget || !tipFor.contains(e.relatedTarget))) hideTip(); });
addEventListener('pointerdown', hideTip, true);
addEventListener('wheel', hideTip, { passive: true, capture: true });
// Delete removes the selected layer when the layers list or the preview has the focus
addEventListener('keydown', (e) => {
  if (e.key !== 'Delete' || !sel) return;
  const t = e.target;
  if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
  const onCanvasTab = $('page-canvas') && $('page-canvas').style.display !== 'none';
  if ((t && t.closest && t.closest('#layers')) || (t === document.body && onCanvasTab)) { e.preventDefault(); removeLayer(sel); }
});
function pushCfg() { noteChange(); if (!cfg.roomManual) cfg.room = mergeConfig(cfg).room; chan.postMessage({ t: 'cfg', cfg: { ...cfg, canvas: { layers } } }); saveConfig(); reopenCanvasSoon(); try { roomSync(); } catch (e) { /* not set up yet */ } }   // both 3D views follow every change
function pushLayers(rerender = true) {
  noteChange();
  chan.postMessage({ t: 'state', layers: shown() });
  saveConfig();
  if (rerender) { renderLayers(); renderProps(); }
}
function updateLayer(id, patch, rerender = false) {
  const l = layers.find((x) => x.id === id);
  if (!l) return;
  for (const [k, v] of Object.entries(patch)) {
    if (k === 'model') l.model = { ...MODEL_DEFAULTS, ...(l.model || {}), ...v }; else l[k] = v;
  }
  pushLayers(rerender);
}

// ------------------------------------------------------------ the canvas window
let detected = null;
async function screenDetails() { const list = await window.cubeShell.displays(); detected = list; return { screens: list }; }
async function openOutput() {
  const sd = await screenDetails();
  let note = '';
  if (cfg.layout === 'span' && !rigNames(cfg).every((s) => matchScreen(sd.screens, cfg.screens[s]))) {
    const a = autoAssign(sd.screens, cfg);
    if (a) { cfg.screens = a; chan.postMessage({ t: 'cfg', cfg: { ...cfg, canvas: { layers } } }); note = 'Displays were assigned automatically. Check them in Settings. '; }
    else note = `Fewer than ${rigNames(cfg).length} displays were found, so the canvas opened as a normal window. Assign the displays in Settings. `;
  }
  await saveNow();
  await window.cubeShell.openCanvas();
  $('outnote').textContent = note;
  if ($('page-setup').style.display !== 'none') renderSetup();
}
// the canvas is gone: say so straight away, so the status and the preview do not wait to notice
function canvasGone() { lastSeen = 0; live.copies.clear(); perfLog.closed(); perfView.refresh(); chan.postMessage({ t: 'canvasBye' }); renderHeader(); }
function closeOutputs() { window.cubeShell.closeCanvas(); canvasGone(); }

// ------------------------------------------------------------ library
async function loadLibrary() {
  try { const r = await fetch('/api/library', { cache: 'no-store' }); library = (await r.json()).items || []; } catch (e) { library = []; }
  renderLibrary();
}
function groupOf(it) { const f = (it.folder || '').toLowerCase(); return GROUPS.some((g) => g[0] === f) ? f : ''; }
const BADGE = { model: ['3D', 'b-model'], pano: ['360', 'b-pano'], flat: ['FLAT', 'b-flat'], slides: ['SLIDES', 'b-slides'], web: ['WEB', 'b-web'], web360: ['360 PAGE', 'b-pano'], youtube: ['YOUTUBE', 'b-pano'], cube: ['BUILD', 'b-cube'], visual: ['VISUAL', 'b-visual'], auto: ['MEDIA', 'b-flat'] };
const TYPE_BADGE = { visual: ['VISUAL', 'b-visual'], web360: ['360 PAGE', 'b-pano'], text: ['TEXT', 'b-text'], colour: ['COLOUR', 'b-colour'], camera: ['CAMERA', 'b-live'], screen: ['SCREEN', 'b-live'], youtube: ['YOUTUBE', 'b-pano'] };
const famOf = (k, media, type) => (TYPE_BADGE[type] || (k === 'flat' && media === 'slides' ? BADGE.slides : BADGE[k] || BADGE.auto));
// sections start closed: this remembers the ones opened
let libOpen = new Set();
try { libOpen = new Set(JSON.parse(localStorage.getItem('cubeLibOpen') || '[]')); } catch (e) { /* ignore */ }
function renderLibrary() {
  const box = $('library');
  box.innerHTML = '';
  const q = filter.trim().toLowerCase();
  let n = 0;
  for (const [key, title] of GROUPS) {
    const items = library.filter((it) => groupOf(it) === key && (!q || it.name.toLowerCase().includes(q)));
    if (!items.length) continue;
    const shut = !q && !libOpen.has(key);     // a search opens every section
    box.append(h('button', { class: 'ghead' + (shut ? ' shut' : ''), title: shut ? 'Show this section' : 'Hide this section',
      onclick: () => { if (libOpen.has(key)) libOpen.delete(key); else libOpen.add(key); try { localStorage.setItem('cubeLibOpen', JSON.stringify([...libOpen])); } catch (e) { /* ignore */ } renderLibrary(); } },
    h('span', { class: 'tw' }, shut ? '▸' : '▾'), title, h('span', { class: 'gn' }, String(items.length))));
    if (shut) { n += items.length; continue; }
    for (const it of items) {
      n++;
      const [bt, bc] = BADGE[it.kind] || [it.media === 'video' ? 'VIDEO' : 'IMAGE', 'b-flat'];
      box.append(h('div', { class: 'item ' + bc, title: it.id, oncontextmenu: (e) => { e.preventDefault(); openItemMenu(e.clientX, e.clientY, it); } },
        h('button', { class: 'iname', onclick: () => showItem(it), title: 'Show on its own' }, it.name),
        h('span', { class: 'tag' }, bt),
        h('button', { class: 'add', onclick: () => addItem(it), title: 'Add as a new layer on top' }, '+')));
    }
  }
  if (!n) box.append(h('div', { class: 'empty' }, library.length ? 'Nothing matches that search.' : 'The content folder is empty. Add files, then press Refresh.'));
  if ($('page-content').style.display !== 'none') renderBrowser();
}

// ------------------------------------------------------------ content browser
let cbFolder = 'all', cbSel = null, cbQuery = '';
const MOVE_TO = [['360', '360°'], ['flat', 'Flat'], ['slides', 'Slides'], ['3d', '3D models'], ['web', 'Web pages'], ['cube', 'Cube builds'], ['visuals', 'Visuals']];
const fmtSize = (b) => (!b ? '' : b < 1024 * 1024 ? Math.max(1, Math.round(b / 1024)) + ' KB' : b < 1024 ** 3 ? (b / 1024 / 1024).toFixed(b < 10 * 1024 * 1024 ? 1 : 0) + ' MB' : (b / 1024 ** 3).toFixed(1) + ' GB');
const fmtDate = (t) => (t ? new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '');
function typeName(it) {
  return { model: '3D model', pano: '360°', web360: '360 web page', youtube: 'YouTube', flat: 'Flat', slides: 'Slides', web: 'Web page', cube: 'Cube build', visual: 'Visual' }[it.kind]
    || (it.media === 'video' ? 'Video' : 'Picture');
}
// thumbnails: made once in this window, then kept by the server
const thumbMem = new Map();
let thumbBusy = 0;
const thumbQueue = [];
function thumbFor(it, img) {
  if (it.kind === 'youtube' && it.yt) { img.src = `https://i.ytimg.com/vi/${it.yt}/mqdefault.jpg`; return; }
  if (it.thumb) { img.src = contentUrl(it.thumb) + '?v=' + (it.mtime || 0); return; }
  const src = it.kind === 'slides' ? it.files && it.files[0] : it.src;
  if (!src || !(it.media === 'image' || it.media === 'video')) return;
  const key = it.id + '#' + (it.mtime || 0);
  if (thumbMem.has(key)) { img.src = thumbMem.get(key); return; }
  img.onerror = () => { img.onerror = null; img.removeAttribute('src'); thumbQueue.push({ it, img, src, key }); pumpThumbs(); };
  img.src = `/api/thumb?id=${encodeURIComponent(it.id)}&v=${it.mtime || 0}`;
}
async function pumpThumbs() {
  while (thumbBusy < 2 && thumbQueue.length) {
    const job = thumbQueue.shift();
    thumbBusy++;
    makeThumb(job).finally(() => { thumbBusy--; pumpThumbs(); });
  }
}
async function makeThumb({ it, img, src, key }) {
  const c = document.createElement('canvas'); c.width = 480; c.height = 270;
  const g = c.getContext('2d');
  const url = contentUrl(src);
  try {
    let drawn = null;
    if (it.media === 'video') {
      const v = document.createElement('video'); v.muted = true; v.preload = 'auto'; v.src = url;
      await new Promise((res, rej) => { v.onloadedmetadata = res; v.onerror = rej; setTimeout(rej, 15000); });
      v.currentTime = Math.min(2, (v.duration || 4) * 0.1);
      await new Promise((res, rej) => { v.onseeked = res; v.onerror = rej; setTimeout(res, 8000); });
      drawn = [v, v.videoWidth, v.videoHeight];
    } else {
      const bmp = await createImageBitmap(await (await fetch(url)).blob());
      drawn = [bmp, bmp.width, bmp.height];
    }
    const [el, w, hh] = drawn;
    const sc = Math.max(c.width / w, c.height / hh);           // cover the card
    g.fillStyle = '#000'; g.fillRect(0, 0, c.width, c.height);
    g.drawImage(el, (c.width - w * sc) / 2, (c.height - hh * sc) / 2, w * sc, hh * sc);
    if (el.close) el.close();
    const blob = await new Promise((res) => c.toBlob(res, 'image/jpeg', 0.82));
    const local = URL.createObjectURL(blob);
    thumbMem.set(key, local);
    if (img.isConnected) img.src = local;
    fetch(`/api/thumb?id=${encodeURIComponent(it.id)}`, { method: 'POST', body: blob }).catch(() => {});
  } catch (e) { /* leave the placeholder */ }
}
function cbItems() {
  const q = cbQuery.trim().toLowerCase();
  let list = library.filter((it) => (cbFolder === 'all' || groupOf(it) === cbFolder) && (!q || it.name.toLowerCase().includes(q) || it.id.toLowerCase().includes(q)));
  const sort = $('cbsort').value;
  if (sort === 'new') list = list.sort((a, b) => (b.mtime || 0) - (a.mtime || 0));
  else if (sort === 'size') list = list.sort((a, b) => (b.size || 0) - (a.size || 0));
  else list = list.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }));
  return list;
}
function renderBrowser() {
  const nav = $('cbfolders');
  nav.innerHTML = '';
  nav.append(h('div', { class: 'fh' }, 'Folders'));
  const count = (k) => (k === 'all' ? library.length : library.filter((it) => groupOf(it) === k).length);
  for (const [k, title] of [['all', 'All content'], ...GROUPS]) {
    if (k === '' && !count('')) continue;
    nav.append(h('button', { class: cbFolder === k ? 'on' : '', onclick: () => { cbFolder = k; renderBrowser(); } }, title, h('span', { class: 'n' }, String(count(k)))));
  }
  nav.append(h('div', { class: 'fh' }, 'Get more'),
    h('button', { class: cbFolder === '@samples' ? 'on' : '', onclick: () => { cbFolder = '@samples'; renderBrowser(); } }, 'Sample content'),
    h('button', { class: cbFolder === '@bin' ? 'on' : '', onclick: () => { cbFolder = '@bin'; renderBrowser(); } }, 'Recently deleted'));
  const grid = $('cbgrid');
  grid.innerHTML = '';
  if (cbFolder === '@samples') { renderSamples(grid); return; }
  if (cbFolder === '@bin') { renderBin(grid); return; }
  const list = cbItems();
  if (!list.length) grid.append(h('div', { class: 'cbempty' }, library.length ? 'Nothing here. Try another folder or search.' : 'No content yet. Press "+ Add" or drag files onto this window.'));
  for (const it of list) {
    const [bt, bc] = BADGE[it.kind] || [it.media === 'video' ? 'VIDEO' : 'IMAGE', 'b-flat'];
    const img = h('img', { alt: '', draggable: 'false' });
    const ph = h('span', { class: 'ph' }, it.kind === 'model' ? (it.fmt || '3D').toUpperCase() : it.kind === 'web' ? (it.url ? 'LINK' : 'HTML') : it.kind === 'cube' ? 'BUILD' : '');
    img.addEventListener('load', () => { img.classList.add('ok'); ph.remove(); });
    const card = h('div', { class: 'card' + (cbSel === it.id ? ' on' : ''), title: it.id,
      onclick: () => { cbSel = it.id; grid.querySelectorAll('.card.on').forEach((x) => x.classList.remove('on')); card.classList.add('on'); renderCbInfo(); },
      ondblclick: () => showItem(it),
      oncontextmenu: (e) => { e.preventDefault(); cbSel = it.id; renderBrowser(); renderCbInfo(); openItemMenu(e.clientX, e.clientY, it); } },
    h('div', { class: 'thumb ' + bc }, ph, img, h('span', { class: 'bd' }, bt)),
    h('div', { class: 'cn' }, it.name),
    h('div', { class: 'cm' }, [typeName(it), it.kind === 'slides' && it.files ? it.files.length + ' slides' : '', fmtSize(it.size), fmtDate(it.mtime)].filter(Boolean).join(', ')));
    grid.append(card);
    thumbFor(it, img);
  }
  renderCbInfo();
}
// Recently deleted: Engine³'s bin, kept for 30 days
async function renderBin(grid) {
  $('cbinfo').innerHTML = '';
  $('cbinfo').append(h('div', { class: 'empty' }, 'Deleted content stays here for 30 days. Put it back to return it to its folder in the library.'));
  let items = [];
  try { items = (await (await fetch('/api/bin', { cache: 'no-store' })).json()).items || []; } catch (e) { /* none */ }
  if (cbFolder !== '@bin') return;
  grid.innerHTML = '';
  if (!items.length) { grid.append(h('div', { class: 'cbempty' }, 'Nothing has been deleted.')); return; }
  grid.append(h('div', { class: 'cbgroup' }, h('b', {}, `${items.length} deleted`),
    h('button', { onclick: async () => {
      if (!await ask('Empty the bin? Everything in it is deleted for good and cannot be put back.', { ok: 'Empty bin' })) return;
      await fetch('/api/bin/empty', { method: 'POST', body: '{}' }); renderBrowser();
    } }, 'Empty bin')));
  for (const it of items) {
    const when = new Date(it.at), days = Math.floor((Date.now() - it.at) / 864e5);
    grid.append(h('div', { class: 'card sample' },
      h('div', { class: 'cn' }, it.name),
      h('div', { class: 'sd' }, `From ${it.from.includes('/') ? it.from.split('/')[0] : 'the library'}, deleted ${days ? days + (days === 1 ? ' day' : ' days') + ' ago' : 'today at ' + when.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}.`),
      h('div', { class: 'sa' }, h('button', { class: 'primary', onclick: async () => {
        try { await binRestore(it.id); await loadLibrary(); impStatus(`"${it.name}" is back in the library.`); renderBrowser(); } catch (e) { impStatus(e.message, true); }
      } }, 'Put back'))));
  }
}
// Sample content: ready-made items listed in the Engine³ repo, downloaded into the library when added
let sampleCache = null;
async function renderSamples(grid) {
  $('cbinfo').innerHTML = '';
  $('cbinfo').append(h('div', { class: 'empty' }, 'Ready-made content to try on the screens. Adding one downloads it into your library, where it stays and works without the internet.'));
  if (!sampleCache) {
    grid.append(h('div', { class: 'cbempty' }, 'Loading the sample list…'));
    try { const r = await fetch('/api/samples'); sampleCache = await r.json(); } catch (e) { sampleCache = { ok: false, error: String(e) }; }
    if (cbFolder !== '@samples') return;
    grid.innerHTML = '';
  }
  if (!sampleCache.ok) {
    grid.append(h('div', { class: 'cbempty' }, (sampleCache.error || 'The sample list could not be loaded.') + ' ', h('button', { onclick: () => { sampleCache = null; renderBrowser(); } }, 'Try again')));
    sampleCache = null;
    return;
  }
  const q = cbQuery.trim().toLowerCase();
  for (const g of sampleCache.groups) {
    const items = sampleCache.items.filter((it) => it.group === g.id && (!q || (it.name + ' ' + it.desc).toLowerCase().includes(q)));
    if (!items.length) continue;
    grid.append(h('div', { class: 'cbgroup' }, h('b', {}, g.title), g.desc ? h('span', {}, g.desc) : null));
    for (const it of items) {
      const [bt, bc] = BADGE[it.kind] || BADGE.auto;
      const img = h('img', { alt: '', draggable: 'false' });
      img.addEventListener('load', () => img.classList.add('ok'));
      if (it.thumbUrl) img.src = it.thumbUrl;
      const btn = h('button', { class: it.have ? '' : 'primary' }, it.have ? 'Show on canvas' : 'Add to library');
      btn.addEventListener('click', async (e) => {
        e.stopPropagation();
        if (it.have) { const x = library.find((y) => y.id === it.folder + '/' + it.save); if (x) showItem(x); return; }
        btn.disabled = true; btn.textContent = 'Downloading…';
        const poll = setInterval(async () => {
          try { const pr = await (await fetch('/api/samples/progress?id=' + encodeURIComponent(it.id), { cache: 'no-store' })).json(); if (pr.got) btn.textContent = pr.total ? `Downloading ${Math.floor(pr.got / pr.total * 100)}%` : `Downloading ${fmtSize(pr.got)}`; } catch (e) { /* next time */ }
        }, 400);
        try {
          const r = await fetch('/api/samples/add', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: it.id }) });
          clearInterval(poll);
          const j = await r.json(); if (!j.ok) throw new Error(j.error || 'The download failed.');
          it.have = true; await loadLibrary();
          impStatus(`${it.name} is in the library now.`);
          btn.disabled = false; btn.className = ''; btn.textContent = 'Show on canvas';
        } catch (err) { clearInterval(poll); btn.disabled = false; btn.textContent = 'Add to library'; impStatus(`${it.name}: ${err.message || err}`, true); }
      });
      grid.append(h('div', { class: 'card sample', title: it.desc },
        h('div', { class: 'thumb ' + bc }, h('span', { class: 'ph' }, it.thumbUrl ? '' : bt), img, h('span', { class: 'bd' }, bt)),
        h('div', { class: 'cn' }, it.name),
        h('div', { class: 'sd' }, it.desc),
        h('div', { class: 'sa' }, btn, it.size ? h('span', {}, fmtSize(it.size)) : null)));
    }
  }
}
// keep layers on the canvas pointing at an item after it is renamed or moved
function relinkLayers(oldId, newId) {
  let changed = false;
  for (const l of layers) {
    if (l.src === oldId) { l.src = newId; changed = true; }
    if (l.files && l.files.some((f) => f === oldId || f.startsWith(oldId + '/'))) { l.files = l.files.map((f) => (f === oldId ? newId : f.startsWith(oldId + '/') ? newId + f.slice(oldId.length) : f)); changed = true; }
  }
  if (changed) pushLayers();
}
async function contentAction(kind, body) {
  const r = await fetch('/api/content/' + kind, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const j = await r.json();
  if (!j.ok) throw new Error(j.error || 'That did not work.');
  return j;
}
function renderCbInfo() {
  const box = $('cbinfo');
  box.innerHTML = '';
  const it = library.find((x) => x.id === cbSel);
  if (!it) { box.append(h('div', { class: 'empty' }, 'Select something to see it here. Double-click to show it on the canvas.')); return; }
  const img = h('img', { alt: '' });
  img.addEventListener('load', () => img.classList.add('ok'));
  const [bt, bc] = BADGE[it.kind] || [it.media === 'video' ? 'VIDEO' : 'IMAGE', 'b-flat'];
  box.append(h('div', { class: 'big thumb ' + bc }, h('span', { class: 'ph' }, it.kind === 'model' ? (it.fmt || '3D').toUpperCase() : ''), img, h('span', { class: 'bd' }, bt)));
  thumbFor(it, img);
  const moveSel = h('select', { title: 'Move to another folder' }, h('option', { value: '' }, 'Move to…'),
    MOVE_TO.filter(([k]) => k !== (it.folder || '').toLowerCase()).map(([k, t]) => h('option', { value: k }, t)));
  moveSel.addEventListener('change', async () => {
    const folder = moveSel.value; if (!folder) return;
    moveItem(it, folder);
  });
  const where = it.url ? it.url : 'content/' + it.id;
  box.append(h('div', { class: 'det' },
    h('div', { class: 't' }, it.name),
    h('div', { class: 'k' }, [typeName(it), it.kind === 'slides' && it.files ? it.files.length + ' slides' + (it.place && it.place !== 'wall' && it.place !== 'main' ? ', ' + (presets(cfg)[it.place] || {}).label : '') : '', fmtSize(it.size), fmtDate(it.mtime)].filter(Boolean).join(', ')),
    h('div', { class: 'k', title: where }, where),
    h('div', { class: 'acts' },
      h('button', { class: 'primary', onclick: () => showItem(it) }, 'Show on canvas'),
      h('button', { onclick: () => addItem(it) }, 'Add as layer'),
      h('button', { onclick: () => renameItem(it) }, 'Rename'),
      moveSel,
      h('button', { onclick: () => window.cubeShell.showItem(it.id) }, 'Show in folder'),
      h('button', { onclick: () => deleteItem(it) }, 'Delete'))));
}
$('cbsearch').addEventListener('input', (e) => { cbQuery = e.target.value; renderBrowser(); });
$('cbsort').addEventListener('change', renderBrowser);
$('cbadd').addEventListener('click', (e) => { e.stopPropagation(); $('addmenu').hidden = !$('addmenu').hidden; });
$('cbopen').addEventListener('click', () => window.cubeShell.openContentFolder());
// a saved visual in the library is a node network in a file: read it, then add the layer
const needsGraph = (it) => it.kind === 'visual' && it.src && !it.graph;
async function withGraph(it) {
  try { const j = await (await fetch(contentUrl(it.src), { cache: 'no-store' })).json(); return { ...it, graph: j.graph || j }; } catch (e) { impStatus(`${it.name}: this saved visual could not be read.`, true); return null; }
}
function showItem(it) {
  if (needsGraph(it)) { withGraph(it).then((x) => x && showItem(x)); return; }
  const l = layerFromItem(it, cfg);
  if (stepsOn() && stepCount() > 1) {   // replace only what is on this step
    const n = curStep(), N = stepCount();
    layers = layers.flatMap((x) => {
      if (!inStep(x, n)) return [x];
      const st = (Array.isArray(x.steps) && x.steps.length ? x.steps : Array.from({ length: N }, (_, k) => k + 1)).filter((k) => k !== n);
      return st.length ? [{ ...x, steps: st }] : [];
    });
    l.steps = [n]; layers.push(l);
  } else layers = [l];
  sel = l.id;
  pushLayers();
  hintIfClosed();
}
// every way of adding content (library, add menu, links, uploads, the remote) comes here
function addItem(it) {
  if (needsGraph(it)) { withGraph(it).then((x) => x && addItem(x)); return null; }
  // adding something that keeps redrawing while the canvas is already struggling: ask first
  const heavy = ['visual', 'cube', 'web', 'model', 'youtube'].includes(it.kind) || it.media === 'video';
  if (heavy && !it.sure && outputOpen() && status && status.fps > 0 && status.fps < 25 && layers.length) {
    ask(`The canvas is drawing ${status.fps} frames a second at the moment, so adding "${it.name || 'this'}" may make it jerky. Add it anyway? Hiding or removing another moving layer first helps.`, { ok: 'Add it' })
      .then((ok) => { if (ok) addItem({ ...it, sure: true }); });
    return null;
  }
  const l = stepNew(layerFromItem(it, cfg));
  if (l.type === 'cube') layers = layers.filter((x) => x.type !== 'cube');
  // things that fill the room go underneath, everything else on top
  if (l.type === 'pano' || l.type === 'youtube' || l.type === 'colour' || l.as === 'pano') layers.unshift(l); else layers.push(l);
  sel = l.id;
  pushLayers();
  hintIfClosed();
  return l;
}
function hintIfClosed() { if (!outputOpen()) $('outnote').textContent = 'The canvas window is closed. Press Open canvas to show it on the screens.'; }

// ------------------------------------------------------------ layers list
function moveLayer(id, dir) {
  const i = layers.findIndex((l) => l.id === id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= layers.length) return;
  [layers[i], layers[j]] = [layers[j], layers[i]];
  pushLayers();
}
// one action on a layer, from the right-click menu here or on the canvas window
// back to how the layer was when it was added: same content, default place, look and settings. Ctrl+Z undoes it.
function resetLayer(l) {
  const it = library.find((x) => x.id === l.src) || {
    kind: l.type === 'auto' ? 'auto' : l.type, name: l.name, src: l.src, media: l.media, url: l.url, yt: l.yt,
    value: l.text ? l.text.value : l.value, source: l.source, device: l.device, deviceLabel: l.deviceLabel, files: l.files,
  };
  const fresh = layerFromItem({ ...it, graph: l.type === 'visual' && l.visual ? l.visual.graph : undefined }, cfg);
  if (l.type === 'text' && l.text) fresh.text = { ...fresh.text, value: l.text.value };
  const i = layers.indexOf(l);
  layers[i] = { ...fresh, id: l.id, name: l.name, step: l.step, visible: l.visible };
  pushLayers(); renderLayers(); renderProps();
  impStatus(`Reset "${l.name}". Ctrl+Z puts it back.`);
}
function layerAction(id, a) {
  const l = layers.find((x) => x.id === id); if (!l) return;
  if (a === 'delete') { removeLayer(id); return; }
  if (a === 'hide') { updateLayer(id, { visible: l.visible === false }, true); renderLayers(); return; }
  if (a === 'front' || a === 'back') { layers = layers.filter((x) => x !== l); if (a === 'front') layers.push(l); else layers.unshift(l); }
  if (a === 'dup') { const c = JSON.parse(JSON.stringify(l)); c.id = newId(); c.name = l.name + ' copy'; layers.splice(layers.indexOf(l) + 1, 0, c); sel = c.id; }
  if (a === 'reload') { cmd(id, 'reload'); return; }
  if (a === 'reset') { resetLayer(l); return; }
  if (a === 'select') { if (sel !== id) { sel = id; renderLayers(); renderProps(); } return; }
  pushLayers(); renderLayers(); renderProps();
}
function layerMenuItems(l) {
  const items = [['front', 'Bring to front'], ['back', 'Send to back'], ['hide', l.visible === false ? 'Show' : 'Hide'], ['dup', 'Duplicate']];
  if (l.type === 'web') items.push(['reload', 'Reload page']);
  items.push(['reset', 'Reset this layer']);
  items.push(null, ['delete', 'Delete', 'Del']);
  return items;
}
let ctxEl = null;
function closeCtx() { if (ctxEl) { ctxEl.remove(); ctxEl = null; } }
// a right-click menu: a heading, then items [label, action, shortcut, danger] or null for a divider
function openMenu(x, y, head, items) {
  closeCtx();
  ctxEl = h('div', { id: 'ctxmenu', class: 'ctx' },
    h('div', { class: 'ctxhead ' + (head.fc || '') }, head.tag ? h('span', { class: 'tag' }, head.tag) : null, h('span', { class: 'ctxname' }, head.name)),
    ...items.map((it) => it ? h('button', { class: 'ctxitem' + (it[3] ? ' danger' : ''), onclick: () => { const keep = it[1](); if (keep !== true) closeCtx(); } }, h('span', {}, it[0]), it[2] ? h('kbd', {}, it[2]) : null) : h('div', { class: 'ctxsep' })));
  document.body.append(ctxEl);
  const r = ctxEl.getBoundingClientRect();
  ctxEl.style.left = Math.max(4, Math.min(x, innerWidth - r.width - 4)) + 'px';
  ctxEl.style.top = Math.max(4, Math.min(y, innerHeight - r.height - 4)) + 'px';
}
function openCtx(x, y, l) {
  if (sel !== l.id) { sel = l.id; renderLayers(); renderProps(); }
  const [ft, fc] = famOf(kindOf(l), l.media, l.type === 'web' && l.as === 'pano' ? 'web360' : l.type);
  openMenu(x, y, { tag: ft, fc, name: l.name }, layerMenuItems(l).map((it) => it && [it[1], () => layerAction(l.id, it[0]), it[2], it[0] === 'delete']));
}
// library items: the same actions as the Content tab
// rename or move an item, keeping layers that use it pointing at it; returns its new id
async function renameTo(id, name) { const j = await contentAction('rename', { id, name }); relinkLayers(id, j.id); if (cbSel === id) cbSel = j.id; return j.id; }
async function moveTo(id, folder) { const j = await contentAction('move', { id, folder }); relinkLayers(id, j.id); if (cbSel === id) cbSel = j.id; return j.id; }
async function renameItem(it) {
  const name = ((await ask('New name:', { input: it.name, ok: 'Rename' })) || '').trim();
  if (!name || name === it.name) return;
  try {
    const at = { id: await renameTo(it.id, name) }, old = it.name;
    libDone({ label: `renamed "${old}"`, undo: async () => { at.id = await renameTo(at.id, old); }, redo: async () => { at.id = await renameTo(at.id, name); } });
    await loadLibrary();
  } catch (e) { impStatus(e.message, true); }
}
async function moveItem(it, folder) {
  try {
    const at = { id: await moveTo(it.id, folder) }, old = it.folder || '';
    libDone({ label: `moved "${it.name}"`, undo: async () => { at.id = await moveTo(at.id, old); }, redo: async () => { at.id = await moveTo(at.id, folder); } });
    await loadLibrary();
  } catch (e) { impStatus(e.message, true); }
}
// deleting puts the item in Engine³'s bin (Content tab, Recently deleted) and takes its layers off the canvas.
// Undo puts both back.
async function binRestore(id) {
  const r = await fetch('/api/bin/restore', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id }) });
  const j = await r.json(); if (!j.ok) throw new Error(j.error || 'It could not be put back.');
  return j.id;
}
async function deleteItem(it) {
  if (!await ask(`Delete "${it.name}"? It goes to Recently deleted in the Content tab, where it can be put back for 30 days.`, { ok: 'Delete' })) return;
  try {
    const j = await contentAction('delete', { id: it.id });
    const uses = (l) => l.src === it.id || (l.files && l.files.some((f) => f === it.id || f.startsWith(it.id + '/')));
    const gone = layers.map((l, i) => [i, l]).filter(([, l]) => uses(l));
    if (gone.length) { layers = layers.filter((l) => !uses(l)); if (!layers.find((l) => l.id === sel)) sel = layers.length ? layers[layers.length - 1].id : null; pushLayers(); }
    if (cbSel === it.id) cbSel = null;
    const at = { bin: j.bin, id: it.id };
    libDone({
      label: `deleted "${it.name}"`,
      undo: async () => {
        at.id = await binRestore(at.bin);
        for (const [i, l] of gone) if (!layers.some((x) => x.id === l.id)) layers.splice(Math.min(i, layers.length), 0, { ...l, src: l.src === it.id ? at.id : l.src });
        if (gone.length) pushLayers();
      },
      redo: async () => { const k = await contentAction('delete', { id: at.id }); at.bin = k.bin; if (gone.length) { layers = layers.filter((l) => !gone.some(([, g]) => g.id === l.id)); pushLayers(); } },
    });
    await loadLibrary();
    impStatus(`Deleted "${it.name}". Press Ctrl+Z on this tab, or open Recently deleted, to put it back.`);
  } catch (e) { impStatus(e.message, true); }
}
function openItemMenu(x, y, it) {
  const [bt, bc] = BADGE[it.kind] || [it.media === 'video' ? 'VIDEO' : 'IMAGE', 'b-flat'];
  const head = { tag: bt, fc: bc, name: it.name };
  const moveTo = () => {   // the folders replace the menu, with a way back
    openMenu(x, y, { ...head, name: 'Move to' }, [
      ...MOVE_TO.filter(([k]) => k !== (it.folder || '').toLowerCase()).map(([k, t]) => [t, () => { moveItem(it, k); }]),
      null, ['Back', () => { openItemMenu(x, y, it); return true; }]]);
    return true;
  };
  openMenu(x, y, head, [
    ['Show on its own', () => showItem(it)],
    ['Add as a layer', () => addItem(it)],
    null,
    ['Rename', () => { renameItem(it); }],
    ['Move to…', moveTo],
    !it.url ? ['Show in folder', () => window.cubeShell.showItem(it.id)] : null,
    null,
    ['Delete', () => { deleteItem(it); }, '', true],
  ].filter((v, k, a) => v !== null || (k > 0 && a[k - 1] !== null)));
}
addEventListener('pointerdown', (e) => { if (ctxEl && !ctxEl.contains(e.target)) closeCtx(); }, true);
addEventListener('keydown', (e) => { if (ctxEl && e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeCtx(); } }, true);
addEventListener('blur', closeCtx);
// the item under a point on the flat preview: a box on top, else the 360 picture or 3D model behind
function layerAtUV(u, v) {
  const boxy = (l) => l && (kindOf(l) === 'flat' || kindOf(l) === 'web') && l.rect;
  const hit = [...shown()].reverse().find((l) => l.visible !== false && boxy(l) && u >= l.rect[0] && u <= l.rect[0] + l.rect[2] && v >= l.rect[1] && v <= l.rect[1] + l.rect[3]);
  return hit || [...shown()].reverse().find((l) => l.visible !== false && (kindOf(l) === 'model' || kindOf(l) === 'pano')) || null;
}
function removeLayer(id) { layers = layers.filter((l) => l.id !== id); if (sel === id) sel = layers.length ? layers[layers.length - 1].id : null; pushLayers(); }
function renderLayers() {
  const box = $('layers');
  box.innerHTML = '';
  if (!layers.length) { box.append(h('div', { class: 'empty' }, 'The canvas is empty. Press a name in the library to show it, or "+ Add" to stack layers.')); return; }
  [...layers].reverse().forEach((l) => {
    const st = lstat(l.id);
    const state = st.error ? h('span', { class: 'lerr', title: String(st.error).split('\nDetails:\n')[0] }, 'error') : st.loaded === false ? h('span', { class: 'lload' }, 'loading') : null;
    const [ft, fc] = famOf(kindOf(l), l.media, l.type === 'web' && l.as === 'pano' ? 'web360' : l.type);
    const outOfStep = stepsOn() && !inStep(l, curStep());
    box.append(h('div', { class: 'layer ' + fc + (l.id === sel ? ' on' : '') + (l.visible === false || outOfStep ? ' off' : ''), title: outOfStep ? 'Not in this step' : '', onclick: (e) => { if (e.target.closest('button,input')) return; sel = l.id; renderLayers(); renderProps(); },
      oncontextmenu: (e) => { e.preventDefault(); openCtx(e.clientX, e.clientY, l); }, tabindex: 0 },
      h('input', { type: 'checkbox', class: 'vis', checked: l.visible !== false, title: 'Show or hide', onchange: (e) => updateLayer(l.id, { visible: e.target.checked }, true) }),
      h('span', { class: 'lname' }, l.name), state,
      stepsOn() && Array.isArray(l.steps) && l.steps.length ? h('span', { class: 'lsteps', title: 'Shows in steps ' + l.steps.join(', ') }, l.steps.join(',')) : null,
      h('span', { class: 'tag' }, ft),
      h('button', { class: 'icon', title: 'Bring forward', onclick: () => moveLayer(l.id, 1) }, '▲'),
      h('button', { class: 'icon', title: 'Send back', onclick: () => moveLayer(l.id, -1) }, '▼'),
      h('button', { class: 'icon', title: 'Remove', onclick: () => removeLayer(l.id) }, '✕')));
  });
}

// ------------------------------------------------------------ properties
function seg(label, options, value, onpick) {
  return h('div', { class: 'row' }, h('label', {}, label),
    h('div', { class: 'seg' }, options.map(([v, text]) => h('button', { class: v === value ? 'on' : '', onclick: () => onpick(v) }, text))));
}
function slider(label, min, max, step, value, oninput, suffix = '', digits = 0) {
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
function dispName(d, i) {
  if (d.num) return `Display ${d.num}` + (d.label && !/^Display \d+$/.test(d.label) ? ` · ${d.label}` : '');
  return d.label || `Display ${(i ?? 0) + 1}`;
}
function check(label, value, onchange) {   // an On / Off pair, the same as every other switch in Parameters
  const row = seg(label, [['on', 'On'], ['off', 'Off']], value ? 'on' : 'off', (v) => {
    value = v === 'on';
    row.querySelectorAll('.seg button').forEach((b, i) => b.classList.toggle('on', (i === 0) === value));
    onchange(value);
  });
  return row;
}
function cmd(id, c, extra = {}) { chan.postMessage({ t: 'layerCmd', id, cmd: c, ...extra }); }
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
function renderProps(force) {
  if (!force && propsBusy()) { propsPending = true; return; }
  propsPending = false;
  const box = $('props');
  box.innerHTML = '';
  const l = selLayer();
  $('tab-nodes').hidden = !(l && l.type === 'visual');
  if (!l) { box.append(h('p', { class: 'hint' }, 'Select a layer to change it.')); return; }
  const st = lstat(l.id);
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
  if ((kind === 'pano' && l.type !== 'text') || kind === 'model') box.append(captureRow(l));
  if (l.type === 'web') renderPageProps(box, l, st);

  if (l.type === 'auto' || ((l.type === 'pano' || l.type === 'flat') && l.media !== 'slides')) {
    box.append(seg('Show as', [['pano', '360°'], ['flat', 'Flat']], kind, (v) => updateLayer(l.id, { type: v, rect: l.rect || presets(cfg).main.rect.slice() }, true)));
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
      slider('Volume', 0, 100, 1, Math.round(cfg.volume * 100), (v) => { cfg.volume = v / 100; chan.postMessage({ t: 'volume', v: cfg.volume }); saveConfig(); }, '%'));
  }
  if (l.media === 'slides') {
    box.append(h('div', { class: 'transport' },
      h('button', { onclick: () => cmd(l.id, 'slide', { delta: -1 }) }, '◀ Previous'),
      h('span', { class: 'muted' }, st.slides ? `Slide ${st.slide + 1} of ${st.slides}` : ''),
      h('button', { onclick: () => cmd(l.id, 'slide', { delta: 1 }) }, 'Next ▶')));
  }
  if (l.type === 'text') renderTextProps(box, l);
  if (l.type === 'colour') renderColourProps(box, l);
  if (l.type === 'visual') renderVisualProps(box, l);
  if (l.type === 'camera' || l.type === 'screen') renderLiveProps(box, l);
  // where a flat layer sits, the same rows for every kind of layer
  if (kind === 'flat' || kind === 'web') {
    const P = presets(cfg);
    box.append(head('Place'), h('div', { class: 'row' }, h('label', {}, 'Place on'),
      h('div', { class: 'chips' }, presetKeys(cfg).map((k) => h('button', { onclick: () => updateLayer(l.id, { rect: P[k].rect.slice() }, true) }, P[k].label)))));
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
  if (kind === 'cube') box.append(h('p', { class: 'hint' }, 'While a cube build is visible it fills the back wall, ceiling and floor. Click on the cube displays to play it.'));
}
// ------------------------------------------------------------ text, colour, camera, screen and adjustments
const SWATCH = ['#e6e6e6', '#9a9a9a', '#4d7fa8', '#e0b84a', '#c0618f', '#45a85f', '#000000'];
function colourRow(label, value, onpick) {
  const inp = h('input', { type: 'color', value: value || '#ffffff', class: 'cpick' });
  inp.addEventListener('input', () => onpick(inp.value));
  return h('div', { class: 'row' }, h('label', {}, label),
    h('div', { class: 'swatches' }, SWATCH.map((c) => h('button', { class: 'sw' + (c === value ? ' on' : ''), style: `background:${c}`, title: c, onclick: () => onpick(c, true) })), inp));
}
function head(text) { return h('div', { class: 'psub' }, text); }
const moreOpen = new Set();
function more(key, ...kids) {
  const d = h('details', { class: 'more', open: moreOpen.has(key) || undefined }, h('summary', {}, 'More'), ...kids.flat().filter(Boolean));
  d.addEventListener('toggle', () => { if (d.open) moreOpen.add(key); else moreOpen.delete(key); });
  return d;
}
function renderTextProps(box, l) {
  const t = l.text || {};
  const set = (patch, re) => updateLayer(l.id, { text: { ...l.text, ...patch } }, re);
  const ta = h('textarea', { class: 'txt', rows: 3 }, t.value ?? '');
  ta.addEventListener('input', () => set({ value: ta.value }));
  ta.addEventListener('keydown', (e) => e.stopPropagation());
  const room = l.place === 'room';
  box.append(head('Text'), h('div', { class: 'row top' }, h('label', {}, 'Words'), ta),
    seg('Align', [['left', 'Left'], ['center', 'Centre'], ['right', 'Right']], t.align || 'center', (v) => set({ align: v }, true)),
    ...(room ? [] : [slider('Size', 0, 100, 1, t.size || 0, (v) => set({ size: v }), '%'),
      h('p', { class: 'hint' }, 'Size 0% makes the words as big as the box allows.')]),
    check('Bold', t.bold !== false, (v) => set({ bold: v })),
    colourRow('Colour', t.color || '#e6e6e6', (c, re) => set({ color: c }, re)),
    check('Panel', !!t.panel, (v) => set({ panel: v })),
    seg('Show', [['box', 'In a box'], ['room', 'In the room']], room ? 'room' : 'box', (v) => updateLayer(l.id, { place: v === 'room' ? 'room' : undefined }, true)));
  if (room) {
    box.append(slider('Width', 5, 170, 1, l.across || 90, (v) => updateLayer(l.id, { across: v }), '°'),
      slider('Left/right', -180, 180, 1, l.yaw || 0, (v) => updateLayer(l.id, { yaw: v }), '°'),
      slider('Up/down', -85, 85, 1, l.pitch || 0, (v) => updateLayer(l.id, { pitch: v }), '°'),
      h('p', { class: 'hint' }, 'The words are drawn as seen from the viewing position and carry on round corners onto the next wall, floor or ceiling. Drag them in the preview to move them. Width is the angle they cover from where you stand.'));
  } else box.append(h('p', { class: 'hint' }, 'In the room draws the words as seen from the viewing position. They can then run round a corner onto the next screen.'));
}
function renderColourProps(box, l) {
  const o = l.colour || {};
  const set = (patch, re) => updateLayer(l.id, { colour: { ...l.colour, ...patch } }, re);
  box.append(head('Colour'), seg('Fill', [['solid', 'Solid'], ['gradient', 'Gradient']], o.mode || 'solid', (v) => set({ mode: v }, true)),
    colourRow(o.mode === 'gradient' ? 'From' : 'Colour', o.c1 || '#1a2a44', (c, re) => set({ c1: c }, re)));
  if (o.mode === 'gradient') box.append(colourRow('To', o.c2 || '#000000', (c, re) => set({ c2: c }, re)), slider('Direction', 0, 360, 5, o.angle ?? 180, (v) => set({ angle: v }), '°'));
  box.append(h('p', { class: 'hint' }, 'A colour wash behind or over other layers. Lower the opacity to tint what is underneath.'));
}
const VIS_STYLES = [['flow', 'Flow'], ['aurora', 'Aurora'], ['cells', 'Cells'], ['contours', 'Contours'], ['lattice', 'Lattice'], ['stars', 'Stars'], ['custom', 'Your own code']];
const VIS_PALETTES = [
  ['Ocean', '#0a1428', '#2a6db0', '#f0a860'], ['Ember', '#160805', '#a8341c', '#ffc35a'], ['Neon', '#0a0418', '#7b2ff7', '#18e0d0'],
  ['Forest', '#06120a', '#2f7d4a', '#d9e8a0'], ['Mono', '#050505', '#5a5a5a', '#f2f2f2'], ['Candy', '#1a0820', '#e0508a', '#7fd4ff'],
];
function renderVisualProps(box, l) {
  const o = l.visual || {};
  const set = (patch, re) => updateLayer(l.id, { visual: { ...l.visual, ...patch } }, re);
  box.append(head('Visual'));
  if (o.graph) {
    box.append(h('div', { class: 'transport' }, h('button', { onclick: () => editInNodes(l) }, 'Open node editor'),
      h('button', { onclick: async () => { if (await ask('Go back to a simple style? The node graph is removed.', { ok: 'Use a style' })) { const v = { ...l.visual }; delete v.graph; updateLayer(l.id, { visual: v }, true); closeNodes(); showTab('canvas'); } } }, 'Use a simple style')),
      h('p', { class: 'hint' }, 'This visual is made from nodes. Its look is set in the node editor.'));
  } else {
    const styleSel = h('select', { class: 'grow', onchange: (e) => set({ style: e.target.value }, true) }, VIS_STYLES.map(([k, name]) => h('option', { value: k, selected: (o.style || 'flow') === k }, name)));
    const pick = (label, key, def) => { const inp = h('input', { type: 'color', class: 'cpick', value: o[key] || def, title: label }); inp.addEventListener('input', () => set({ [key]: inp.value })); return inp; };
    box.append(h('div', { class: 'row' }, h('label', {}, 'Style'), styleSel),
      h('div', { class: 'row' }, h('label', {}, 'Colours'), h('div', { class: 'palpick grow' }, VIS_PALETTES.map(([name, a, b, c]) => h('button', { title: name, onclick: () => set({ c1: a, c2: b, c3: c }, true) }, h('i', { style: `background:${a}` }), h('i', { style: `background:${b}` }), h('i', { style: `background:${c}` }))))),
      h('div', { class: 'row' }, h('label', {}, ''), pick('Background', 'c1', '#0a1428'), pick('Main', 'c2', '#2a6db0'), pick('Highlight', 'c3', '#f0a860')),
      ...(o.style === 'custom' ? [] : [slider('Scale', 1, 100, 1, o.scale ?? 50, (v) => set({ scale: v }), '%')]));
    if (o.style === 'custom') {   // the whole look written as a shader
      const ta = h('textarea', { class: 'code', spellcheck: 'false', rows: 14 }); ta.value = o.code || CODE_START;
      const apply = () => set({ code: ta.value }, true);
      ta.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); apply(); } if (e.key === 'Tab') { e.preventDefault(); ta.setRangeText('  ', ta.selectionStart, ta.selectionEnd, 'end'); } });
      const err = lstat(l.id).error;
      box.append(ta, h('div', { class: 'transport' }, h('button', { onclick: apply }, 'Apply'), h('span', { class: 'muted' }, 'Ctrl+Enter'), h('button', { onclick: () => { ta.value = CODE_START; apply(); } }, 'Start again')),
        ...(err ? [codeError(err, ta)] : []),
        h('p', { class: 'hint' }, 'Write art(p, uv, t) returning a colour. Shadertoy shaders with mainImage also work. The node editor has a Shader code box too, for mixing code with other boxes.'));
    }
    box.append(h('div', { class: 'transport' }, h('button', { onclick: () => editInNodes(l) }, 'Open node editor')),
      h('p', { class: 'hint' }, 'Builds the look from boxes connected together, starting from this style.'));
  }
  box.append(seg('Fill', [['room', 'Whole room'], ['box', 'A box']], o.fill === 'box' ? 'box' : 'room', (v) => {
    // a new box starts as a frame in the middle of the main screen, so there is something to drag
    const P = presets(cfg), whole = !l.rect || JSON.stringify(l.rect) === JSON.stringify(P.whole.rect);
    const r = P.main.rect, small = [r[0] + r[2] * 0.25, r[1] + r[3] * 0.2, r[2] * 0.5, r[3] * 0.6];
    updateLayer(l.id, { visual: { ...l.visual, fill: v }, ...(v === 'box' && whole ? { rect: small } : {}) }, true);
  }),
    slider('Speed', 0, 200, 1, o.speed ?? 50, (v) => set({ speed: v }), '%'),
    slider('Brightness', 0, 100, 1, o.intensity ?? 60, (v) => set({ intensity: v }), '%'),
    seg('Blend', [['normal', 'Normal'], ['add', 'Add'], ['screen', 'Screen']], o.blend || 'normal', (v) => set({ blend: v === 'normal' ? undefined : v }, true)));
}
// whether clicking this layer on the canvas locks the mouse, and whether the dot shows while it does
function captureRow(l) {
  const on = l.type === 'visual' ? l.capture === true : l.capture !== false;
  return h('div', {}, seg('Capture mouse', [['on', 'On'], ['off', 'Off']], on ? 'on' : 'off', (v) => updateLayer(l.id, { capture: v === 'on' }, true)),
    on ? seg('Show dot', [['on', 'On'], ['off', 'Off']], l.dot === false ? 'off' : 'on', (v) => updateLayer(l.id, { dot: v === 'on' ? undefined : false }, true)) : null,
    h('p', { class: 'hint' }, on ? 'Clicking this layer locks the mouse so moving it turns the view. Esc unlocks it.' : 'Clicking this layer doesn\'t lock the mouse. Drag to turn the view instead.'));
}
// ---- the node editor, for the selected visual layer
let nodeEd = null, nodeEdFor = null, nodeSel = null, nodeLayer = null;
const nodesOpen = () => $('page-nodes').style.display !== 'none';
function hasGraph(l) { return !!(l && l.type === 'visual' && l.visual && l.visual.graph); }
// the layer the node editor shows: the selected visual if it has a network, otherwise the one edited last,
// otherwise the first visual with a network
function editLayer() {
  const l = selLayer();
  if (hasGraph(l)) return (nodeLayer = l.id, l);
  const last = layers.find((x) => x.id === nodeLayer && hasGraph(x)) || layers.find(hasGraph);
  if (last) nodeLayer = last.id;
  return last || null;
}
function openNodes() {
  const l = editLayer();
  if (l && sel !== l.id) { sel = l.id; renderLayers(); renderProps(); }
  if (nodeEd && nodeEdFor === (l && l.id)) return;
  closeNodes();
  const host = $('page-nodes');
  if (!l) {
    host.innerHTML = '';
    const vis = layers.find((x) => x.type === 'visual');
    host.append(h('div', { class: 'ne-empty' }, h('p', {}, 'The node editor makes a visual layer out of boxes connected together.'),
      h('button', { onclick: () => { if (vis) editInNodes(vis); else editInNodes(addItem({ kind: 'visual', name: 'Visual' })); } }, vis ? 'Edit ' + (vis.name || 'the visual') + ' in the node editor' : 'Add a visual layer and start')));
    return;
  }
  if (nodeSel && !l.visual.graph.nodes.some((x) => x.id === nodeSel)) nodeSel = null;
  nodeEdFor = l.id;
  chan.postMessage({ t: 'nodeFocus', id: l.id });
  nodeEd = createNodeEditor(host, {
    name: () => (layers.find((x) => x.id === nodeEdFor) || {}).name || '',
    back: () => showTab('canvas'),
    graph: () => { const x = layers.find((y) => y.id === nodeEdFor); return x && x.visual && x.visual.graph; },
    save: (g, final) => { const x = layers.find((y) => y.id === nodeEdFor); if (x) updateLayer(x.id, { visual: { ...x.visual, graph: g } }, final); },
    select: (id) => { nodeSel = id; renderProps(); },
    selected: () => nodeSel,
    ask: (text, ok) => ask(text, ok ? { ok } : { ok: 'OK', noCancel: true }),
    toLibrary: async (data, pictureOf) => {
      // the picture in the editor's viewer goes beside it, as its thumbnail in the library
      const name = data.name.replace(/[\\/:*?"<>|]+/g, '').trim() || 'Visual';
      try {
        const j = await upload('visuals', name + '.cubenodes', new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' }));
        const base = j.path.replace(/^visuals\//, '').replace(/\.cubenodes$/, '');
        const pic = pictureOf && pictureOf.width > 8 ? await new Promise((res) => pictureOf.toBlob(res, 'image/jpeg', 0.85)) : null;
        if (pic) await upload('visuals', base + '.jpg', pic, '&replace=1');
        await loadLibrary();
        impStatus(`Saved "${base}" to the library, in Visuals.`);
      } catch (e) { impStatus('Could not save it to the library: ' + (e.message || e), true); }
    },
    errors: (m) => { const a = JSON.stringify(m); if (a !== JSON.stringify(nodeErrors)) { nodeErrors = m; showNodeErrors(); } },
    thumbs: async (bw, bh, ids, tw, th) => { try { const w = $('pvframe').contentWindow; return w.__visThumbs ? w.__visThumbs(nodeEdFor, tw || 128, th || 64, bw, bh, ids) : null; } catch (e) { return null; } },
  });
}
function closeNodes() { if (nodeEd) { nodeEd.destroy(); nodeEd = null; nodeEdFor = null; chan.postMessage({ t: 'nodeFocus', id: null }); } }
function editInNodes(l) {
  if (!l) return;
  nodeLayer = l.id; sel = l.id;
  if (!(l.visual && l.visual.graph)) updateLayer(l.id, { visual: { ...l.visual, graph: graphFromVisual(l.visual || {}) } });
  nodeSel = null; closeNodes(); showTab('nodes');
}
// the settings of the selected node
function renderNodeProps(box, l, n) {
  const op = OPS[n.type];
  const g = l.visual.graph;
  const fc = (FAMS.find((f) => f[0] === op.fam) || [])[2] || '#888';
  const setP = (k, v, re) => { n.params = { ...(n.params || {}), [k]: v }; updateLayer(l.id, { visual: { ...l.visual, graph: g } }, re); };
  const saveG = () => { updateLayer(l.id, { visual: { ...l.visual, graph: g } }, true); if (nodeEd) nodeEd.render(); };
  const nm = h('input', { type: 'text', class: 'grow', value: nodeName(n), spellcheck: 'false' });
  nm.addEventListener('change', () => { const v = nm.value.trim().replace(/\s+/g, '_'); if (v && !g.nodes.some((x) => x !== n && nodeName(x) === v)) n.name = v; else nm.value = nodeName(n); saveG(); });
  nm.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') nm.blur(); });
  box.append(h('div', { class: 'ophead', style: `--c:${fc}` }, h('span', { class: 'tag', style: `color:${fc}` }, op.kind), h('span', { class: 'ptitle' }, op.name)),
    op.desc ? h('p', { class: 'hint' }, op.desc) : null,
    h('div', { class: 'row' }, h('label', {}, 'Name'), nm),
    h('div', { class: 'transport' }, h('button', { onclick: () => { nodeSel = null; renderProps(); if (nodeEd) nodeEd.render(); } }, '← Layer settings')));
  const val = (p) => (n.params && n.params[p.k] !== undefined ? n.params[p.k] : p.def);
  const drivers = new Map(g.links.filter((x) => x.to === n.id && x.param).map((x) => [x.param, g.nodes.find((m) => m.id === x.from)]));
  const cols = op.params.filter((p) => p.type === 'col');
  for (const p of op.params) {
    if (p.hidden || p.type === 'col') continue;
    const d = drivers.get(p.k);
    if (d) {
      box.append(h('div', { class: 'row' }, h('label', {}, p.label), h('span', { class: 'driven grow', title: 'This setting follows that number box. Change the number box\'s Size and Middle to suit.' }, '← ' + nodeName(d)),
        h('button', { class: 'mini', onclick: () => { g.links = g.links.filter((x) => !(x.to === n.id && x.param === p.k)); saveG(); renderProps(); } }, 'Unlink')));
      continue;
    }
    if (p.type === 'num' && p.k === 'count' && op.dynIns) box.append(slider(p.label, p.min, p.max, p.step, val(p), (v) => {   // how many inputs: the box grows or shrinks to match
      g.links = g.links.filter((x) => !(x.to === n.id && !x.param && (x.port | 0) >= v)); setP(p.k, v); if (nodeEd) nodeEd.render(); }, '', 0));
    else if (p.type === 'num') box.append(slider(p.label, p.min, p.max, p.step, val(p), (v) => setP(p.k, v), '', p.step < 0.01 ? 3 : p.step < 1 ? 2 : 0));
    else if (p.type === 'seg') box.append(seg(p.label, p.opts.map((o, i) => [String(i), o]), String(val(p) | 0), (v) => { setP(p.k, +v, true); if (nodeEd) nodeEd.render(); }));
    else if (p.type === 'code') {
      const ta = h('textarea', { class: 'code', spellcheck: 'false', rows: 16 }); ta.value = val(p) || (n.type === 'glslmat' ? MAT_CODE : CODE_START);
      const apply = () => setP('code', ta.value, true);
      ta.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); apply(); } if (e.key === 'Tab') { e.preventDefault(); ta.setRangeText('  ', ta.selectionStart, ta.selectionEnd, 'end'); } });
      box.append(ta, h('div', { class: 'transport' }, h('button', { onclick: apply }, 'Apply'), h('span', { class: 'muted' }, 'Ctrl+Enter')),
        h('div', { class: 'codeerr-slot', 'data-node': n.id }),
        h('p', { class: 'hint' }, op.codeHint || 'Write art(P, uv, t) returning a colour, or paste a Shadertoy shader. tex0(uv) and tex1(uv) read the connected pictures.'));
    }
  }
  for (const p of cols) { const inp = h('input', { type: 'color', class: 'cpick', value: val(p) }); inp.addEventListener('input', () => setP(p.k, inp.value)); box.append(h('div', { class: 'row' }, h('label', {}, p.label), inp)); }
  const hint = { CHOP: 'To use this number, drag from the dot on the right of its box onto another box, then pick the setting it should change.', SOP: 'To see the shape, connect it to an Object, then the Object to a Render 3D, then Render 3D to Out.', MAT: 'Connect it to the second dot of an Object.' }[op.fam];
  if (n.type === 'render') box.append(h('p', { class: 'hint' }, 'Auto shows the whole room around the camera when the layer fills the room, and the camera\'s view in a box. Without a camera it looks at the middle. Without a light it adds one by the camera.'));
  else if (hint) box.append(h('p', { class: 'hint' }, hint));
}
function renderLiveProps(box, l) {
  box.append(head(l.type === 'camera' ? 'Camera' : 'Screen capture'));
  if (l.type === 'camera') {
    const selEl = h('select', {}, h('option', { value: '' }, 'Default camera'));
    listCameras().then((cams) => { cams.forEach((c) => selEl.append(h('option', { value: c.deviceId, selected: c.deviceId === l.device }, c.label || 'Camera'))); });
    selEl.addEventListener('change', () => updateLayer(l.id, { device: selEl.value || null, deviceLabel: selEl.value ? selEl.selectedOptions[0].textContent : null, name: selEl.selectedOptions[0].textContent }, true));
    box.append(h('div', { class: 'row' }, h('label', {}, 'Device'), selEl));
  } else box.append(h('div', { class: 'transport' }, h('button', { onclick: () => pickScreen(l.id) }, 'Pick another window or screen')));
  const as = ['pano', 'game'].includes(l.as) ? l.as : 'flat';
  box.append(seg('Show as', [['flat', 'Flat'], ['pano', '360°'], ['game', 'Game warp']], as, (v) => updateLayer(l.id, { as: v, rect: l.rect || presets(cfg).main.rect.slice() }, true)),
    h('p', { class: 'hint' }, l.type === 'camera'
      ? 'Webcams and HDMI capture cards both show up here. Pick 360° for a 360 camera in webcam mode.'
      : 'Shows a window or screen live, for example PowerPoint in slide show, a browser or an app. Keep the window open, and not minimised.'));
  if (as !== 'game') return;
  // a game's own view wrapped round the room: it lines up when the field of view matches the game's setting
  box.append(head('Game warp'),
    slider('Game field of view', 40, 170, 1, l.gfov || 100, (v) => updateLayer(l.id, { gfov: v }), '°'),
    seg('Measured', [['h', 'Across'], ['v', 'Up and down']], l.gfovAxis === 'v' ? 'v' : 'h', (v) => updateLayer(l.id, { gfovAxis: v }, true)),
    h('p', { class: 'hint' }, 'Set this to the field of view in the game\'s settings. Some games measure it across the picture and some up and down. Check the game\'s settings or try both.'),
    h('p', { class: 'hint' }, 'To line it up, stand where the room is viewed from and look at a long straight edge in the game, like a horizon or a wall, where it crosses a corner of the room. Move the slider until the edge runs straight round the corner.'),
    slider('Aim left/right', -180, 180, 1, l.yaw || 0, (v) => updateLayer(l.id, { yaw: v }), '°'),
    slider('Aim up/down', -45, 45, 1, l.pitch || 0, (v) => updateLayer(l.id, { pitch: v }), '°'),
    h('p', { class: 'hint' }, 'Run the game in borderless windowed mode on a display that isn\'t part of the canvas, and keep it focused so it gets the keyboard and mouse. A wider field of view reaches further round the walls. Parts the game doesn\'t draw, like behind you, stay black.'));
}
function renderPageProps(box, l, st) {
  if (l.as !== 'pano') return;
  const is360 = st.loaded ? st.kind === 'pano' : l.view === '360';
  const v = l.view || (l.display === 'direct' ? 'flat' : l.display === 'mapped' ? '360' : 'auto');
  box.append(seg('Show as', [['auto', 'Auto'], ['flat', 'Flat game'], ['360', '360']], v, (x) => updateLayer(l.id, { view: x === 'auto' ? undefined : x, display: undefined }, true)),
    h('p', { class: 'hint' }, 'Flat game runs fastest and uses the game\'s own controls. 360 spreads it across the screens around you. Auto uses 360 when the screens surround you.'));
  if (is360) box.append(seg('Detail', [['auto', 'Auto'], ['low', 'Low'], ['std', 'Standard'], ['high', 'High'], ['max', 'Max']], l.res || 'auto', (x) => updateLayer(l.id, { res: x === 'auto' ? undefined : x }, true)),
    h('div', { class: 'transport' }, h('button', { onclick: () => cmd(l.id, 'reload') }, '⟳ Reload page')));
}
function renderAdjust(box, l, kind) {
  const a = l.adj || {};
  const setA = (patch) => updateLayer(l.id, { adj: { ...l.adj, ...patch } });
  box.append(head('Adjust'),
    slider('Brightness', -50, 50, 1, a.b || 0, (v) => setA({ b: v })),
    slider('Contrast', -50, 100, 1, a.c || 0, (v) => setA({ c: v })),
    slider('Saturation', -100, 100, 1, a.s || 0, (v) => setA({ s: v })),
    slider('Hue', -180, 180, 1, a.h || 0, (v) => setA({ h: v }), '°'));
  if (kind === 'pano') box.append(slider('Opacity', 0, 100, 1, Math.round((l.opacity ?? 1) * 100), (v) => updateLayer(l.id, { opacity: v / 100 }), '%'));
  if (kind === 'flat' || kind === 'pano') {
    const c = l.crop || [0, 0, 0, 0];
    const setC = (i, v) => { const n = (l.crop || [0, 0, 0, 0]).slice(); n[i] = v; updateLayer(l.id, { crop: n }); };
    const k = l.key || {};
    const setK = (patch, re) => updateLayer(l.id, { key: { ...l.key, ...patch } }, re);
    box.append(more('adjust',
      kind === 'flat' ? [slider('Crop left', 0, 45, 1, c[0], (v) => setC(0, v), '%'), slider('Crop top', 0, 45, 1, c[1], (v) => setC(1, v), '%'),
        slider('Crop right', 0, 45, 1, c[2], (v) => setC(2, v), '%'), slider('Crop bottom', 0, 45, 1, c[3], (v) => setC(3, v), '%')] : [],
      check('Chroma key', !!k.on, (v) => setK({ on: v }, true)),
      k.on ? [colourRow('Key colour', k.color || '#00ff00', (cc, re) => setK({ color: cc }, re)),
        slider('Similarity', 1, 50, 1, k.sim ?? 12, (v) => setK({ sim: v }), '%'), slider('Smoothness', 0, 40, 1, k.smooth ?? 8, (v) => setK({ smooth: v }), '%'),
        h('p', { class: 'hint' }, kind === 'pano' ? 'Makes one colour see-through, so a 360 layer underneath shows through. A black key colour goes by brightness instead, which suits dark backgrounds.' : 'Makes one colour see-through, for a green or blue screen. Put the layer above a 360 or another picture.')] : []));
  }
  box.append(h('div', { class: 'transport' }, h('button', { onclick: () => updateLayer(l.id, { adj: null, crop: null, key: null }, true) }, 'Reset adjustments'),
    h('button', { onclick: () => resetLayer(l), title: 'Puts the layer back to how it was when it was added: the same content with the default place, look and settings' }, 'Reset this layer')));
}
async function listCameras() {
  try {
    let devs = await navigator.mediaDevices.enumerateDevices();
    if (!devs.some((d) => d.kind === 'videoinput' && d.label)) {   // labels only appear after permission
      try { const st = await navigator.mediaDevices.getUserMedia({ video: true }); st.getTracks().forEach((t) => t.stop()); devs = await navigator.mediaDevices.enumerateDevices(); } catch (e) { /* no permission */ }
    }
    return devs.filter((d) => d.kind === 'videoinput');
  } catch (e) { return []; }
}
function pickDialog(title, items) {   // items: [{label, sub, thumb, value}]
  return new Promise((resolve) => {
    const close = (v) => { back.remove(); resolve(v); };
    const grid = h('div', { class: 'pickgrid' }, items.map((it) => h('button', { class: 'pick', onclick: () => close(it.value) },
      it.thumb ? h('img', { src: it.thumb, alt: '' }) : h('div', { class: 'noimg' }, it.icon || ''), h('span', {}, it.label), it.sub ? h('small', {}, it.sub) : null)));
    const back = h('div', { class: 'dlgback', onclick: (e) => { if (e.target === back) close(null); } },
      h('div', { class: 'dlg wide' }, h('p', {}, title), items.length ? grid : h('p', { class: 'hint' }, 'Nothing found.'), h('div', { class: 'dlgbtns' }, h('button', { onclick: () => close(null) }, 'Cancel'))));
    back.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(null); });
    document.body.append(back); back.querySelector('button').focus();
  });
}
async function pickScreen(existingId) {
  $('addmenu').hidden = true;
  const list = await window.cubeShell.sources();
  const v = await pickDialog('Pick a window or screen to show on the cube:', list.map((x) => ({ label: x.name, sub: x.screen ? 'Whole screen' : 'Window', thumb: x.thumb, value: x })));
  if (!v) return;
  if (existingId) updateLayer(existingId, { source: v.id, name: v.name }, true);
  else addItem({ kind: 'screen', name: v.name, source: v.id });
}
async function pickCamera() {
  $('addmenu').hidden = true;
  const cams = await listCameras();
  if (!cams.length) { await ask('No camera or capture card was found. Plug it in, then try again.', { ok: 'OK', noCancel: true }); return; }
  const v = cams.length === 1 ? cams[0] : await pickDialog('Pick a camera or capture card:', cams.map((c, i) => ({ label: c.label || 'Camera ' + (i + 1), icon: 'CAM', value: c })));
  if (!v) return;
  addItem({ kind: 'camera', name: v.label || 'Camera', device: v.deviceId, deviceLabel: v.label || null });
}

// ------------------------------------------------------------ cues: numbered steps through the show
// Each layer picks the steps it shows in (none picked: every step). The canvas always shows the current step, so
// building a show is just editing the canvas on each step. A clicker goes through slides first, then the steps.
let cues = [];   // the old saved-canvas cues, kept only so old files still open
let stepTimer = null, stepEnds = 0;
const stepsOn = () => !!cfg.showCues;
const stepCount = () => Math.max(cfg.cueSteps || 1, ...layers.flatMap((l) => l.steps || []));
const curStep = () => clamp(cfg.cueStep || 1, 1, stepCount());
function shown() { if (!stepsOn()) return layers; const n = curStep(); return layers.filter((l) => inStep(l, n)); }
// a layer made while on a step belongs to that step
function stepNew(l) { if (stepsOn() && stepCount() > 1) l.steps = [curStep()]; return l; }
const nextStep = () => { const n = curStep(), N = stepCount(); return n < N ? n + 1 : cfg.cueLoop ? 1 : n; };
// back: decks that come into view start on their last slide, so stepping backwards runs the show in reverse
function goStep(n, back) {
  n = clamp(n, 1, stepCount());
  const before = new Set(shown().map((l) => l.id));
  cfg.cueStep = n; saveConfig();
  let ls = shown();
  if (back) ls = ls.map((l) => (!before.has(l.id) && l.media === 'slides' && l.files ? { ...l, slide: l.files.length - 1 } : l));
  chan.postMessage({ t: 'cue', layers: ls, trans: cfg.cueTrans, dur: cfg.cueDur });
  if (!ls.some((l) => l.id === sel)) sel = ls.length ? ls[ls.length - 1].id : null;
  clearTimeout(stepTimer); stepEnds = 0;
  if (cfg.cueAuto > 0) { stepEnds = Date.now() + cfg.cueAuto * 1000; stepTimer = setTimeout(() => { if (nextStep() !== curStep()) goStep(nextStep()); }, cfg.cueAuto * 1000); }
  renderLayers(); renderProps(); renderCues();
}
// the clicker's next and back: the slides of the deck on screen first, then the steps
function stepShow(dir) {
  const sl = [...shown()].reverse().find((l) => l.media === 'slides' && l.visible !== false);
  const st = sl && lstat(sl.id);
  if (sl && st && st.slides) {
    const at = st.slide || 0;
    if ((dir > 0 && at < st.slides - 1) || (dir < 0 && at > 0) || !stepsOn() || stepCount() < 2) { cmd(sl.id, 'slide', { delta: dir }); return; }
  }
  if (!stepsOn()) return;
  if (dir > 0) { if (nextStep() !== curStep()) goStep(nextStep()); } else if (curStep() > 1) goStep(curStep() - 1, true);
}
function renderCues() {
  const box = $('cues');
  if (!box) return;
  box.innerHTML = '';
  const N = stepCount(), n = curStep();
  box.append(h('div', { class: 'steps' },
    ...Array.from({ length: N }, (_, k) => h('button', { class: 'step' + (k + 1 === n ? ' on' : ''), title: 'Go to step ' + (k + 1), onclick: () => goStep(k + 1) }, String(k + 1))),
    h('button', { class: 'step add', title: 'Add a step at the end', onclick: () => { cfg.cueSteps = N + 1; saveConfig(); goStep(N + 1); } }, '+'),
    N > 1 ? h('button', { class: 'step add', title: 'Remove the last step. Layers only in it move to the step before.', onclick: () => {
      for (const l of layers) if (l.steps) { l.steps = l.steps.filter((k) => k !== N); if (!l.steps.length) l.steps = [N - 1]; }
      cfg.cueSteps = N - 1; if (cfg.cueStep > N - 1) cfg.cueStep = N - 1; pushLayers(); goStep(curStep());
    } }, '−') : null));
  box.append(seg('Change', [['fade', 'Fade'], ['cut', 'Cut']], cfg.cueTrans, (v) => { cfg.cueTrans = v; saveConfig(); renderCues(); }));
  if (cfg.cueTrans !== 'cut') box.append(slider('Fade time', 0.2, 5, 0.1, cfg.cueDur, (v) => { cfg.cueDur = v; saveConfig(); }, 's', 1));
  box.append(slider('Next after', 0, 600, 1, cfg.cueAuto, (v) => { cfg.cueAuto = v; saveConfig(); }, 's'),
    h('p', { class: 'hint' }, 'Pick the steps each layer shows in, in its Parameters. Go, the arrows or a clicker move to the next step, after going through any slides on screen. Next after moves on by itself. 0 waits for you.'));
}
setInterval(() => { if (stepEnds && $('cues')) { const el = document.querySelector('#cues .step.on'); if (el) el.title = `Next in ${Math.max(0, Math.ceil((stepEnds - Date.now()) / 1000))} s`; } }, 500);
$('cuego').addEventListener('click', () => { if (nextStep() !== curStep()) goStep(nextStep()); });
$('cueprev').addEventListener('click', () => stepShow(-1));
function renderCueLoop() { $('cueloop').classList.toggle('on', !!cfg.cueLoop); }
$('cueloop').addEventListener('click', () => { cfg.cueLoop = !cfg.cueLoop; saveConfig(); renderCueLoop(); });
$('cuenext').addEventListener('click', () => stepShow(1));
// which steps the selected layer shows in
function stepsRow(l) {
  const N = stepCount(), all = !Array.isArray(l.steps) || !l.steps.length;
  const toggle = (k) => {
    let st = all ? [] : l.steps.slice();
    st = st.includes(k) ? st.filter((x) => x !== k) : [...st, k].sort((a, b) => a - b);
    updateLayer(l.id, { steps: st.length ? st : undefined }, true); pushLayers();
  };
  return h('div', {}, h('div', { class: 'row' }, h('label', {}, 'Shows in'),
    h('div', { class: 'steps small' }, h('button', { class: 'step wide' + (all ? ' on' : ''), onclick: () => { updateLayer(l.id, { steps: undefined }, true); pushLayers(); } }, 'Every step'),
      ...Array.from({ length: N }, (_, k) => h('button', { class: 'step' + (!all && l.steps.includes(k + 1) ? ' on' : ''), onclick: () => toggle(k + 1) }, String(k + 1))))));
}

const UNITS = [[1, 'Metres'], [0.01, 'Centimetres'], [0.001, 'Millimetres'], [0.0254, 'Inches'], [0.3048, 'Feet']];
function renderModelProps(box, l, st) {
  const m = { ...MODEL_DEFAULTS, ...(l.model || {}) };
  const setM = (patch, rerender = false) => updateLayer(l.id, { model: patch }, rerender);
  box.append(seg('Mode', [['showcase', 'Showcase'], ['walk', 'Walk through']], m.mode, (v) => {
    setM({ mode: v }, true);
    if (v === 'walk') setTimeout(() => chan.postMessage({ t: 'walkStart', id: l.id }), 50);
  }));
  if (m.mode === 'showcase') {
    box.append(slider('Size', 0.2, 12, 0.1, m.size, (v) => setM({ size: v }), ' m', 1),
      slider('Height', 0, 4, 0.05, m.height, (v) => setM({ height: v }), ' m', 2),
      slider('Distance', 0.8, 20, 0.1, m.distance, (v) => setM({ distance: v }), ' m', 1),
      check('Auto-rotate', m.autoRotate, (v) => setM({ autoRotate: v })),
      h('div', { class: 'transport' }, h('button', { onclick: () => chan.postMessage({ t: 'resetView', id: l.id }) }, 'Reset view')),
      h('p', { class: 'hint' }, 'Drag in the preview to turn the model. Scroll to move it closer or further. Distance is measured from the sweet spot, so under about 2.7 m the model comes out in front of the wall.'));
  } else {
    box.append(h('div', { class: 'row' }, h('label', {}, 'Model units'),
      h('select', { onchange: (e) => { setM({ scale: +e.target.value }); setTimeout(() => chan.postMessage({ t: 'walkStart', id: l.id }), 50); } },
        UNITS.map(([v, t]) => h('option', { value: v, selected: Math.abs(m.scale - v) < 1e-9 }, t)))),
      slider('Walk speed', 0.3, 8, 0.1, m.speed, (v) => setM({ speed: v }), ' m/s', 1),
      h('div', { class: 'transport' }, h('button', { onclick: () => chan.postMessage({ t: 'walkStart', id: l.id }) }, 'Back to the start')),
      h('p', { class: 'hint' }, 'Click the preview, then use W A S D to move, Q and E or the arrow keys to turn, R and C to go up and down. Dragging in the preview also turns. An Xbox controller plugged into the cube PC works too.'));
  }
  box.append(seg('Lighting', [['studio', 'Studio'], ['outdoor', 'Outdoor'], ['pano', 'From 360°']], m.light, (v) => setM({ light: v }, true)),
    slider('Brightness', 0.3, 2.5, 0.05, m.exposure, (v) => setM({ exposure: v }), '', 2),
    check(m.mode === 'walk' ? 'Ground grid' : 'Floor shadow', m.ground, (v) => setM({ ground: v })));
  if (st.size) box.append(h('p', { class: 'hint' }, `Model size in its own units: ${st.size.map((x) => +x.toPrecision(3)).join(' × ')}${st.anim ? '. Its animations are playing.' : ''}`));
  if (status && status.gamepad) box.append(h('p', { class: 'hint ok' }, 'Controller connected.'));
}
function updateLive() {
  const l = selLayer();
  if (!l || l.media !== 'video') return;
  const st = lstat(l.id), seek = $('seek');
  if (seek && !seek.dataset.drag) { seek.max = Math.max(1, st.duration || 1); seek.value = st.time || 0; }
  const t = $('tcur'); if (t) t.textContent = fmt(st.time);
}

// ------------------------------------------------------------ live preview of the merged canvas
const pv = $('preview');
const pctx = pv.getContext('2d');
const pvframe = $('pvframe');
// testing only: a stand-in YouTube for the preview too
{ const yb = new URLSearchParams(location.search).get('ytbase'); if (yb) $('pvframe').src = '/output?role=preview&aa=1&ytbase=' + encodeURIComponent(yb); }
// the preview is a tiny copy of the renderer (role=preview) drawing ceiling, wall and floor unfolded
function sizePreview() {
  const { W, T } = canvasDims(cfg);
  const box = $('pvwrap');
  const maxW = box.clientWidth - 24, maxH = Math.max(200, box.clientHeight - 24);
  let w = maxW, hh = w * T / W;
  if (hh > maxH) { hh = maxH; w = hh * W / T; }
  w = Math.round(w); hh = Math.round(hh);
  const dpr = devicePixelRatio;
  for (const el of [pv, pvframe]) { el.style.width = w + 'px'; el.style.height = hh + 'px'; }
  $('pvbox').style.width = w + 'px'; $('pvbox').style.height = hh + 'px';
  if (pv.width !== Math.round(w * dpr) || pv.height !== Math.round(hh * dpr)) { pv.width = Math.round(w * dpr); pv.height = Math.round(hh * dpr); }
}
function drawPreview() {
  sizePreview();
  $('canvashint').textContent = rigOf(cfg).kind === 'row' ? 'Side by side' : 'Unfolded';
  const Wp = pv.width, Hp = pv.height, dpr = devicePixelRatio;
  pctx.setTransform(1, 0, 0, 1, 0, 0);
  pctx.clearRect(0, 0, Wp, Hp);
  const rg = rigOf(cfg);
  pctx.strokeStyle = 'rgba(255,255,255,0.35)'; pctx.lineWidth = dpr; pctx.setLineDash([6 * dpr, 4 * dpr]);
  for (const n of rg.names) { const c = rg.geo[n].canvas; pctx.strokeRect(c[0] * Wp + 0.5, c[1] * Hp + 0.5, c[2] * Wp - 1, c[3] * Hp - 1); }
  pctx.setLineDash([]);
  pctx.font = `600 ${11 * dpr}px system-ui`; pctx.textAlign = 'left'; pctx.textBaseline = 'top';
  for (const n of rg.names) {
    const c = rg.geo[n].canvas;
    const t = surfLabel(cfg, n).toUpperCase(), x = c[0] * Wp + 4 * dpr, y = c[1] * Hp + 5 * dpr;
    pctx.fillStyle = 'rgba(0,0,0,0.45)'; pctx.fillRect(x, y - 2 * dpr, pctx.measureText(t).width + 6 * dpr, 15 * dpr);
    pctx.fillStyle = 'rgba(255,255,255,0.8)'; pctx.fillText(t, x + 3 * dpr, y);
  }
  for (const l of shown()) {
    const k = kindOf(l);
    if (!(k === 'flat' || k === 'web') || !l.rect) continue;
    const [u, v, w, hh] = l.rect;
    const on = l.id === sel;
    pctx.strokeStyle = on ? '#c9a866' : 'rgba(170,175,185,0.5)'; pctx.lineWidth = (on ? 2 : 1) * dpr;
    pctx.setLineDash(l.visible === false ? [4 * dpr, 4 * dpr] : []);
    pctx.strokeRect(u * Wp, v * Hp, w * Wp, hh * Hp);
    pctx.setLineDash([]);
    if (on) {
      pctx.fillStyle = '#c9a866';
      for (const [cx, cy] of corners(l.rect)) pctx.fillRect(cx * Wp - 4 * dpr, cy * Hp - 4 * dpr, 8 * dpr, 8 * dpr);
      pctx.font = `600 ${11 * dpr}px system-ui`; pctx.textAlign = 'left'; pctx.textBaseline = 'bottom';
      pctx.fillText(l.name, u * Wp + 4 * dpr, Math.max(13 * dpr, v * Hp - 3 * dpr));
    }
  }
  // content still starting up says so where it will appear
  pctx.font = `600 ${12 * dpr}px system-ui`; pctx.textAlign = 'center'; pctx.textBaseline = 'middle';
  for (const l of shown()) {
    if (l.visible === false || lstat(l.id).loaded !== false) continue;
    const r = (kindOf(l) === 'flat' || kindOf(l) === 'web') && l.rect ? l.rect : [0, 0, 1, 1];
    const t = `Loading ${l.name || ''}…`, tx = (r[0] + r[2] / 2) * Wp, ty = (r[1] + r[3] / 2) * Hp, tw = pctx.measureText(t).width + 16 * dpr;
    pctx.fillStyle = 'rgba(10,10,12,0.75)'; pctx.fillRect(tx - tw / 2, ty - 11 * dpr, tw, 22 * dpr);
    pctx.fillStyle = 'rgba(230,230,226,0.9)'; pctx.fillText(t, tx, ty);
  }
  const s = selLayer();
  if (s && (kindOf(s) === 'model' || kindOf(s) === 'pano') && s.type !== 'text') {
    pctx.font = `600 ${11 * dpr}px system-ui`; pctx.fillStyle = '#c9a866'; pctx.textAlign = 'center'; pctx.textBaseline = 'bottom';
    const walk = kindOf(s) === 'model' && (s.model || {}).mode === 'walk';
    pctx.fillText(kindOf(s) === 'pano' ? 'Drag to turn the 360° picture' : walk ? 'Click here, then W A S D to walk, Q E to turn' : 'Drag to turn the model, scroll to zoom', Wp / 2, Hp - 6 * dpr);
  }
}
function corners(r) { const [u, v, w, hh] = r; return [[u, v], [u + w, v], [u, v + hh], [u + w, v + hh]]; }
let lastDraw = 0;
function previewLoop(t) { if (t - lastDraw > 60) { lastDraw = t; drawPreview(); } requestAnimationFrame(previewLoop); }

// dragging on the preview
let drag = null;
// e.cuv: a canvas point given directly (from the 3D view)
function pvUV(e) { if (e.cuv) return e.cuv; const r = pv.getBoundingClientRect(); return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height]; }
function snapLines() {
  const rg = rigOf(cfg), u = new Set([0, 0.5, 1]), v = new Set([0, 1]);
  for (const n of rg.names) { const c = rg.geo[n].canvas; u.add(c[0]); u.add(c[0] + c[2]); v.add(c[1]); v.add(c[1] + c[3]); }
  return { u: [...u], v: [...v] };
}
function snap(val, lines, tolPx, sizePx) { for (const L of lines) if (Math.abs(val - L) * sizePx < tolPx) return L; return val; }
function pvCapture(e) { if (!e.cuv) pv.setPointerCapture(e.pointerId); }
function pvRect(e) { if (!e.cuv) return pv.getBoundingClientRect(); const { W, T } = canvasDims(cfg); return { width: 1400, height: 1400 * T / W }; }
let pvClick = null, pvRight = null;   // Interact: a press on the flat preview that turns out to be a click goes to the content
function pvDown(e) {
  if (!e.cuv) pv.focus();
  if (e.button === 2 && !e.cuv) { pvRight = { x: e.clientX, y: e.clientY }; return; }
  const [u, v] = pvUV(e);
  pvClick = !e.cuv && cfg.canvasMouse !== 'arrange' && e.button !== 1 ? { cuv: [u, v], x: e.clientX, y: e.clientY, button: e.button } : null;
  const rect = pvRect(e);
  const tolU = 9 / rect.width, tolV = 9 / rect.height;
  const s = selLayer();
  const boxy = (l) => l && (kindOf(l) === 'flat' || kindOf(l) === 'web') && l.rect;
  if (boxy(s)) {
    const ci = corners(s.rect).findIndex(([cu, cv]) => Math.abs(cu - u) < tolU && Math.abs(cv - v) < tolV);
    if (ci >= 0) { drag = { mode: 'resize', id: s.id, corner: ci, start: s.rect.slice() }; pvCapture(e); return; }
  }
  const inside = (l) => boxy(l) && u >= l.rect[0] && u <= l.rect[0] + l.rect[2] && v >= l.rect[1] && v <= l.rect[1] + l.rect[3];
  const hit = boxy(s) && inside(s) ? s : [...layers].reverse().find((l) => l.visible !== false && inside(l));
  // Interact: pressing on a web page or game uses it (drag a map, scroll a page), like on the canvas window.
  // Arrange is for moving it.
  if (hit && kindOf(hit) === 'web' && cfg.canvasMouse !== 'arrange') {
    if (hit.id !== sel) { sel = hit.id; renderLayers(); renderProps(); }
    pvClick = null;
    drag = { mode: 'page', id: hit.id, button: e.button };
    vpointer('down', { cuv: [u, v], button: e.button });
    pvCapture(e); return;
  }
  if (hit) {
    if (hit.id !== sel) { sel = hit.id; renderLayers(); renderProps(); }
    drag = { mode: 'move', id: hit.id, u0: u, v0: v, start: hit.rect.slice() };
    pvCapture(e); return;
  }
  // text placed in the room moves when the press lands on it
  const dir = canvasDir(cfg, u, v);
  const onText = (l) => l && l.type === 'text' && l.place === 'room' && l.visible !== false && dir && roomTextCovers(l, dir, lstat(l.id).aspect);
  const txt = onText(s) ? s : [...layers].reverse().find(onText);
  if (txt) {
    if (txt.id !== sel) { sel = txt.id; renderLayers(); renderProps(); }
    pvClick = null;
    drag = { mode: 'text', id: txt.id, dir };
    pvCapture(e); return;
  }
  const turns = (l) => l && l.visible !== false && (kindOf(l) === 'model' || kindOf(l) === 'pano') && l.type !== 'text';
  const target = turns(s) ? s : [...layers].reverse().find(turns);
  if (target) {
    if (target.id !== sel) { sel = target.id; renderLayers(); renderProps(); }
    drag = { mode: 'spin', id: target.id, x: e.clientX, y: e.clientY };
    pvCapture(e);
  }
}
pv.addEventListener('pointerdown', pvDown);
pv.addEventListener('contextmenu', (e) => {
  e.preventDefault();
  if (!pvRight || Math.hypot(e.clientX - pvRight.x, e.clientY - pvRight.y) > 5) { pvRight = null; return; }
  pvRight = null;
  const r = pv.getBoundingClientRect(), l = layerAtUV((e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height);
  if (l) openCtx(e.clientX, e.clientY, l);
});
function pvMove(e) {
  if (pvClick && Math.hypot(e.clientX - pvClick.x, e.clientY - pvClick.y) > 4) pvClick = null;
  if (!drag) return;
  if (drag.mode === 'page') { vpointer('move', { cuv: pvUV(e), button: drag.button }); return; }
  const l = layers.find((x) => x.id === drag.id);
  if (!l) return;
  const rect = pvRect(e);
  const SL = snapLines();
  if (drag.mode === 'move') {
    const [u, v] = pvUV(e);
    let nu = drag.start[0] + (u - drag.u0), nv = drag.start[1] + (v - drag.v0);
    const w = drag.start[2], hh = drag.start[3];
    const su = snap(nu, SL.u, 8, rect.width), su2 = snap(nu + w, SL.u, 8, rect.width);
    nu = su !== nu ? su : su2 !== nu + w ? su2 - w : nu;
    const sv = snap(nv, SL.v, 8, rect.height), sv2 = snap(nv + hh, SL.v, 8, rect.height);
    nv = sv !== nv ? sv : sv2 !== nv + hh ? sv2 - hh : nv;
    l.rect = [nu, nv, w, hh];
    pushLayers(false);
  } else if (drag.mode === 'resize') {
    let [u, v] = pvUV(e);
    u = snap(u, SL.u, 8, rect.width); v = snap(v, SL.v, 8, rect.height);
    let [x0, y0, w, hh] = drag.start;
    let x1 = x0 + w, y1 = y0 + hh;
    if (drag.corner === 0 || drag.corner === 2) x0 = u; else x1 = u;
    if (drag.corner === 0 || drag.corner === 1) y0 = v; else y1 = v;
    const nx0 = Math.min(x0, x1), nx1 = Math.max(x0, x1), ny0 = Math.min(y0, y1), ny1 = Math.max(y0, y1);
    l.rect = [nx0, ny0, Math.max(0.01, nx1 - nx0), Math.max(0.005, ny1 - ny0)];
    pushLayers(false);
  } else if (drag.mode === 'text') {
    const [u, v] = pvUV(e), dir = canvasDir(cfg, u, v);
    if (!dir) return;
    Object.assign(l, roomTextMoved(l, drag.dir, dir));
    drag.dir = dir;
    pushLayers(false);
  } else if (drag.mode === 'spin') {
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    drag.x = e.clientX; drag.y = e.clientY;
    if (kindOf(l) === 'pano') {
      l.yaw = (((l.yaw || 0) - dx * 0.4 + 540) % 360) - 180;
      l.pitch = clamp((l.pitch || 0) + dy * 0.2, -45, 45);
      pushLayers(false);
    } else chan.postMessage({ t: 'spin', id: l.id, dyaw: dx * 0.01, dpitch: dy * 0.006 });
  }
}
pv.addEventListener('pointermove', pvMove);
function pvUp() { if (drag) renderProps(); drag = null; }
pv.addEventListener('pointerup', (e) => {
  if (drag && drag.mode === 'page') { vpointer('up', { cuv: pvUV(e), button: drag.button }); drag = null; return; }
  pvUp();
  if (pvClick) { const c = pvClick; pvClick = null; vpointer('down', c); vpointer('up', c); }
});
pv.addEventListener('wheel', (e) => {
  // scrolling over a web page or game scrolls or zooms it, as on the canvas window
  if (cfg.canvasMouse !== 'arrange') {
    const [u, v] = pvUV(e), l = layerAtUV(u, v);
    if (l && kindOf(l) === 'web') { e.preventDefault(); chan.postMessage({ t: 'vpointer', to: outputOpen() ? 'canvas' : 'preview', type: 'wheel', cu: u, cv: v, deltaY: e.deltaY }); return; }
    if (l && l.type === 'visual' && kindOf(l) === 'flat') {   // a visual box grows and shrinks around its middle
      e.preventDefault();
      const [x, y, w, hh] = l.rect, k = Math.exp(-e.deltaY * 0.0012), nw = clamp(w * k, 0.02, 3), nh = nw * hh / w;
      updateLayer(l.id, { rect: [x + (w - nw) / 2, y + (hh - nh) / 2, nw, nh] }); return;
    }
  }
  const s = selLayer() || [...layers].reverse().find((l) => kindOf(l) === 'model');
  if (!s || kindOf(s) !== 'model') return;
  e.preventDefault();
  if ((s.model || {}).mode === 'walk') chan.postMessage({ t: 'nav', id: s.id, v: { fwd: e.deltaY < 0 ? 1 : -1 } });
  else chan.postMessage({ t: 'spin', id: s.id, dzoom: e.deltaY * 0.004 });
}, { passive: false });

// walking with the keyboard while the preview has focus
const held = new Set();
function walkTarget() {
  const s = selLayer();
  if (s && kindOf(s) === 'model') return s;
  return [...layers].reverse().find((l) => kindOf(l) === 'model' && l.visible !== false);
}
function navVector() {
  const k = (...a) => a.some((x) => held.has(x));
  return { fwd: (k('w', 'arrowup') ? 1 : 0) - (k('s', 'arrowdown') ? 1 : 0), strafe: (k('d') ? 1 : 0) - (k('a') ? 1 : 0),
    turn: (k('q', 'arrowleft') ? 1 : 0) - (k('e', 'arrowright') ? 1 : 0), rise: (k('r') ? 1 : 0) - (k('c') ? 1 : 0) };
}
function sendNav() {
  const t = walkTarget();
  if (!t) return;
  const v = navVector();
  if ((t.model || {}).mode === 'walk') chan.postMessage({ t: 'nav', id: t.id, v });
  else if (v.turn || v.fwd) chan.postMessage({ t: 'spin', id: t.id, dyaw: -v.turn * 0.05, dzoom: -v.fwd * 0.08 });
}
const NAVKEYS = ['w', 'a', 's', 'd', 'q', 'e', 'r', 'c', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'];
pv.addEventListener('keydown', (e) => {
  const k = e.key.toLowerCase();
  if (NAVKEYS.includes(k)) { e.preventDefault(); e.stopPropagation(); if (!held.has(k)) { held.add(k); sendNav(); } return; }
  if (k === 'delete' && sel) { removeLayer(sel); e.preventDefault(); }
});
pv.addEventListener('keyup', (e) => { const k = e.key.toLowerCase(); if (held.delete(k)) sendNav(); });
pv.addEventListener('blur', () => { held.clear(); sendNav(); });
setInterval(() => { if (held.size) sendNav(); }, 200);

// ------------------------------------------------------------ in-page dialog
// (the browser's own confirm and prompt boxes stop the page, so they are never used)
function ask(text, { input = null, ok = 'OK', noCancel = false } = {}) {
  return new Promise((resolve) => {
    const inp = input !== null ? h('input', { type: 'text', value: input, class: 'dlginput' }) : null;
    const close = (v) => { back.remove(); resolve(v); };
    const okBtn = h('button', { class: 'primary', onclick: () => close(inp ? inp.value : true) }, ok);
    const back = h('div', { class: 'dlgback', onclick: (e) => { if (e.target === back && !noCancel) close(inp ? null : false); } },
      h('div', { class: 'dlg' }, h('p', {}, text), inp,
        h('div', { class: 'dlgbtns' }, noCancel ? null : h('button', { onclick: () => close(inp ? null : false) }, 'Cancel'), okBtn)));
    back.addEventListener('keydown', (e) => { if (e.key === 'Enter') okBtn.click(); if (e.key === 'Escape' && !noCancel) close(inp ? null : false); });
    document.body.append(back);
    (inp || okBtn).focus(); if (inp) inp.select();
  });
}

// ------------------------------------------------------------ help tab
const helpIdOf = (l, kind) => (l.media === 'slides' ? 'slides' : ['web', 'cube', 'visual', 'text', 'colour', 'camera', 'screen'].includes(l.type) ? l.type : kind === 'model' ? 'model' : kind === 'pano' ? 'pano' : 'flat');
function openHelp(id) {
  showTab('help');
  const el = id && document.getElementById('help-' + id);
  if (el) { el.scrollIntoView({ block: 'start' }); el.classList.add('hl'); setTimeout(() => el.classList.remove('hl'), 1500); }
}
let roomCheck = null;   // the room check: { i: surface index }
function renderHelp() {
  const box = $('help');
  box.innerHTML = '';
  box.append(h('h2', {}, 'Getting started'),
    h('ol', { class: 'steps' }, GETTING_STARTED.map(([t, d]) => h('li', {}, h('b', {}, t + '. '), d))));
  box.append(h('h2', { id: 'help-check' }, 'Check the room'), renderCheck());
  box.append(h('h2', {}, 'Kinds of layer'),
    h('p', {}, 'The ? beside a layer\'s name in its settings opens its part of this list.'),
    ...LAYER_HELP.map(([id, t, d, tips]) => h('div', { class: 'lh', id: 'help-' + id }, h('h3', {}, t), h('p', {}, d), tips.length ? h('ul', {}, tips.map((x) => h('li', {}, x))) : null)));
  box.append(h('h2', { id: 'help-keys' }, 'Keyboard shortcuts'),
    h('table', {}, h('tr', {}, h('th', {}, 'Keys'), h('th', {}, 'What it does'), h('th', {}, 'Where')),
      SHORTCUTS.map(([k, d, w]) => h('tr', {}, h('td', {}, h('kbd', {}, k)), h('td', {}, d), h('td', {}, w)))));
}
// The room check shows the test pattern and goes through the surfaces one at a time, fixing what can be fixed here.
function renderCheck() {
  const wrap = h('div', { class: 'check' });
  const names = rigNames(cfg);
  if (!roomCheck) {
    wrap.append(h('p', {}, 'Shows a labelled test pattern on every screen, then asks about each surface in turn. Wrong turns and mirroring are fixed as you answer.'),
      h('div', { class: 'btns' }, h('button', { class: 'primary', onclick: async () => {
        if (!outputOpen()) { await openOutput(); await new Promise((r) => setTimeout(r, 1500)); }
        roomCheck = { i: 0 }; chan.postMessage({ t: 'test', on: true }); renderHelp();
      } }, outputOpen() ? 'Start the check' : 'Open the canvas and start')));
    return wrap;
  }
  const n = names[roomCheck.i];
  if (!n) {
    wrap.append(h('p', { class: 'q' }, 'All surfaces checked.'), h('div', { class: 'btns' }, h('button', { onclick: () => { roomCheck = null; chan.postMessage({ t: 'test', on: false }); renderHelp(); } }, 'Finish and hide the test pattern')));
    return wrap;
  }
  const label = surfLabel(cfg, n);
  const fix = (patch, again) => { patch(); pushCfg(); if (!again) roomCheck.i++; renderHelp(); };
  const turn = (d) => { cfg.rot = cfg.rot || {}; cfg.rot[n] = (((cfg.rot[n] || 0) + d) % 360 + 360) % 360; };
  wrap.append(h('p', {}, `Surface ${roomCheck.i + 1} of ${names.length}`),
    h('p', { class: 'q' }, `Look at the ${label.toLowerCase()}. Does it show "${label.toUpperCase()}", the right way up and reading normally?`),
    h('div', { class: 'btns' },
      h('button', { class: 'primary', onclick: () => { roomCheck.i++; renderHelp(); } }, 'Yes, it looks right'),
      h('button', { onclick: () => fix(() => turn(180), true) }, 'It\'s upside down'),
      h('button', { onclick: () => fix(() => turn(90), true) }, 'It\'s on its side'),
      h('button', { onclick: () => fix(() => { cfg.flip = cfg.flip || {}; cfg.flip[n] = !cfg.flip[n]; }, true) }, 'It reads backwards'),
      h('button', { onclick: () => { roomCheck = null; chan.postMessage({ t: 'test', on: false }); showTab('setup'); impStatus(`The ${label.toLowerCase()} is on the wrong display. Pick the right display for it here, then run the check again from Help.`); } }, 'It\'s on a different screen'),
      h('button', { onclick: () => { roomCheck = null; chan.postMessage({ t: 'test', on: false }); renderHelp(); } }, 'Stop')),
    h('p', {}, 'After a fix, look again: the same question stays until you say it looks right.'));
  return wrap;
}

// ------------------------------------------------------------ code errors
// what went wrong with shader code, in plain words: each "Line n" jumps to that line in the box, and the graphics card's
// own wording is kept under Details
function codeError(err, ta) {
  if (!err) return null;
  const [plain, raw] = String(err).replace(/^Custom code: /, '').split('\nDetails:\n');
  const goLine = (n) => { const lines = ta.value.split('\n'); const at = lines.slice(0, n - 1).join('\n').length + (n > 1 ? 1 : 0); ta.focus(); ta.setSelectionRange(at, at + (lines[n - 1] || '').length); ta.scrollTop = Math.max(0, (n - 4) * 15); };
  return h('div', { class: 'codeerr' },
    ...plain.split('\n').map((ln) => { const m = /^Line (\d+): (.*)$/.exec(ln); return h('p', {}, m ? h('button', { class: 'mini', onclick: () => goLine(+m[1]) }, 'Line ' + m[1]) : null, m ? ' ' + m[2] : ln); }),
    raw ? h('details', {}, h('summary', {}, 'Details'), h('pre', {}, raw)) : null);
}
let nodeErrors = {};
function showNodeErrors() {
  const box = document.querySelector('.codeerr-slot'); if (!box) return;
  box.innerHTML = '';
  const el = codeError(nodeErrors[box.dataset.node], box.previousElementSibling.previousElementSibling);
  if (el) box.append(el);
}

// ------------------------------------------------------------ sessions
async function loadSessions() {
  let list = [];
  try { const r = await fetch('/api/sessions', { cache: 'no-store' }); list = (await r.json()).sessions || []; } catch (e) { /* none */ }
  const sel2 = $('sessions');
  sel2.innerHTML = '';
  sel2.append(h('option', { value: '' }, list.length ? 'Choose a session…' : 'No saved sessions yet'));
  for (const s of list) sel2.append(h('option', { value: s.name, selected: s.name === sessionName }, s.name));
}
async function saveSession(asNew) {
  let name = sessionName;
  if (asNew || !name) {
    name = ((await ask('Name for this session:', { input: sessionName || 'My session', ok: 'Save' })) || '').trim();
    if (!name) return;
  }
  if (!/^[\w\- .()']+$/.test(name)) { await ask('Use letters, numbers, spaces, dots, dashes or brackets in the name.', { ok: 'OK', noCancel: true }); return; }
  const r = await fetch('/api/sessions/' + encodeURIComponent(name), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name, layers, cues, steps: { count: cfg.cueSteps, step: cfg.cueStep, trans: cfg.cueTrans, dur: cfg.cueDur, auto: cfg.cueAuto, loop: cfg.cueLoop } }) });
  if (r.ok) { sessionName = name; $('sessnote').textContent = `Saved "${name}"`; loadSessions(); }
}
async function openSession(name) {
  if (!name) return;
  const r = await fetch('/api/sessions/' + encodeURIComponent(name), { cache: 'no-store' });
  if (!r.ok) return;
  const s = await r.json();
  layers = Array.isArray(s.layers) ? s.layers : [];
  cues = Array.isArray(s.cues) ? s.cues : [];
  if (s.steps) { cfg.cueSteps = s.steps.count || 1; cfg.cueStep = 1; cfg.cueTrans = s.steps.trans || 'fade'; cfg.cueDur = s.steps.dur ?? 0.8; cfg.cueAuto = s.steps.auto || 0; cfg.cueLoop = !!s.steps.loop; renderCueLoop(); }
  renderCues();
  sel = layers.length ? layers[layers.length - 1].id : null;
  sessionName = name; $('sessnote').textContent = `Loaded "${name}"`;
  pushLayers();
}
// earlier versions of a session (kept each time it is saved or deleted): open one on the canvas, then Save to keep it
async function sessionHistory(btn) {
  const name = $('sessions').value || sessionName;
  const b = btn.getBoundingClientRect();
  if (!name) { openMenu(b.left, b.top - 8, { name: 'History' }, [['Choose a saved session first', () => {}, '', false]]); aboveBtn(b); return; }
  let versions = [];
  try { versions = (await (await fetch('/api/sessionHistory/' + encodeURIComponent(name), { cache: 'no-store' })).json()).versions || []; } catch (e) { /* none */ }
  const when = (t) => { const d = new Date(t); return d.toLocaleDateString([], { day: 'numeric', month: 'short' }) + ', ' + d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }); };
  const items = versions.length ? versions.map((v) => ['As it was before ' + when(v), async () => {
    const r = await fetch(`/api/sessionHistory/${encodeURIComponent(name)}/${v}`, { cache: 'no-store' });
    if (!r.ok) return;
    const st = await r.json();
    layers = Array.isArray(st.layers) ? st.layers : []; cues = Array.isArray(st.cues) ? st.cues : [];
    renderCues(); sel = layers.length ? layers[layers.length - 1].id : null; sessionName = name;
    $('sessnote').textContent = `Opened "${name}" as it was before ${when(v)}. Press Save to keep this version.`;
    pushLayers();
  }]) : [['No earlier versions yet', () => {}]];
  openMenu(b.left, b.top - 8, { name: 'History of ' + name }, items);
  aboveBtn(b);
}
// a menu opened from a button sits just above it, so it never covers the button
function aboveBtn(b) { if (ctxEl) ctxEl.style.top = Math.max(4, b.top - ctxEl.getBoundingClientRect().height - 4) + 'px'; }
async function deleteSession() {
  const name = $('sessions').value;
  if (!name || !(await ask(`Delete the session "${name}"?`, { ok: 'Delete' }))) return;
  await fetch('/api/sessions/' + encodeURIComponent(name), { method: 'DELETE' });
  if (sessionName === name) sessionName = '';
  loadSessions();
}

// ------------------------------------------------------------ setup tab
function renderSetup() {
  const box = $('setup');
  box.innerHTML = '';
  const layoutSel = h('select', { onchange: (e) => { cfg.layout = e.target.value; pushCfg(); renderSetup(); } },
    Object.entries(LAYOUTS).map(([k, l]) => h('option', { value: k, selected: cfg.layout === k }, l.label)));
  const diag = h('canvas', { width: 480, height: 300, class: 'diag' });
  box.append(renderRigSetup());
  const sec = h('section', {}, h('h3', {}, 'Output'), h('div', { class: 'row' }, h('label', {}, 'Layout'), layoutSel));
  if (cfg.layout === 'span') {
    sec.append(h('p', { class: 'hint' }, 'One borderless canvas window covers all the displays, like Igloo Core Engine. Tell the engine which display is which.'));
    // two surfaces on one display only works on purpose (split into areas): say so plainly
    const byKey = {};
    for (const [n, sc] of Object.entries(cfg.screens || {})) if (sc && sc.key && rigNames(cfg).includes(n)) (byKey[sc.key] = byKey[sc.key] || []).push(n);
    const shared = Object.values(byKey).filter((ns) => ns.length > 1 && !ns.every((n) => cfg.sub && cfg.sub[n]));
    for (const ns of shared) sec.append(h('p', { class: 'hint err' }, `${ns.map((n) => surfLabel(cfg, n)).join(' and ')} are both on the same display, so they will show on top of each other. Pick a different display for one of them, or split the display into areas.`));
    const list = detected || [];
    sec.append(h('div', { class: 'row' }, h('label', {}, 'Displays'),
      h('button', { onclick: async () => { await screenDetails(); renderSetup(); } }, list.length ? 'Detect again' : 'Detect displays'),
      list.length ? h('button', { onclick: () => { const a = autoAssign(list, cfg); if (a) { cfg.screens = a; pushCfg(); renderSetup(); } } }, 'Assign automatically') : null));
    if (list.length) {
      sec.append(h('table', { class: 'crop' }, h('tr', {}, ['Display', 'Size', 'Position', ''].map((t) => h('th', {}, t))),
        list.map((d, i) => h('tr', {}, h('td', {}, dispName(d, i)), h('td', {}, `${Math.round(d.width * d.devicePixelRatio)}×${Math.round(d.height * d.devicePixelRatio)}`),
          h('td', {}, `${d.left}, ${d.top}`), h('td', {}, d.isPrimary ? 'main display' : '')))));
    } else sec.append(h('p', { class: 'hint' }, 'Press Detect displays.'));
    const shareGroups = new Set();
    for (const role of rigNames(cfg)) {
      const sx = cfg.rig.kind === 'custom' && cfg.rig.surfs.find((q) => q.n === role);
      const mates = sx && sx.group ? cfg.rig.surfs.filter((q) => q.group === sx.group) : null;
      if (mates && mates.length > 1) {
        if (shareGroups.has(sx.group)) continue;
        shareGroups.add(sx.group);
        const saved = cfg.screens[role];
        const opts = [h('option', { value: '' }, saved ? `${saved.num || saved.label ? dispName(saved) : 'Saved display'} (${surfacePx(cfg, role).join('×')})` : 'Not assigned')];
        list.forEach((d, i) => opts.push(h('option', { value: String(i) }, `${dispName(d, i)}, ${Math.round(d.width * d.devicePixelRatio)}×${Math.round(d.height * d.devicePixelRatio)}`)));
        const names = 'Covers ' + mates.map((q) => (q.label.match(/\((\w+)/) || [])[1] || q.label).join(', ');
        const outN = (sx.group.match(/^wo(\d+)$/) || [])[1];
        sec.append(h('div', { class: 'row' }, h('label', {}, (outN ? `Wall output ${outN}` : 'Wall') + ' display'),
          h('select', { title: 'Shared by ' + names, onchange: (e) => { if (e.target.value !== '') { const si = screenInfo(list[+e.target.value]); for (const q of mates) cfg.screens[q.n] = si; pushCfg(); renderSetup(); } } }, opts),
          h('span', { class: 'dim sharenote' }, names)));
        continue;
      }
      const saved = cfg.screens[role];
      const opts = [h('option', { value: '' }, saved ? `${saved.num || saved.label ? dispName(saved) : 'Saved display'} (${surfacePx(cfg, role).join('×')})` : 'Not assigned')];
      list.forEach((d, i) => opts.push(h('option', { value: String(i) }, `${dispName(d, i)}, ${Math.round(d.width * d.devicePixelRatio)}×${Math.round(d.height * d.devicePixelRatio)}`)));
      sec.append(h('div', { class: 'row' }, h('label', {}, surfLabel(cfg, role) + ' display'),
        h('select', { onchange: (e) => { if (e.target.value !== '') { cfg.screens[role] = screenInfo(list[+e.target.value]); pushCfg(); renderSetup(); } } }, opts), partSelect(role)));
    }
    sec.append(check('Open on start', !!cfg.autoOpen, (v) => { cfg.autoOpen = v; pushCfg(); }),
      h('p', { class: 'hint' }, 'Opens the canvas window when Engine³ starts.'));
    sec.append(diag);
  } else sec.append(diag, cropTable());
  sec.append(h('div', { class: 'row' }, h('label', {}, 'Performance'),
    h('select', { onchange: (e) => { cfg.perf = e.target.value; pushCfg(); renderSetup(); } },
      Object.entries(PERF).map(([k, p]) => h('option', { value: k, selected: cfg.perf === k }, p.label)))));
  const P = PERF[cfg.perf] || PERF.balanced;
  const percent = (k) => `${Math.round(k * 100)}%`;
  sec.append(h('p', { class: 'hint' }, (P.canvas < 1 ? `The whole canvas is drawn at ${percent(P.canvas)} size. ` : 'Pictures, video and text are drawn at full sharpness. ')
    + (P.detail < 1 ? `3D models, visuals and 360 pictures are drawn at ${percent(P.detail)}. ` : '3D models, visuals and 360 pictures are too. ')
    + `${P.shadow ? 'Shadows on' : 'Shadows off'}, smoothing ${P.aa ? 'on' : 'off'}. The canvas window reopens to apply changes.`
    + (status && status.render ? ` The main window is drawing ${status.render[0]}×${status.render[1]} at ${status.fps} fps.` : '')));
  sec.append(h('div', { class: 'row' }, h('label', {}, 'YouTube quality'),
    h('select', { onchange: (e) => { cfg.ytQuality = e.target.value; pushCfg(); } },
      [['hd1080', 'Up to 1080p'], ['hd1440', 'Up to 1440p'], ['hd2160', 'Up to 4K (recommended)'], ['highres', 'Up to 8K (needs a strong PC)']].map(([k, t]) => h('option', { value: k, selected: (cfg.ytQuality || 'hd2160') === k }, t)))),
    h('p', { class: 'hint' }, 'The most YouTube may send. Lower it if YouTube videos stutter.'));
  box.append(sec);
  drawDiagram(diag);
  box.append(renderMapping());
  renderShellSetup(box);
  const orient = h('div', {});
  for (const u of displayUnits()) {
    const s = u.names[0], all = (f) => { for (const n of u.names) f(n); fixGroups(); pushCfg(); };
    orient.append(h('div', { class: 'row' }, h('label', {}, u.label),
      h('select', { onchange: (ev) => all((n) => { cfg.rot[n] = +ev.target.value; }) },
        (u.group ? [0, 180] : [0, 90, 180, 270]).map((d) => h('option', { value: d, selected: (cfg.rot[s] || 0) === d }, d ? `Rotate ${d}°` : 'Normal'))),
      h('input', { type: 'checkbox', checked: !!cfg.flip[s], onchange: (ev) => all((n) => { cfg.flip[n] = ev.target.checked; }) }),
      h('label', { class: 'inline' }, 'Mirror')));
  }
  box.append(h('section', {}, h('h3', {}, 'Screen orientation'),
    h('p', { class: 'hint' }, 'Turn on the test pattern. If a screen is upside down or mirrored, fix it here.'),
    h('button', { class: 'testbtn', onclick: toggleTest }, status && status.test ? 'Hide test pattern' : 'Show test pattern'), orient));
  // updates last, at the bottom of Settings
  box.append(h('section', {}, h('h3', {}, 'Cues'),
    seg('Cues panel', [['off', 'Hidden'], ['on', 'Shown']], cfg.showCues ? 'on' : 'off', (v) => { cfg.showCues = v === 'on'; saveConfig(); applyCuesShown(); renderSetup(); pushLayers(); renderCues(); }),
    h('p', { class: 'hint' }, 'Cues save the canvas as it is so you can step through a running order with Go or a presentation clicker. Show the panel if you want to use them.')));
  if (window.cubeShell.onUpdate) { const ub = h('div', { id: 'updbox' }); fillUpdates(ub); box.append(h('section', {}, h('h3', {}, 'Updates'), ub)); }
}
// ------------------------------------------------------------ display setup: the room model
// Every screen is a surface in 3D: flat or curved, placed, turned and sized freely. Templates only give a starting point.
const TEMPLATES = [
  ['halfcube', 'Half-cube', 'halfcube'],
  ['onewall', 'Half-cube, one wall', 'onewall'],
  ['row3', 'Three monitors', { kind: 'row', count: 3, angle: 20 }],
  ['row1', 'One screen', { kind: 'row', count: 1 }],
  ['curved', 'Curved wall', { kind: 'curved', walls: 2, arc: 120, floor: true, ceiling: true }],
];
let room = { el: null, ed: null, sel: null, mode: 'translate', snap: true, loading: false, fine: false, content: false };
let roomPushT = 0, roomPushTimer = null;
function roomSurfs() { return rigToSurfs(cfg); }
// the first change to a template rig turns it into a custom one, keeping the screen names (and their displays and mapping)
function ensureCustom() {
  if (cfg.rig.basic) cfg.rig = { ...cfg.rig, basic: '' };
  if (cfg.rig.kind === 'custom') return;
  const surfs = rigToSurfs(cfg);
  if (!cfg.eye) { const e = rigOf(cfg).eye; cfg.eye = { x: +e[0].toFixed(3), y: +e[1].toFixed(3), z: +e[2].toFixed(3) }; }
  cfg.rig = { ...cfg.rig, kind: 'custom', surfs, master: rigMaster(cfg) };
}
// Displays as the user sees them: screens that share a display (the half-cube's wrapped wall) are one entry,
// mapped and turned as one picture. key: the map key ('g' + group for a shared display, else the screen's name).
function displayUnits() {
  const out = [];
  for (const n of rigNames(cfg)) {
    const x = cfg.rig.kind === 'custom' && cfg.rig.surfs.find((q) => q.n === n);
    const mates = x && x.group ? cfg.rig.surfs.filter((q) => q.group === x.group) : [];
    if (mates.length > 1) {
      if (out.some((u) => u.key === 'g' + x.group)) continue;
      const k = (x.group.match(/^wo(\d+)$/) || [])[1];
      const sides = mates.map((q) => (q.label.match(/\((\w+)/) || [])[1] || q.label).join(', ');
      out.push({ key: 'g' + x.group, names: mates.map((q) => q.n), label: k ? `Wall output ${k}` : 'Wall', sides, group: x.group });
    } else out.push({ key: n, names: [n], label: surfLabel(cfg, n) });
  }
  return out;
}
// the four corners and the outline set for a whole shared display, passed on to each screen on it
function deriveGroupMaps() {
  for (const u of displayUnits()) {
    if (!u.group) continue;
    const um = cfg.map[u.key];
    for (const n of u.names) {
      const sb = cfg.sub[n]; if (!sb) continue;
      if (!um) { delete cfg.map[n]; continue; }
      // This screen's part of the shared display's patch: its own four corners, and how far each of its edges bows
      // (where the middle of the edge really is, against the straight line between its corners).
      const Q = um.pins || DEF_PINS();      // lower-left, lower-right, upper-right, upper-left, in display units, y down
      const bowed = !bowsAreFlat(um.bows);
      const at = (x, y) => patchPoint(Q, bowed ? um.bows : null, x, 1 - y);   // x across the display, y down
      const loc = (p) => [(p[0] - sb[0]) / sb[2], (p[1] - sb[1]) / sb[3]];
      const [x0, y0, x1, y1] = [sb[0], sb[1], sb[0] + sb[2], sb[1] + sb[3]];
      const corners = [at(x0, y1), at(x1, y1), at(x1, y0), at(x0, y0)];
      const m = {};
      if (um.pins || bowed) m.pins = corners.map(loc);
      if (bowed) {
        // the points along each of this screen's edges (bottom, right, top, left): where each really is on the
        // shared patch, against the straight line between this screen's own corners
        const along = [(t) => [x0 + (x1 - x0) * t, y1], (t) => [x1, y1 + (y0 - y1) * t], (t) => [x0 + (x1 - x0) * t, y0], (t) => [x0, y1 + (y0 - y1) * t]];
        const ends = [[0, 1], [1, 2], [3, 2], [0, 3]];   // the corners each edge runs between, in the direction t runs
        m.bows = along.map((edge, e) => BOW_POSITIONS.map((t) => {
          const on = at(...edge(t)), a = corners[ends[e][0]], b = corners[ends[e][1]];
          return [(on[0] - (a[0] + (b[0] - a[0]) * t)) / sb[2], (on[1] - (a[1] + (b[1] - a[1]) * t)) / sb[3]];
        }));
      }
      if (um.mask && um.mask.length) m.mask = um.mask.map(loc);
      if (m.pins || m.mask) cfg.map[n] = m; else delete cfg.map[n];
    }
  }
}
function fixGroups() {
  if (cfg.rig.kind !== 'custom') return;
  const count = {};
  for (const x of cfg.rig.surfs) if (x.group) count[x.group] = (count[x.group] || 0) + 1;
  cfg.sub = cfg.sub || {};
  for (const x of cfg.rig.surfs) if (x.group && count[x.group] === 1) delete cfg.sub[x.n];
  const gs = groupSubs(cfg);
  // a shared display turned 180° or mirrored: its screens swap sides on it
  for (const [n, sb] of Object.entries(gs)) {
    const x = cfg.rig.surfs.find((q) => q.n === n);
    const first = cfg.rig.surfs.find((q) => q.group === x.group);
    if (((cfg.rot[first.n] || 0) === 180) !== !!cfg.flip[first.n]) sb[0] = +(1 - sb[0] - sb[2]).toFixed(6);
  }
  Object.assign(cfg.sub, gs);
  cfg.map = cfg.map || {};
  deriveGroupMaps();
}
function roomPush(full) {
  fixGroups();
  // live while dragging: the canvas follows, saved a moment after
  const now = performance.now();
  clearTimeout(roomPushTimer);
  if (full || now - roomPushT > 80) { roomPushT = now; chan.postMessage({ t: 'cfg', cfg: { ...cfg, canvas: { layers } } }); }
  roomPushTimer = setTimeout(() => { pushCfg(); sizePreview(); drawPreview(); }, full ? 0 : 400);
}
function roomInfo() {
  const o = {};
  for (const n of rigNames(cfg)) {
    const sc = cfg.screens[n];
    o[n] = sc ? `${dispName(sc)}, ${surfacePx(cfg, n).join('×')}` : 'No display yet';
  }
  return o;
}
function roomSync() {
  const st = { surfs: roomSurfs(), geo: rigOf(cfg).geo, eye: eyeOf(cfg), eyeAuto: !cfg.eye, info: roomInfo() };
  for (const ed of [room.ed, view3d.ed]) if (ed) ed.sync(st);
}
// ------------------------------------------------------------ the live canvas, for the 3D views
// The preview draws the whole canvas, so its picture is streamed onto each screen at that screen's place on the canvas.
function liveCanvas() {
  try { return $('pvframe').contentDocument.querySelector('#stage canvas'); } catch (e) { return null; }
}
$('pvframe').addEventListener('load', () => { setTimeout(() => { if (view3d.ed) view3d.ed.setContent(liveCanvas()); if (room.ed && room.content) room.ed.setContent(liveCanvas()); }, 800); });
// the 3D view on the Canvas tab: the canvas on the screens. Content works on the picture, Screens moves the screens.
const view3d = { on: false, el: null, ed: null, tool: 'content' };
const v3 = { live: false };
// to the canvas window when it is open, else to the preview (which plays everything itself while the canvas is closed)
function vpointer(type, e) { chan.postMessage({ t: 'vpointer', to: outputOpen() ? 'canvas' : 'preview', type, cu: e.cuv[0], cv: e.cuv[1], button: e.button || 0 }); }
// the preview may not be ready when a 3D view opens: keep trying until its picture is there
setInterval(() => {
  const c = liveCanvas(); if (!c) return;
  if (view3d.ed && view3d.on) view3d.ed.setContent(c);
  if (room.ed && room.content) room.ed.setContent(c);
}, 1500);
function contentApi() {
  return {
    // Interact (with the canvas open): the press goes to the canvas window, like clicking the real screens.
    // Arrange, or no canvas window: move and resize things, as in the flat preview.
    contentDown: (e) => { v3.live = cfg.canvasMouse !== 'arrange'; if (v3.live) vpointer('down', e); else pvDown(e); },
    contentMove: (e) => { if (v3.live) vpointer('move', e); else pvMove(e); },
    contentUp: (e) => { if (v3.live) vpointer('up', e); else pvUp(); v3.live = false; },
    change: (n, patch) => editSurf(n, patch, 'gizmo'),
    commit: () => { roomPush(true); renderRoomProps(); },
    select: (n) => { room.sel = n; for (const ed of [room.ed, view3d.ed]) if (ed) ed.select(n); renderRoomProps(); },
  };
}
async function setView(v) {
  view3d.on = v === '3d';
  document.querySelectorAll('#viewmode button').forEach((b) => b.classList.toggle('on', b.dataset.v === v));
  liveView(v === 'live');
  $('pvwrap').classList.toggle('is3d', view3d.on);
  const box = $('pv3d'); box.hidden = !view3d.on;
  if (!view3d.on) return;
  if (!view3d.el) {
    view3d.el = h('div', { class: 'roomview' });
    const tools = h('div', { class: 'roomtools' },
      h('div', { class: 'seg' }, [['content', 'Content'], ['screens', 'Screens']].map(([t, label]) => h('button', { class: view3d.tool === t ? 'on' : '', title: t === 'content' ? 'Drag pictures and turn 360s on the screens' : 'Pick and move the screens themselves', onclick: (e) => {
        view3d.tool = t; view3d.ed && view3d.ed.setTool(t);
        e.target.parentNode.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b === e.target)); } }, label))),
      h('span', { class: 'sp' }),
      h('div', { class: 'seg views' }, [['fit', 'Fit'], ['front', 'Front'], ['top', 'Top'], ['viewer', 'Viewer']].map(([k, t]) => h('button', { onclick: () => view3d.ed && (k === 'fit' ? view3d.ed.frame() : view3d.ed.view(k)) }, t))));
    box.append(tools, view3d.el, h('div', { class: 'roomkeys' }, 'Click and drag on a screen to use what is on it, the same as on the real screens. Drag empty space to look around.'));
    const { mountRoomEditor } = await loadMod('/engine/roomedit.js');
    view3d.ed = mountRoomEditor(view3d.el, contentApi());
    view3d.ed.setTool(view3d.tool);
    roomSync(); view3d.ed.setContent(liveCanvas());
    setTimeout(() => view3d.ed.frame(), 50);
  }
}
document.querySelectorAll('#viewmode button').forEach((b) => b.addEventListener('click', () => setView(b.dataset.v)));

// ------------------------------------------------------------ Live: the canvas window itself, mirrored here
// For a desk that faces away from the cube: this shows what is really on the screens, and the mouse and keyboard
// here are passed to the canvas window, the same as using it in person.
// The canvas can be one window or several (one per group of touching displays). Each window sends a small copy of its
// finished picture about twenty times a second (canvascopy.js), and the preview and the Live view both show that.
// A web page or game shown as its own page on top of the canvas is not in that picture. While one is showing, the
// window is screen-captured instead, which is far heavier, so a large canvas is then only captured for the Live view.
const LARGE_CANVAS_PIXELS = 10e6;      // a canvas window with more pixels than this is only captured while the Live view is open
const LARGE_CANVAS_CAPTURE_FPS = 8;    // and then this often
const live = { on: false, caps: new Map(), copies: new Map(), raf: 0 };   // caps: group -> { src, stream, video, bounds }, copies: group -> canvas
const copyChan = new BroadcastChannel('cube-engine-canvas-copy');
copyChan.onmessage = (e) => {
  const m = e.data;
  let copy = live.copies.get(m.group);
  if (!copy) { copy = document.createElement('canvas'); live.copies.set(m.group, copy); }
  if (copy.width !== m.width || copy.height !== m.height) { copy.width = m.width; copy.height = m.height; }
  copy.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(m.pixels), m.width, m.height), 0, 0);
  copy.dataset.copyNo = String((+copy.dataset.copyNo || 0) + 1);   // the preview redraws when this changes
};
// The picture of one canvas window to show: its capture while there is one, otherwise its latest copy.
function canvasPicture(g) {
  const c = live.caps.get(g);
  if (c && c.video.readyState >= 2 && c.video.videoWidth) return c.video;
  return live.copies.get(g) || null;
}
window.__canvasPicture = canvasPicture;   // the preview shows the same pictures
function liveNote(html) { $('livenote').innerHTML = ''; if (html) $('livenote').append(...html); }
function dropCap(g) {
  const c = live.caps.get(g); if (!c) return;
  if (c.stream) c.stream.getTracks().forEach((t) => t.stop());
  c.video.srcObject = null; live.caps.delete(g);
}
async function liveConnect() {
  let st = null; try { st = await window.cubeShell.canvasState(); } catch (e) { /* not ready */ }
  if (!st || !st.open) {
    for (const g of [...live.caps.keys()]) dropCap(g);
    liveNote(['The canvas window is closed.', h('br'), h('button', { onclick: () => $('openout').click() }, 'Open canvas')]);
    return;
  }
  if (!(status && status.pageOnTop)) {   // the copies show everything: no capture needed
    for (const g of [...live.caps.keys()]) dropCap(g);
    liveNote(null);
    return;
  }
  let list = []; try { list = await window.cubeShell.canvasSources(); } catch (e) { /* not ready */ }
  if (!list || !list.length) { liveNote(['The canvas window could not be shown here.']); return; }
  for (const g of [...live.caps.keys()]) if (!list.some((x) => x.group === g)) dropCap(g);
  let failed = false;
  for (const x of list) {
    let c = live.caps.get(x.group);
    const large = (x.pixels || 0) > LARGE_CANVAS_PIXELS;
    if (large && !live.on) { if (c) dropCap(x.group); continue; }
    const frameRate = large ? LARGE_CANVAS_CAPTURE_FPS : 20;
    if (c && c.src === x.id && c.frameRate === frameRate && c.stream && c.stream.active) { c.bounds = x.bounds; continue; }
    if (c) dropCap(x.group);
    c = { src: x.id, bounds: x.bounds, frameRate, stream: null, video: Object.assign(document.createElement('video'), { muted: true, autoplay: true, playsInline: true }) };
    try {
      c.stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { mandatory: { chromeMediaSource: 'desktop', chromeMediaSourceId: x.id, maxWidth: 2560, maxHeight: 1440, maxFrameRate: frameRate } } });
      c.video.srcObject = c.stream; c.video.play().catch(() => {});
      live.caps.set(x.group, c);
    } catch (e) { failed = true; }
  }
  liveNote(failed && !live.caps.size ? ['The canvas window could not be shown here.'] : null);
}
// The Live view is laid out like the room itself (the unfolded canvas: ceiling above the wall, floor below, side walls
// beside it), whatever order the displays are in. Each canvas window says where each of its surfaces' corners are in its
// own pixels, and the surface is copied from that window's capture into its place, turned the right way up.
const liveLay = new Map();   // canvas window group -> { win, map: { surface: [top-left, top-right, bottom-left] } }
function liveFit() {
  const box = $('pvlive'), { W, T } = canvasDims(cfg);
  const k = Math.min(box.clientWidth / W, box.clientHeight / T);
  return { cw: Math.max(1, Math.round(W * k)), ch: Math.max(1, Math.round(T * k)) };
}
function liveDraw() {
  live.raf = 0;
  if (!live.on) return;
  const cv = $('livecv'), dpr = devicePixelRatio, { cw, ch } = liveFit();
  if (cv.width !== cw * dpr || cv.height !== ch * dpr) { cv.width = cw * dpr; cv.height = ch * dpr; cv.style.width = cw + 'px'; cv.style.height = ch + 'px'; }
  const x = cv.getContext('2d'), CW = cv.width, CH = cv.height, geo = rigOf(cfg).geo;
  x.setTransform(1, 0, 0, 1, 0, 0);
  x.fillStyle = '#000'; x.fillRect(0, 0, CW, CH);
  for (const [g, L] of liveLay) {
    const v = canvasPicture(g);
    if (!v) continue;
    const s = (v.videoWidth || v.width) / L.win[0];   // the picture is smaller or larger than the window itself
    for (const [n, P] of Object.entries(L.map)) {
      const r = geo[n] && geo[n].canvas; if (!r) continue;
      const D0 = [r[0] * CW, r[1] * CH], D1 = [(r[0] + r[2]) * CW, r[1] * CH], D2 = [r[0] * CW, (r[1] + r[3]) * CH];
      const S0 = [P[0][0] * s, P[0][1] * s], S1 = [P[1][0] * s, P[1][1] * s], S2 = [P[2][0] * s, P[2][1] * s];
      // the affine map that takes the surface's corners in the capture onto its place in the room
      const sa = [S1[0] - S0[0], S1[1] - S0[1]], sb = [S2[0] - S0[0], S2[1] - S0[1]];
      const da = [D1[0] - D0[0], D1[1] - D0[1]], db = [D2[0] - D0[0], D2[1] - D0[1]];
      const det = sa[0] * sb[1] - sb[0] * sa[1]; if (!det) continue;
      const i00 = sb[1] / det, i01 = -sb[0] / det, i10 = -sa[1] / det, i11 = sa[0] / det;
      const a = da[0] * i00 + db[0] * i10, cc = da[0] * i01 + db[0] * i11;
      const b = da[1] * i00 + db[1] * i10, d = da[1] * i01 + db[1] * i11;
      x.save();
      x.beginPath(); x.rect(D0[0], D0[1], r[2] * CW, r[3] * CH); x.clip();
      x.setTransform(a, b, cc, d, D0[0] - (a * S0[0] + cc * S0[1]), D0[1] - (b * S0[0] + d * S0[1]));
      x.drawImage(v, 0, 0);
      x.restore();
    }
  }
  // the surfaces' outlines and names, faintly, so the room's shape reads even where a surface is dark
  x.strokeStyle = 'rgba(255,255,255,.16)'; x.lineWidth = dpr; x.fillStyle = 'rgba(255,255,255,.45)'; x.font = `600 ${10 * dpr}px system-ui`;
  for (const n of rigNames(cfg)) {
    const r = geo[n] && geo[n].canvas; if (!r) continue;
    x.strokeRect(r[0] * CW + 0.5, r[1] * CH + 0.5, r[2] * CW - 1, r[3] * CH - 1);
    x.fillText(surfLabel(cfg, n).toUpperCase(), r[0] * CW + 6 * dpr, r[1] * CH + 14 * dpr);
  }
  live.raf = requestAnimationFrame(liveDraw);
}
function liveView(on) {
  live.on = on;
  $('pvlive').hidden = !on;
  if (on) { if (!live.raf) live.raf = requestAnimationFrame(liveDraw); setTimeout(() => $('pvlive').focus(), 50); }
  liveConnect();   // starts or stops capturing a large canvas straight away
}
// checks every two seconds whether a capture is needed, and starts or stops it
setInterval(liveConnect, 2000);
// a point on the Live view is a point in the unfolded room (canvas units), which the canvas windows place themselves
function liveSend(type, e, extra = {}) {
  const r = $('livecv').getBoundingClientRect(); if (!r.width) return;
  const cu = (e.clientX - r.left) / r.width, cv = (e.clientY - r.top) / r.height;
  const k = canvasDims(cfg).W / r.width;   // canvas units per pixel here, for mouse movement
  chan.postMessage({ t: 'vpointer', to: 'canvas', type, cu, cv, button: e.button || 0, buttons: e.buttons || 0, mx: (e.movementX || 0) * k, my: (e.movementY || 0) * k, ...extra });
}
{
  const el = $('pvlive'), cv = $('livecv');
  cv.addEventListener('pointerdown', (e) => { e.preventDefault(); el.focus(); cv.setPointerCapture(e.pointerId); liveSend('down', e); });
  cv.addEventListener('pointermove', (e) => liveSend('move', e));
  cv.addEventListener('pointerup', (e) => liveSend('up', e, { buttons: 0 }));
  cv.addEventListener('wheel', (e) => { e.preventDefault(); liveSend('wheel', e, { deltaY: e.deltaY }); }, { passive: false });
  cv.addEventListener('contextmenu', (e) => e.preventDefault());
  const key = (e, type) => {
    if (e.ctrlKey && ['s', 'z', 'y'].includes(e.key.toLowerCase())) return;   // the control panel's own shortcuts still work
    e.preventDefault(); e.stopPropagation();
    chan.postMessage({ t: 'rkey', to: 'canvas', type, key: e.key, code: e.code });
  };
  el.addEventListener('keydown', (e) => key(e, 'down'));
  el.addEventListener('keyup', (e) => key(e, 'up'));
}
// from: 'gizmo' (dragged in the model: the panel follows), 'slider' (the panel is being used: leave it), 'panel' (redraw it)
function editSurf(n, patch, from) {
  const live = from !== 'panel';
  ensureCustom();
  if (n === '@eye') { const e = patch.eye; cfg.eye = { x: +e[0].toFixed(3), y: +e[1].toFixed(3), z: +e[2].toFixed(3) }; }
  else cfg.rig = { ...cfg.rig, surfs: cfg.rig.surfs.map((x) => (x.n === n ? { ...x, ...patch } : x)) };
  roomSync();
  roomPush(!live);
  if (from === 'gizmo') renderRoomPropsSoon(); else if (from === 'panel') renderRoomProps();
}
let propsT = 0;
function renderRoomPropsSoon() { if (!propsT) propsT = requestAnimationFrame(() => { propsT = 0; renderRoomProps(); }); }
function newName() { const used = new Set(rigNames(cfg)); let i = 1; while (used.has('s' + i)) i++; return 's' + i; }
function addSurf(kind) {
  ensureCustom();
  const e = eyeOf(cfg), n = newName();
  const x = kind === 'curved'
    ? { n, label: 'Curved ' + n.slice(1), shape: 'curved', x: e[0], y: e[1], z: e[2] - 3, yaw: 0, pitch: 0, roll: 0, w: 6, h: 2.25, bend: 90, trim: '' }
    : kind === 'floor'
      ? { n, label: 'Floor ' + n.slice(1), shape: 'flat', x: e[0], y: 0, z: e[2] - 1.5, yaw: 0, pitch: -90, roll: 0, w: 4, h: 2.25, bend: 90, trim: '' }
      : kind === 'ceiling'
        ? { n, label: 'Ceiling ' + n.slice(1), shape: 'flat', x: e[0], y: e[1] + 1, z: e[2] - 1.5, yaw: 0, pitch: 90, roll: 0, w: 4, h: 2.25, bend: 90, trim: '' }
        : { n, label: 'Screen ' + n.slice(1), shape: 'flat', x: e[0], y: e[1], z: e[2] - 3, yaw: 0, pitch: 0, roll: 0, w: 4, h: 2.25, bend: 90, trim: '' };
  cfg.rig = { ...cfg.rig, surfs: [...cfg.rig.surfs, x] };
  room.sel = n; roomSync(); room.ed && room.ed.select(n); roomPush(true); renderSetup();
}
function delSurf(n) {
  ensureCustom();
  if (cfg.rig.surfs.length <= 1) return;
  cfg.rig = { ...cfg.rig, surfs: cfg.rig.surfs.filter((x) => x.n !== n).map((x) => (x.trim === n ? { ...x, trim: '' } : x)) };
  delete cfg.screens[n]; if (cfg.map) delete cfg.map[n];
  room.sel = null; roomSync(); room.ed && room.ed.select(null); roomPush(true); renderSetup();
}
function dupSurf(n) {
  ensureCustom();
  const x = cfg.rig.surfs.find((q) => q.n === n); if (!x) return;
  const m = newName();
  const { u } = surfAxes(x);
  cfg.rig = { ...cfg.rig, surfs: [...cfg.rig.surfs, { ...x, n: m, label: x.label + ' copy', x: x.x + u[0] * x.w, y: x.y + u[1] * x.w, z: x.z + u[2] * x.w, canvas: undefined, group: undefined }] };
  room.sel = m; roomSync(); room.ed && room.ed.select(m); roomPush(true); renderSetup();
}
async function useTemplate(rig) {
  if (typeof rig === 'string' || rig.kind === 'row' || rig.kind === 'curved') {
    if (cfg.rig.kind === 'custom' && !cfg.rig.basic && !(await ask('Replace your screens with this template?', { ok: 'Replace' }))) return;
    if (typeof rig === 'string') { setBasic(rig); }
    else { cfg.rig = { ...cfg.rig, ...rig, basic: rig.kind }; cfg.eye = null; setBasic(rig.kind); }
    setTimeout(() => room.ed && room.ed.frame(), 50);
    return;
  }
  if (cfg.rig.kind === 'custom' && !(await ask('Replace your screens with this template? Display choices and mapping for screens with new names are cleared.', { ok: 'Replace' }))) return;
  if (rig === 'halfcube' || rig === 'onewall') {
    // shaped from the wall and ceiling displays if they are known, else from the H9's usual 3840x1080 and 2560x1440
    const wallPx = cfg.screens.wall ? surfacePx(cfg, 'wall') : [3840, 1080];
    const ceilPx = cfg.screens.ceiling ? surfacePx(cfg, 'ceiling') : [2560, 1440];
    const t = halfCubeTemplate(wallPx, ceilPx, rig === 'onewall');
    cfg.rig = { ...cfg.rig, kind: 'custom', surfs: t.surfs, master: t.master }; cfg.eye = t.eye;
  } else {
    const t = mergeConfig({ ...cfg, rig: { ...rig }, eye: null });
    cfg.rig = t.rig; cfg.eye = null;
  }
  cfg.sub = {};
  const keep = new Set(rigNames(cfg));
  for (const k of Object.keys(cfg.screens)) if (!keep.has(k)) delete cfg.screens[k];
  if (detected) { const a = autoAssign(detected, cfg); if (a) cfg.screens = a; }
  if ((rig === 'halfcube' || rig === 'onewall') && cfg.screens.wall && cfg.screens.ceiling) {
    // reshape from the real displays
    const t = halfCubeTemplate(surfacePx(cfg, 'wall'), surfacePx(cfg, 'ceiling'), rig === 'onewall');
    cfg.rig = { ...cfg.rig, surfs: t.surfs }; cfg.eye = t.eye;
  }
  const gs = groupSubs(cfg); if (Object.keys(gs).length) cfg.sub = { ...cfg.sub, ...gs };
  room.sel = null;
  pushCfg(); sizePreview(); drawPreview(); renderSetup();
  setTimeout(() => room.ed && room.ed.frame(), 50);
}
const ROOM_COL = ['#4a7fc1', '#45a85f', '#b9a53c', '#8a62c4', '#c0618f', '#a07ad6', '#4aa8b8', '#c47a3d'];
// ------------------------------------------------------------ display setup: Basic (a layout and a few settings) or Advanced (the 3D model)
const BASIC = [['halfcube', 'Half-cube: the wall wraps round three sides'], ['onewall', 'Half-cube: one back wall'], ['row', 'Screens side by side'], ['curved', 'Curved or split wall, with floor and ceiling']];
function basicOf() { return cfg.rig.basic || (cfg.rig.kind === 'row' || cfg.rig.kind === 'curved' ? cfg.rig.kind : cfg.rig.kind === 'custom' ? '' : 'halfcube'); }
// the pixel size of the half-cube's wall display(s) and ceiling, from whatever is assigned
function wallPxOf(N) {
  const x = cfg.rig.kind === 'custom' && cfg.rig.surfs.find((q) => (q.group === 'wall' || q.group === 'wo1' || q.n === 'wall') && cfg.screens[q.n]);
  return x ? surfacePx(cfg, x.n) : N > 1 ? [1920, 1080] : [3840, 1080];
}
function setBasic(kind, outs) {
  const N = outs || cfg.rig.wallOuts || 1;
  const half = kind === 'halfcube' || kind === 'onewall';
  const make = () => halfCubeTemplate(wallPxOf(kind === 'onewall' ? 1 : N), cfg.screens.ceiling ? surfacePx(cfg, 'ceiling') : [2560, 1440], kind === 'onewall', N);
  if (half) {
    const t = make();
    cfg.rig = { ...cfg.rig, kind: 'custom', surfs: t.surfs, master: t.master, basic: kind, wallOuts: N }; cfg.eye = t.eye;
  } else { cfg.rig = { ...cfg.rig, kind, basic: kind }; cfg.eye = null; }
  cfg.sub = {};
  const keep = new Set(rigNames(cfg));
  for (const k of Object.keys(cfg.screens)) if (!keep.has(k)) delete cfg.screens[k];
  // parts that share a display: if one of them has it, they all do
  for (const x of (cfg.rig.kind === 'custom' ? cfg.rig.surfs : [])) {
    if (!x.group || cfg.screens[x.n]) continue;
    const mate = cfg.rig.surfs.find((q) => q.group === x.group && cfg.screens[q.n]);
    if (mate) cfg.screens[x.n] = cfg.screens[mate.n];
  }
  if (detected && !rigNames(cfg).every((n) => cfg.screens[n])) { const a = autoAssign(detected, cfg); if (a) cfg.screens = a; }
  if (half) { const t = make(); cfg.rig = { ...cfg.rig, surfs: t.surfs }; cfg.eye = t.eye; }   // reshape from the real displays
  fixGroups();
  room.sel = null;
  pushCfg(); sizePreview(); drawPreview(); renderSetup();
}
let setupAdv = (() => { try { return localStorage.getItem('cube.setupAdv') === '1'; } catch (e) { return false; } })();
function renderRigSetup() {
  const wrap = h('div', {});
  const tabs = h('div', { class: 'seg setmode' }, [['basic', 'Basic'], ['adv', 'Advanced']].map(([k, t]) => h('button', { class: (k === 'adv') === setupAdv ? 'on' : '', onclick: () => { setupAdv = k === 'adv'; try { localStorage.setItem('cube.setupAdv', setupAdv ? '1' : '0'); } catch (e) { /* ignore */ } renderSetup(); } }, t)));
  wrap.append(h('section', { class: 'sethead' }, h('h3', {}, 'Display setup', tabs)));
  wrap.append(setupAdv ? renderModel() : renderBasic());
  return wrap;
}
function renderBasic() {
  const r = cfg.rig, b = basicOf();
  const setRig = (patch, rerender = true) => { cfg.rig = { ...cfg.rig, ...patch }; pushCfg(); sizePreview(); drawPreview(); if (rerender) renderSetup(); };
  const sec = h('section', {});
  sec.append(h('div', { class: 'row' }, h('label', {}, 'Layout'),
    h('select', { onchange: (e) => setBasic(e.target.value) },
      !b ? h('option', { value: '', selected: true }, 'Custom (made in Advanced)') : null,
      BASIC.map(([k, t]) => h('option', { value: k, selected: b === k }, t)))));
  if (!b) sec.append(h('p', { class: 'hint' }, 'These screens were shaped in Advanced. Picking a layout here replaces them.'));
  else if (b === 'halfcube') {
    const N = r.wallOuts || 1;
    sec.append(h('div', { class: 'row' }, h('label', {}, 'Wall outputs'),
      h('div', { class: 'seg' }, [1, 2, 3, 4].map((n) => h('button', { class: n === N ? 'on' : '', onclick: () => setBasic('halfcube', n) }, String(n))))),
    h('p', { class: 'hint' }, `A room with an open front. The wall runs round the left, back and right as one strip${N > 1 ? `, split evenly across ${N} displays` : ' on one display'}. The ceiling and floor each have their own display. The room\'s proportions are worked out from the display resolutions.`));
  }
  else if (b === 'onewall') sec.append(h('p', { class: 'hint' }, 'A single back wall on the wall output, with the ceiling and floor coming forward from its top and bottom edges.'));
  else if (b === 'row') {
    sec.append(h('div', { class: 'row' }, h('label', {}, 'Screens'),
      h('div', { class: 'seg' }, [1, 2, 3, 4, 5, 6].map((n) => h('button', { class: n === r.count ? 'on' : '', onclick: () => { cfg.screens = {}; setRig({ count: n }); } }, String(n))))),
    slider('Turned in', 0, 60, 1, r.angle, (v) => setRig({ angle: v }, false), '°'),
    seg('Line up', [['centre', 'Centres'], ['bottom', 'Bottoms'], ['top', 'Tops']], r.align, (v) => setRig({ align: v })),
    slider('Viewing distance', 30, 300, 5, Math.round(r.dist * 100), (v) => setRig({ dist: v / 100 }, false), '%'));
    for (const n of rigNames(cfg)) sec.append(slider(`${surfLabel(cfg, n)} size`, 50, 200, 1, Math.round(((r.scale || {})[n] || 1) * 100), (v) => setRig({ scale: { ...(cfg.rig.scale || {}), [n]: v / 100 } }, false), '%'));
    sec.append(h('p', { class: 'hint' }, 'Screens are taken to be the same height, each as wide as its shape. Change a size only if one screen really is bigger.'));
  } else if (b === 'curved') {
    sec.append(h('div', { class: 'row' }, h('label', {}, 'Wall parts'),
      h('div', { class: 'seg' }, [1, 2, 3, 4].map((n) => h('button', { class: n === r.walls ? 'on' : '', onclick: () => setRig({ walls: n }) }, String(n))))),
    slider('Curve', 0, 300, 5, r.arc, (v) => setRig({ arc: v }, false), '°'),
    check('Floor', r.floor !== false, (v) => setRig({ floor: v })),
    check('Ceiling', r.ceiling !== false, (v) => setRig({ ceiling: v })),
    slider('Viewing distance', 30, 300, 5, Math.round(r.dist * 100), (v) => setRig({ dist: v / 100 }, false), '%'));
    for (const n of rigNames(cfg)) sec.append(slider(`${surfLabel(cfg, n)} size`, 50, 200, 1, Math.round(((r.scale || {})[n] || 1) * 100), (v) => setRig({ scale: { ...(cfg.rig.scale || {}), [n]: v / 100 } }, false), '%'));
  }
  sec.append(h('p', { class: 'hint' }, 'Advanced shows the screens as a 3D model you can reshape freely.'));
  return sec;
}
function renderModel() {
  const sec = h('section', { class: 'roomsec' });
  sec.append(h('div', { class: 'ph roomhead' }, h('span', {}, 'Room model'), h('span', { class: 'sp' }), h('span', { class: 'dim' }, 'Start from'),
    TEMPLATES.map(([k, t, rig]) => h('button', { class: 'mini', onclick: () => useTemplate(rig) }, t))));
  if (!room.el) {
    room.el = h('div', { class: 'roomview' });
    room.loading = true;
    loadMod('/engine/roomedit.js').then(({ mountRoomEditor }) => {
      room.loading = false;
      room.ed = mountRoomEditor(room.el, contentApi());
      if (room.content) room.ed.setContent(liveCanvas());
      roomSync(); room.ed.select(room.sel); room.ed.setSnap(room.snap); room.ed.setMode(room.mode);
      setTimeout(() => room.ed.frame(), 30);
      if (room.el.isConnected) renderRoomProps();
    }).catch((e) => { room.el.textContent = 'The 3D view could not start: ' + e.message; });
  } else if (room.ed) setTimeout(roomSync, 0);
  const segBtns = (opts, cur, pick) => h('div', { class: 'seg' }, opts.map(([m, t]) => h('button', { class: cur() === m ? 'on' : '', onclick: (e) => { pick(m); e.target.parentNode.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b === e.target)); } }, t)));
  const tools = h('div', { class: 'roomtools' },
    segBtns([['translate', 'Move'], ['rotate', 'Turn']], () => room.mode, (m) => { room.mode = m; room.ed && room.ed.setMode(m); }),
    h('button', { class: 'toggle' + (room.content ? ' on' : ''), title: 'Show the live canvas on the screens', onclick: (e) => { room.content = !room.content; e.target.classList.toggle('on', room.content); room.ed && room.ed.setContent(room.content ? liveCanvas() : null); } }, 'Content'),
    h('button', { class: 'toggle' + (room.snap ? ' on' : ''), title: 'Snap moves to 5 cm and turns to 5°', onclick: (e) => { room.snap = !room.snap; e.target.classList.toggle('on', room.snap); room.ed && room.ed.setSnap(room.snap); } }, 'Snap'),
    h('span', { class: 'sp' }),
    h('div', { class: 'seg views' }, [['fit', 'Fit'], ['front', 'Front'], ['top', 'Top'], ['side', 'Side'], ['viewer', 'Viewer']].map(([k, t]) => h('button', { onclick: () => room.ed && (k === 'fit' ? room.ed.frame() : room.ed.view(k)) }, t))));
  const keys = h('div', { class: 'roomkeys' }, 'Click a screen to pick it. Drag empty space to look around.');
  const side = h('div', { class: 'roomside' }, h('div', { id: 'roomprops' }));
  const grip = h('div', { class: 'roomgrip', title: 'Drag to resize the model' });
  grip.addEventListener('pointerdown', (e) => {
    grip.setPointerCapture(e.pointerId);
    const y0 = e.clientY, h0 = room.el.getBoundingClientRect().height;
    grip.onpointermove = (ev) => { room.h = clamp(Math.round(h0 + ev.clientY - y0), 220, 2000); applyRoomH(); };
    grip.onpointerup = () => { grip.onpointermove = null; try { localStorage.setItem('cube.roomH', String(room.h)); } catch (err) { /* ignore */ } };
  });
  applyRoomH();
  sec.append(h('div', { class: 'roomwrap' }, h('div', { class: 'roomleft' }, tools, room.el, keys), side), grip);
  setTimeout(renderRoomProps, 0);
  return sec;
}
// older half-cube setups had one flat wall: move them to the box with the wall wrapping round three sides
function migrateHalfCube() {
  if (cfg.rig.kind === 'custom') {
    // earlier names for the wrapped wall's sides
    cfg.rig.surfs = cfg.rig.surfs.map((x) => { const m = x.group && x.label.match(/^Wall (left|back|right)(?: · out (\d+))?$/); return m ? { ...x, label: `Wall (${m[1]}${m[2] ? `, output ${m[2]}` : ''})` } : x; });
    return;
  }
  if (cfg.rig.kind !== 'halfcube') return;
  const wallPx = cfg.screens.wall ? surfacePx(cfg, 'wall') : [3840, 1080], ceilPx = cfg.screens.ceiling ? surfacePx(cfg, 'ceiling') : [2560, 1440];
  const t = halfCubeTemplate(wallPx, ceilPx);
  cfg.rig = { ...cfg.rig, kind: 'custom', surfs: t.surfs, master: t.master, basic: 'halfcube' };
  if (!cfg.eye) cfg.eye = t.eye;
  if (cfg.screens.wall) { cfg.screens.wl = cfg.screens.wall; cfg.screens.wr = cfg.screens.wall; }
  for (const k of ['wl', 'wr']) { if (cfg.rot && cfg.rot.wall) cfg.rot[k] = cfg.rot.wall; if (cfg.flip && cfg.flip.wall) cfg.flip[k] = cfg.flip.wall; }
  cfg.sub = { ...(cfg.sub || {}), ...groupSubs(cfg) };
  setTimeout(() => { chan.postMessage({ t: 'cfg', cfg: { ...cfg, canvas: { layers } } }); saveConfig(); }, 0);
}
function turnSel(d) {
  const x = roomSurfs().find((q) => q.n === room.sel); if (!x) return;
  editSurf(x.n, { yaw: ((((x.yaw + d) + 180) % 360) + 360) % 360 - 180 }, 'panel');
}
function turnPic(n, d) { cfg.rot[n] = (((cfg.rot[n] || 0) + d) % 360 + 360) % 360; pushCfg(); renderRoomProps(); }
addEventListener('keydown', (e) => {
  // Q / E turn the picked screen by 15° (90° with Shift) while the pointer is over a 3D view
  if (e.ctrlKey || e.metaKey || e.altKey || !room.sel || room.sel === '@eye') return;
  const t = e.target; if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT')) return;
  if (!document.querySelector('.roomview:hover')) return;
  const k = e.key.toLowerCase();
  if (k === 'q' || k === 'e') { e.preventDefault(); turnSel((k === 'q' ? -1 : 1) * (e.shiftKey ? 90 : 15)); }
});
function applyRoomH() {
  if (!room.h) { try { room.h = +localStorage.getItem('cube.roomH') || 460; } catch (e) { room.h = 460; } }
  if (room.el) room.el.style.height = room.h + 'px';
  const side = document.querySelector('.roomside'); if (side) side.style.maxHeight = (room.h + 50) + 'px';
}
function renderRoomProps() {
  const box = $('roomprops');
  if (!box) return;
  // keep a field the user is typing in
  if (box.contains(document.activeElement) && document.activeElement.tagName === 'INPUT') return;
  box.innerHTML = '';
  const surfs = roomSurfs(), master = rigMaster(cfg);
  const pick = (n) => { room.sel = n; room.ed && room.ed.select(n); renderRoomProps(); };
  box.append(h('div', { class: 'ph' }, h('span', {}, 'Screens'), h('span', { class: 'sp' }), h('span', { class: 'dim' }, `${surfs.length}`)));
  const list = h('div', { class: 'roomlist' });
  surfs.forEach((x, i) => list.append(h('div', { class: 'layer' + (room.sel === x.n ? ' on' : ''), style: `--c:${ROOM_COL[i % ROOM_COL.length]}`, onclick: () => pick(x.n) },
    h('span', { class: 'lname' }, x.label), x.n === master ? h('span', { class: 'tag main', title: 'Main screen' }, 'MAIN') : null,
    h('span', { class: 'tag' }, x.shape === 'curved' ? 'CURVED' : surfBand(x) === 'top' ? 'CEILING' : surfBand(x) === 'bottom' ? 'FLOOR' : 'FLAT'))));
  list.append(h('div', { class: 'layer' + (room.sel === '@eye' ? ' on' : ''), style: '--c:var(--sel)', onclick: () => pick('@eye') },
    h('span', { class: 'lname' }, 'Viewer'), h('span', { class: 'tag' }, cfg.eye ? 'SET' : 'AUTO')));
  box.append(list, h('div', { class: 'roomadd' }, h('span', {}, 'Add'),
    ...[['flat', 'Flat'], ['curved', 'Curved'], ['floor', 'Floor'], ['ceiling', 'Ceiling']].map(([k, t]) => h('button', { title: 'Add a ' + t.toLowerCase() + ' screen in front of the viewer', onclick: () => addSurf(k) }, t))));
  if (room.sel === '@eye') {
    const e = eyeOf(cfg), set = (k, v) => { const c = cfg.eye || { x: e[0], y: e[1], z: e[2] }; editSurf('@eye', { eye: k === 0 ? [v, c.y, c.z] : k === 1 ? [c.x, v, c.z] : [c.x, c.y, v] }, 'slider'); };
    box.append(h('div', { class: 'ophead', style: '--c:var(--sel)' }, h('span', { class: 'tag' }, 'VIEW'), h('span', { class: 'ptitle' }, 'Viewer')),
      h('div', { class: 'roomrows' },
        check('Automatic', !cfg.eye, (v) => { if (v) cfg.eye = null; else cfg.eye = { x: e[0], y: e[1], z: e[2] }; roomSync(); roomPush(true); renderRoomProps(); }),
        slider('Across', -15, 15, 0.01, e[0], (v) => set(0, v), '', 2),
        slider('Height', 0, 6, 0.01, e[1], (v) => set(1, v), '', 2),
        slider('Forward/back', -15, 15, 0.01, e[2], (v) => set(2, v), '', 2),
        h('p', { class: 'hint' }, 'Where the audience stands. 360° and 3D look right from here.')));
    return;
  }
  const i = surfs.findIndex((q) => q.n === room.sel), x = surfs[i];
  if (!x) { box.append(h('p', { class: 'hint pad' }, 'Pick a screen in the model or the list.')); return; }
  const set = (patch) => editSurf(x.n, patch, 'slider');
  const setP = (patch) => editSurf(x.n, patch, 'panel');
  const name = h('input', { type: 'text', value: x.label, maxlength: 32 });
  name.addEventListener('change', () => { if (name.value.trim()) { name.blur(); set({ label: name.value.trim() }); renderSetup(); } });
  const curvedOnes = surfs.filter((q) => q.shape === 'curved' && q.n !== x.n);
  const area = areaAspect(x.n);
  box.append(h('div', { class: 'ophead', style: `--c:${ROOM_COL[i % ROOM_COL.length]}` }, h('span', { class: 'tag' }, x.shape === 'curved' ? 'CURVED' : 'FLAT'), h('span', { class: 'ptitle' }, x.label)));
  box.append(h('div', { class: 'roomrows' }, ...[
    h('div', { class: 'row' }, h('label', {}, 'Name'), name),
    seg('Shape', [['flat', 'Flat'], ['curved', 'Curved']], x.shape, (v) => setP(v === 'curved' ? { shape: v, pitch: 0, roll: 0 } : { shape: v })),
    slider('Width', 0.1, 30, 0.01, x.w, (v) => set({ w: v }), '', 2),
    slider('Height', 0.1, 30, 0.01, x.h, (v) => set({ h: v }), '', 2),
    h('div', { class: 'row' }, h('label', {}, ''), h('button', { title: 'Make the width match the shape of the display picture on this screen', disabled: !area, onclick: () => setP({ w: +(x.h * area).toFixed(3) }) }, 'Match display shape')),
    x.shape === 'curved' ? slider('Bend', 1, 350, 1, x.bend, (v) => set({ bend: v }), '°') : null,
    h('div', { class: 'row quick' }, h('label', {}, 'Turn'),
      ...[[-90, '⟲ 90°'], [-15, '−15°'], [15, '+15°'], [90, '90° ⟳']].map(([d, t]) => h('button', { title: 'Turn the screen round (Q and E over the model)', onclick: () => turnSel(d) }, t))),
    x.shape === 'flat' ? h('div', { class: 'row quick' }, h('label', {}, 'Face'),
      ...[[0, 'Upright'], [90, 'Down'], [-90, 'Up']].map(([p, t]) => h('button', { class: Math.round(x.pitch) === p ? 'on' : '', title: p === 0 ? 'Stand it up like a wall' : p === 90 ? 'Face down, like a ceiling' : 'Face up, like a floor', onclick: () => setP({ pitch: p, roll: 0 }) }, t))) : null,
    h('div', { class: 'row quick' }, h('label', {}, 'Picture'),
      h('button', { title: 'Rotate the picture on this display', onclick: () => turnPic(x.n, -90) }, '⟲'),
      h('button', { title: 'Rotate the picture on this display', onclick: () => turnPic(x.n, 90) }, '⟳'),
      h('button', { class: cfg.flip[x.n] ? 'on' : '', title: 'Mirror the picture on this display', onclick: () => { cfg.flip[x.n] = !cfg.flip[x.n]; pushCfg(); renderRoomProps(); } }, 'Mirror'),
      h('span', { class: 'dim' }, `${cfg.rot[x.n] || 0}°`)),
    h('div', { class: 'sub fold' + (room.fine ? ' open' : ''), onclick: () => { room.fine = !room.fine; renderRoomProps(); } }, (room.fine ? '▾ ' : '▸ ') + 'Fine-tune'),
    ...(room.fine ? [
      slider('Across', -15, 15, 0.01, x.x, (v) => set({ x: v }), '', 2),
      slider('Up', -5, 10, 0.01, x.y, (v) => set({ y: v }), '', 2),
      slider('Forward/back', -15, 15, 0.01, x.z, (v) => set({ z: v }), '', 2),
      slider('Turn', -180, 180, 1, x.yaw, (v) => set({ yaw: v }), '°'),
      x.shape === 'flat' ? slider('Tilt', -90, 90, 1, x.pitch, (v) => set({ pitch: v }), '°') : null,
      x.shape === 'flat' ? slider('Roll', -180, 180, 1, x.roll, (v) => set({ roll: v }), '°') : null,
      x.shape === 'flat' && curvedOnes.length ? h('div', { class: 'row' }, h('label', {}, 'Cut to'),
        h('select', { title: 'Cuts off the parts outside a curved screen, like floor corners behind a curved wall', onchange: (e) => setP({ trim: e.target.value }) }, h('option', { value: '' }, 'Nothing'),
          curvedOnes.map((q) => h('option', { value: q.n, selected: x.trim === q.n }, `Inside ${q.label}`)))) : null] : []),
    h('div', { class: 'acts' },
      h('button', { disabled: x.n === master, title: 'The main screen leads: flat content and slides go here first', onclick: () => { ensureCustom(); cfg.rig = { ...cfg.rig, master: x.n }; roomPush(true); renderSetup(); } }, x.n === master ? 'Main' : 'Make main'),
      h('button', { onclick: () => dupSurf(x.n) }, 'Duplicate'),
      h('button', { disabled: surfs.length <= 1, onclick: () => delSurf(x.n) }, 'Delete')),
  ].filter(Boolean)));
}
// width / height of the picture this screen shows (its part of its display, turned if the screen is rotated)
function areaAspect(n) {
  if (!cfg.screens[n]) return 0;
  const p = surfacePx(cfg, n), s = (cfg.sub && cfg.sub[n]) || [0, 0, 1, 1];
  const w = p[0] * s[2], hh = p[1] * s[3];
  return ((cfg.rot && cfg.rot[n]) || 0) % 180 === 90 ? hh / w : w / hh;
}
// ------------------------------------------------------------ part of a display, and mapping
const PARTS = [['whole', 'Whole display', [0, 0, 1, 1]], ['l2', 'Left half', [0, 0, 0.5, 1]], ['r2', 'Right half', [0.5, 0, 0.5, 1]],
  ['t2', 'Top half', [0, 0, 1, 0.5]], ['b2', 'Bottom half', [0, 0.5, 1, 0.5]],
  ['l3', 'Left third', [0, 0, 1 / 3, 1]], ['m3', 'Middle third', [1 / 3, 0, 1 / 3, 1]], ['r3', 'Right third', [2 / 3, 0, 1 / 3, 1]]];
function partSelect(n) {
  const cur = (cfg.sub && cfg.sub[n]) || [0, 0, 1, 1];
  const match = PARTS.find((p) => p[2].every((x, i) => Math.abs(x - cur[i]) < 1e-3));
  const sel = h('select', { title: 'Which part of the display this screen uses, when one output is split between screens' },
    PARTS.map(([k, t]) => h('option', { value: k, selected: match && match[0] === k }, t)),
    h('option', { value: 'custom', selected: !match }, match ? 'Custom area…' : `Custom (${cur.map((x) => Math.round(x * 100)).join(', ')}%)`));
  sel.addEventListener('change', async () => {
    let v;
    if (sel.value === 'custom') {
      const t = ((await ask('The area of the display, in percent: left, top, width, height', { input: cur.map((x) => Math.round(x * 100)).join(', '), ok: 'Use' })) || '').split(/[ ,]+/).map(Number).filter((x) => isFinite(x));
      if (t.length !== 4) { renderSetup(); return; }
      v = t.map((x) => clamp(x / 100, 0, 1));
    } else v = PARTS.find((p) => p[0] === sel.value)[2].slice();
    cfg.sub = cfg.sub || {};
    if (v.join() === '0,0,1,1') delete cfg.sub[n]; else cfg.sub[n] = v;
    pushCfg(); renderSetup();
  });
  return sel;
}
// ------------------------------------------------------------ mapping wizard
// One screen at a time. Step 1 (edges): the screen shows the test pattern and a yellow border where its picture
// ends. Drag that screen's corners here until the border sits on the real edges. Step 2 (hidden parts): if part of
// the screen is missing or cut off, click round the part that is really there. The real screen updates as you go.
const DEF_PINS = () => [[0, 1], [1, 1], [1, 0], [0, 0]];   // lower-left, lower-right, upper-right, upper-left, y down
let wiz = null;          // { i: step index, steps: [...], drag }
function wizSteps() {
  const out = [{ kind: 'intro' }];
  // One step for each display: line its border up with the real screen. Everything outside the border is black
  // already, so there is no separate step for hidden parts. (Outlines saved by older versions still apply.)
  for (const u of displayUnits()) out.push({ kind: 'edges', n: u.key, u });
  out.push({ kind: 'done' });
  return out;
}
function startWizard() {
  if (!outputOpen()) { ask('Open the canvas first, so the screens can show the test pattern while you map them.', { ok: 'OK', noCancel: true }); return; }
  wiz = { i: 0, steps: wizSteps(), drag: null, maskOn: {} };
  renderWizard();
}
function endWizard() {
  wiz = null;
  chan.postMessage({ t: 'mapMode', on: false });
  const el = $('mapwiz'); if (el) el.remove();
  if ($('page-setup').style.display !== 'none') renderSetup();
}
let wizSendT = 0;
function wizPush(n, done) {
  // keep the map tidy: no entry for a screen with nothing changed
  const m = cfg.map[n];
  if (m && bowsAreFlat(m.bows)) delete m.bows;
  if (m && !m.bows && m.pins && m.pins.every((p, i) => Math.abs(p[0] - DEF_PINS()[i][0]) < 1e-4 && Math.abs(p[1] - DEF_PINS()[i][1]) < 1e-4)) delete m.pins;
  if (m && !m.pins && !m.bows && !(m.mask && m.mask.length)) delete cfg.map[n];
  const now = performance.now();
  fixGroups();
  if (done || now - wizSendT > 60) { wizSendT = now; chan.postMessage({ t: 'cfg', cfg: { ...cfg, canvas: { layers } } }); }
  if (done) saveConfig();
}
addEventListener('keydown', (e) => { if (e.key === 'Escape' && wiz && !document.querySelector('.modal, .dlg')) endWizard(); });
function renderWizard() {
  let el = $('mapwiz');
  if (!el) { el = h('div', { id: 'mapwiz' }); document.body.append(el); }
  el.innerHTML = '';
  const st = wiz.steps[wiz.i];
  const units = displayUnits(), nScreens = units.length;
  const screenNo = st.u ? units.findIndex((u) => u.key === st.u.key) + 1 : 0;
  chan.postMessage({ t: 'mapMode', on: true, focus: st.u ? st.u.names : null, key: st.n || null, label: st.u ? st.u.label : '', wizard: true, tool: st.kind === 'hidden' ? 'mask' : 'pins' });
  const head = h('div', { class: 'wizhead' },
    h('span', { class: 'wiztitle' }, 'Mapping'),
    st.u ? h('span', { class: 'wizstep' }, `Display ${screenNo} of ${nScreens}: ${st.u.label}`) : null,
    h('span', { class: 'sp' }), h('button', { onclick: endWizard }, 'Close'));
  const body = h('div', { class: 'wizbody' });
  const nav = h('div', { class: 'wiznav' });
  const back = h('button', { onclick: () => { wiz.i = Math.max(0, wiz.i - 1); renderWizard(); } }, '◀ Back');
  const next = (label = 'Next ▶') => h('button', { class: 'primary', onclick: () => { if (st.n) wizPush(st.n, true); wiz.i = Math.min(wiz.steps.length - 1, wiz.i + 1); renderWizard(); } }, label);
  if (st.kind === 'intro') {
    body.append(h('h2', {}, 'Line the picture up with the real screens'),
      h('p', {}, 'Use this when the picture does not sit exactly on a screen, or a screen has a curved edge.'),
      h('p', {}, `There are ${nScreens} displays to go through. On each, line up the yellow border with the edges of the real screen. Anything outside the border goes black. Press Next to skip a step.`));
    nav.append(h('span', { class: 'sp' }), next('Start ▶'));
  } else if (st.kind === 'done') {
    const list = units.map((u) => { const m = (cfg.map || {})[u.key] || {}; return `${u.label}: ${[m.pins ? 'edges adjusted' : '', m.mask && m.mask.length >= 3 ? 'hidden parts blacked out' : ''].filter(Boolean).join(', ') || 'no changes'}`; });
    body.append(h('h2', {}, 'Mapping done'), h('p', {}, 'Saved. The engine uses it from now on.'), h('ul', {}, list.map((t) => h('li', {}, t))),
      h('p', { class: 'hint' }, 'Run mapping again from Setup at any time to change it, or reset a screen there.'));
    nav.append(back, h('span', { class: 'sp' }), h('button', { class: 'primary', onclick: endWizard }, 'Finish'));
  } else {
    const n = st.n;
    cfg.map = cfg.map || {};
    const m = () => cfg.map[n] || (cfg.map[n] = {});
    const label = st.u.label + (st.u.sides ? ` (${st.u.sides})` : '');
    if (st.kind === 'edges') {
      body.append(h('p', { class: 'wizsay' }, `Look at ${label} in the room. The yellow border on it shows where the picture ends.`),
        h('p', { class: 'wizsay' }, 'Drag the yellow corners below until the border on the screen sits exactly on the screen\'s edges. If it already does, press Next.'),
        h('p', { class: 'wizsay' }, 'If an edge of the screen is curved, like a floor or ceiling that meets a curved wall, drag the round handles along that edge until the border follows the curve.'));
    } else {
      const has = !!(m().mask && m().mask.length) || wiz.maskOn[n];
      body.append(h('p', { class: 'wizsay' }, `Is any part of ${label} missing or hidden? For example, a corner cut off by a curved wall, or covered by a frame.`),
        h('div', { class: 'seg wizyn' },
          h('button', { class: has ? '' : 'on', onclick: () => { wiz.maskOn[n] = false; if (cfg.map[n]) delete cfg.map[n].mask; wizPush(n, true); renderWizard(); } }, 'No, the whole screen shows'),
          h('button', { class: has ? 'on' : '', onclick: () => { wiz.maskOn[n] = true; renderWizard(); } }, 'Yes, part is hidden')));
      if (has) body.append(h('p', { class: 'wizsay' }, 'Click round the part of the screen that is really there, going round the edge. Drag a point to move it. Right-click a point to remove it. Everything outside the shape goes black.'));
    }
    const showDiagram = st.kind === 'edges' || (m().mask && m().mask.length) || wiz.maskOn[n];
    if (showDiagram) {
      const cv = h('canvas', { class: 'wizcv' });
      body.append(cv);
      setTimeout(() => wizDiagram(cv, st.u, st.kind), 0);
    }
    const tools = h('div', { class: 'wiztools' });
    if (st.kind === 'edges') tools.append(h('button', { onclick: () => { if (cfg.map[n]) { delete cfg.map[n].pins; delete cfg.map[n].bows; } wizPush(n, true); renderWizard(); } }, 'Reset edges'));
    else if (showDiagram) tools.append(h('button', { onclick: () => { if (cfg.map[n]) delete cfg.map[n].mask; wizPush(n, true); renderWizard(); } }, 'Clear the shape'));
    body.append(tools);
    nav.append(back, h('span', { class: 'sp' }), next(st.kind === 'hidden' && wiz.i + 1 < wiz.steps.length - 1 ? 'Next screen ▶' : 'Next ▶'));
  }
  el.append(h('div', { class: 'wizbox' }, head, body, nav));
}
// the diagram of one screen: its outline, a grid, the picture's border (corners) and the visible shape
function wizDiagram(cv, u, kind) {
  const n = u.key;
  const box = cv.parentElement.getBoundingClientRect();
  const px = surfacePx(cfg, u.names[0]), sub = (!u.group && cfg.sub && cfg.sub[n]) || [0, 0, 1, 1];
  const aspect = (px[0] * sub[2]) / (px[1] * sub[3]);
  const pad = 40, dpr = devicePixelRatio;
  const maxW = Math.min(box.width - 4 - pad * 2, 700), maxH = 340;
  let w = maxW, hh = w / aspect; if (hh > maxH) { hh = maxH; w = hh * aspect; }
  cv.style.width = (w + pad * 2) + 'px'; cv.style.height = (hh + pad * 2) + 'px';
  cv.width = Math.round((w + pad * 2) * dpr); cv.height = Math.round((hh + pad * 2) * dpr);
  const g = cv.getContext('2d');
  const X = (p) => [(pad + p[0] * w) * dpr, (pad + p[1] * hh) * dpr];
  const inv = (e) => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left - pad) / w, (e.clientY - r.top - pad) / hh]; };
  const m = () => (cfg.map[n] = cfg.map[n] || {});
  const draw = () => {
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, cv.width, cv.height);
    // the screen itself
    g.fillStyle = '#0c0c0c'; g.fillRect(...X([0, 0]), w * dpr, hh * dpr);
    g.strokeStyle = '#3a3a3a'; g.lineWidth = dpr;
    for (let i = 1; i < 8; i++) { g.beginPath(); g.moveTo(...X([i / 8, 0])); g.lineTo(...X([i / 8, 1])); g.stroke(); g.beginPath(); g.moveTo(...X([0, i / 8])); g.lineTo(...X([1, i / 8])); g.stroke(); }
    g.strokeStyle = '#7d7d7d'; g.lineWidth = 2 * dpr; g.strokeRect(...X([0, 0]), w * dpr, hh * dpr);
    g.fillStyle = '#7d7d7d'; g.font = `600 ${11 * dpr}px Segoe UI, sans-serif`; g.textAlign = 'left'; g.textBaseline = 'bottom';
    g.fillText(u.label, ...X([0, -0.02]));
    if (u.group) { g.strokeStyle = '#555'; g.setLineDash([4 * dpr, 4 * dpr]); for (const nm of u.names.slice(1)) { const sb = cfg.sub[nm]; if (sb) { g.beginPath(); g.moveTo(...X([sb[0], 0])); g.lineTo(...X([sb[0], 1])); g.stroke(); } } g.setLineDash([]); }
    const pins = m().pins || DEF_PINS();
    // visible shape
    const mask = m().mask || [];
    if (mask.length) {
      if (mask.length >= 3) { g.beginPath(); g.rect(...X([0, 0]), w * dpr, hh * dpr); mask.forEach((p, i) => (i ? g.lineTo : g.moveTo).apply(g, X(p))); g.closePath(); g.fillStyle = 'rgba(0,0,0,0.7)'; g.fill('evenodd'); }
      g.strokeStyle = '#4fd1ff'; g.lineWidth = 2 * dpr; g.setLineDash([6 * dpr, 4 * dpr]);
      g.beginPath(); mask.forEach((p, i) => (i ? g.lineTo : g.moveTo).apply(g, X(p))); if (mask.length > 2) g.closePath(); g.stroke(); g.setLineDash([]);
      if (kind === 'hidden') for (const p of mask) { const [x, y] = X(p); g.beginPath(); g.arc(x, y, 6 * dpr, 0, 7); g.fillStyle = '#4fd1ff'; g.fill(); }
    }
    // the picture's border
    g.strokeStyle = '#e0b84a'; g.lineWidth = (kind === 'edges' ? 3 : 1.5) * dpr;
    g.beginPath(); patchOutline(m()).forEach((p, i) => (i ? g.lineTo : g.moveTo).apply(g, X(p))); g.closePath(); g.stroke();
    // round handles along each edge: drag them to curve that edge
    if (kind === 'edges') for (const p of mapHandles(m()).slice(4)) { const [x, y] = X(p); g.beginPath(); g.arc(x, y, 7 * dpr, 0, Math.PI * 2); g.fillStyle = '#e0b84a'; g.fill(); g.strokeStyle = '#000'; g.lineWidth = dpr; g.stroke(); }
    if (kind === 'edges') for (const p of pins) { const [x, y] = X(p); g.fillStyle = '#e0b84a'; g.fillRect(x - 8 * dpr, y - 8 * dpr, 16 * dpr, 16 * dpr); g.strokeStyle = '#000'; g.lineWidth = dpr; g.strokeRect(x - 8 * dpr, y - 8 * dpr, 16 * dpr, 16 * dpr); }
  };
  const near = (q, list) => { let best = -1, bd = 14 / Math.min(w, hh); list.forEach((p, i) => { const d = Math.hypot((p[0] - q[0]) * w, (p[1] - q[1]) * hh) / Math.min(w, hh); if (d < bd) { bd = d; best = i; } }); return best; };
  cv.oncontextmenu = (e) => e.preventDefault();
  cv.onpointerdown = (e) => {
    const q = inv(e);
    if (kind === 'edges') {
      const i = near(q, mapHandles(m())); if (i < 0) return;
      wiz.drag = { i };
    } else {
      const L = m().mask || (m().mask = []);
      const i = near(q, L);
      if (e.button === 2) { if (i >= 0) { L.splice(i, 1); wizPush(n, true); draw(); } return; }
      if (i >= 0) wiz.drag = { i, mask: true };
      else {
        const pt = [clamp(q[0], 0, 1), clamp(q[1], 0, 1)];
        let at = L.length;
        if (L.length >= 3) {
          let bd = Infinity;
          for (let k = 0; k < L.length; k++) { const a = L[k], b = L[(k + 1) % L.length]; const d = Math.hypot(pt[0] - a[0], pt[1] - a[1]) + Math.hypot(pt[0] - b[0], pt[1] - b[1]) - Math.hypot(a[0] - b[0], a[1] - b[1]); if (d < bd) { bd = d; at = k + 1; } }
        }
        L.splice(at, 0, pt);
        wiz.drag = { i: at, mask: true };
        wizPush(n, false);
      }
    }
    cv.setPointerCapture(e.pointerId); draw();
  };
  cv.onpointermove = (e) => {
    if (!wiz || !wiz.drag) return;
    const q = inv(e);
    if (wiz.drag.mask) m().mask[wiz.drag.i] = [clamp(q[0], 0, 1), clamp(q[1], 0, 1)];
    else moveMapHandle(m(), wiz.drag.i, [clamp(q[0], -0.25, 1.25), clamp(q[1], -0.25, 1.25)]);
    wizPush(n, false); draw();
  };
  cv.onpointerup = () => { if (wiz && wiz.drag) { wiz.drag = null; wizPush(n, true); draw(); } };
  draw();
}
function renderMapping() {
  const sec = h('section', {}, h('h3', {}, 'Mapping'));
  sec.append(h('p', { class: 'hint' }, 'Lines the picture up with the real screens, if it spills past an edge, stops short of one, or part of a screen is cut off. A guide takes you through each screen.'),
    h('div', { class: 'row' }, h('label', {}, 'Mapping'), h('button', { class: 'primary', onclick: startWizard }, 'Start mapping')));
  for (const u of displayUnits()) {
    const n = u.key, m = (cfg.map || {})[n] || {};
    const what = [m.pins ? 'edges adjusted' : '', m.mask && m.mask.length >= 3 ? 'hidden parts blacked out' : ''].filter(Boolean).join(', ') || 'not mapped';
    sec.append(h('div', { class: 'row' }, h('label', {}, u.label), h('span', { class: 'muted' }, what),
      cfg.map && cfg.map[n] ? h('button', { onclick: () => { delete cfg.map[n]; fixGroups(); pushCfg(); renderSetup(); } }, 'Reset') : null));
  }
  return sec;
}
// ------------------------------------------------------------ updates (desktop app)
let upd = null;
function updAction() {
  if (!upd) return null;
  if (upd.shellReady) return { label: 'Restart to update', run: () => window.cubeShell.applyShellUpdate() };
  if (upd.engineReady) return { label: 'Reload to update', run: () => window.cubeShell.applyEngineUpdate() };
  return null;
}
if (window.cubeShell.onUpdate) {
  window.cubeShell.onUpdate((st) => { upd = st; renderUpdateBtn(); const box = $('updbox'); if (box) fillUpdates(box); });
  window.cubeShell.updateState().then((st) => { upd = st; renderUpdateBtn(); });
}
function renderVersion() { const v = $('verlbl'); if (v && upd) { v.textContent = upd.engine ? 'v' + upd.engine : ''; v.title = `App ${upd.shell}, engine ${upd.engine}. Updates are in Settings.`; } }
function renderUpdateBtn() {
  renderVersion();
  const b = $('updbtn'); if (!b) return;
  const a = updAction();
  b.hidden = !a;
  if (a) { b.textContent = a.label; b.onclick = a.run; }
}
// example decks that come with the engine: added to the library once (deleting one does not bring it back)
let seeding = false;
async function seedExamples() {
  const name = 'Cube template example - wrap-around';
  try {
    if (localStorage.getItem('cubeSeedWrap') || seeding) return;
    const had = library.find((it) => it.name === name);
    if (had && had.place) { localStorage.setItem('cubeSeedWrap', '1'); return; }
    seeding = true;
    if (had) await contentAction('delete', { id: had.id });   // an earlier try was cut short
    const r = await fetch('/engine/samples/wrap-example.pdf'); if (!r.ok) return;
    await pdfToSlides(await r.arrayBuffer(), name, 'whole');
    localStorage.setItem('cubeSeedWrap', '1');
    impStatus('');
    await loadLibrary();
  } catch (e) { /* the example is only a nicety */ }
}
function applyCuesShown() { $('app').classList.toggle('nocues', !cfg.showCues); }
function fillUpdates(box) {
  box.innerHTML = '';
  const st = upd || {};
  const a = updAction();
  box.append(
    h('div', { class: 'row' }, h('label', {}, 'Version'), h('span', {}, `App ${st.shell || '?'}, engine ${st.engine || '?'}`)),
    h('div', { class: 'row' }, h('label', {}, ''),
      h('button', { disabled: st.status === 'checking' || st.status === 'downloading', onclick: () => window.cubeShell.checkUpdate() }, 'Check for updates'),
      a ? h('button', { class: 'primary', onclick: a.run }, a.label) : null),
    st.message ? h('p', { class: 'hint' }, st.message + (st.checkedAt ? ` (checked ${new Date(st.checkedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })})` : '')) : null,
    check('Check by itself', cfg.updateAuto !== false, (v) => { cfg.updateAuto = v; window.cubeShell.setUpdateAuto(v); pushCfg(); }),
    h('p', { class: 'hint' }, 'Updates download in the background and wait for you to press Reload or Restart, so nothing changes in the middle of a show.'));
}
function renderShellSetup(box) {
  const sec = h('section', {}, h('h3', {}, 'Desktop app'));
  const info = shellInfo || {};
  sec.append(check('Start with Windows', !!info.autoStart, async (v) => { shellInfo.autoStart = await window.cubeShell.setAutoStart(v); }));
  sec.append(check('Network remote', !!cfg.lan, (v) => { cfg.lan = v; pushCfg(); renderSetup(); }),
    h('p', { class: 'hint' }, 'Lets a phone, tablet or laptop on the same network work a simple remote: next and back, cues, showing and hiding layers, and opening sessions. Editing stays on this PC.'));
  if (!!cfg.lan !== !!info.lan) sec.append(h('div', { class: 'row' }, h('label', {}, ''), h('button', { onclick: async () => { await saveNow(); window.cubeShell.restart(); } }, 'Restart Engine³ to apply')));
  else if (info.lan && info.lanUrls && info.lanUrls.length) sec.append(h('p', { class: 'hint' }, 'On the other device, open ' + info.lanUrls.map((u) => u.replace(/\/control$/, '/remote')).join('  or  ')));
  sec.append(h('div', { class: 'row' }, h('label', {}, 'Content'), h('button', { onclick: () => window.cubeShell.openContentFolder() }, 'Open the content folder')));
  if (info.dataDir) sec.append(h('p', { class: 'hint' }, `Content, sessions and settings are kept in ${info.dataDir}`));
  box.append(sec);
}
function drawDiagram(cv) {
  const ctx = cv.getContext('2d');
  ctx.fillStyle = '#141414'; ctx.fillRect(0, 0, cv.width, cv.height);
  const PAL = ['#3e5a72', '#2f6b4a', '#7a5a2a', '#5a3e72', '#2a6b6b', '#6b2a3e'];
  const names = rigNames(cfg);
  const col = Object.fromEntries(names.map((n, i) => [n, PAL[i % PAL.length]]));
  if (cfg.layout === 'span') { drawDisplayMap(cv, ctx); return; }
  const F = tiledFractions(cfg);
  const rects = Object.fromEntries(names.map((s) => { const f = F[s]; return [s, [f[0] * cv.width, f[1] * cv.width * 9 / 16, f[2] * cv.width, f[3] * cv.width * 9 / 16, '']]; }));
  for (const s of names) {
    const [x, y, w, hh, label] = rects[s];
    ctx.fillStyle = col[s]; ctx.fillRect(x + 2, y + 2, w - 4, hh - 4);
    ctx.fillStyle = '#eaeaea'; ctx.font = '600 14px system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(surfLabel(cfg, s).toUpperCase(), x + w / 2, y + hh / 2 - (label ? 9 : 0));
    if (label) { ctx.font = '500 12px system-ui'; ctx.fillText(label, x + w / 2, y + hh / 2 + 10); }
  }
}
// The desktop as Windows has it: every display, with the part of the room each one shows. Screens that share a
// display (the half-cube's wall) are one box. Outputs with no display yet are listed underneath.
function drawDisplayMap(cv, ctx) {
  const units = displayUnits();
  const sameDisp = (a, b) => a && b && a.left === b.left && a.top === b.top && a.width === b.width && a.height === b.height;
  const known = (detected && detected.length ? detected : []).map((d) => ({ left: d.left, top: d.top, width: d.width, height: d.height, label: dispName(d) }));
  for (const u of units) { const sc = cfg.screens[u.names[0]]; if (sc && !known.some((d) => sameDisp(d, sc))) known.push({ left: sc.left, top: sc.top, width: sc.width, height: sc.height, label: dispName(sc) }); }
  const missing = units.filter((u) => !cfg.screens[u.names[0]]);
  const listH = missing.length ? 22 : 0;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  if (!known.length) { ctx.fillStyle = '#6a6a6a'; ctx.font = '13px system-ui'; ctx.fillText('No displays found yet. Press Detect again.', cv.width / 2, cv.height / 2); return; }
  const x0 = Math.min(...known.map((d) => d.left)), y0 = Math.min(...known.map((d) => d.top));
  const x1 = Math.max(...known.map((d) => d.left + d.width)), y1 = Math.max(...known.map((d) => d.top + d.height));
  const k = Math.min((cv.width - 12) / (x1 - x0), (cv.height - 12 - listH) / (y1 - y0));
  const box = (d) => [6 + (d.left - x0) * k, 6 + (d.top - y0) * k, d.width * k, d.height * k];
  const fit = (t, max, size, weight) => { let px = size; do { ctx.font = `${weight} ${px}px system-ui`; px -= 1; } while (ctx.measureText(t).width > max && px > 8); };
  // every display, outlined
  for (const d of known) {
    const [x, y, w, hh] = box(d);
    ctx.strokeStyle = '#3a3a3a'; ctx.lineWidth = 1; ctx.strokeRect(x + 2.5, y + 2.5, w - 5, hh - 5);
    ctx.fillStyle = '#5a5a5a'; fit(d.label, w - 12, 11, 400); ctx.fillText(d.label, x + w / 2, y + hh - 12);
  }
  // the part of the room on each one
  const PAL = ['#3e5a72', '#2f6b4a', '#7a5a2a', '#5a3e72', '#2a6b6b', '#6b2a3e'];
  units.forEach((u, i) => {
    const sc = cfg.screens[u.names[0]]; if (!sc) return;
    const [bx, by, bw, bh] = box(sc);
    const sb = (!u.group && cfg.sub && cfg.sub[u.names[0]]) || [0, 0, 1, 1];
    const x = bx + sb[0] * bw, y = by + sb[1] * bh, w = sb[2] * bw, hh = sb[3] * bh;
    ctx.fillStyle = PAL[i % PAL.length]; ctx.fillRect(x + 4, y + 4, w - 8, hh - 8);
    ctx.fillStyle = '#eaeaea'; fit(u.label.toUpperCase(), w - 16, 14, 600); ctx.fillText(u.label.toUpperCase(), x + w / 2, y + hh / 2 - 9);
    const sub = u.sides ? u.sides : `${surfacePx(cfg, u.names[0]).join('×')}`;
    fit(sub, w - 16, 12, 400); ctx.fillStyle = '#d0d0d0'; ctx.fillText(sub, x + w / 2, y + hh / 2 + 10);
  });
  if (missing.length) {
    ctx.fillStyle = '#c9a04a'; fit('Not assigned yet: ' + missing.map((u) => u.label).join(', '), cv.width - 16, 12, 400);
    ctx.fillText('Not assigned yet: ' + missing.map((u) => u.label).join(', '), cv.width / 2, cv.height - 11);
  }
}
function cropTable() {
  const res = status && status.outRes ? status.outRes : [3840, 3960];
  return h('div', {}, h('p', { class: 'hint' }, `Crop values for the H9 (input source cropping), from a ${res[0]}×${res[1]} output:`),
    h('table', { class: 'crop' }, h('tr', {}, ['Surface', 'X', 'Y', 'Width', 'Height'].map((t) => h('th', {}, t))),
      rigNames(cfg).map((s) => { const [x, y, w, hh] = tiledFractions(cfg)[s]; return h('tr', {}, h('td', {}, surfLabel(cfg, s)), h('td', {}, Math.round(x * res[0])), h('td', {}, Math.round(y * res[1])), h('td', {}, Math.round(w * res[0])), h('td', {}, Math.round(hh * res[1]))); })));
}
function toggleTest() { chan.postMessage({ t: 'test', on: !(status && status.test) }); setTimeout(() => { if ($('page-setup').style.display !== 'none') renderSetup(); renderHeader(); }, 200); }

// ------------------------------------------------------------ the network remote (/remote on a phone or tablet)
// It sends commands through the desktop app's server, and this panel sends back what it needs to show.
let remoteT = null;
function remoteState() {
  clearTimeout(remoteT);
  remoteT = setTimeout(() => {
    const sl = [...shown()].reverse().find((l) => l.media === 'slides' && l.visible !== false), st = sl && lstat(sl.id);
    const state = {
      open: !!outputOpen(), session: sessionName || '',
      sessions: [...$('sessions').options].map((o) => o.value).filter(Boolean),
      steps: stepsOn() && stepCount() > 1 ? { n: stepCount(), cur: curStep() } : null,
      deck: sl && st && st.slides ? { name: sl.name, at: st.slide || 0, n: st.slides } : null,
      layers: [...shown()].reverse().map((l) => {
        const k = kindOf(l), ls = lstat(l.id);
        return { id: l.id, name: l.name || l.type, kind: l.type, on: l.visible !== false, opacity: l.opacity ?? 1, box: (k === 'flat' || k === 'web') && !!l.rect,
          text: l.type === 'text' ? { value: (l.text || {}).value ?? '', size: (l.text || {}).size || 0, color: (l.text || {}).color || '#e6e6e6' } : undefined,
          slides: ls.slides ? { at: ls.slide || 0, n: ls.slides } : undefined, video: ls.playing !== undefined && (l.media === 'video' || l.type === 'youtube' || /\.(mp4|webm|mov|m4v|mkv)$/i.test(l.src || '')) ? { playing: !!ls.playing, muted: !!ls.muted } : undefined };
      }),
      sel: sel || null, arrange: cfg.canvasMouse === 'arrange',
      places: presetKeys(cfg).map((k) => [k, presets(cfg)[k].label]),
    };
    const body = JSON.stringify(state);
    if (body === remoteState.last) return;
    remoteState.last = body;
    fetch('/api/remote/send?to=remote', { method: 'POST', body }).catch(() => {});
  }, 250);
}
// the remote's trackpad: a pointer that moves around the canvas
const rc = { u: 0.5, v: 0.5, buttons: 0 };
function rcSend(type, button = 0, deltaY = 0) { chan.postMessage({ t: 'vpointer', to: outputOpen() ? 'canvas' : 'preview', type, cu: rc.u, cv: rc.v, button, buttons: rc.buttons, deltaY, remote: true }); }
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
    else if (m.c === 'place') { const l = layers.find((x) => x.id === m.id), P = presets(cfg)[m.place]; if (l && P) updateLayer(l.id, { rect: P.rect.slice() }, true); }
    else if (m.c === 'media' && layers.some((l) => l.id === m.id)) {
      if (m.cmd === 'slide') cmd(m.id, 'slide', { delta: m.delta > 0 ? 1 : -1 });
      else if (m.cmd === 'mute') { const l = layers.find((x) => x.id === m.id); l.muted = !!m.on; cmd(m.id, 'mute', { on: !!m.on }); pushLayers(false); }
      else if (m.cmd === 'toggle' || m.cmd === 'restart') cmd(m.id, m.cmd);
    }
    else if (m.c === 'mode') setMouseMode(m.arrange ? 'arrange' : 'interact');
    else if (m.c === 'uploaded' && typeof m.path === 'string') loadLibrary().then(() => { const it = library.find((x) => x.id === m.path); if (it) addItem(it); });
    else if (m.c === 'ptr') { rc.u = clamp(rc.u + (+m.dx || 0) / 1500, 0, 1); const { W, T } = canvasDims(cfg); rc.v = clamp(rc.v + (+m.dy || 0) / (1500 * T / W), 0, 1); rcSend('move'); return; }
    else if (m.c === 'btn') { const b = m.b | 0; if (m.down) { rc.buttons |= (b === 2 ? 2 : 1); rcSend('down', b); } else { rc.buttons &= ~(b === 2 ? 2 : 1); rcSend('up', b); } return; }
    else if (m.c === 'wheel') { rcSend('wheel', 0, +m.dy || 0); return; }
    else if (m.c === 'key' && typeof m.key === 'string') { chan.postMessage({ t: 'rkey', to: outputOpen() ? 'canvas' : 'preview', type: m.up ? 'up' : 'down', key: m.key.slice(0, 20), code: String(m.code || '').slice(0, 20) }); return; }
    remoteState();
  };
  setInterval(remoteState, 1500);
}

// ------------------------------------------------------------ header, tabs, messages
let shellHidden = false;
setInterval(async () => { try { const st = await window.cubeShell.canvasState(); if (!st.open && lastSeen) canvasGone(); const hid = !!(st.open && st.visible === false); if (hid !== shellHidden) { shellHidden = hid; renderHeader(); } } catch (e) { /* ignore */ } }, 1000);
// mouse modes only change how clicks are handled: tell the windows straight away, without refreshing the canvas
function pushModes() { chan.postMessage({ t: 'cfg', cfg: { ...cfg, canvas: { layers } } }); saveConfig(); }
function setLookMode(m) { cfg.lookMode = m === 'drag' ? 'drag' : 'capture'; pushModes(); renderHeader(); }
function setMouseMode(m) {
  cfg.canvasMouse = m === 'arrange' ? 'arrange' : 'interact';
  pushModes(); renderHeader();
}
// true when the canvas is drawn in software instead of on a graphics card
function renderHeader() {
  document.querySelectorAll('#lookmode button').forEach((b) => b.classList.toggle('on', b.dataset.l === (cfg.lookMode === 'drag' ? 'drag' : 'capture')));
  document.querySelectorAll('#mousemode button').forEach((b) => b.classList.toggle('on', b.dataset.m === (cfg.canvasMouse === 'arrange' ? 'arrange' : 'interact')));
  const ok = outputOpen();
  const pill = $('outstatus');
  if (!ok) { pill.className = 'pill off'; pill.textContent = 'Canvas closed'; }
  else { pill.className = 'pill ok'; pill.textContent = status.hidden || shellHidden ? 'Canvas hidden. Open canvas shows it' : (status.windows > 1 ? `Canvas open in ${status.windows} windows, ${status.fps} fps` : `Canvas window open, ${status.outRes[0]}×${status.outRes[1]}, ${status.fps} fps`); }
  if (ok && softwareDrawn(status.gpu)) { pill.className = 'pill warn'; pill.textContent += '. Not using the graphics card, see Performance'; }
  // one button: Open canvas when it is closed or hidden, Close canvas when it is showing
  $('openout').hidden = ok && !(status.hidden || shellHidden);
  $('closeout').hidden = !ok;
}
// The Performance tab: a rolling log of how the canvas window is keeping up (perfview.js)
const perfLog = createPerformanceLog();
const perfView = createPerformanceView(perfLog, {
  status: () => (outputOpen() ? status : null),
  shell: window.cubeShell || null,
  versions: () => ({ engine: upd && upd.engine, app: upd && upd.shell }),
  statsShown: () => !!cfg.showStats,
  setStatsShown: (on) => { cfg.showStats = on; pushModes(); },
});
if (window.cubeShell && window.cubeShell.onGraphicsRestarted) window.cubeShell.onGraphicsRestarted((r) => { perfLog.note(`The graphics process stopped and was restarted (${r.reason})`, true); perfView.refresh(); });
function showTab(name) {
  $('app').dataset.tab = name;
  // the node editor belongs to a visual layer: its tab only shows while a visual layer is selected
  for (const t of ['canvas', 'nodes', 'content', 'setup', 'perf', 'help']) $('tab-' + t).classList.toggle('on', t === name);
  for (const t of ['canvas', 'content', 'setup', 'nodes', 'perf', 'help']) $('page-' + t).style.display = t === name ? (t === 'setup' || t === 'perf' || t === 'help' ? '' : 'flex') : 'none';
  if (name === 'help') renderHelp();
  if (name === 'nodes') openNodes(); else closeNodes();
  if (name === 'setup') renderSetup();
  if (name === 'perf') perfView.mount($('perf'));
  if (name === 'content') renderBrowser();
  if (name === 'canvas') drawPreview();
}
let lastKey = '';
chan.onmessage = (e) => {
  if (e.data && e.data.t === 'cvlayout' && e.data.map) liveLay.set(e.data.group || 0, { win: e.data.win, map: e.data.map });
  if (e.data && e.data.t === 'canvasBye') liveLay.clear();
  const m = e.data;
  if (!m) return;
  if (m.t === 'hello' && m.from !== 'control') { chan.postMessage({ t: 'cfg', cfg: { ...cfg, canvas: { layers } } }); chan.postMessage({ t: 'state', layers: shown() }); if (nodeEdFor) chan.postMessage({ t: 'nodeFocus', id: nodeEdFor }); }
  if (m.t === 'pstatus') {
    // redraw only when something meaningful changes. The play position just moves the timeline.
    const key = JSON.stringify(Object.entries(m.layers || {}).map(([id, s2]) => [id, s2.loaded, s2.error, s2.kind, s2.playing, s2.slide, s2.muted, !!s2.size, s2.ad, s2.title]));
    pstatus = m.layers; const changed = key !== pstatus._k; pstatus._k = key;
    if (!outputOpen()) {
      for (const l of layers) {
        const s2 = m.layers && m.layers[l.id];
        if (l.type === 'youtube' && l.autoName && s2 && s2.title && !s2.ad && l.name !== s2.title) { l.name = s2.title; l.autoName = false; pushLayers(); saveLink('https://www.youtube.com/watch?v=' + l.yt, s2.title, true); }
      }
      if (changed) { renderLayers(); if (!drag) renderProps(); }
      updateLive();
    }
  }
  if (m.t === 'canvasEdit') {
    noteChange();
    const l = layers.find((x) => x.id === m.id);
    if (!l) return;
    Object.assign(l, m.patch);
    if (m.done) { sel = l.id; pushLayers(true); } else { drawPreview(); saveConfig(); }
    return;
  }
  if (m.t === 'canvasKey') { stepShow(m.dir); return; }
  if (m.t === 'undo') { undoStep(m.dir, 'content'); return; }   // from the canvas window: its content
  if (m.t === 'mouseMode') { setMouseMode(m.mode); return; }
  if (m.t === 'lookMode') { setLookMode(m.mode); return; }
  if (m.t === 'mapEsc') { if (wiz) endWizard(); else chan.postMessage({ t: 'mapMode', on: false }); return; }
  if (m.t === 'mapEdit') {
    cfg.map = cfg.map || {};
    if (m.map && (m.map.pins || (m.map.mask && m.map.mask.length))) cfg.map[m.name] = { ...(m.map.pins ? { pins: m.map.pins } : {}), ...(m.map.pins && !bowsAreFlat(m.map.bows) ? { bows: m.map.bows } : {}), ...(m.map.mask && m.map.mask.length ? { mask: m.map.mask } : {}) };
    else delete cfg.map[m.name];
    saveConfig(); chan.postMessage({ t: 'cfg', cfg: { ...cfg, canvas: { layers } } });
    if ($('page-setup').style.display !== 'none') renderSetup();
    return;
  }
  if (m.t === 'canvasBye') { lastSeen = 0; live.copies.clear(); perfLog.closed(); perfView.refresh(); return; }
  if (m.t === 'layerAction') { layerAction(m.id, m.action); return; }
  if (m.t === 'status') {
    status = m; lastSeen = Date.now();
    if (perfLog.add(m)) perfView.refresh();
    for (const l of layers) {
      const s2 = m.layers && m.layers[l.id];
      if (l.type === 'youtube' && l.autoName && s2 && s2.title && !s2.ad && l.name !== s2.title) { l.name = s2.title; l.autoName = false; pushLayers(); saveLink('https://www.youtube.com/watch?v=' + l.yt, s2.title, true); }
    }
    const key = JSON.stringify([m.test, m.gamepad, Object.entries(m.layers || {}).map(([id, s]) => [id, s.loaded, s.error, s.kind, s.playing, s.slide, s.muted, !!s.size])]);
    if (key !== lastKey) { lastKey = key; renderLayers(); if (!drag) renderProps(); }
    updateLive();
  }
};
setInterval(renderHeader, 500);
addEventListener('keydown', (e) => {
  const tag = document.activeElement && document.activeElement.tagName;
  if (document.activeElement === pv || ['INPUT', 'SELECT', 'TEXTAREA'].includes(tag) && !['range', 'checkbox'].includes(document.activeElement.type)) return;
  const top = (pred) => [...layers].reverse().find(pred);
  if (e.key === ' ') { e.preventDefault(); const v = (selLayer() && selLayer().media === 'video') ? selLayer() : top((l) => l.media === 'video'); if (v) cmd(v.id, 'toggle'); }
  else if (['ArrowRight', 'PageDown', 'ArrowLeft', 'PageUp'].includes(e.key)) {
    if (top((l) => l.media === 'slides') || stepsOn()) { e.preventDefault(); stepShow(e.key === 'ArrowRight' || e.key === 'PageDown' ? 1 : -1); }
  } else if (e.key === 't' || e.key === 'T') toggleTest();
});

$('openout').addEventListener('click', openOutput);
$('closeout').addEventListener('click', async () => {
  // closing the canvas in the middle of a video stops it on the screens: check first
  const playing = layers.find((l) => lstat(l.id).playing);
  if (playing && !(await ask(`"${playing.name}" is playing on the screens. Close the canvas anyway?`, { ok: 'Close canvas' }))) return;
  closeOutputs();
});
document.querySelectorAll('#mousemode button').forEach((b) => b.addEventListener('click', () => setMouseMode(b.dataset.m)));
document.querySelectorAll('#lookmode button').forEach((b) => b.addEventListener('click', () => setLookMode(b.dataset.l)));
$('refresh').addEventListener('click', loadLibrary);
// ------------------------------------------------------------ adding content
const loadMod = (u) => import(u);   // pdf and template code loads only when needed
const IMG_EXT = ['.jpg', '.jpeg', '.png', '.webp', '.gif', '.bmp', '.avif'];
const VID_EXT = ['.mp4', '.m4v', '.webm', '.mov', '.ogv'];
const PPT_EXT = ['.pptx', '.ppt', '.pptm', '.ppsx', '.pps', '.potx', '.odp', '.key'];
const extOf = (n) => { const i = n.lastIndexOf('.'); return i < 0 ? '' : n.slice(i).toLowerCase(); };
const baseOf = (n) => { const i = n.lastIndexOf('.'); return i < 0 ? n : n.slice(0, i); };
function impStatus(text, err = false) {
  const el = $('impstat');
  el.hidden = !text; el.textContent = text || ''; el.classList.toggle('err', !!err);
  clearTimeout(impStatus._t);
  if (text && !text.endsWith('…')) impStatus._t = setTimeout(() => { el.hidden = true; }, err ? 15000 : 6000);
}
async function upload(folder, name, body, extra = '') {
  const r = await fetch(`/api/upload?folder=${encodeURIComponent(folder)}&name=${encodeURIComponent(name)}${extra}`, { method: 'POST', body });
  const j = await r.json();
  if (!j.ok) throw new Error(j.error || 'Upload failed');
  return j;
}
// the shape of a picture or video, to tell 360 (2:1) from flat
function mediaAspect(file) {
  return new Promise((res) => {
    const u = URL.createObjectURL(file);
    const done = (a) => { URL.revokeObjectURL(u); res(a); };
    if (IMG_EXT.includes(extOf(file.name))) {
      const im = new Image(); im.onload = () => done(im.naturalWidth / im.naturalHeight); im.onerror = () => done(0); im.src = u;
    } else {
      const v = document.createElement('video'); v.preload = 'metadata'; v.muted = true;
      v.onloadedmetadata = () => done(v.videoWidth / Math.max(1, v.videoHeight)); v.onerror = () => done(0); v.src = u;
    }
  });
}
// which part of the cube a slide deck fits, from its page shape
function deckPlace(aspect) {
  // a deck made from the template fills the whole setup. Anything else goes on the main screen (the wall, or the
  // middle screen), stretched to fit only if it was made for exactly that screen's shape.
  const { W, T } = canvasDims(cfg);
  const P = presets(cfg);
  const fits = (k) => { if (!P[k]) return false; const a = (P[k].rect[2] * W) / (P[k].rect[3] * T); return Math.abs(aspect - a) / a < 0.04; };
  for (const k of ['whole', 'wallfloor', 'main']) if (fits(k)) return k;
  return 'main';
}
// how many pixels across to render slides at: the whole setup's width in real display pixels, so a slide that
// covers every screen is still sharp on each of them
function slideRenderWidth() {
  const rg = rigOf(cfg);
  let w = 0;
  for (const n of rg.names) { const px = surfacePx(cfg, n), c = rg.geo[n].canvas; w = Math.max(w, px[0] / Math.max(0.01, c[2])); }
  return Math.round(Math.min(12000, Math.max(1920, w)));
}
// a PDF, or a presentation drawn here, becomes a folder of slide pictures
async function pdfToSlides(pdfData, name, placeAs) {
  const { renderPdf } = await loadMod('/engine/pdfrender.js');
  return deckToSlides(renderPdf, pdfData, name, placeAs);
}
async function deckToSlides(render, data, name, placeAs) {
  const { folder } = await upload('slides', name, '', '&dir=1');
  const res = await render(data, slideRenderWidth(), async (blob, i, n) => {
    impStatus(`${name}: slide ${i + 1} of ${n}…`);
    await upload(folder, String(i + 1).padStart(3, '0') + '.jpg', blob);
  });
  const place = placeAs || deckPlace(res.aspect);
  await upload(folder, 'place.json', JSON.stringify({ place }), '&replace=1');
  return { id: folder, pages: res.pages, place };
}
async function importFiles(list) {
  const files = [...list];
  if (!files.length) return;
  $('addmenu').hidden = true;
  const added = [], problems = [], drawnHere = [];
  // a glTF or OBJ arrives with its textures and .bin/.mtl files: keep them together in one folder
  const modelMain = files.find((f) => ['.gltf', '.obj'].includes(extOf(f.name)));
  let modelDir = null;
  const isModelPart = (f) => modelMain && f !== modelMain && (['.bin', '.mtl'].includes(extOf(f.name)) || IMG_EXT.includes(extOf(f.name)));
  for (const f of files) {
    const ext = extOf(f.name), name = f.name;
    try {
      impStatus(`Adding ${name}…`);
      if (modelMain && (f === modelMain || isModelPart(f))) {
        if (!modelDir) modelDir = (await upload('3d', baseOf(modelMain.name), '', '&dir=1')).folder;
        const j = await upload(modelDir, name, f, '&replace=1');
        if (f === modelMain) added.push(j.path);
      } else if (MODEL_EXT.includes(ext)) added.push((await upload('3d', name, f)).path);
      else if (IMG_EXT.includes(ext) || VID_EXT.includes(ext)) {
        const a = await mediaAspect(f);
        if (!a && VID_EXT.includes(ext) && ext !== '.mp4') problems.push(`${name}: this video format may not play. H.264 MP4 is safest.`);
        added.push((await upload(Math.abs(a - 2) < 0.05 ? '360' : 'flat', name, f)).path);
      } else if (ext === '.pdf') {
        added.push((await pdfToSlides(await f.arrayBuffer(), baseOf(name))).id);
      } else if (PPT_EXT.includes(ext)) {
        // PowerPoint (or LibreOffice) when this PC has it, as that matches the original exactly.
        // Without either, a .pptx is drawn here instead.
        impStatus(`${name}: opening the presentation…`);
        const r = await fetch('/api/convert?name=' + encodeURIComponent(name), { method: 'POST', body: f });
        if (r.ok) added.push((await pdfToSlides(await r.arrayBuffer(), baseOf(name))).id);
        else {
          let m = 'Could not convert this presentation.'; try { m = (await r.json()).error || m; } catch (e) { /* ignore */ }
          if (!/PowerPoint or LibreOffice/.test(m)) throw new Error(m);
          if (!['.pptx', '.pptm', '.ppsx', '.potx'].includes(ext)) throw new Error('Older PowerPoint files (.ppt) need PowerPoint on this PC. Save it as .pptx or as a PDF and add that instead.');
          impStatus(`${name}: PowerPoint isn't on this PC, so the slides are being drawn here…`);
          const { renderPptx } = await loadMod('/engine/pptxrender.js');
          const d = await deckToSlides(renderPptx, await f.arrayBuffer(), baseOf(name));
          added.push(d.id); drawnHere.push(name);
        }
      } else if (ext === '.html' || ext === '.htm') {
        const text = await f.text();
        // pages that draw a 360 picture (the Igloo games) go in the 360 folder, cube builds in theirs
        const folder = /data-cube-output|mode=cube/.test(text) ? 'cube' : /mode=igloo|igloo/i.test(text) ? '360' : 'web';
        added.push((await upload(folder, name, f)).path);
      } else if (ext === '.url') {
        added.push((await upload(/youtu\.?be/i.test(await f.text()) ? 'youtube' : 'web', name, f)).path);
      } else if (!isModelPart(f)) problems.push(`${name}: this kind of file can't go on the cube.`);
    } catch (e) { problems.push(`${name}: ${e.message || e}`); }
  }
  await loadLibrary();
  if (problems.length) impStatus(problems.join('  '), true);
  else impStatus((added.length === 1 ? 'Added to the library and shown on the canvas.' : `Added ${added.length} items to the library.`)
    + (drawnHere.length ? ' PowerPoint isn\'t on this PC, so the slides were drawn by Engine³. Fonts and effects may look slightly different from PowerPoint.' : ''));
  if (added.length === 1) { const it = library.find((x) => x.id === added[0]); if (it) addItem(it); }
}
async function saveLink(url, name, rename = false) {
  try { await fetch('/api/link', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ url, name, rename }) }); await loadLibrary(); } catch (e) { /* not saved, still shown */ }
}
$('addbtn').addEventListener('click', (e) => { e.stopPropagation(); $('addmenu').hidden = !$('addmenu').hidden; });
addEventListener('click', (e) => { if (!e.target.closest('#addmenu')) $('addmenu').hidden = true; });
$('addfiles').addEventListener('click', () => { const fp = $('filepick'); fp.accept = ''; fp.value = ''; fp.click(); });
$('addsamples').addEventListener('click', () => { $('addmenu').hidden = true; cbFolder = '@samples'; showTab('content'); renderBrowser(); });
$('addppt').addEventListener('click', () => { const fp = $('filepick'); fp.accept = [...PPT_EXT, '.pdf'].join(','); fp.value = ''; fp.click(); });
$('filepick').addEventListener('change', (e) => importFiles(e.target.files));
$('addweb').addEventListener('click', async () => {
  $('addmenu').hidden = true;
  let url = ((await ask('Web page address:', { input: 'https://', ok: 'Add' })) || '').trim();
  if (!url || url === 'https://') return;
  if (!/^[a-z]+:\/\//i.test(url)) url = 'https://' + url;
  let name = url; try { const u = new URL(url); name = u.hostname.replace(/^www\./, '') + (u.pathname.length > 1 ? u.pathname.replace(/\/$/, '') : ''); } catch (e) { /* keep url */ }
  // the Igloo games (their launcher or GitHub Pages site) draw a 360 picture: add them as a 360 page
  const igloo = /igloo/i.test(url);
  addItem({ id: url, name: igloo ? 'Igloo games' : name, kind: igloo ? 'web360' : 'web', media: 'page', url });
  saveLink(url, igloo ? 'Igloo games' : name);
});
$('addtext').addEventListener('click', () => { $('addmenu').hidden = true; addItem({ kind: 'text', name: 'Text', value: 'Title' }); });
$('addvisual').addEventListener('click', () => { $('addmenu').hidden = true; addItem({ kind: 'visual', name: 'Visual' }); });
$('addcolour').addEventListener('click', () => { $('addmenu').hidden = true; addItem({ kind: 'colour', name: 'Colour' }); });
$('addcam').addEventListener('click', pickCamera);
$('addscreen').addEventListener('click', () => pickScreen(null));
$('addyt').addEventListener('click', async () => {
  $('addmenu').hidden = true;
  const url = ((await ask('YouTube link (a 360 video, or any video):', { input: 'https://www.youtube.com/watch?v=', ok: 'Add' })) || '').trim();
  if (!url) return;
  const yt = youtubeId(url);
  if (!yt) { await ask('That does not look like a YouTube link. Copy the address of the video from YouTube and paste it here.', { ok: 'OK', noCancel: true }); return; }
  const link = 'https://www.youtube.com/watch?v=' + yt;
  addItem({ id: 'yt:' + yt, name: 'YouTube ' + yt, kind: 'youtube', yt, url: link });
  saveLink(link, 'YouTube ' + yt);
});
// PowerPoint templates. The two half-cube ones use the H9's shapes (a 32:9 wall, 16:9 ceiling and floor),
// whatever is set up now. The third follows the screens in Settings.
const H9_WALL = [3840, 1080], H9_CEIL = [1920, 1080];
function screensFor(c) {
  const rg = rigOf(c), dims = canvasDims(c);
  return { W: dims.W, T: dims.T, master: rigMaster(c), screens: rg.names.map((n) => ({ name: n, label: surfLabel(c, n), canvas: rg.geo[n].canvas })) };
}
async function saveTemplate(which) {
  $('addmenu').hidden = true;
  impStatus('Making the template…');
  try {
    const { makeTemplate } = await loadMod('/engine/pptxtemplate.js');
    let blob, name;
    if (which === 'one') {
      blob = await makeTemplate({ W: 8, H: +(8 * H9_WALL[1] / H9_WALL[0]).toFixed(4), D: +(8 * H9_CEIL[1] / H9_CEIL[0]).toFixed(4) }, null);
      name = 'Cube slides template - one back wall.pptx';
    } else if (which === 'wrap') {
      const t = halfCubeTemplate(H9_WALL, H9_CEIL, false, 1);
      const c = mergeConfig({ ...cfg, rig: { ...cfg.rig, kind: 'custom', surfs: t.surfs, master: t.master, basic: 'halfcube', wallOuts: 1 }, eye: t.eye, screens: {}, sub: {}, map: {} });
      blob = await makeTemplate(null, screensFor(c));
      name = 'Cube slides template - wrap-around.pptx';
    } else {
      const rg = rigOf(cfg);
      blob = await makeTemplate(cfg.room, rg.kind === 'halfcube' ? null : screensFor(cfg));
      name = 'Slides template - my screens.pptx';
    }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = name;
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    impStatus('Template saved. When the slides are done, add the file with "+ Add" > "PowerPoint or PDF".');
  } catch (e) { impStatus('Could not make the template: ' + (e.message || e), true); }
}
$('gettpl-wrap').addEventListener('click', () => saveTemplate('wrap'));
$('gettpl-one').addEventListener('click', () => saveTemplate('one'));
$('gettpl').addEventListener('click', () => saveTemplate('mine'));
// the "my screens" template only when the screens are not one of the two cubes
function renderTplMenu() { const b = cfg.rig && cfg.rig.basic; $('gettpl').hidden = b === 'halfcube' || b === 'onewall'; }
$('addbtn').addEventListener('click', renderTplMenu, true);
$('cbadd').addEventListener('click', renderTplMenu, true);
// drag files from Explorer onto the control panel
let dragDepth = 0;
const hasFiles = (e) => e.dataTransfer && [...e.dataTransfer.types].includes('Files');
addEventListener('dragenter', (e) => { if (!hasFiles(e)) return; e.preventDefault(); dragDepth++; $('dropzone').hidden = false; });
addEventListener('dragover', (e) => { if (hasFiles(e)) e.preventDefault(); });
addEventListener('dragleave', (e) => { if (!hasFiles(e)) return; if (--dragDepth <= 0) { dragDepth = 0; $('dropzone').hidden = true; } });
addEventListener('drop', (e) => { if (!hasFiles(e)) return; e.preventDefault(); dragDepth = 0; $('dropzone').hidden = true; importFiles(e.dataTransfer.files); });
document.body.classList.add('shell');
// fold the library pane away for more room, and remember it
function setLibFold(shut) {
  $('app').classList.toggle('libshut', shut);
  $('libfold').textContent = shut ? '»' : '«';
  $('libfold').title = shut ? 'Show the library' : 'Fold the library away';
  try { localStorage.setItem('cubeLibFold', shut ? '1' : ''); } catch (e) { /* ignore */ }
  setTimeout(() => { sizePreview(); drawPreview(); }, 30);
}
$('libfold').addEventListener('click', () => setLibFold(!$('app').classList.contains('libshut')));
try { if (localStorage.getItem('cubeLibFold')) setLibFold(true); } catch (e) { /* ignore */ }
// the same for the right side: layers, cues and parameters
function setSideFold(shut) {
  $('app').classList.toggle('sideshut', shut);
  $('sidefold').textContent = shut ? '«' : '»';
  $('sidefold').title = shut ? 'Show layers, cues and parameters' : 'Fold this side away';
  try { localStorage.setItem('cubeSideFold', shut ? '1' : ''); } catch (e) { /* ignore */ }
  setTimeout(() => { sizePreview(); drawPreview(); }, 30);
}
$('sidefold').addEventListener('click', () => setSideFold(!$('app').classList.contains('sideshut')));
try { if (localStorage.getItem('cubeSideFold')) setSideFold(true); } catch (e) { /* ignore */ }
$('search').addEventListener('input', (e) => { filter = e.target.value; renderLibrary(); });
$('tab-canvas').addEventListener('click', () => showTab('canvas'));
$('tab-nodes').addEventListener('click', () => { const l = selLayer(); if (l && l.type === 'visual') editInNodes(l); });
$('tab-help').addEventListener('click', () => showTab('help'));
$('tab-setup').addEventListener('click', () => showTab('setup'));
$('tab-perf').addEventListener('click', () => showTab('perf'));
$('tab-content').addEventListener('click', () => showTab('content'));
$('clear').addEventListener('click', async () => { if (!layers.length || await ask('Remove every layer from the canvas?', { ok: 'Clear canvas' })) { layers = []; sel = null; sessionName = ''; pushLayers(); } });
$('sessions').addEventListener('change', (e) => openSession(e.target.value));
$('savesess').addEventListener('click', () => saveSession(false));
$('saveas').addEventListener('click', () => saveSession(true));
$('delsess').addEventListener('click', deleteSession);
$('sesshist').addEventListener('click', (e) => sessionHistory(e.currentTarget));
addEventListener('resize', drawPreview);

(async () => {
  try { const r = await fetch('/api/config', { cache: 'no-store' }); const raw = await r.json(); cfg = mergeConfig(raw); migrateHalfCube(); layers = (cfg.canvas && cfg.canvas.layers) || []; cues = (cfg.canvas && cfg.canvas.cues) || []; } catch (e) { /* defaults */ }
  undoBaseline();
  // the window's own minimise, maximise and close buttons, in the top bar's colours
  if (window.cubeShell.setTitleBar) window.cubeShell.setTitleBar({ color: '#0a0b0d', symbolColor: '#b8bbbf', height: 38 });
  applyCuesShown(); renderCueLoop();
  if (window.cubeShell.updateOk) { window.cubeShell.updateOk(); window.cubeShell.setUpdateAuto(cfg.updateAuto !== false); }
  sel = layers.length ? layers[layers.length - 1].id : null;
  shellInfo = await window.cubeShell.info();
  if (cfg.layout !== 'tiled') cfg.layout = 'span';
  window.cubeShell.onDisplaysChanged(async () => { await screenDetails(); if ($('page-setup').style.display !== 'none') renderSetup(); });
  screenDetails();
  await loadLibrary();
  loadSessions();
  seedExamples();
  renderLayers(); renderProps(); renderHeader(); renderCues();
  requestAnimationFrame(previewLoop);
  chan.postMessage({ t: 'hello', from: 'control' });
  chan.postMessage({ t: 'state', layers: shown() });
  if (cfg.autoOpen) setTimeout(() => { if (!outputOpen()) openOutput(); }, 600);
})();
window.__ctl = {
  get status() { return status; }, get cfg() { return cfg; }, get library() { return library; }, get layers() { return layers; },
  get sel() { return sel; },
  openOutput, closeOutputs, showItem, addItem, openSession, updateLayer, editInNodes, deleteItem, renameItem, resetLayer, saveSession, showTab, get cues() { return cues; },
};
