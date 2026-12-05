// The Content tab: browsing, thumbnails, the bin and the examples.
import { dom } from '../dom.js';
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
const fmtSize = (b) => {
  if (!b) return '';
  if (b < 1024 * 1024) return Math.max(1, Math.round(b / 1024)) + ' KB';
  if (b < 1024 ** 3) return (b / 1024 / 1024).toFixed(b < 10 * 1024 * 1024 ? 1 : 0) + ' MB';
  return (b / 1024 ** 3).toFixed(1) + ' GB';
};
const fmtDate = (time) => (time ? new Date(time).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '');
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
  const canvas = document.createElement('canvas'); canvas.width = 480; canvas.height = 270;
  const context = canvas.getContext('2d');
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
    const [el, width, hh] = drawn;
    const sc = Math.max(canvas.width / width, canvas.height / hh);           // cover the card
    context.fillStyle = '#000'; context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(el, (canvas.width - width * sc) / 2, (canvas.height - hh * sc) / 2, width * sc, hh * sc);
    if (el.close) el.close();
    const blob = await new Promise((res) => canvas.toBlob(res, 'image/jpeg', 0.82));
    const local = URL.createObjectURL(blob);
    thumbMem.set(key, local);
    if (img.isConnected) img.src = local;
    fetch(`/api/thumb?id=${encodeURIComponent(it.id)}`, { method: 'POST', body: blob }).catch(() => {});
  } catch (error) { /* leave the placeholder */ }
}
function cbItems() {
  const query = cbQuery.trim().toLowerCase();
  let list = library.filter((it) => (browserFolder === 'all' || groupOf(it) === browserFolder) && (!query || it.name.toLowerCase().includes(query) || it.id.toLowerCase().includes(query)));
  const sort = $('cbsort').value;
  if (sort === 'new') list = list.sort((a, b) => (b.mtime || 0) - (a.mtime || 0));
  else if (sort === 'size') list = list.sort((a, b) => (b.size || 0) - (a.size || 0));
  else list = list.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }));
  return list;
}
export function renderBrowser() {
  const nav = $('cbfolders');
  nav.innerHTML = '';
  nav.append(dom('div', { class: 'fh' }, 'Folders'));
  const count = (k) => (k === 'all' ? library.length : library.filter((it) => groupOf(it) === k).length);
  for (const [k, title] of [['all', 'All content'], ...GROUPS]) {
    if (k === '' && !count('')) continue;
    nav.append(dom('button', { class: browserFolder === k ? 'on' : '', onclick: () => { browserFolder = k; renderBrowser(); } }, title, dom('span', { class: 'n' }, String(count(k)))));
  }
  nav.append(dom('div', { class: 'fh' }, 'Get more'),
    dom('button', { class: browserFolder === '@samples' ? 'on' : '', onclick: () => { browserFolder = '@samples'; renderBrowser(); } }, 'Sample content'),
    dom('button', { class: browserFolder === '@bin' ? 'on' : '', onclick: () => { browserFolder = '@bin'; renderBrowser(); } }, 'Recently deleted'));
  const grid = $('cbgrid');
  grid.innerHTML = '';
  if (browserFolder === '@samples') { renderSamples(grid); return; }
  if (browserFolder === '@bin') { renderBin(grid); return; }
  const list = cbItems();
  if (!list.length) grid.append(dom('div', { class: 'cbempty' }, library.length ? 'Nothing here. Try another folder or search.' : 'No content yet. Press "+ Add" or drag files onto this window.'));
  for (const it of list) {
    const [bt, bc] = BADGE[it.kind] || [it.media === 'video' ? 'VIDEO' : 'IMAGE', 'b-flat'];
    const img = dom('img', { alt: '', draggable: 'false' });
    const ph = dom('span', { class: 'ph' }, kindBadge(it));
    img.addEventListener('load', () => { img.classList.add('ok'); ph.remove(); });
    const card = dom('div', { class: 'card' + (browserSelection === it.id ? ' on' : ''), title: it.id,
      onclick: () => { browserSelection = it.id; grid.querySelectorAll('.card.on').forEach((x) => x.classList.remove('on')); card.classList.add('on'); renderCbInfo(); },
      ondblclick: () => showItem(it),
      oncontextmenu: (event) => { event.preventDefault(); browserSelection = it.id; renderBrowser(); renderCbInfo(); openItemMenu(event.clientX, event.clientY, it); } },
    dom('div', { class: 'thumb ' + bc }, ph, img, dom('span', { class: 'bd' }, bt)),
    dom('div', { class: 'cn' }, it.name),
    dom('div', { class: 'cm' }, [typeName(it), it.kind === 'slides' && it.files ? it.files.length + ' slides' : '', fmtSize(it.size), fmtDate(it.mtime)].filter(Boolean).join(', ')));
    grid.append(card);
    thumbFor(it, img);
  }
  renderCbInfo();
}
// Recently deleted: Engine³'s bin, kept for 30 days
async function renderBin(grid) {
  $('cbinfo').innerHTML = '';
  $('cbinfo').append(dom('div', { class: 'empty' }, 'Deleted content stays here for 30 days. Put it back to return it to its folder in the library.'));
  let items = [];
  try { items = (await (await fetch('/api/bin', { cache: 'no-store' })).json()).items || []; } catch (error) { /* none */ }
  if (browserFolder !== '@bin') return;
  grid.innerHTML = '';
  if (!items.length) { grid.append(dom('div', { class: 'cbempty' }, 'Nothing has been deleted.')); return; }
  grid.append(dom('div', { class: 'cbgroup' }, dom('b', {}, `${items.length} deleted`),
    dom('button', { onclick: async () => {
      if (!await ask('Empty the bin? Everything in it is deleted for good and cannot be put back.', { ok: 'Empty bin' })) return;
      await fetch('/api/bin/empty', { method: 'POST', body: '{}' }); renderBrowser();
    } }, 'Empty bin')));
  for (const it of items) {
    const when = new Date(it.at), days = Math.floor((Date.now() - it.at) / 864e5);
    grid.append(dom('div', { class: 'card sample' },
      dom('div', { class: 'cn' }, it.name),
      dom('div', { class: 'sd' }, `From ${it.from.includes('/') ? it.from.split('/')[0] : 'the library'}, deleted ${days ? days + (days === 1 ? ' day' : ' days') + ' ago' : 'today at ' + when.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}.`),
      dom('div', { class: 'sa' }, dom('button', { class: 'primary', onclick: async () => {
        try { await binRestore(it.id); await loadLibrary(); importStatus(`"${it.name}" is back in the library.`); renderBrowser(); } catch (error) { importStatus(error.message, true); }
      } }, 'Put back'))));
  }
}
// Sample content: ready-made items listed in the Engine³ repo, downloaded into the library when added
let sampleCache = null;
async function renderSamples(grid) {
  $('cbinfo').innerHTML = '';
  $('cbinfo').append(dom('div', { class: 'empty' }, 'Ready-made content to try on the screens. Adding one downloads it into your library, where it stays and works without the internet.'));
  if (!sampleCache) {
    grid.append(dom('div', { class: 'cbempty' }, 'Loading the sample list…'));
    try { const response = await fetch('/api/samples'); sampleCache = await response.json(); } catch (error) { sampleCache = { ok: false, error: String(error) }; }
    if (browserFolder !== '@samples') return;
    grid.innerHTML = '';
  }
  if (!sampleCache.ok) {
    grid.append(dom('div', { class: 'cbempty' }, (sampleCache.error || 'The sample list could not be loaded.') + ' ', dom('button', { onclick: () => { sampleCache = null; renderBrowser(); } }, 'Try again')));
    sampleCache = null;
    return;
  }
  const query = cbQuery.trim().toLowerCase();
  for (const group of sampleCache.groups) {
    const items = sampleCache.items.filter((it) => it.group === group.id && (!query || (it.name + ' ' + it.desc).toLowerCase().includes(query)));
    if (!items.length) continue;
    grid.append(dom('div', { class: 'cbgroup' }, dom('b', {}, group.title), group.desc ? dom('span', {}, group.desc) : null));
    for (const it of items) {
      const [bt, bc] = BADGE[it.kind] || BADGE.auto;
      const img = dom('img', { alt: '', draggable: 'false' });
      img.addEventListener('load', () => img.classList.add('ok'));
      if (it.thumbUrl) img.src = it.thumbUrl;
      const btn = dom('button', { class: it.have ? '' : 'primary' }, it.have ? 'Show on canvas' : 'Add to library');
      btn.addEventListener('click', async (event) => {
        event.stopPropagation();
        if (it.have) { const x = library.find((y) => y.id === it.folder + '/' + it.save); if (x) showItem(x); return; }
        btn.disabled = true; btn.textContent = 'Downloading…';
        const poll = setInterval(async () => {
          try { const pr = await (await fetch('/api/samples/progress?id=' + encodeURIComponent(it.id), { cache: 'no-store' })).json(); if (pr.got) btn.textContent = pr.total ? `Downloading ${Math.floor(pr.got / pr.total * 100)}%` : `Downloading ${fmtSize(pr.got)}`; } catch (missed) { /* next time */ }
        }, 400);
        try {
          const response = await fetch('/api/samples/add', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: it.id }) });
          clearInterval(poll);
          const reply = await response.json(); if (!reply.ok) throw new Error(reply.error || 'The download failed.');
          it.have = true; await loadLibrary();
          importStatus(`${it.name} is in the library now.`);
          btn.disabled = false; btn.className = ''; btn.textContent = 'Show on canvas';
        } catch (err) { clearInterval(poll); btn.disabled = false; btn.textContent = 'Add to library'; importStatus(`${it.name}: ${err.message || err}`, true); }
      });
      grid.append(dom('div', { class: 'card sample', title: it.desc },
        dom('div', { class: 'thumb ' + bc }, dom('span', { class: 'ph' }, it.thumbUrl ? '' : bt), img, dom('span', { class: 'bd' }, bt)),
        dom('div', { class: 'cn' }, it.name),
        dom('div', { class: 'sd' }, it.desc),
        dom('div', { class: 'sa' }, btn, it.size ? dom('span', {}, fmtSize(it.size)) : null)));
    }
  }
}
// keep layers on the canvas pointing at an item after it is renamed or moved
export function relinkLayers(oldId, newId) {
  let changed = false;
  for (const layer of layers) {
    if (layer.src === oldId) { layer.src = newId; changed = true; }
    if (layer.files && layer.files.some((file) => file === oldId || file.startsWith(oldId + '/'))) { layer.files = layer.files.map((file) => {
      if (file === oldId) return newId;
      if (file.startsWith(oldId + '/')) return newId + file.slice(oldId.length);
      return file;
    }); changed = true; }
  }
  if (changed) pushLayers();
}
export async function contentAction(kind, body) {
  const response = await fetch('/api/content/' + kind, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const reply = await response.json();
  if (!reply.ok) throw new Error(reply.error || 'That did not work.');
  return reply;
}
function renderCbInfo() {
  const box = $('cbinfo');
  box.innerHTML = '';
  const it = library.find((x) => x.id === browserSelection);
  if (!it) { box.append(dom('div', { class: 'empty' }, 'Select something to see it here. Double-click to show it on the canvas.')); return; }
  const img = dom('img', { alt: '' });
  img.addEventListener('load', () => img.classList.add('ok'));
  const [bt, bc] = BADGE[it.kind] || [it.media === 'video' ? 'VIDEO' : 'IMAGE', 'b-flat'];
  box.append(dom('div', { class: 'big thumb ' + bc }, dom('span', { class: 'ph' }, it.kind === 'model' ? (it.fmt || '3D').toUpperCase() : ''), img, dom('span', { class: 'bd' }, bt)));
  thumbFor(it, img);
  const moveSel = dom('select', { title: 'Move to another folder' }, dom('option', { value: '' }, 'Move to…'),
    MOVE_TO.filter(([k]) => k !== (it.folder || '').toLowerCase()).map(([k, label]) => dom('option', { value: k }, label)));
  moveSel.addEventListener('change', async () => {
    const folder = moveSel.value; if (!folder) return;
    moveItem(it, folder);
  });
  const where = it.url ? it.url : 'content/' + it.id;
  box.append(dom('div', { class: 'det' },
    dom('div', { class: 't' }, it.name),
    dom('div', { class: 'k' }, [typeName(it), it.kind === 'slides' && it.files ? it.files.length + ' slides' + (it.place && it.place !== 'wall' && it.place !== 'main' ? ', ' + (presets(settings)[it.place] || {}).label : '') : '', fmtSize(it.size), fmtDate(it.mtime)].filter(Boolean).join(', ')),
    dom('div', { class: 'k', title: where }, where),
    dom('div', { class: 'acts' },
      dom('button', { class: 'primary', onclick: () => showItem(it) }, 'Show on canvas'),
      dom('button', { onclick: () => addItem(it) }, 'Add as layer'),
      dom('button', { onclick: () => renameItem(it) }, 'Rename'),
      moveSel,
      dom('button', { onclick: () => window.engineShell.showItem(it.id) }, 'Show in folder'),
      dom('button', { onclick: () => deleteItem(it) }, 'Delete'))));
}
$('cbsearch').addEventListener('input', (event) => { cbQuery = event.target.value; renderBrowser(); });
$('cbsort').addEventListener('change', renderBrowser);
$('cbadd').addEventListener('click', (event) => { event.stopPropagation(); $('addmenu').hidden = !$('addmenu').hidden; });
$('cbopen').addEventListener('click', () => window.engineShell.openContentFolder());

// other parts change these through here
export function setBrowserFolder(value) { browserFolder = value; return value; }
export function setBrowserSelection(value) { browserSelection = value; return value; }

function kindBadge(it) {
  if (it.kind === 'model') return (it.fmt || '3D').toUpperCase();
  if (it.kind === 'web') return it.url ? 'LINK' : 'HTML';
  return it.kind === 'volume' ? 'PAGE' : '';
}
