// Adding content: uploads, slide decks and links.
import { surfacePx, canvasDims, presets, youtubeId, rigOf, MODEL_EXT } from '../shared.js';
import { $, settings, library } from './state.js';
import { loadLibrary } from './library.js';
import { renderBrowser, setBrowserFolder } from './browser.js';
import { addItem } from './additem.js';
import { pickCamera, pickScreen } from './pickers.js';
import { ask } from './dialog.js';
import { showTab } from './header.js';

export const loadMod = (u) => import(u);   // pdf and template code loads only when needed
const IMG_EXT = ['.jpg', '.jpeg', '.png', '.webp', '.gif', '.bmp', '.avif'];
const VID_EXT = ['.mp4', '.m4v', '.webm', '.mov', '.ogv'];
const PPT_EXT = ['.pptx', '.ppt', '.pptm', '.ppsx', '.pps', '.potx', '.odp', '.key'];
const extOf = (fileName) => { const i = fileName.lastIndexOf('.'); return i < 0 ? '' : fileName.slice(i).toLowerCase(); };
const baseOf = (fileName) => { const i = fileName.lastIndexOf('.'); return i < 0 ? fileName : fileName.slice(0, i); };
export function importStatus(text, err = false) {
  const el = $('impstat');
  el.hidden = !text; el.textContent = text || ''; el.classList.toggle('err', !!err);
  clearTimeout(importStatus._t);
  if (text && !text.endsWith('…')) importStatus._t = setTimeout(() => { el.hidden = true; }, err ? 15000 : 6000);
}
export async function upload(folder, name, body, extra = '') {
  const response = await fetch(`/api/upload?folder=${encodeURIComponent(folder)}&name=${encodeURIComponent(name)}${extra}`, { method: 'POST', body });
  const reply = await response.json();
  if (!reply.ok) throw new Error(reply.error || 'Upload failed');
  return reply;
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
// which part of the room a slide deck fits, from its page shape
function deckPlace(aspect) {
  // a deck made from the template fills the whole setup. Anything else goes on the main screen (the wall, or the
  // middle screen), stretched to fit only if it was made for exactly that screen's shape.
  const { W: canvasWidth, T: canvasHeight } = canvasDims(settings);
  const presetList = presets(settings);
  const fits = (k) => { if (!presetList[k]) return false; const a = (presetList[k].rect[2] * canvasWidth) / (presetList[k].rect[3] * canvasHeight); return Math.abs(aspect - a) / a < 0.04; };
  for (const k of ['whole', 'wallfloor', 'main']) if (fits(k)) return k;
  return 'main';
}
// how many pixels across to render slides at: the whole setup's width in real display pixels, so a slide that
// covers every screen is still sharp on each of them
function slideRenderWidth() {
  const rg = rigOf(settings);
  let width = 0;
  for (const screenName of rg.names) { const px = surfacePx(settings, screenName), geometry = rg.geo[screenName].canvas; width = Math.max(width, px[0] / Math.max(0.01, geometry[2])); }
  return Math.round(Math.min(12000, Math.max(1920, width)));
}
// a PDF, or a presentation drawn here, becomes a folder of slide pictures
export async function pdfToSlides(pdfData, name, placeAs) {
  const { renderPdf } = await loadMod('/engine/pdfrender.js');
  return deckToSlides(renderPdf, pdfData, name, placeAs);
}
async function deckToSlides(render, data, name, placeAs) {
  const { folder } = await upload('slides', name, '', '&dir=1');
  const res = await render(data, slideRenderWidth(), async (blob, i, total) => {
    importStatus(`${name}: slide ${i + 1} of ${total}…`);
    await upload(folder, String(i + 1).padStart(3, '0') + '.jpg', blob);
  });
  const place = placeAs || deckPlace(res.aspect);
  await upload(folder, 'place.json', JSON.stringify({ place }), '&replace=1');
  return { id: folder, pages: res.pages, place };
}
export async function importFiles(list) {
  const files = [...list];
  if (!files.length) return;
  $('addmenu').hidden = true;
  const added = [], problems = [], drawnHere = [];
  // a glTF or OBJ arrives with its textures and .bin/.mtl files: keep them together in one folder
  const modelMain = files.find((file) => ['.gltf', '.obj'].includes(extOf(file.name)));
  let modelDir = null;
  const isModelPart = (file) => modelMain && file !== modelMain && (['.bin', '.mtl'].includes(extOf(file.name)) || IMG_EXT.includes(extOf(file.name)));
  for (const file of files) {
    const ext = extOf(file.name), name = file.name;
    try {
      importStatus(`Adding ${name}…`);
      if (modelMain && (file === modelMain || isModelPart(file))) {
        if (!modelDir) modelDir = (await upload('3d', baseOf(modelMain.name), '', '&dir=1')).folder;
        const j = await upload(modelDir, name, file, '&replace=1');
        if (file === modelMain) added.push(j.path);
      } else if (MODEL_EXT.includes(ext)) added.push((await upload('3d', name, file)).path);
      else if (IMG_EXT.includes(ext) || VID_EXT.includes(ext)) {
        const a = await mediaAspect(file);
        if (!a && VID_EXT.includes(ext) && ext !== '.mp4') problems.push(`${name}: this video format may not play. H.264 MP4 is safest.`);
        added.push((await upload(Math.abs(a - 2) < 0.05 ? '360' : 'flat', name, file)).path);
      } else if (ext === '.pdf') {
        added.push((await pdfToSlides(await file.arrayBuffer(), baseOf(name))).id);
      } else if (PPT_EXT.includes(ext)) {
        // PowerPoint (or LibreOffice) when this PC has it, as that matches the original exactly.
        // Without either, a .pptx is drawn here instead.
        importStatus(`${name}: opening the presentation…`);
        const response = await fetch('/api/convert?name=' + encodeURIComponent(name), { method: 'POST', body: file });
        if (response.ok) added.push((await pdfToSlides(await response.arrayBuffer(), baseOf(name))).id);
        else {
          let problem = 'Could not convert this presentation.'; try { problem = (await response.json()).error || problem; } catch (error) { /* ignore */ }
          if (!/PowerPoint or LibreOffice/.test(problem)) throw new Error(problem);
          if (!['.pptx', '.pptm', '.ppsx', '.potx'].includes(ext)) throw new Error('Older PowerPoint files (.ppt) need PowerPoint on this PC. Save it as .pptx or as a PDF and add that instead.');
          importStatus(`${name}: PowerPoint isn't on this PC, so the slides are being drawn here…`);
          const { renderPptx } = await loadMod('/engine/pptxrender.js');
          const layer = await deckToSlides(renderPptx, await file.arrayBuffer(), baseOf(name));
          added.push(layer.id); drawnHere.push(name);
        }
      } else if (ext === '.html' || ext === '.htm') {
        const text = await file.text();
        // pages that draw a 360 picture (the Igloo games) go in the 360 folder, volume pages in theirs
        let folder;
        if (/data-(volume|cube)-output|mode=cube/.test(text)) folder = 'volume';
        else if (/mode=igloo|igloo/i.test(text)) folder = '360';
        else folder = 'web';
        added.push((await upload(folder, name, file)).path);
      } else if (ext === '.url') {
        added.push((await upload(/youtu\.?be/i.test(await file.text()) ? 'youtube' : 'web', name, file)).path);
      } else if (!isModelPart(file)) problems.push(`${name}: this kind of file can't be shown.`);
    } catch (error) { problems.push(`${name}: ${error.message || error}`); }
  }
  await loadLibrary();
  if (problems.length) importStatus(problems.join('  '), true);
  else importStatus((added.length === 1 ? 'Added to the library and shown on the canvas.' : `Added ${added.length} items to the library.`)
    + (drawnHere.length ? ' PowerPoint isn\'t on this PC, so the slides were drawn by Engine³. Fonts and effects may look slightly different from PowerPoint.' : ''));
  if (added.length === 1) { const it = library.find((x) => x.id === added[0]); if (it) addItem(it); }
}
export async function saveLink(url, name, rename = false) {
  try { await fetch('/api/link', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ url, name, rename }) }); await loadLibrary(); } catch (error) { /* not saved, still shown */ }
}
$('addbtn').addEventListener('click', (event) => { event.stopPropagation(); $('addmenu').hidden = !$('addmenu').hidden; });
addEventListener('click', (event) => { if (!event.target.closest('#addmenu')) $('addmenu').hidden = true; });
$('addfiles').addEventListener('click', () => { const fp = $('filepick'); fp.accept = ''; fp.value = ''; fp.click(); });
$('addsamples').addEventListener('click', () => { $('addmenu').hidden = true; setBrowserFolder('@samples'); showTab('content'); renderBrowser(); });
$('addppt').addEventListener('click', () => { const fp = $('filepick'); fp.accept = [...PPT_EXT, '.pdf'].join(','); fp.value = ''; fp.click(); });
$('filepick').addEventListener('change', (event) => importFiles(event.target.files));
$('addweb').addEventListener('click', async () => {
  $('addmenu').hidden = true;
  let url = ((await ask('Web page address:', { input: 'https://', ok: 'Add' })) || '').trim();
  if (!url || url === 'https://') return;
  if (!/^[a-z]+:\/\//i.test(url)) url = 'https://' + url;
  let name = url; try { const u = new URL(url); name = u.hostname.replace(/^www\./, '') + (u.pathname.length > 1 ? u.pathname.replace(/\/$/, '') : ''); } catch (error) { /* keep url */ }
  // the Igloo games (their launcher or GitHub Pages site) draw a 360 picture: add them as a 360 page
  const igloo = /igloo/i.test(url);
  addItem({ id: url, name: igloo ? '360 games' : name, kind: igloo ? 'web360' : 'web', media: 'page', url });
  saveLink(url, igloo ? '360 games' : name);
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
