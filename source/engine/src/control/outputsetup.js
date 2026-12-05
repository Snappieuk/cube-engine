// Which display shows which screen, with its diagrams.
import { dom } from '../dom.js';
import { surfacePx, rigNames, screenLabel, tiledFractions } from '../shared.js';
import { $, settings, channel, shellInfo, status } from './state.js';
import { saveNow } from './saving.js';
import { pushSettings } from './pushing.js';
import { detected } from './canvaswindow.js';
import { check, displayName } from './props.js';
import { renderSetup } from './setuptab.js';
import { displayUnits } from './room.js';
import { renderHeader } from './header.js';

export function renderShellSetup(box) {
  const sec = dom('section', {}, dom('h3', {}, 'Desktop app'));
  const info = shellInfo || {};
  sec.append(check('Start with Windows', !!info.autoStart, async (v) => { shellInfo.autoStart = await window.engineShell.setAutoStart(v); }));
  sec.append(check('Network remote', !!settings.lan, (v) => { settings.lan = v; pushSettings(); renderSetup(); }),
    dom('p', { class: 'hint' }, 'Lets a phone, tablet or laptop on the same network work a simple remote: next and back, cues, showing and hiding layers, and opening sessions. Editing stays on this PC.'));
  if (!!settings.lan !== !!info.lan) sec.append(dom('div', { class: 'row' }, dom('label', {}, ''), dom('button', { onclick: async () => { await saveNow(); window.engineShell.restart(); } }, 'Restart Engine³ to apply')));
  else if (info.lan && info.lanUrls && info.lanUrls.length) sec.append(dom('p', { class: 'hint' }, 'On the other device, open ' + info.lanUrls.map((u) => u.replace(/\/control$/, '/remote')).join('  or  ')));
  sec.append(dom('div', { class: 'row' }, dom('label', {}, 'Content'), dom('button', { onclick: () => window.engineShell.openContentFolder() }, 'Open the content folder')));
  if (info.dataDir) sec.append(dom('p', { class: 'hint' }, `Content, sessions and settings are kept in ${info.dataDir}`));
  box.append(sec);
}
export function drawDiagram(cv) {
  const ctx = cv.getContext('2d');
  ctx.fillStyle = '#141414'; ctx.fillRect(0, 0, cv.width, cv.height);
  const PAL = ['#3e5a72', '#2f6b4a', '#7a5a2a', '#5a3e72', '#2a6b6b', '#6b2a3e'];
  const names = rigNames(settings);
  const col = Object.fromEntries(names.map((screenName, i) => [screenName, PAL[i % PAL.length]]));
  if (settings.layout === 'span') { drawDisplayMap(cv, ctx); return; }
  const fractions = tiledFractions(settings);
  const rects = Object.fromEntries(names.map((screenName) => { const area = fractions[screenName]; return [screenName, [area[0] * cv.width, area[1] * cv.width * 9 / 16, area[2] * cv.width, area[3] * cv.width * 9 / 16, '']]; }));
  for (const screenName of names) {
    const [x, y, width, hh, label] = rects[screenName];
    ctx.fillStyle = col[screenName]; ctx.fillRect(x + 2, y + 2, width - 4, hh - 4);
    ctx.fillStyle = '#eaeaea'; ctx.font = '600 14px system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(screenLabel(settings, screenName).toUpperCase(), x + width / 2, y + hh / 2 - (label ? 9 : 0));
    if (label) { ctx.font = '500 12px system-ui'; ctx.fillText(label, x + width / 2, y + hh / 2 + 10); }
  }
}
// The desktop as Windows has it: every display, with the part of the room each one shows. Screens that share a
// display (the half-cube's wall) are one box. Outputs with no display yet are listed underneath.
function drawDisplayMap(cv, ctx) {
  const units = displayUnits();
  const sameDisp = (a, b) => a && b && a.left === b.left && a.top === b.top && a.width === b.width && a.height === b.height;
  const known = (detected && detected.length ? detected : []).map((box) => ({ left: box.left, top: box.top, width: box.width, height: box.height, label: displayName(box) }));
  for (const u of units) { const sc = settings.screens[u.names[0]]; if (sc && !known.some((knownName) => sameDisp(knownName, sc))) known.push({ left: sc.left, top: sc.top, width: sc.width, height: sc.height, label: displayName(sc) }); }
  const missing = units.filter((u) => !settings.screens[u.names[0]]);
  const listH = missing.length ? 22 : 0;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  if (!known.length) { ctx.fillStyle = '#6a6a6a'; ctx.font = '13px system-ui'; ctx.fillText('No displays found yet. Press Detect again.', cv.width / 2, cv.height / 2); return; }
  const x0 = Math.min(...known.map((box) => box.left)), y0 = Math.min(...known.map((box) => box.top));
  const x1 = Math.max(...known.map((box) => box.left + box.width)), y1 = Math.max(...known.map((box) => box.top + box.height));
  const k = Math.min((cv.width - 12) / (x1 - x0), (cv.height - 12 - listH) / (y1 - y0));
  const box = (bounds) => [6 + (bounds.left - x0) * k, 6 + (bounds.top - y0) * k, bounds.width * k, bounds.height * k];
  const fit = (text, max, size, weight) => { let px = size; do { ctx.font = `${weight} ${px}px system-ui`; px -= 1; } while (ctx.measureText(text).width > max && px > 8); };
  // every display, outlined
  for (const layer of known) {
    const [x, y, width, hh] = box(layer);
    ctx.strokeStyle = '#3a3a3a'; ctx.lineWidth = 1; ctx.strokeRect(x + 2.5, y + 2.5, width - 5, hh - 5);
    ctx.fillStyle = '#5a5a5a'; fit(layer.label, width - 12, 11, 400); ctx.fillText(layer.label, x + width / 2, y + hh - 12);
  }
  // the part of the room on each one
  const PAL = ['#3e5a72', '#2f6b4a', '#7a5a2a', '#5a3e72', '#2a6b6b', '#6b2a3e'];
  units.forEach((u, i) => {
    const sc = settings.screens[u.names[0]]; if (!sc) return;
    const [bx, by, bw, bh] = box(sc);
    const sb = (!u.group && settings.sub && settings.sub[u.names[0]]) || [0, 0, 1, 1];
    const x = bx + sb[0] * bw, y = by + sb[1] * bh, width = sb[2] * bw, hh = sb[3] * bh;
    ctx.fillStyle = PAL[i % PAL.length]; ctx.fillRect(x + 4, y + 4, width - 8, hh - 8);
    ctx.fillStyle = '#eaeaea'; fit(u.label.toUpperCase(), width - 16, 14, 600); ctx.fillText(u.label.toUpperCase(), x + width / 2, y + hh / 2 - 9);
    const sub = u.sides ? u.sides : `${surfacePx(settings, u.names[0]).join('×')}`;
    fit(sub, width - 16, 12, 400); ctx.fillStyle = '#d0d0d0'; ctx.fillText(sub, x + width / 2, y + hh / 2 + 10);
  });
  if (missing.length) {
    ctx.fillStyle = '#c9a04a'; fit('Not assigned yet: ' + missing.map((u) => u.label).join(', '), cv.width - 16, 12, 400);
    ctx.fillText('Not assigned yet: ' + missing.map((u) => u.label).join(', '), cv.width / 2, cv.height - 11);
  }
}
export function cropTable() {
  const res = status && status.outRes ? status.outRes : [3840, 3960];
  return dom('div', {}, dom('p', { class: 'hint' }, `Crop values for the video processor (input source cropping), from a ${res[0]}×${res[1]} output:`),
    dom('table', { class: 'crop' }, dom('tr', {}, ['Surface', 'X', 'Y', 'Width', 'Height'].map((heading) => dom('th', {}, heading))),
      rigNames(settings).map((screenName) => { const [x, y, width, hh] = tiledFractions(settings)[screenName]; return dom('tr', {}, dom('td', {}, screenLabel(settings, screenName)), dom('td', {}, Math.round(x * res[0])), dom('td', {}, Math.round(y * res[1])), dom('td', {}, Math.round(width * res[0])), dom('td', {}, Math.round(hh * res[1]))); })));
}
export function toggleTest() { channel.postMessage({ t: 'test', on: !(status && status.test) }); setTimeout(() => { if ($('page-setup').style.display !== 'none') renderSetup(); renderHeader(); }, 200); }
