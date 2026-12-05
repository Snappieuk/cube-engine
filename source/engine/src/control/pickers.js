// Choosing a camera or a screen to capture.
import { dom } from '../dom.js';
import { $ } from './state.js';
import { updateLayer } from './pushing.js';
import { addItem } from './additem.js';
import { ask } from './dialog.js';

export async function listCameras() {
  try {
    let devs = await navigator.mediaDevices.enumerateDevices();
    if (!devs.some((layer) => layer.kind === 'videoinput' && layer.label)) {   // labels only appear after permission
      try { const st = await navigator.mediaDevices.getUserMedia({ video: true }); st.getTracks().forEach((track) => track.stop()); devs = await navigator.mediaDevices.enumerateDevices(); } catch (error) { /* no permission */ }
    }
    return devs.filter((layer) => layer.kind === 'videoinput');
  } catch (error) { return []; }
}
function pickDialog(title, items) {   // items: [{label, sub, thumb, value}]
  return new Promise((resolve) => {
    const close = (v) => { back.remove(); resolve(v); };
    const grid = dom('div', { class: 'pickgrid' }, items.map((it) => dom('button', { class: 'pick', onclick: () => close(it.value) },
      it.thumb ? dom('img', { src: it.thumb, alt: '' }) : dom('div', { class: 'noimg' }, it.icon || ''), dom('span', {}, it.label), it.sub ? dom('small', {}, it.sub) : null)));
    const back = dom('div', { class: 'dlgback', onclick: (event) => { if (event.target === back) close(null); } },
      dom('div', { class: 'dlg wide' }, dom('p', {}, title), items.length ? grid : dom('p', { class: 'hint' }, 'Nothing found.'), dom('div', { class: 'dlgbtns' }, dom('button', { onclick: () => close(null) }, 'Cancel'))));
    back.addEventListener('keydown', (event) => { if (event.key === 'Escape') close(null); });
    document.body.append(back); back.querySelector('button').focus();
  });
}
export async function pickScreen(existingId) {
  $('addmenu').hidden = true;
  const list = await window.engineShell.sources();
  const v = await pickDialog('Pick a window or screen to show:', list.map((x) => ({ label: x.name, sub: x.screen ? 'Whole screen' : 'Window', thumb: x.thumb, value: x })));
  if (!v) return;
  if (existingId) updateLayer(existingId, { source: v.id, name: v.name }, true);
  else addItem({ kind: 'screen', name: v.name, source: v.id });
}
export async function pickCamera() {
  $('addmenu').hidden = true;
  const cams = await listCameras();
  if (!cams.length) { await ask('No camera or capture card was found. Plug it in, then try again.', { ok: 'OK', noCancel: true }); return; }
  const v = cams.length === 1 ? cams[0] : await pickDialog('Pick a camera or capture card:', cams.map((camera, i) => ({ label: camera.label || 'Camera ' + (i + 1), icon: 'CAM', value: camera })));
  if (!v) return;
  addItem({ kind: 'camera', name: v.label || 'Camera', device: v.deviceId, deviceLabel: v.label || null });
}
