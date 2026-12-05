// Opening and closing the canvas window.
import { autoAssign, matchScreen, rigNames } from '../shared.js';
import { $, settings, channel, layers, setLastSeen } from './state.js';
import { saveNow } from './saving.js';
import { renderSetup } from './setuptab.js';
import { live } from './live.js';
import { perfLog, perfView, renderHeader } from './header.js';

export let detected = null;
export async function screenDetails() { const list = await window.engineShell.displays(); detected = list; return { screens: list }; }
export async function openOutput() {
  const sd = await screenDetails();
  let note = '';
  if (settings.layout === 'span' && !rigNames(settings).every((screenName) => matchScreen(sd.screens, settings.screens[screenName]))) {
    const a = autoAssign(sd.screens, settings);
    if (a) { settings.screens = a; channel.postMessage({ t: 'cfg', cfg: { ...settings, canvas: { layers } } }); note = 'Displays were assigned automatically. Check them in Settings. '; }
    else note = `Fewer than ${rigNames(settings).length} displays were found, so the canvas opened as a normal window. Assign the displays in Settings. `;
  }
  await saveNow();
  await window.engineShell.openCanvas();
  $('outnote').textContent = note;
  if ($('page-setup').style.display !== 'none') renderSetup();
}
// the canvas is gone: say so straight away, so the status and the preview do not wait to notice
export function canvasGone() { setLastSeen(0); live.copies.clear(); perfLog.closed(); perfView.refresh(); channel.postMessage({ t: 'canvasBye' }); renderHeader(); }
export function closeOutputs() { window.engineShell.closeCanvas(); canvasGone(); }
