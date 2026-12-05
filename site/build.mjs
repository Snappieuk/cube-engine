// Builds the engine3.snappie.uk website into site/dist: node site/build.mjs
// The docs come from the app's own Help text (source/engine/src/help.js) and the download details from latest.json,
// so the site stays in step with the app. The page also asks GitHub for the newest release when it loads.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import os from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';
import * as esbuild from 'esbuild';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const OUT = path.join(HERE, 'dist');
const SITE = process.env.SITE_URL || 'https://engine3.snappie.uk';
const REPO = 'Snappieuk/cube-engine';

// help.js is an ES module inside a folder without "type": "module", so load a copy with the .mjs extension
const helpCopy = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'e3site-')), 'help.mjs');
fs.copyFileSync(path.join(ROOT, 'source/engine/src/help.js'), helpCopy);
const { GETTING_STARTED, LAYER_HELP, SHORTCUTS } = await import(pathToFileURL(helpCopy).href);
const latest = JSON.parse(fs.readFileSync(path.join(ROOT, 'latest.json'), 'utf8'));
const VER = latest.engine.version;
// releases up to 2.0.0 were packaged as Cube Engine, later ones as Engine3
const OLD_NAMES = /^([01]\.|2\.0\.0$)/.test(VER);
const ZIP = `${OLD_NAMES ? 'CubeEngine' : 'Engine3'}-${VER}-Windows.zip`;
const EXE = OLD_NAMES ? 'Cube Engine.exe' : 'Engine3.exe';
const ZIP_URL = `https://github.com/${REPO}/releases/download/v${VER}/${ZIP}`;
const PUBLISHED = new Date(latest.published).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// assets get a content hash in their name so they can be cached for a year
fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(path.join(OUT, 'assets'), { recursive: true });
const asset = {};
function storeAsset(relativeName, contents) {
  const ext = path.posix.extname(relativeName);
  const hashed =
    path.posix.basename(relativeName) === 'favicon.svg'
      ? relativeName
      : `${relativeName.slice(0, -ext.length)}.${crypto.createHash('sha256').update(contents).digest('hex').slice(0, 10)}${ext}`;
  fs.mkdirSync(path.dirname(path.join(OUT, 'assets', hashed)), { recursive: true });
  fs.writeFileSync(path.join(OUT, 'assets', hashed), contents);
  asset[relativeName] = '/assets/' + hashed;
}
function copyAssets(dir, rel = '') {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const relativeName = path.posix.join(rel, entry.name);
    if (entry.isDirectory()) copyAssets(path.join(dir, entry.name), relativeName);
    else storeAsset(relativeName, fs.readFileSync(path.join(dir, entry.name)));
  }
}
copyAssets(path.join(HERE, 'src/assets'));
// the page's script: the modules in src/scripts bundled into one file
const bundle = await esbuild.build({
  entryPoints: [path.join(HERE, 'src/scripts/main.js')],
  bundle: true,
  format: 'iife',
  target: 'es2020',
  minify: true,
  write: false,
});
storeAsset('site.js', bundle.outputFiles[0].contents);

const TABS = [
  ['/', 'Home'],
  ['/download/', 'Download'],
  ['/docs/', 'Docs'],
  ['/remote/', 'Remote'],
];
function page({ url, title, desc, body, tab, noindex, home }) {
  return `<!DOCTYPE html>
<html lang="en-GB" data-repo="${REPO}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
${noindex ? '<meta name="robots" content="noindex">' : `<link rel="canonical" href="${SITE}${url}">`}
<meta name="theme-color" content="#0e0e0e">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:type" content="website">
<link rel="icon" href="/assets/favicon.svg" type="image/svg+xml">
<link rel="stylesheet" href="${asset['site.css']}">
<script src="${asset['site.js']}" defer></script>
</head>
<body>
<a class="skip" href="#main">Skip to the content</a>
<header class="top"><div class="wrap">
  <a class="brand" href="/"><img src="${asset['logo.svg']}" alt="" width="22" height="22">ENGINE<sup>3</sup></a>
  ${home ? '<span class="chap" aria-hidden="true"><span class="cn">00</span><span class="ct">Start</span></span>' : ''}
  <button class="menu" type="button" aria-expanded="false" aria-controls="tabs">Menu</button>
  <nav class="tabs" id="tabs" aria-label="Site">${TABS.map(([h, n]) => `<a class="tab${tab === h ? ' on' : ''}" href="${h}"${tab === h ? ' aria-current="page"' : ''}>${n}</a>`).join('')}</nav>
</div></header>
<main id="main">
${body}
</main>
<footer class="foot"><div class="wrap">
  <span>ENGINE³ <span data-ver>${VER}</span></span>
  <a href="https://github.com/${REPO}">Source on GitHub</a>
  <a href="/docs/">Docs</a>
  <span class="sp"></span>
  <span>Made by Harry Smith</span>
</div></footer>
</body>
</html>
`;
}
function write(url, html) {
  const dir = path.join(OUT, url);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, url.endsWith('.html') ? '' : 'index.html'), html);
}

const KIND_TAG = {
  pano: '360',
  flat: 'Media',
  slides: 'Slides',
  web: 'Web',
  volume: 'Volume',
  model: '3D',
  visual: 'Visual',
  text: 'Text',
  colour: 'Colour',
  camera: 'Camera',
  screen: 'Screen',
};
const dlButton = (cls = 'primary') =>
  `<a class="btn ${cls}" href="${ZIP_URL}" data-dl>Download for Windows <small>v<span data-ver>${VER}</span> · <span data-size>zip</span></small></a>`;

// ---------- home ----------
const SHOTS = [
  [
    'canvas-flat',
    'Canvas · flat view',
    'The canvas, laid flat',
    'The canvas laid out flat, with one area for each surface of the volume, so everything on them can be seen at once. Drag a box to move it, or a corner to resize it, and it can run over a corner onto the next surface.',
  ],
  [
    'canvas-3d',
    'Canvas · 3D view',
    'The same canvas in 3D',
    'The 3D view folds the canvas back into the shape of the volume, so you can check how it will look from where people stand before you put it on the screens.',
  ],
  [
    'nodes',
    'Nodes',
    'The node editor',
    'Visuals are built from boxes joined by wires. Each box shows a small picture of what it makes, and the result plays on the right as it will on the canvas.',
  ],
  [
    'content',
    'Content',
    'The library',
    'Everything in the content folder with a picture of each item. Sample content adds ready-made visuals and pictures, and deleted items wait 30 days in Recently deleted.',
  ],
  [
    'settings',
    'Settings',
    'The screen model',
    'Settings holds the shape of the volume as a 3D model of its screens. Pick a starting layout, assign each display to a surface, or draw your own.',
  ],
  [
    'help',
    'Help',
    'Help in the app',
    'Getting started, a room check that walks through every screen with a test pattern, help for each kind of layer, and every shortcut.',
  ],
];
const FEATURES = [
  ['One canvas for the whole volume', 'Every surface is part of one canvas. A picture can run over a corner onto the next surface.'],
  [
    '360 from where you stand',
    '360 pictures, videos and visuals are drawn for a viewer standing inside the volume, so they look right on every surface.',
  ],
  ['Undo on every tab', 'Ctrl+Z works on the canvas, in the library, in the node editor and in Settings.'],
  ['Session history', 'Every save keeps the version before it. Any earlier version can be opened again.'],
  ['Cue lists', 'Split a session into steps with a fade or a cut between them. Steps can move on by themselves after a set time.'],
  ['Room check', 'Shows a test pattern on every screen and asks about each one. Wrong rotation and mirroring are fixed as you answer.'],
  ['Network remote', 'Step through a show, open sessions and place layers from a phone or tablet on the same network.'],
  ['Screen capture', 'Shows any window or display of the PC on the screens as it happens.'],
  ['Game warp', "Wraps the view of a game round the volume, matched to the game's field of view."],
  ['Slides without PowerPoint', 'PDFs and PowerPoint decks play one slide at a time. A PC without PowerPoint draws the deck itself.'],
  ['Only the displays you pick', "Displays that touch share one canvas window. A display that isn't part of the volume is left alone."],
  ['Recently deleted', 'Deleted content waits 30 days before it is removed, and can be put back.'],
  ['Plain error messages', 'Shader errors say what is wrong in plain words, with a button that jumps to the line.'],
  ['Frame rate warnings', 'If the canvas is running slowly, the app asks before adding another heavy layer.'],
  ['Updates itself', 'New versions download in the background and are checked against a SHA-256 hash before they are used.'],
];
// the gold and white line strip at the top of each card: three copies side by side, slid along by one copy so it loops without a gap
const cardLines = () =>
  `<svg class="lines" viewBox="0 0 400 36" preserveAspectRatio="none" aria-hidden="true"><g>${[0, 1, 2].map((k) => `<path d="M${k * 200} 18 q25 -14 50 0 t50 0 t50 0 t50 0" class="g"/><path d="M${k * 200} 12 q25 10 50 0 t50 0 t50 0 t50 0"/><path d="M${k * 200} 25 q25 -8 50 0 t50 0 t50 0 t50 0"/>`).join('')}</g></svg>`;
const words = (txt) =>
  txt
    .split(' ')
    .map((w) => `<span${/^\*/.test(w) ? ' class="h"' : ''}>${esc(w.replace(/^\*/, ''))}</span>`)
    .join(' ');
const band = (dir, items) =>
  `<div class="row" data-dir="${dir}" aria-hidden="true">${Array(3)
    .fill(items.map(([w, c], i) => `<span class="${c}">${esc(w)}</span>`).join(' · '))
    .join(' · ')}</div>`;

write(
  '/',
  page({
    url: '/',
    tab: '/',
    home: true,
    title: 'Engine³ · map visuals onto any LED volume',
    desc: 'Engine³ maps visuals onto every screen of an LED volume from a single PC.',
    body: `
<div class="hero-scroll" data-stop data-nofit>
<section class="hero" aria-label="Engine³">
  <canvas data-scene="hero" aria-hidden="true"></canvas>
  <div class="wrap">
    <h1>ENGINE<sup>3</sup></h1>
    <p class="lead">Engine³ maps visuals onto every screen of an LED volume from a single PC.</p>
    <div class="btns">${dlButton()}<a class="btn" href="/docs/">Read the docs</a></div>
    <div class="meta">Windows 10 and 11 · Updates itself · Latest release <span data-date>${PUBLISHED}</span></div>
  </div>
  <div class="readout mono" aria-hidden="true"></div>
  <!-- the next section, shown on the cube's back wall. Scrolling walks into the cube until it fills the window. -->
  <div class="wall-panel" data-wall-panel data-chapter="The canvas"><div class="wrap"><div class="split">
  <div class="rev">
    <span class="label">01 · The canvas</span>
    <h2>The volume is one canvas</h2>
    <p>Engine³ treats every surface of the volume as one canvas folded into its shape. A picture on one wall can carry on round a corner onto the next wall or down onto the floor, and 360 content fills every surface from where people stand.</p>
    <p>Each display only has to be told which surface it is and which way up it sits. The Help tab has a room check that walks through each screen with a test pattern and fixes rotation and mirroring as you answer.</p>
  </div>
  <div class="vis" data-hover><canvas class="fill" data-scene="fold" aria-label="Walls, a floor and a ceiling folding from a flat canvas into 3D as the page scrolls"></canvas><span class="label">Flat canvas → volume</span><span class="label r">FOLD 00°</span></div>
</div></div></div>
</section>
</div>

<div class="ticker">
  ${band('l', [
    ['360 video', ''],
    ['Slides', 'o'],
    ['Web pages', ''],
    ['Visuals', 'h'],
    ['3D models', 'o'],
    ['Cameras', ''],
  ])}
  ${band('r', [
    ['Screen capture', 'o'],
    ['Text', ''],
    ['Colours', 'o'],
    ['Volume pages', 'h'],
    ['GLSL', ''],
    ['YouTube', 'o'],
  ])}
</div>


<section class="statement" data-stop aria-label="Summary"><canvas class="behind" data-scene="waves" aria-hidden="true"></canvas><div class="wrap">
  <p class="lit">${words('Engine³ runs all the *screens of an LED volume as one *canvas from a single PC, and you can control it from a phone or tablet.')}</p>
</div></section>

<section class="tour" data-stop data-nofit data-chapter="The app" aria-label="Screenshots of the app">
  <div class="stick">
    <div class="track">
      <div class="intro rev">
        <span class="label">02 · The app</span>
        <h2>One window for the whole volume</h2>
        <p>The control panel holds the library on the left, the canvas in the middle and the settings for whatever is selected on the right. The tabs along the top don't move when you switch between them.</p>
        <p class="mono label">Scroll to look through it →</p>
      </div>
${SHOTS.map(
  ([f, bar, t, d], i) => `      <figure class="slide">
        <div class="frame"><div class="bar"><i></i><i></i><i></i><span>${esc(bar)}</span></div><img src="${asset['shots/' + f + '.webp']}" alt="Engine³ ${esc(t.toLowerCase())}: ${esc(d)}" width="1440" height="900" loading="lazy" decoding="async"></div>
        <figcaption class="cap"><b>${String(i + 1).padStart(2, '0')}</b><h3>${esc(t)}</h3><p>${esc(d)}</p></figcaption>
      </figure>`,
).join('\n')}
    </div>
    <div class="rail" aria-hidden="true">${SHOTS.map(() => '<i></i>').join('')}<b>01 / ${String(SHOTS.length).padStart(2, '0')}</b></div>
  </div>
</section>


<section class="band deck" data-stop data-chapter="Features" aria-label="What Engine³ does"><div class="wrap">
  <div class="head"><div><span class="label">03 · Features</span><h2>What it does</h2></div><p>The main things Engine³ does, in no particular order.</p></div>
  <ol class="cards" data-fx="settle">
${FEATURES.map(([name, d], i) => `    <li class="card">${cardLines()}<b>${String(i + 1).padStart(2, '0')}</b><h3>${esc(name)}</h3><p>${esc(d)}</p></li>`).join('\n')}
  </ol>
</div></section>

<div class="band dark" data-stop data-chapter="Content"><div class="wrap">
  <div class="head"><div><span class="label">04 · Content</span><h2>What it plays</h2></div><p>Drop files into the library or add them with + Add. Every kind of content is a layer, and layers stack like they do in an image editor.</p></div>
  <div class="grid" data-fx="tilt">
${LAYER_HELP.map(([id, title, d]) => `    <div class="cell rev" data-hover><span class="tag t-${id}">${KIND_TAG[id]}</span><canvas data-icon="${id}" aria-hidden="true"></canvas><h3>${esc(title)}</h3><p>${esc(d)}</p></div>`).join('\n')}
    <div class="cell rev"><span class="tag">More</span><h3>And the rest</h3><p>PowerPoint decks play on a PC that doesn't have PowerPoint. There is sample content to try, and deleted content can be put back for 30 days.</p><p><a href="/docs/content/">Everything it plays</a></p></div>
  </div>
  <div class="head"></div>
</div></div>

<div class="band" data-stop data-chapter="Layouts"><div class="wrap">
  <div class="head"><div><span class="label">05 · Layouts</span><h2>Any shape of volume</h2></div><p>These layouts are built in. Any other arrangement of screens can be drawn in Settings, and the canvas opens one window for each group of displays that touch.</p></div>
  <div class="rooms" data-fx="swing">
    <div class="room rev" data-hover><div class="vis"><canvas class="fill" data-scene="cube" aria-hidden="true"></canvas></div><div class="txt"><h3>Room</h3><p>A room with walls, a floor and a ceiling. Content can run round the corners onto any surface.</p></div></div>
    <div class="room rev" data-hover><div class="vis"><canvas class="fill" data-scene="curved" aria-hidden="true"></canvas></div><div class="txt"><h3>Curved wall</h3><p>A curved wall across one or more outputs, with or without a floor and ceiling.</p></div></div>
    <div class="room rev" data-hover><div class="vis"><canvas class="fill" data-scene="desk" aria-hidden="true"></canvas></div><div class="txt"><h3>Multi-monitor</h3><p>Screens in a row, such as monitors on a desk. It is useful for making content before it goes onto the volume.</p></div></div>
  </div>
  <div class="head"></div>
</div></div>

<div class="band dark" data-stop data-chapter="Visuals"><div class="wrap"><div class="split flip">
  <div class="vis" data-hover><canvas class="fill" data-scene="nodes" aria-label="Boxes in the node editor passing values along wires to a moving pattern"></canvas><span class="label">Node editor</span></div>
  <div class="rev">
    <span class="label">06 · Visuals</span>
    <h2>Make your own visuals</h2>
    <p>The node editor builds moving generative art from connected boxes: noise, shapes, warps, colour and time. Each box shows a small picture of what it is making, so you can see where a look comes from.</p>
    <p>Code boxes take GLSL for anything the boxes don't cover. Errors are explained in plain words with a button that jumps to the line.</p>
  </div>
</div></div></div>

<div class="band" data-stop data-chapter="Shows"><div class="wrap"><div class="split">
  <div class="rev">
    <span class="label">07 · Shows</span>
    <h2>Run a show</h2>
    <p>Save what is on the canvas as a session and come back to it later. Each save keeps the previous version, so an earlier one can be opened from History.</p>
    <p>Cue lists split a session into steps, with a fade or a cut between them, and can move on by themselves after a set time. Run them from the control panel, the keyboard, or a phone or tablet on the same network.</p>
  </div>
  <div class="cuewrap">
    <ol class="cues" aria-label="An example cue list">
      <li><span class="n">01</span><span>Welcome title over the aurora</span><span class="k">2 LAYERS</span><span class="bar"></span></li>
      <li><span class="n">02</span><span>Slides for the talk</span><span class="k">1 LAYER</span><span class="bar"></span></li>
      <li><span class="n">03</span><span>Ocean at dusk on every surface</span><span class="k">1 LAYER</span><span class="bar"></span></li>
      <li><span class="n">04</span><span>Live camera on the back wall</span><span class="k">2 LAYERS</span><span class="bar"></span></li>
      <li><span class="n">05</span><span>Test pattern</span><span class="k">1 LAYER</span><span class="bar"></span></li>
    </ol>
  </div>
</div></div></div>

<div class="ticker">
  ${band('r', [
    ['Undo everything', ''],
    ['Room check', 'o'],
    ['Session history', ''],
    ['Recently deleted', 'o'],
    ['Network remote', 'h'],
    ['Updates itself', 'o'],
  ])}
</div>

<div class="lines-band" aria-hidden="true"><canvas data-scene="waves"></canvas></div>

<div class="closing" data-chapter="Download"><div class="wrap">
  <span class="label">08 · Get it</span>
  <h2 class="big">DOWNLOAD</h2>
  <p class="lead">Engine³ runs on Windows 10 and Windows 11, 64-bit. It comes as a zip file and runs from the folder you extract it to, with no installer.</p>
  <div class="btns">${dlButton()}<a class="btn" href="/download/">Older versions and notes</a></div>
  <ol class="close-steps">
    <li><b>Download the zip file</b><span class="mono" data-file>${esc(ZIP)}</span></li>
    <li><b>Extract it to a folder you can write to</b>Documents works. Program Files does not, because Engine³ saves its updates into its own folder.</li>
    <li><b>Double-click ${EXE}</b>Then choose your layout in Settings and select Open canvas.</li>
  </ol>
  <div class="end">
    <span class="mark"><img src="${asset['logo.svg']}" alt="" width="18" height="18">ENGINE³ <span data-ver>${VER}</span></span>
    <span>Latest release <span data-date>${PUBLISHED}</span></span>
    <span class="sp"></span>
    <a href="/docs/">Docs</a>
    <a href="https://github.com/${REPO}">Source on GitHub</a>
    <span>Made by Harry Smith</span>
  </div>
</div></div>

<canvas class="scene-art" data-scene-art aria-hidden="true"></canvas>
<div class="scene-track" data-scene-track aria-hidden="true"></div>
`,
  }),
);

// ---------- download ----------
write(
  '/download/',
  page({
    url: '/download/',
    tab: '/download/',
    title: 'Download Engine³ for Windows',
    desc: 'Download the latest version of Engine³ for Windows 10 and Windows 11.',
    body: `
<div class="wrap">
  <div class="dlbox">
    <div>
      <span class="label">Latest version</span>
      <h1 class="mono">ENGINE³ <span data-ver>${VER}</span></h1>
      <dl class="facts">
        <dt>File</dt><dd data-file>${esc(ZIP)}</dd>
        <dt>Size</dt><dd data-size>about 160 MB</dd>
        <dt>Released</dt><dd data-date>${PUBLISHED}</dd>
        <dt>System</dt><dd>Windows 10 or 11, 64-bit</dd>
      </dl>
      <div class="btns">${dlButton()}</div>
    </div>
    <div class="vis" data-hover><canvas class="fill" data-scene="cube" aria-hidden="true"></canvas></div>
  </div>

  <div class="docs flat-docs">
    <nav class="side" aria-label="On this page"><a href="#requirements" class="on">Requirements</a><a href="#install">Installing on Windows</a><a href="#warning">Windows SmartScreen</a><a href="#updates">Updating</a><a href="#changes">What changed</a><a href="#older">Older versions</a></nav>
    <div class="doc">
      <section id="requirements"><h2>Requirements</h2>
        <p>Engine³ runs on Windows 10 and Windows 11, 64-bit. Before installing, update your graphics drivers and install any available Windows updates.</p>
      </section>
      <section id="install"><h2>Installing on Windows</h2>
        <ol class="big">
          <li><span><b>Download the zip file</b>The download button on this page always links to the latest release.</span></li>
          <li><span><b>Extract the zip file</b>Extract it to a folder your user account can write to, such as Documents or the Desktop. Do not extract it into Program Files. Engine³ saves its updates into its own folder and cannot do that there.</span></li>
          <li><span><b>Start Engine³</b>Double-click ${EXE} in the extracted folder. The control panel opens. To set up your screens, open Settings. See <a href="/docs/">Getting started</a> for the full steps.</span></li>
        </ol>
        <p>There is no installer and administrator rights are not needed. Engine³ runs from the folder you extracted it to.</p>
      </section>
      <section id="warning"><h2>Windows SmartScreen</h2>
        <div class="note"><p>Engine³ is not code signed yet. The first time you start a new download, Windows may show a dialog that says Windows protected your PC. Select More info, then Run anyway. This is needed once for each download.</p></div>
        <p>If your antivirus software quarantines ${EXE}, check that the zip file was downloaded from this site or from the GitHub releases page. Then report the file to your antivirus vendor as a false positive.</p>
      </section>
      <section id="updates"><h2>Updating</h2>
        <p>Engine³ checks for updates by itself. To check manually, open Settings &gt; Updates and select Check for updates. The same page shows which version is installed.</p>
        <p>When an update has downloaded, an update button appears in the top bar of the control panel. Most updates are applied by reloading the control panel. Larger updates restart Engine³. Each update is verified against its SHA-256 hash before it is installed.</p>
      </section>
      <section id="changes"><h2>What changed in ${VER}</h2>
        <p>${esc(latest.notes || 'See the release notes on GitHub.')}</p>
      </section>
      <section id="older"><h2>Older versions</h2>
        <table><thead><tr><th>Version</th><th>Released</th><th>Size</th><th>File</th></tr></thead>
        <tbody data-older><tr><td colspan="4"><a href="https://github.com/${REPO}/releases">All releases on GitHub</a></td></tr></tbody></table>
      </section>
    </div>
  </div>
</div>
`,
  }),
);

// ---------- docs ----------
const DOCS = [
  ['/docs/', 'Getting started'],
  ['/docs/rooms/', 'Setting up the screens'],
  ['/docs/content/', 'Content'],
  ['/docs/shows/', 'Sessions and shows'],
  ['/docs/shortcuts/', 'Shortcuts'],
  ['/docs/troubleshooting/', 'Troubleshooting'],
];
function doc(url, title, desc, html, subs = []) {
  const side = DOCS.map(
    ([u, n]) =>
      `<a href="${u}"${u === url ? ' class="on" aria-current="page"' : ''}>${esc(n)}</a>${u === url ? subs.map(([id, s]) => `<a class="sub" href="#${id}">${esc(s)}</a>`).join('') : ''}`,
  ).join('');
  write(
    url,
    page({
      url,
      tab: '/docs/',
      title: `${title} · Engine³ docs`,
      desc,
      body: `
<div class="wrap"><div class="docs">
  <nav class="side" aria-label="Docs">${side}</nav>
  <article class="doc">
    <div class="strip"><canvas class="fill" data-scene="strip" aria-hidden="true"></canvas></div>
    <span class="label">Docs</span>
    <h1>${esc(title)}</h1>
${html}
  </article>
</div></div>
`,
    }),
  );
}

doc(
  '/docs/',
  'Getting started',
  'Set up Engine³ for your screens and put your first content on them.',
  `
    <p>Engine³ runs on the PC the volume's displays are plugged into. These steps take you from a fresh install to content on the screens. The same steps are in the app's Help tab.</p>
    <ol class="big">
${GETTING_STARTED.map(([t, d]) => `      <li><span><b>${esc(t)}</b>${esc(d)}</span></li>`).join('\n')}
    </ol>
    <section><h2>Next</h2>
      <ul>
        <li><a href="/docs/rooms/">Setting up the screens</a> covers each layout and the room check.</li>
        <li><a href="/docs/content/">Content</a> covers each kind of layer and what its settings do.</li>
        <li><a href="/docs/shows/">Sessions and shows</a> covers saving, history, cue lists and the network remote.</li>
      </ul>
    </section>
`,
);

doc(
  '/docs/rooms/',
  'Setting up the screens',
  'Tell Engine³ the shape of your volume, which display is which surface, and check each one.',
  `
    <p>Settings holds the shape of the volume. Engine³ uses it to work out which part of the canvas each display shows, so it only has to be set up once for each PC.</p>
    <section id="kinds"><h2>Layouts</h2>
      <h3>Room</h3>
      <p>Walls, a floor and a ceiling, open at the front. In Settings this is Room, three walls or Room, one wall. The walls can run as one strip on one display, with the floor and ceiling on their own. The canvas is all the surfaces folded together, so content can run round the corners from wall to wall and onto the floor or ceiling.</p>
      <h3>Curved wall</h3>
      <p>A curved wall across one or more outputs, with or without a floor and ceiling. Engine³ joins the parts so the wall shows as one picture.</p>
      <h3>Multi-monitor</h3>
      <p>Screens side by side, such as monitors on a desk. It is useful for making content before it goes onto the volume.</p>
      <h3>Custom</h3>
      <p>Any other arrangement of surfaces, drawn in the screen editor in Settings.</p>
    </section>
    <section id="displays"><h2>Displays</h2>
      <p>Pick which display is which surface, or use Assign automatically, which gets most setups right. Displays that touch each other share one canvas window. A display that is not part of the volume is left alone, so the canvas never covers it.</p>
      <p>If a surface is the wrong way round, turn it with Q and E in the 3D view in Settings (Shift for 90°) or flip it. Two surfaces on one display need their own areas of that display, and Settings warns if they overlap.</p>
    </section>
    <section id="check"><h2>Check the screens</h2>
      <p>The Help tab has a room check. It shows a labelled test pattern on every surface and asks about each one in turn: whether it shows the right label, the right way up and reading normally. Answering upside down, on its side or reading backwards fixes that surface straight away. Ctrl+Z undoes any change it makes.</p>
      <p>T shows or hides the test pattern at any time.</p>
    </section>
    <section id="live"><h2>The live view</h2>
      <p>The Live view in the control panel shows the volume as it is built, with the floor below the walls and the ceiling above them, and lets you click and drag on content there as if you were standing in it.</p>
    </section>
`,
  [
    ['kinds', 'Layouts'],
    ['displays', 'Displays'],
    ['check', 'Check the screens'],
    ['live', 'The live view'],
  ],
);

doc(
  '/docs/content/',
  'Content',
  'Every kind of content Engine³ plays, and what its settings do.',
  `
    <p>Everything on the canvas is a layer. The layer at the top of the list is in front. Select a layer to see its settings on the right of the control panel. The ? button there opens the matching part of the Help tab.</p>
    <p>Settings for each layer run in the same order: what the layer is, then where it sits (Place for flat content, Aim for 360 content), then Adjust for brightness, colour and opacity. Settings that are rarely needed sit under More.</p>
${LAYER_HELP.map(
  ([id, title, d, tips]) => `    <section id="help-${id}"><h2>${esc(title)}</h2>
      <p>${esc(d)}</p>
${tips.length ? `      <ul>${tips.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
    </section>`,
).join('\n')}
    <section id="library"><h2>The library</h2>
      <p>The library lists everything in the content folder, sorted into folders by kind. Double-click an item to add it to the canvas. Deleting, renaming and moving can be undone with Ctrl+Z while the Content tab is open.</p>
      <p>Deleted content goes to Recently deleted at the bottom of the Content tab and stays there for 30 days, so it can be put back.</p>
      <p>Sample content, also in the Content tab, downloads ready-made pictures, visuals and volume pages to try.</p>
    </section>
`,
  LAYER_HELP.map(([id, t]) => ['help-' + id, t]).concat([['library', 'The library']]),
);

doc(
  '/docs/shows/',
  'Sessions and shows',
  'Save what is on the canvas, go back to earlier versions, and run a show with cue lists and the network remote.',
  `
    <section id="sessions"><h2>Sessions</h2>
      <p>A session is everything on the canvas: the layers, their settings and the cue list. Save keeps it under a name to open again later. Save as makes a copy under a new name.</p>
      <p>Each save keeps the previous version. History, next to the session list, opens any earlier version on the canvas. Press Save to keep the one you opened.</p>
    </section>
    <section id="cues"><h2>Cue lists</h2>
      <p>A cue list breaks a session into steps, each with its own layers showing. The change between steps is a fade or a cut. Step through it with the arrow keys or Page Up and Page Down, from the control panel or the canvas. Steps can also move on by themselves after a set time, and loop.</p>
    </section>
    <section id="remote"><h2>The network remote</h2>
      <p>Turn on network access in Settings and the engine shows the address to open on a phone or tablet on the same network. From the remote you can step through the cue list, open sessions, select and place layers, and send pictures and videos from the phone to the library.</p>
      <p>An online remote that works from other networks is planned. It will need a sign-in or a pairing code, and every new device will be approved on the engine PC.</p>
    </section>
    <section id="undo"><h2>Undo</h2>
      <p>Ctrl+Z undoes the last change on the tab you are on: the canvas and its layers, the library, the node editor or Settings. Ctrl+Y redoes it. Reset this layer, under a layer's settings, puts every setting of that layer back to how it started.</p>
    </section>
`,
  [
    ['sessions', 'Sessions'],
    ['cues', 'Cue lists'],
    ['remote', 'The network remote'],
    ['undo', 'Undo'],
  ],
);

doc(
  '/docs/shortcuts/',
  'Shortcuts',
  'Every keyboard shortcut in Engine³.',
  `
    <p>Shortcuts also show in the tooltips of the buttons they belong to.</p>
    <table><thead><tr><th>Keys</th><th>What it does</th><th>Where</th></tr></thead><tbody>
${SHORTCUTS.map(([k, w, where]) => `      <tr><td class="mono">${esc(k)}</td><td>${esc(w)}</td><td>${esc(where)}</td></tr>`).join('\n')}
    </tbody></table>
`,
);

doc(
  '/docs/troubleshooting/',
  'Troubleshooting',
  'Fixes for common problems with Engine³.',
  `
    <section id="warning"><h2>Windows says it protected your PC</h2>
      <p>Engine³ is not code signed yet, so Windows SmartScreen may block the first start of a new download. Select More info, then Run anyway. This is needed once for each download.</p>
    </section>
    <section id="wrong"><h2>A surface is upside down, mirrored or on the wrong screen</h2>
      <p>Run the room check in the Help tab. It fixes rotation and mirroring as you answer, and sends you to Settings if a surface is on the wrong display.</p>
    </section>
    <section id="slow"><h2>The canvas is slow</h2>
      <p>The top bar shows the frame rate. Below about 25 frames a second, Engine³ asks before adding another heavy layer such as a 360 video or a visual. Hide layers you aren't using, lower the quality setting in Settings, or close other apps that use the graphics card.</p>
    </section>
    <section id="blank"><h2>A layer shows an error or stays blank</h2>
      <p>Layers with a problem show a short explanation in the layer list and in their settings. Web pages and YouTube need an internet connection. Screen capture needs the window to stay open and not minimised. Code errors in visuals have a Line button that jumps to the problem.</p>
    </section>
    <section id="updates"><h2>Updates don't install</h2>
      <p>Engine³ needs write access to its own folder to install updates. If it was extracted into Program Files, close Engine³, move the folder to Documents and start it from there.</p>
    </section>
`,
  [
    ['warning', 'Windows warning'],
    ['wrong', 'Wrong surface'],
    ['slow', 'Slow canvas'],
    ['blank', 'Blank layers'],
    ['updates', 'Updates'],
  ],
);

// ---------- reserved for the online remote ----------
write(
  '/remote/',
  page({
    url: '/remote/',
    tab: '/remote/',
    noindex: true,
    title: 'Online remote · Engine³',
    desc: 'The Engine³ online remote.',
    body: `
<div class="wrap"><div class="center">
  <div>
    <span class="label">Online remote</span>
    <h2>Not available yet</h2>
    <p>The online remote will let you control an engine from another network. You will start a session on the engine, then join it here with a short code or by signing in. Each new device is approved on the engine PC before it can control anything.</p>
    <p>For now, use the network remote. Turn on network access in the engine's Settings and open the address it shows on a phone or tablet on the same network.</p>
    <div class="btns"><a class="btn" href="/docs/shows/#remote">How the network remote works</a></div>
  </div>
  <div class="vis" data-hover><canvas class="fill" data-scene="remote" aria-hidden="true"></canvas></div>
</div></div>
`,
  }),
);

// ---------- 404, robots, sitemap ----------
fs.writeFileSync(
  path.join(OUT, '404.html'),
  page({
    url: '/404.html',
    noindex: true,
    title: 'Page not found · Engine³',
    desc: 'This page does not exist.',
    body: `<div class="wrap"><div class="center"><div><span class="label">404</span><h2>Page not found</h2><p>There is nothing at this address. It may have moved.</p><div class="btns"><a class="btn primary" href="/">Home</a><a class="btn" href="/docs/">Docs</a></div></div><div class="vis"><canvas class="fill" data-scene="fold" aria-hidden="true"></canvas></div></div></div>`,
  }),
);
fs.writeFileSync(
  path.join(OUT, 'robots.txt'),
  `User-agent: *\nDisallow: /remote/\nDisallow: /account/\nDisallow: /api/\nSitemap: ${SITE}/sitemap.xml\n`,
);
const urls = ['/', '/download/', ...DOCS.map(([u]) => u)];
fs.writeFileSync(
  path.join(OUT, 'sitemap.xml'),
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map((u) => `  <url><loc>${SITE}${u}</loc></url>`).join('\n')}\n</urlset>\n`,
);
fs.writeFileSync(
  path.join(OUT, 'version.json'),
  JSON.stringify({ engine: VER, zip: ZIP, url: ZIP_URL, built: new Date().toISOString() }) + '\n',
);
console.log(`site built in ${path.relative(process.cwd(), OUT) || '.'}: ${urls.length + 2} pages, engine ${VER}`);
