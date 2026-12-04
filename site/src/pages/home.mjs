// The home page: the live room, the app viewer, the visuals wall, the kinds of content, the rooms and the download.

import { escapeHtml } from '../html.mjs';
import { layout, downloadButton } from '../layout.mjs';
import { HERO, APP, NUMBERS, FEATURES, VISUALS, NODES, KINDS, SHOWS, ROOMS, SETUP, SPECS, GET_IT } from '../content/home.mjs';
import { VISUALS as ROOM_VISUALS } from '../scripts/room-shaders.js';

// The page is a list of stations. On a large screen they sit one behind another and scrolling flies through them
// (src/scripts/depth-scroll.js). On a small one they simply follow each other down the page.
// [name shown in the side list, how the station arrives (see MOVES in depth-scroll.js), the parts that make it up]
const STATIONS = [
  ['Start', 'fly', [hero]],
  ['The app', 'tilt', [appViewer]],
  ['Features', 'swing-right', [numbers, features]],
  ['Visuals', 'fly', [visualsWall]],
  ['Node editor', 'swing-left', [nodeEditor]],
  ['Content', 'drop', [contentKinds]],
  ['Shows', 'spin', [shows]],
  ['Layouts', 'fly', [rooms]],
  ['Setting up', 'swing-right', [settingUp]],
  ['Details', 'tilt', [specs]],
  ['Get it', 'zoom', [getIt]],
];

export function homePage(context) {
  const stations = STATIONS.map(([name, move, parts], i) => {
    const number = twoDigits(i + 1);
    return `<div class="station" data-station="${escapeHtml(name)}" data-move="${move}">${parts.map((part) => part(context, number)).join('\n')}</div>`;
  });
  const body = `
<canvas class="room-canvas" data-room-canvas aria-label="A 3D view of an LED volume with a visual mapped onto its walls, floor and ceiling. It turns slowly on its own."></canvas>
<canvas class="depth-field" data-depth-field aria-hidden="true"></canvas>
<div class="stage" data-stage>
${stations.join('\n')}
</div>
<nav class="depth-rail" data-depth-rail aria-label="Sections"></nav>
<div class="depth-hud" data-depth-hud aria-hidden="true"><span data-hud-depth></span><span data-hud-station></span><span class="hud-speed"><i data-hud-speed></i></span></div>
<div class="depth-track" data-depth-track aria-hidden="true"></div>`;
  return {
    url: '/',
    html: layout(context, {
      url: '/',
      tab: '/',
      title: 'Engine³ · map visuals onto any LED volume',
      description: HERO.lead,
      body,
    }),
  };
}

const twoDigits = (number) => String(number).padStart(2, '0');

function sectionHead(label, heading, lead) {
  return `<div class="section-head" data-layer="240"><div><span class="label">${label}</span><h2>${escapeHtml(heading)}</h2></div><p>${escapeHtml(lead)}</p></div>`;
}

function hero({ release }) {
  const pagerButtons = ROOM_VISUALS.map(
    (name, i) =>
      `<button type="button" data-visual aria-pressed="false" aria-label="Show ${escapeHtml(name)}">${twoDigits(i + 1)}</button>`,
  ).join('');
  return `
<div class="hero-scroll" data-hero-scroll>
<section class="hero" data-hero aria-label="Engine³">
  <div class="hero-text" data-fades-on-scroll>
    <h1>Engine<sup>3</sup></h1>
    <p class="lead">${escapeHtml(HERO.lead)}</p>
    <div class="button-row">${downloadButton(release)}<a class="button" href="/docs/">Docs</a></div>
    <p class="meta">Windows 10 and 11 · Released <span data-date>${release.published}</span></p>
  </div>
  <div class="hero-controls" data-fades-on-scroll>
    <span class="now-showing">Playing <b data-visual-name>${ROOM_VISUALS[0]}</b></span>
    <div class="pager" role="group" aria-label="Choose what plays in the room">${pagerButtons}<button type="button" data-pause>Pause</button></div>
    <div class="button-row">
      <button class="button" type="button" data-unfold aria-pressed="false">Unfold</button>
      <button class="button" type="button" data-inside aria-pressed="false">Stand inside</button>
    </div>
  </div>
</section>
</div>`;
}

function appViewer({ asset }, number) {
  const tabs = APP.shots
    .map(
      ([file, label], i) =>
        `<button type="button" role="tab" id="shot-tab-${file}" aria-controls="shot-${file}" aria-selected="${i === 0}">${escapeHtml(label)}</button>`,
    )
    .join('');
  const panels = APP.shots
    .map(
      ([file, label, caption], i) => `
    <div role="tabpanel" id="shot-${file}" aria-labelledby="shot-tab-${file}"${i === 0 ? '' : ' hidden'}>
      <img src="${asset(`shots/${file}.webp`)}" alt="The ${escapeHtml(label)} tab of Engine³" width="1440" height="900"${i === 0 ? '' : ' loading="lazy"'}>
      <div class="caption"><h3>${escapeHtml(label)}</h3><p>${escapeHtml(caption)}</p></div>
    </div>`,
    )
    .join('');
  return `
<section class="section"><div class="wrap">
  ${sectionHead(number, APP.heading, APP.lead)}
  <div class="app-viewer" data-app-viewer data-scroll-effect="tilt-up" data-layer="-260">
    <div role="tablist" aria-label="Screenshots of the app">${tabs}</div>${panels}
  </div>
</div></section>`;
}

function visualsWall({ asset, sampleVisuals }, number) {
  const tiles = sampleVisuals
    .map(
      ({ slug, name, description }) => `
    <figure class="visual-tile" tabindex="0"><img src="${asset(`visuals/${slug}.webp`)}" alt="" width="480" height="270" loading="lazy"><figcaption><h3>${escapeHtml(name)}</h3><p>${escapeHtml(description)}</p></figcaption></figure>`,
    )
    .join('');
  const [noteTitle, noteText] = VISUALS.note;
  return `
<section class="section panel">
  <div class="wrap">${sectionHead(number, VISUALS.heading, VISUALS.lead)}</div>
  <div class="visual-wall-frame"><div class="visual-wall" data-scroll-effect="zoom-out" data-scatter>${tiles}
    <div class="visual-tile note"><h3>${escapeHtml(noteTitle)}</h3><p>${escapeHtml(noteText)}</p></div>
  </div></div>
</section>`;
}

function contentKinds({ help }, number) {
  const items = help.LAYER_HELP.map(([id, title, description, tips]) => {
    const tipList = tips.length ? `<ul>${tips.map((tip) => `<li>${escapeHtml(tip)}</li>`).join('')}</ul>` : '';
    return `
    <li><span class="tag kind-${id}">${KINDS.tags[id]}</span><div><h3>${escapeHtml(title)}</h3><p>${escapeHtml(description)}</p>${tipList}</div></li>`;
  }).join('');
  return `
<section class="section"><div class="wrap">
  ${sectionHead(number, KINDS.heading, KINDS.lead)}
  <ul class="kind-list" data-cascade>${items}
  </ul>
</div></section>`;
}

function rooms(context, number) {
  const items = ROOMS.rooms
    .map(
      ([drawing, name, description]) => `
    <div class="room"><div class="drawing"><canvas data-room="${drawing}" aria-hidden="true"></canvas></div><div class="text"><h3>${escapeHtml(name)}</h3><p>${escapeHtml(description)}</p></div></div>`,
    )
    .join('');
  return `
<section class="section panel"><div class="wrap">
  ${sectionHead(number, ROOMS.heading, ROOMS.lead)}
  <div class="rooms" data-scroll-effect="zoom-in" data-cascade>${items}
  </div>
</div></section>`;
}

function getIt({ release }, number) {
  return `
<section class="section over-wireframe">
  <div class="backdrop"><div class="drawing" data-scroll-effect="zoom-out"><canvas data-room="cube" aria-hidden="true"></canvas></div></div>
  <div class="wrap">
  <div class="get-it" data-scroll-effect="zoom-in" data-cascade>
    <div>
      <span class="label">${number} · ${escapeHtml(GET_IT.heading)}</span>
      <p class="version">Engine³ <span data-ver>${release.version}</span></p>
      <div class="button-row">${downloadButton(release)}<a class="button" href="/download/">Older versions</a></div>
    </div>
    <div>
      <ol>${GET_IT.steps.map((step) => `<li>${escapeHtml(step)}</li>`).join('')}</ol>
      <p>${escapeHtml(GET_IT.after)}</p>
    </div>
  </div>
</div></section>`;
}

function numbers({ help, sampleVisuals }) {
  const filledIn = { kinds: help.LAYER_HELP.length, visuals: sampleVisuals.length, shortcuts: help.SHORTCUTS.length };
  const items = NUMBERS.map(([number, counts]) => `<div><b>${filledIn[number] ?? number}</b><span>${escapeHtml(counts)}</span></div>`).join(
    '',
  );
  return `<div class="numbers"><div class="wrap" data-cascade>${items}</div></div>`;
}

function features(context, number) {
  const items = FEATURES.features
    .map(
      ([name, description], i) => `
    <li><span class="index">${twoDigits(i + 1)}</span><h3>${escapeHtml(name)}</h3><p>${escapeHtml(description)}</p></li>`,
    )
    .join('');
  return `
<section class="section panel"><div class="wrap">
  ${sectionHead(number, FEATURES.heading, FEATURES.lead)}
  <ul class="feature-grid" data-scroll-effect="zoom-in" data-cascade>${items}
  </ul>
</div></section>`;
}

/** A section with text on one side and a drawing or example on the other. */
function splitSection(number, heading, paragraphs, aside, { flipped = false, panel = false } = {}) {
  const text = `<div class="split-text" data-layer="200"><span class="label">${number}</span><h2>${escapeHtml(heading)}</h2>${paragraphs.map((paragraph) => `<p>${escapeHtml(paragraph)}</p>`).join('')}</div>`;
  return `
<section class="section${panel ? ' panel' : ''}"><div class="wrap">
  <div class="split${flipped ? ' flipped' : ''}">${text}<div class="split-aside" data-scroll-effect="zoom-in" data-layer="-320">${aside}</div></div>
</div></section>`;
}

function nodeEditor(context, number) {
  const drawing =
    '<div class="drawing node-drawing"><canvas data-node-drawing aria-label="A node network: boxes joined by wires feeding a moving pattern"></canvas></div>';
  return splitSection(number, NODES.heading, NODES.paragraphs, drawing, { flipped: true });
}

function shows(context, number) {
  const cues = SHOWS.cues
    .map(
      ([whatShows, layers], i) =>
        `<li><span class="index">${twoDigits(i + 1)}</span><span>${escapeHtml(whatShows)}</span><span class="count">${escapeHtml(layers)}</span></li>`,
    )
    .join('');
  return splitSection(
    number,
    SHOWS.heading,
    SHOWS.paragraphs,
    `<ol class="cue-list" data-cue-list data-cascade aria-label="An example cue list">${cues}</ol>`,
    { panel: true },
  );
}

function settingUp({ help }, number) {
  const steps = help.GETTING_STARTED.map(
    ([title, description]) => `
    <li><h3>${escapeHtml(title)}</h3><p>${escapeHtml(description)}</p></li>`,
  ).join('');
  return `
<section class="section"><div class="wrap">
  ${sectionHead(number, SETUP.heading, SETUP.lead)}
  <ol class="setup-steps" data-cascade>${steps}
  </ol>
</div></section>`;
}

function specs(context, number) {
  const rows = SPECS.rows.map(([label, value]) => `<dt>${escapeHtml(label)}</dt><dd>${escapeHtml(value)}</dd>`).join('');
  return `
<section class="section panel"><div class="wrap">
  <div class="section-head" data-layer="240"><div><span class="label">${number}</span><h2>${escapeHtml(SPECS.heading)}</h2></div></div>
  <dl class="spec-list" data-cascade>${rows}</dl>
</div></section>`;
}
