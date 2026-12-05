// The Content tab: browsing, thumbnails, the bin and the examples.
import { h } from '../dom.js';
import { contentUrl, presets } from '../shared.js';
import { $, GROUPS, settings, layers, library } from './state.js';
import { pushLayers } from './pushing.js';
import { BADGE, groupOf, loadLibrary } from './library.js';
import { addItem, showItem } from './additem.js';
import { binRestore, deleteItem, moveItem, openItemMenu, renameItem } from './itemactions.js';
import { ask } from './dialog.js';
import { importStatus } from './importing.js';

export let browserFolder = 'all', browserSelection = null, cbQuery = '';
export const MOVE_TO = [['360', '360°'], ['flat', 'Flat'], ['slides', 'Slides'], ['3d', '3D models'], ['web', 'Web pages'], ['volume', 'Volume pages'], ['visuals', 'Visuals']];
const fmtSize = (b) => (!b ? '' : b < 1024 * 1024 ? Math.max(1, Math.round(b / 1024)) + ' KB' : b < 1024 ** 3 ? (b / 1024 / 1024).toFixed(b < 10 * 1024 * 1024 ? 1 : 0) + ' MB' : (b / 1024 ** 3).toFixed(1) + ' GB');
const fmtDate = (t) => (t ? new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '');
function typeName(it) {
  return { model: '3D model', pano: '360°', web360: '360 web page', youtube: 'YouTube', flat: 'Flat', slides: 'Slides', web: 'Web page', volume: 'Volume page', visual: 'Visual' }[it.kind]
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
  let list = library.filter((it) => (browserFolder === 'all' || groupOf(it) === browserFolder) && (!q || it.name.toLowerCase().includes(q) || it.id.toLowerCase().includes(q)));
  const sort = $('cbsort').value;
  if (sort === 'new') list = list.sort((a, b) => (b.mtime || 0) - (a.mtime || 0));
  else if (sort === 'size') list = list.sort((a, b) => (b.size || 0) - (a.size || 0));
  else list = list.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }));
  return list;
}
export function renderBrowser() {
  const nav = $('cbfolders');
  nav.innerHTML = '';
  nav.append(h('div', { class: 'fh' }, 'Folders'));
  const count = (k) => (k === 'all' ? library.length : library.filter((it) => groupOf(it) === k).length);
  for (const [k, title] of [['all', 'All content'], ...GROUPS]) {
    if (k === '' && !count('')) continue;
    nav.append(h('button', { class: browserFolder === k ? 'on' : '', onclick: () => { browserFolder = k; renderBrowser(); } }, title, h('span', { class: 'n' }, String(count(k)))));
  }
  nav.append(h('div', { class: 'fh' }, 'Get more'),
    h('button', { class: browserFolder === '@samples' ? 'on' : '', onclick: () => { browserFolder = '@samples'; renderBrowser(); } }, 'Sample content'),
    h('button', { class: browserFolder === '@bin' ? 'on' : '', onclick: () => { browserFolder = '@bin'; renderBrowser(); } }, 'Recently deleted'));
  const grid = $('cbgrid');
  grid.innerHTML = '';
  if (browserFolder === '@samples') { renderSamples(grid); return; }
  if (browserFolder === '@bin') { renderBin(grid); return; }
  const list = cbItems();
  if (!list.length) grid.append(h('div', { class: 'cbempty' }, library.length ? 'Nothing here. Try another folder or search.' : 'No content yet. Press "+ Add" or drag files onto this window.'));
  for (const it of list) {
    const [bt, bc] = BADGE[it.kind] || [it.media === 'video' ? 'VIDEO' : 'IMAGE', 'b-flat'];
    const img = h('img', { alt: '', draggable: 'false' });
    const ph = h('span', { class: 'ph' }, it.kind === 'model' ? (it.fmt || '3D').toUpperCase() : it.kind === 'web' ? (it.url ? 'LINK' : 'HTML') : it.kind === 'volume' ? 'PAGE' : '');
    img.addEventListener('load', () => { img.classList.add('ok'); ph.remove(); });
    const card = h('div', { class: 'card' + (browserSelection === it.id ? ' on' : ''), title: it.id,
      onclick: () => { browserSelection = it.id; grid.querySelectorAll('.card.on').forEach((x) => x.classList.remove('on')); card.classList.add('on'); renderCbInfo(); },
      ondblclick: () => showItem(it),
      oncontextmenu: (e) => { e.preventDefault(); browserSelection = it.id; renderBrowser(); renderCbInfo(); openItemMenu(e.clientX, e.clientY, it); } },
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
  if (browserFolder !== '@bin') return;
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
        try { await binRestore(it.id); await loadLibrary(); importStatus(`"${it.name}" is back in the library.`); renderBrowser(); } catch (e) { importStatus(e.message, true); }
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
    if (browserFolder !== '@samples') return;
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
          try { const pr = await (await fetch('/api/samples/progress?id=' + encodeURIComponent(it.id), { cache: 'no-store' })).json(); if (pr.got) btn.textContent = pr.total ? `Downloading ${Math.floor(pr.got / pr.total * 100)}%` : `Downloading ${fmtSize(pr.got)}`; } catch (missed) { /* next time */ }
        }, 400);
        try {
          const r = await fetch('/api/samples/add', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: it.id }) });
          clearInterval(poll);
          const j = await r.json(); if (!j.ok) throw new Error(j.error || 'The download failed.');
          it.have = true; await loadLibrary();
          importStatus(`${it.name} is in the library now.`);
          btn.disabled = false; btn.className = ''; btn.textContent = 'Show on canvas';
        } catch (err) { clearInterval(poll); btn.disabled = false; btn.textContent = 'Add to library'; importStatus(`${it.name}: ${err.message || err}`, true); }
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
export function relinkLayers(oldId, newId) {
  let changed = false;
  for (const l of layers) {
    if (l.src === oldId) { l.src = newId; changed = true; }
    if (l.files && l.files.some((f) => f === oldId || f.startsWith(oldId + '/'))) { l.files = l.files.map((f) => (f === oldId ? newId : f.startsWith(oldId + '/') ? newId + f.slice(oldId.length) : f)); changed = true; }
  }
  if (changed) pushLayers();
}
export async function contentAction(kind, body) {
  const r = await fetch('/api/content/' + kind, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const j = await r.json();
  if (!j.ok) throw new Error(j.error || 'That did not work.');
  return j;
}
function renderCbInfo() {
  const box = $('cbinfo');
  box.innerHTML = '';
  const it = library.find((x) => x.id === browserSelection);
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
    h('div', { class: 'k' }, [typeName(it), it.kind === 'slides' && it.files ? it.files.length + ' slides' + (it.place && it.place !== 'wall' && it.place !== 'main' ? ', ' + (presets(settings)[it.place] || {}).label : '') : '', fmtSize(it.size), fmtDate(it.mtime)].filter(Boolean).join(', ')),
    h('div', { class: 'k', title: where }, where),
    h('div', { class: 'acts' },
      h('button', { class: 'primary', onclick: () => showItem(it) }, 'Show on canvas'),
      h('button', { onclick: () => addItem(it) }, 'Add as layer'),
      h('button', { onclick: () => renameItem(it) }, 'Rename'),
      moveSel,
      h('button', { onclick: () => window.engineShell.showItem(it.id) }, 'Show in folder'),
      h('button', { onclick: () => deleteItem(it) }, 'Delete'))));
}
$('cbsearch').addEventListener('input', (e) => { cbQuery = e.target.value; renderBrowser(); });
$('cbsort').addEventListener('change', renderBrowser);
$('cbadd').addEventListener('click', (e) => { e.stopPropagation(); $('addmenu').hidden = !$('addmenu').hidden; });
$('cbopen').addEventListener('click', () => window.engineShell.openContentFolder());

// other parts change these through here
export function setBrowserFolder(value) { browserFolder = value; return value; }
export function setBrowserSelection(value) { browserSelection = value; return value; }
