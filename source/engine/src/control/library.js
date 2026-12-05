// The library list on the left.
import { dom } from '../dom.js';
import { $, GROUPS, filter, library, setLibrary } from './state.js';
import { renderBrowser } from './browser.js';
import { addItem, showItem } from './additem.js';
import { openItemMenu } from './itemactions.js';

export async function loadLibrary() {
  try { const response = await fetch('/api/library', { cache: 'no-store' }); setLibrary((await response.json()).items || []); } catch (error) { setLibrary([]); }
  renderLibrary();
}
export function groupOf(it) { const folder = (it.folder || '').toLowerCase(); return GROUPS.some((group) => group[0] === folder) ? folder : ''; }
export const BADGE = { model: ['3D', 'b-model'], pano: ['360', 'b-pano'], flat: ['FLAT', 'b-flat'], slides: ['SLIDES', 'b-slides'], web: ['WEB', 'b-web'], web360: ['360 PAGE', 'b-pano'], youtube: ['YOUTUBE', 'b-pano'], volume: ['VOLUME', 'b-volume'], visual: ['VISUAL', 'b-visual'], auto: ['MEDIA', 'b-flat'] };
const TYPE_BADGE = { visual: ['VISUAL', 'b-visual'], web360: ['360 PAGE', 'b-pano'], text: ['TEXT', 'b-text'], colour: ['COLOUR', 'b-colour'], camera: ['CAMERA', 'b-live'], screen: ['SCREEN', 'b-live'], youtube: ['YOUTUBE', 'b-pano'] };
export const famOf = (k, media, type) => (TYPE_BADGE[type] || (k === 'flat' && media === 'slides' ? BADGE.slides : BADGE[k] || BADGE.auto));
// sections start closed: this remembers the ones opened
let libOpen = new Set();
try { libOpen = new Set(JSON.parse(localStorage.getItem('e3.libOpen') || '[]')); } catch (error) { /* ignore */ }
export function renderLibrary() {
  const box = $('library');
  box.innerHTML = '';
  const query = filter.trim().toLowerCase();
  let count = 0;
  for (const [key, title] of GROUPS) {
    const items = library.filter((it) => groupOf(it) === key && (!query || it.name.toLowerCase().includes(query)));
    if (!items.length) continue;
    const shut = !query && !libOpen.has(key);     // a search opens every section
    box.append(dom('button', { class: 'ghead' + (shut ? ' shut' : ''), title: shut ? 'Show this section' : 'Hide this section',
      onclick: () => { if (libOpen.has(key)) libOpen.delete(key); else libOpen.add(key); try { localStorage.setItem('e3.libOpen', JSON.stringify([...libOpen])); } catch (error) { /* ignore */ } renderLibrary(); } },
    dom('span', { class: 'tw' }, shut ? '▸' : '▾'), title, dom('span', { class: 'gn' }, String(items.length))));
    if (shut) { count += items.length; continue; }
    for (const it of items) {
      count++;
      const [bt, bc] = BADGE[it.kind] || [it.media === 'video' ? 'VIDEO' : 'IMAGE', 'b-flat'];
      box.append(dom('div', { class: 'item ' + bc, title: it.id, oncontextmenu: (event) => { event.preventDefault(); openItemMenu(event.clientX, event.clientY, it); } },
        dom('button', { class: 'iname', onclick: () => showItem(it), title: 'Show on its own' }, it.name),
        dom('span', { class: 'tag' }, bt),
        dom('button', { class: 'add', onclick: () => addItem(it), title: 'Add as a new layer on top' }, '+')));
    }
  }
  if (!count) box.append(dom('div', { class: 'empty' }, library.length ? 'Nothing matches that search.' : 'The content folder is empty. Add files, then press Refresh.'));
  if ($('page-content').style.display !== 'none') renderBrowser();
}
