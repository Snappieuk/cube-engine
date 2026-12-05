// Updates (desktop app).
import { dom } from '../dom.js';
import { $, settings, library } from './state.js';
import { pushSettings } from './pushing.js';
import { loadLibrary } from './library.js';
import { contentAction } from './browser.js';
import { check } from './props.js';
import { importStatus, pdfToSlides } from './importing.js';

export let upd = null;
function updAction() {
  if (!upd) return null;
  if (upd.shellReady) return { label: 'Restart to update', run: () => window.engineShell.applyShellUpdate() };
  if (upd.engineReady) return { label: 'Reload to update', run: () => window.engineShell.applyEngineUpdate() };
  return null;
}
if (window.engineShell.onUpdate) {
  window.engineShell.onUpdate((st) => { upd = st; renderUpdateBtn(); const box = $('updbox'); if (box) fillUpdates(box); });
  window.engineShell.updateState().then((st) => { upd = st; renderUpdateBtn(); });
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
export async function seedExamples() {
  const name = 'Slides example - wrap-around';
  try {
    if (localStorage.getItem('e3.seedWrap') || seeding) return;
    const had = library.find((it) => it.name === name);
    if (had && had.place) { localStorage.setItem('e3.seedWrap', '1'); return; }
    seeding = true;
    if (had) await contentAction('delete', { id: had.id });   // an earlier try was cut short
    const response = await fetch('/engine/samples/wrap-example.pdf'); if (!response.ok) return;
    await pdfToSlides(await response.arrayBuffer(), name, 'whole');
    localStorage.setItem('e3.seedWrap', '1');
    importStatus('');
    await loadLibrary();
  } catch (error) { /* the example is only a nicety */ }
}
export function applyCuesShown() { $('app').classList.toggle('nocues', !settings.showCues); }
export function fillUpdates(box) {
  box.innerHTML = '';
  const st = upd || {};
  const a = updAction();
  box.append(
    dom('div', { class: 'row' }, dom('label', {}, 'Version'), dom('span', {}, `App ${st.shell || '?'}, engine ${st.engine || '?'}`)),
    dom('div', { class: 'row' }, dom('label', {}, ''),
      dom('button', { disabled: st.status === 'checking' || st.status === 'downloading', onclick: () => window.engineShell.checkUpdate() }, 'Check for updates'),
      a ? dom('button', { class: 'primary', onclick: a.run }, a.label) : null),
    st.message ? dom('p', { class: 'hint' }, st.message + (st.checkedAt ? ` (checked ${new Date(st.checkedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })})` : '')) : null,
    check('Check by itself', settings.updateAuto !== false, (v) => { settings.updateAuto = v; window.engineShell.setUpdateAuto(v); pushSettings(); }),
    dom('p', { class: 'hint' }, 'Updates download in the background and wait for you to press Reload or Restart, so nothing changes in the middle of a show.'));
}
