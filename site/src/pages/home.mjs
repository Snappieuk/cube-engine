// The home page: the live room, the app viewer, the visuals wall, the kinds of content, the rooms and the download.

import { escapeHtml } from '../html.mjs';
import { layout, downloadButton } from '../layout.mjs';
import { HERO, APP, VISUALS, KINDS, ROOMS, GET_IT } from '../content/home.mjs';
import { VISUALS as ROOM_VISUALS } from '../scripts/room-shaders.js';

export function homePage(context) {
  const body = [hero(context), appViewer(context), visualsWall(context), contentKinds(context), rooms(), getIt(context)].join('\n');
  return {
    url: '/',
    html: layout(context, {
      url: '/',
      tab: '/',
      title: 'Engine³ · run an LED cube from one PC',
      description: HERO.lead,
      body,
    }),
  };
}

const twoDigits = (number) => String(number).padStart(2, '0');

function sectionHead(label, heading, lead) {
  return `<div class="section-head"><div><span class="label">${label}</span><h2>${escapeHtml(heading)}</h2></div><p>${escapeHtml(lead)}</p></div>`;
}

function hero({ release }) {
  const pagerButtons = ROOM_VISUALS.map(
    (name, i) =>
      `<button type="button" data-visual aria-pressed="false" aria-label="Show ${escapeHtml(name)}">${twoDigits(i + 1)}</button>`,
  ).join('');
  return `
<div class="hero-scroll" data-hero-scroll>
<section class="hero" data-hero aria-label="Engine³">
  <canvas aria-label="A 3D view of the cube with a visual playing on its walls, floor and ceiling. It turns slowly on its own."></canvas>
  <div class="hero-text" data-fades-on-scroll>
    <h1>ENGINE<sup>3</sup></h1>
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

function appViewer({ asset }) {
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
  ${sectionHead('01', APP.heading, APP.lead)}
  <div class="app-viewer" data-app-viewer data-scroll-effect="tilt-up">
    <div role="tablist" aria-label="Screenshots of the app">${tabs}</div>${panels}
  </div>
</div></section>`;
}

function visualsWall({ asset, sampleVisuals }) {
  const tiles = sampleVisuals
    .map(
      ({ slug, name, description }) => `
    <figure class="visual-tile" tabindex="0"><img src="${asset(`visuals/${slug}.webp`)}" alt="" width="480" height="270" loading="lazy"><figcaption><h3>${escapeHtml(name)}</h3><p>${escapeHtml(description)}</p></figcaption></figure>`,
    )
    .join('');
  const [noteTitle, noteText] = VISUALS.note;
  return `
<section class="section panel">
  <div class="wrap">${sectionHead('02', VISUALS.heading, VISUALS.lead)}</div>
  <div class="visual-wall-frame"><div class="visual-wall" data-scroll-effect="zoom-out">${tiles}
    <div class="visual-tile note"><h3>${escapeHtml(noteTitle)}</h3><p>${escapeHtml(noteText)}</p></div>
  </div></div>
</section>`;
}

function contentKinds({ help }) {
  const items = help.LAYER_HELP.map(
    ([id, title, description]) => `
    <li><span class="tag kind-${id}">${KINDS.tags[id]}</span><div><h3>${escapeHtml(title)}</h3><p>${escapeHtml(description)}</p></div></li>`,
  ).join('');
  return `
<section class="section"><div class="wrap">
  ${sectionHead('03', KINDS.heading, KINDS.lead)}
  <ul class="kind-list">${items}
  </ul>
</div></section>`;
}

function rooms() {
  const items = ROOMS.rooms
    .map(
      ([drawing, name, description]) => `
    <div class="room"><div class="drawing"><canvas data-room="${drawing}" aria-hidden="true"></canvas></div><div class="text"><h3>${escapeHtml(name)}</h3><p>${escapeHtml(description)}</p></div></div>`,
    )
    .join('');
  return `
<section class="section panel"><div class="wrap">
  ${sectionHead('04', ROOMS.heading, ROOMS.lead)}
  <div class="rooms" data-scroll-effect="zoom-in">${items}
  </div>
</div></section>`;
}

function getIt({ release }) {
  return `
<section class="section"><div class="wrap">
  <div class="get-it" data-scroll-effect="zoom-in">
    <div>
      <span class="label">05 · ${escapeHtml(GET_IT.heading)}</span>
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
