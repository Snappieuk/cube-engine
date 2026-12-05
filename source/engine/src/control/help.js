// The Help tab.
import { h } from '../dom.js';
import { rigNames, screenLabel } from '../shared.js';
import { GETTING_STARTED, LAYER_HELP, SHORTCUTS } from '../help.js';
import { $, settings, channel, outputOpen } from './state.js';
import { pushSettings } from './pushing.js';
import { openOutput } from './canvaswindow.js';
import { showTab } from './header.js';
import { importStatus } from './importing.js';

export const helpIdOf = (layer, kind) => (layer.media === 'slides' ? 'slides' : ['web', 'volume', 'visual', 'text', 'colour', 'camera', 'screen'].includes(layer.type) ? layer.type : kind === 'model' ? 'model' : kind === 'pano' ? 'pano' : 'flat');
export function openHelp(id) {
  showTab('help');
  const el = id && document.getElementById('help-' + id);
  if (el) { el.scrollIntoView({ block: 'start' }); el.classList.add('hl'); setTimeout(() => el.classList.remove('hl'), 1500); }
}
export let roomCheck = null;   // the room check: { i: surface index }
export function renderHelp() {
  const box = $('help');
  box.innerHTML = '';
  box.append(h('h2', {}, 'Getting started'),
    h('ol', { class: 'steps' }, GETTING_STARTED.map(([title, description]) => h('li', {}, h('b', {}, title + '. '), description))));
  box.append(h('h2', { id: 'help-check' }, 'Check the room'), renderCheck());
  box.append(h('h2', {}, 'Kinds of layer'),
    h('p', {}, 'The ? beside a layer\'s name in its settings opens its part of this list.'),
    ...LAYER_HELP.map(([id, title, description, tips]) => h('div', { class: 'lh', id: 'help-' + id }, h('h3', {}, title), h('p', {}, description), tips.length ? h('ul', {}, tips.map((x) => h('li', {}, x))) : null)));
  box.append(h('h2', { id: 'help-keys' }, 'Keyboard shortcuts'),
    h('table', {}, h('tr', {}, h('th', {}, 'Keys'), h('th', {}, 'What it does'), h('th', {}, 'Where')),
      SHORTCUTS.map(([k, description, width]) => h('tr', {}, h('td', {}, h('kbd', {}, k)), h('td', {}, description), h('td', {}, width)))));
}
// The room check shows the test pattern and goes through the surfaces one at a time, fixing what can be fixed here.
function renderCheck() {
  const wrap = h('div', { class: 'check' });
  const names = rigNames(settings);
  if (!roomCheck) {
    wrap.append(h('p', {}, 'Shows a labelled test pattern on every screen, then asks about each surface in turn. Wrong turns and mirroring are fixed as you answer.'),
      h('div', { class: 'btns' }, h('button', { class: 'primary', onclick: async () => {
        if (!outputOpen()) { await openOutput(); await new Promise((resolve) => setTimeout(resolve, 1500)); }
        roomCheck = { i: 0 }; channel.postMessage({ t: 'test', on: true }); renderHelp();
      } }, outputOpen() ? 'Start the check' : 'Open the canvas and start')));
    return wrap;
  }
  const screenName = names[roomCheck.i];
  if (!screenName) {
    wrap.append(h('p', { class: 'q' }, 'All surfaces checked.'), h('div', { class: 'btns' }, h('button', { onclick: () => { roomCheck = null; channel.postMessage({ t: 'test', on: false }); renderHelp(); } }, 'Finish and hide the test pattern')));
    return wrap;
  }
  const label = screenLabel(settings, screenName);
  const fix = (patch, again) => { patch(); pushSettings(); if (!again) roomCheck.i++; renderHelp(); };
  const turn = (direction) => { settings.rot = settings.rot || {}; settings.rot[screenName] = (((settings.rot[screenName] || 0) + direction) % 360 + 360) % 360; };
  wrap.append(h('p', {}, `Surface ${roomCheck.i + 1} of ${names.length}`),
    h('p', { class: 'q' }, `Look at the ${label.toLowerCase()}. Does it show "${label.toUpperCase()}", the right way up and reading normally?`),
    h('div', { class: 'btns' },
      h('button', { class: 'primary', onclick: () => { roomCheck.i++; renderHelp(); } }, 'Yes, it looks right'),
      h('button', { onclick: () => fix(() => turn(180), true) }, 'It\'s upside down'),
      h('button', { onclick: () => fix(() => turn(90), true) }, 'It\'s on its side'),
      h('button', { onclick: () => fix(() => { settings.flip = settings.flip || {}; settings.flip[screenName] = !settings.flip[screenName]; }, true) }, 'It reads backwards'),
      h('button', { onclick: () => { roomCheck = null; channel.postMessage({ t: 'test', on: false }); showTab('setup'); importStatus(`The ${label.toLowerCase()} is on the wrong display. Pick the right display for it here, then run the check again from Help.`); } }, 'It\'s on a different screen'),
      h('button', { onclick: () => { roomCheck = null; channel.postMessage({ t: 'test', on: false }); renderHelp(); } }, 'Stop')),
    h('p', {}, 'After a fix, look again: the same question stays until you say it looks right.'));
  return wrap;
}
