// The Performance tab of the control panel: a rolling log of how the canvas window is keeping up.
// The canvas window measures itself once a second (perfsample.js) and sends the sample with its status.
// This file keeps the last few minutes of samples, notes what changed along the way, and shows it all.
import { dom } from './dom.js';

const LOG_LIMIT = 900;          // rows kept: about fifteen minutes
const ROWS_SHOWN = 150;         // rows in the table, newest first
const GRAPH_SECONDS = 120;
const SMOOTH_FRAMES = 30;       // fewer offered frames a second than this looks jerky
const LONG_WAIT_MS = 100;
const SLOW_CARD_MS = 33;        // more card time than this per frame cannot reach 30 frames a second
const SLOW_PROCESSOR_MS = 33;
const CARD_MAKERS = { 0x10de: 'NVIDIA', 0x8086: 'Intel', 0x1002: 'AMD', 0x1414: 'Microsoft software drawing' };
const QUALITY_NAMES = { best: 'Best quality', balanced: 'Balanced', fastest: 'Fastest' };

export const softwareDrawn = (name) => /swiftshader|llvmpipe|software|basic render/i.test(name || '');
const clock = (at) => new Date(at).toLocaleTimeString('en-GB');
const ms = (x) => (x === null || x === undefined ? 'not measured' : `${x} ms`);

export function isSlow(sample) {
  return sample.offered < SMOOTH_FRAMES || sample.longestWait > LONG_WAIT_MS || (sample.card !== null && sample.card > SLOW_CARD_MS) || sample.videoDrops > 5;
}

// ---- the log itself
export function createPerformanceLog() {
  const rows = [];   // oldest first: { kind: 'sample', ...sample } or { kind: 'note', at, text, warn }
  let last = null, lastSize = '', open = false;
  const push = (row) => { rows.push(row); if (rows.length > LOG_LIMIT) rows.splice(0, rows.length - LOG_LIMIT); };
  const note = (text, warn = false) => push({ kind: 'note', at: Date.now(), text, warn });
  return {
    rows,
    note,
    clear() { rows.length = 0; },
    latest: () => (open ? last : null),
    // takes the canvas window's status and adds its sample if it is a new one. Returns true when a row was added.
    add(status) {
      const sample = status && status.stats;
      if (!sample || (last && sample.n === last.n && sample.at === last.at)) return false;   // no new sample yet
      const size = (status.render || []).join('×');
      const restarted = !open || sample.n < last.n;
      if (restarted || size !== lastSize) note(`${restarted ? 'Canvas opened' : 'Canvas size changed'}: drawing ${size} pixels, ${QUALITY_NAMES[status.perf] || status.perf} quality`);
      if (restarted || sample.showing !== last.showing) note(`Showing ${sample.showing}`);
      if (last && !restarted && sample.lost > last.lost) note('The graphics card dropped the canvas and it had to start again', true);
      lastSize = size;
      last = sample;
      open = true;
      push({ kind: 'sample', ...sample, at: Date.now() });   // timed by this window's clock, like the notes
      return true;
    },
    closed() { if (open) { note('Canvas closed'); open = false; } },
  };
}

// ---- reading the numbers: one plain sentence on what is holding things up
function verdict(sample, status) {
  if (!sample) return { text: 'Open the canvas to start measuring.', warn: false };
  if (softwareDrawn(status && status.gpu)) return { text: 'The canvas is being drawn without the graphics card, which is very slow. Update the graphics driver, and in Windows Settings > System > Display > Graphics set Engine³ to High performance.', warn: true };
  if (sample.card !== null && sample.card > SLOW_CARD_MS) return { text: `The graphics card takes ${sample.card} ms to draw each frame, so it cannot reach ${SMOOTH_FRAMES} frames a second. There is too much to draw. Try Fastest quality, or one window per display.`, warn: true };
  if (sample.processor > SLOW_PROCESSOR_MS) return { text: `The processor takes ${sample.processor} ms to prepare each frame, which holds the canvas up.`, warn: true };
  if (sample.offered < SMOOTH_FRAMES) return { text: `The canvas window is only being offered ${sample.offered} frames a second, and the drawing itself is quick. Something outside the drawing is holding the window up.`, warn: true };
  if (sample.videoDrops > 5) return { text: `The canvas is keeping up, but video is dropping frames (${sample.videoDrops} in the last second). The video is too heavy to decode smoothly.`, warn: true };
  if (sample.drawn === 0) return { text: 'Nothing on the canvas is moving, so nothing is being redrawn. The window is ready for a new frame whenever one is needed.', warn: false };
  return { text: 'The canvas is keeping up.', warn: false };
}

// ---- the graph: frames drawn each second as bars, with a line for the frames the screen offered
function drawGraph(canvas, samples) {
  const dpr = devicePixelRatio, width = canvas.clientWidth, height = canvas.clientHeight;
  if (!width) return;
  canvas.width = Math.round(width * dpr); canvas.height = Math.round(height * dpr);
  const context = canvas.getContext('2d'), css = getComputedStyle(canvas);
  const colour = (name, fallback) => css.getPropertyValue(name).trim() || fallback;
  context.scale(dpr, dpr);
  context.clearRect(0, 0, width, height);
  const shown = samples.slice(-GRAPH_SECONDS), top = Math.max(60, ...shown.map((sample) => sample.offered)) * 1.1;
  const slot = width / GRAPH_SECONDS, y = (frames) => height - (frames / top) * (height - 4);
  context.strokeStyle = colour('--line', '#232323'); context.lineWidth = 1; context.fillStyle = colour('--faint', '#737a84'); context.font = '10px Segoe UI, sans-serif';
  for (const frames of [30, 60]) { context.beginPath(); context.moveTo(0, Math.round(y(frames)) + 0.5); context.lineTo(width, Math.round(y(frames)) + 0.5); context.stroke(); context.fillText(String(frames), 4, y(frames) - 3); }
  const startAt = GRAPH_SECONDS - shown.length;
  shown.forEach((sample, i) => {
    context.fillStyle = isSlow(sample) ? '#d8a73a' : colour('--fill', '#34383e');
    context.fillRect((startAt + i) * slot, y(sample.drawn), Math.max(1, slot - 1), height - y(sample.drawn));
  });
  context.strokeStyle = colour('--text', '#e4e6ea'); context.beginPath();
  shown.forEach((sample, i) => { const x = (startAt + i + 0.5) * slot; if (i) context.lineTo(x, y(sample.offered)); else context.moveTo(x, y(sample.offered)); });
  context.stroke();
}

// ---- what the app knows about the graphics card and the displays
function cardLines(graphics) {
  if (!graphics) return [];
  const on = (state) => (/^enabled/.test(state || '') ? 'on the graphics card' : 'on the processor');
  const lines = [];
  if (graphics.cards.length) lines.push(['Cards in this PC', graphics.cards.map((card) => `${CARD_MAKERS[card.vendorId] || 'Unknown maker'}${card.active ? ' (in use)' : ''}`).join(', ')]);
  lines.push(['Canvas drawing', on(graphics.features.webgl2)], ['Window drawing', on(graphics.features.gpu_compositing)], ['Video decoding', on(graphics.features.video_decode)]);
  graphics.displays.forEach((display, i) => lines.push([`Display ${i + 1}`, `${display.width}×${display.height}, ${Math.round(display.scale * 100)}% scaling${display.refresh ? `, ${display.refresh} Hz` : ''}`]));
  lines.push(['Graphics restarts', graphics.restarts.length ? `${graphics.restarts.length}, last at ${clock(graphics.restarts[graphics.restarts.length - 1].at)}` : 'none']);
  return lines;
}

const COLUMNS = [
  ['Time', (sample) => clock(sample.at)],
  ['Drawn', (sample) => sample.drawn],
  ['Offered', (sample) => sample.offered],
  ['Longest wait', (sample) => `${sample.longestWait} ms`],
  ['Card', (sample) => ms(sample.card)],
  ['Processor', (sample) => `${sample.processor} ms`],
  ['Video dropped', (sample) => (sample.videoFrames ? `${sample.videoDrops} of ${sample.videoFrames}` : '')],
];

// The whole log as text, to paste into a message.
function reportText(log, status, graphics, versions) {
  const lines = [`Engine³ performance report, ${new Date().toLocaleString('en-GB')}`, `Engine ${versions.engine || '?'}, app ${versions.app || 'not the desktop app'}`];
  if (status) lines.push(`Drawn by: ${status.gpu}`, `Canvas: ${(status.render || []).join('×')} drawn into a ${(status.outRes || []).join('×')} window, ${status.windows} window(s), ${QUALITY_NAMES[status.perf] || status.perf} quality`);
  for (const [label, value] of cardLines(graphics)) lines.push(`${label}: ${value}`);
  lines.push('', COLUMNS.map(([name]) => name).join(' | '));
  for (const row of log.rows) lines.push(row.kind === 'note' ? `${clock(row.at)} | ${row.warn ? '! ' : ''}${row.text}` : COLUMNS.map(([, value]) => value(row)).join(' | '));
  return lines.join('\n');
}

// ---- the tab
// host gives: status() the canvas window's latest status or null, shell the desktop app's bridge or null,
// versions { engine, app }, statsShown() and setStatsShown(on) for the readout on the canvas itself.
export function createPerformanceView(log, host) {
  // what the functions below share
  const view = { log, host };
  view.refresh = (...args) => refresh(view, ...args);
  view.root = null; view.graphics = null; view.parts = null;

  return {
    // puts the tab's contents into el. Call again whenever the tab is opened.
    mount(el) {
      if (view.root !== el) { view.root = el; build(view); }
      fillStats(view);
      refresh(view);
      loadGraphics(view);
    },
    refresh: view.refresh,
  };
}

async function loadGraphics(view) {
  if (!view.host.shell || !view.host.shell.graphics) return;
  try { view.graphics = await view.host.shell.graphics(); } catch (error) { view.graphics = null; }
  refresh(view);
}

async function copyReport(view, button) {
  const text = reportText(view.log, view.host.status(), view.graphics, view.host.versions());
  try { await navigator.clipboard.writeText(text); button.textContent = 'Copied'; } catch (error) { button.textContent = 'Could not copy'; }
  setTimeout(() => { button.textContent = 'Copy report'; }, 2000);
}

function build(view) {
  const cell = (label) => { const value = dom('b', {}, ''); return { el: dom('div', { class: 'perfcell' }, dom('span', {}, label), value), value }; };
  const cells = { drawn: cell('Frames drawn a second'), offered: cell('Frames offered a second'), wait: cell('Longest wait'), card: cell('Graphics card, each frame'), processor: cell('Processor, each frame'), video: cell('Video frames dropped') };
  view.parts = {
    cells,
    verdict: dom('p', { class: 'perfsay' }),
    graph: dom('canvas', { class: 'perfgraph' }),
    facts: dom('div', {}),
    body: dom('tbody', {}),
    stats: dom('div', {}),
  };
  const copy = dom('button', { onclick: () => copyReport(view, copy) }, 'Copy report');
  view.root.replaceChildren(
    dom('section', {}, dom('h3', {}, 'Now'), dom('div', { class: 'perfnow' }, Object.values(cells).map((oneCell) => oneCell.el)), view.parts.verdict),
    dom('section', {}, dom('h3', {}, 'Last two minutes'), view.parts.graph,
      dom('p', { class: 'hint' }, 'Bars are the frames drawn each second. The line is the frames the screen offered. A second that was slow is drawn in amber.')),
    dom('section', {}, dom('h3', {}, 'Log', dom('span', { class: 'perftools' }, copy, dom('button', { onclick: () => { view.log.clear(); refresh(view); } }, 'Clear'))),
      dom('table', { class: 'perflog' }, dom('thead', {}, dom('tr', {}, COLUMNS.map(([name]) => dom('th', {}, name)))), view.parts.body)),
    dom('section', {}, dom('h3', {}, 'Graphics'), view.parts.facts),
    dom('section', {}, dom('h3', {}, 'On the canvas'), view.parts.stats),
  );
}

function fillNow(view, sample, status) {
  const { cells } = view.parts;
  cells.drawn.value.textContent = sample ? sample.drawn : '';
  cells.offered.value.textContent = sample ? sample.offered : '';
  cells.wait.value.textContent = sample ? `${sample.longestWait} ms` : '';
  cells.card.value.textContent = sample ? ms(sample.card) : '';
  cells.processor.value.textContent = sample ? `${sample.processor} ms` : '';
  cells.video.value.textContent = videoDropsText(sample);
  cells.offered.el.classList.toggle('warn', !!sample && sample.offered < SMOOTH_FRAMES);
  cells.wait.el.classList.toggle('warn', !!sample && sample.longestWait > LONG_WAIT_MS);
  cells.card.el.classList.toggle('warn', !!sample && sample.card !== null && sample.card > SLOW_CARD_MS);
  const said = verdict(sample, status);
  view.parts.verdict.textContent = said.text;
  view.parts.verdict.classList.toggle('warn', said.warn);
}

function fillFacts(view, status) {
  const lines = [];
  if (status) lines.push(['Drawn by', status.gpu], ['Canvas', `${(status.render || []).join('×')} pixels drawn, ${QUALITY_NAMES[status.perf] || status.perf} quality`]);
  lines.push(...cardLines(view.graphics));
  if (!lines.length) lines.push(['Canvas', 'closed']);
  view.parts.facts.replaceChildren(...lines.map(([label, value]) => dom('div', { class: 'row' }, dom('label', {}, label), dom('span', {}, value))));
}

function fillLog(view) {
  const newest = view.log.rows.slice(-ROWS_SHOWN).reverse();
  view.parts.body.replaceChildren(...newest.map((row) => (row.kind === 'note'
    ? dom('tr', { class: 'note' + (row.warn ? ' warn' : '') }, dom('td', {}, clock(row.at)), dom('td', { colspan: COLUMNS.length - 1 }, row.text))
    : dom('tr', { class: isSlow(row) ? 'warn' : '' }, COLUMNS.map(([, value]) => dom('td', {}, value(row)))))));
}

function fillStats(view) {
  const shown = view.host.statsShown();
  view.parts.stats.replaceChildren(
    dom('div', { class: 'row' }, dom('label', {}, 'Readout'),
      dom('div', { class: 'seg' }, [[false, 'Hidden'], [true, 'Shown']].map(([on, text]) => dom('button', { class: on === shown ? 'on' : '', onclick: () => { view.host.setStatsShown(on); fillStats(view); } }, text)))),
    dom('p', { class: 'hint' }, 'Shows the frame rate in the corner of the main screen, with how each video and game is keeping up.'));
}

function refresh(view) {
  if (!view.root || !view.root.isConnected || view.root.offsetParent === null) return;
  const status = view.host.status(), sample = status ? view.log.latest() : null;
  fillNow(view, sample, status);
  drawGraph(view.parts.graph, view.log.rows.filter((row) => row.kind === 'sample'));
  fillFacts(view, status);
  fillLog(view);
}

function videoDropsText(sample) {
  if (!sample) return '';
  return sample.videoFrames ? `${sample.videoDrops} of ${sample.videoFrames}` : 'no video';
}
