// Saving and opening sessions.
import { h } from '../dom.js';
import { $, settings, layers, sessionName, setLayers, setSelectedId, setSessionName } from './state.js';
import { pushLayers } from './pushing.js';
import { menuElement, openMenu } from './menus.js';
import { cues, renderCueLoop, renderCues, setCues } from './cues.js';
import { ask } from './dialog.js';

export async function loadSessions() {
  let list = [];
  try { const r = await fetch('/api/sessions', { cache: 'no-store' }); list = (await r.json()).sessions || []; } catch (e) { /* none */ }
  const sel2 = $('sessions');
  sel2.innerHTML = '';
  sel2.append(h('option', { value: '' }, list.length ? 'Choose a session…' : 'No saved sessions yet'));
  for (const s of list) sel2.append(h('option', { value: s.name, selected: s.name === sessionName }, s.name));
}
export async function saveSession(asNew) {
  let name = sessionName;
  if (asNew || !name) {
    name = ((await ask('Name for this session:', { input: sessionName || 'My session', ok: 'Save' })) || '').trim();
    if (!name) return;
  }
  if (!/^[\w\- .()']+$/.test(name)) { await ask('Use letters, numbers, spaces, dots, dashes or brackets in the name.', { ok: 'OK', noCancel: true }); return; }
  const r = await fetch('/api/sessions/' + encodeURIComponent(name), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name, layers, cues, steps: { count: settings.cueSteps, step: settings.cueStep, trans: settings.cueTrans, dur: settings.cueDur, auto: settings.cueAuto, loop: settings.cueLoop } }) });
  if (r.ok) { setSessionName(name); $('sessnote').textContent = `Saved "${name}"`; loadSessions(); }
}
export async function openSession(name) {
  if (!name) return;
  const r = await fetch('/api/sessions/' + encodeURIComponent(name), { cache: 'no-store' });
  if (!r.ok) return;
  const s = await r.json();
  setLayers(Array.isArray(s.layers) ? s.layers : []);
  setCues(Array.isArray(s.cues) ? s.cues : []);
  if (s.steps) { settings.cueSteps = s.steps.count || 1; settings.cueStep = 1; settings.cueTrans = s.steps.trans || 'fade'; settings.cueDur = s.steps.dur ?? 0.8; settings.cueAuto = s.steps.auto || 0; settings.cueLoop = !!s.steps.loop; renderCueLoop(); }
  renderCues();
  setSelectedId(layers.length ? layers[layers.length - 1].id : null);
  setSessionName(name); $('sessnote').textContent = `Loaded "${name}"`;
  pushLayers();
}
// earlier versions of a session (kept each time it is saved or deleted): open one on the canvas, then Save to keep it
export async function sessionHistory(btn) {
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
    setLayers(Array.isArray(st.layers) ? st.layers : []); setCues(Array.isArray(st.cues) ? st.cues : []);
    renderCues(); setSelectedId(layers.length ? layers[layers.length - 1].id : null); setSessionName(name);
    $('sessnote').textContent = `Opened "${name}" as it was before ${when(v)}. Press Save to keep this version.`;
    pushLayers();
  }]) : [['No earlier versions yet', () => {}]];
  openMenu(b.left, b.top - 8, { name: 'History of ' + name }, items);
  aboveBtn(b);
}
// a menu opened from a button sits just above it, so it never covers the button
function aboveBtn(b) { if (menuElement) menuElement.style.top = Math.max(4, b.top - menuElement.getBoundingClientRect().height - 4) + 'px'; }
export async function deleteSession() {
  const name = $('sessions').value;
  if (!name || !(await ask(`Delete the session "${name}"?`, { ok: 'Delete' }))) return;
  await fetch('/api/sessions/' + encodeURIComponent(name), { method: 'DELETE' });
  if (sessionName === name) setSessionName('');
  loadSessions();
}
