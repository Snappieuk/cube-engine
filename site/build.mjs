// Builds the engine3.snappie.uk website into site/dist: node site/build.mjs
// The docs come from the app's own Help text (source/engine/src/help.js) and the download details from latest.json,
// so the site stays in step with the app. The page also asks GitHub for the newest release when it loads.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import os from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';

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
const ZIP = `CubeEngine-${VER}-Windows.zip`;
const ZIP_URL = `https://github.com/${REPO}/releases/download/v${VER}/${ZIP}`;
const PUBLISHED = new Date(latest.published).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// assets get a content hash in their name so they can be cached for a year
fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(path.join(OUT, 'assets'), { recursive: true });
const asset = {};
for (const f of fs.readdirSync(path.join(HERE, 'src/assets'))) {
  const buf = fs.readFileSync(path.join(HERE, 'src/assets', f));
  const ext = path.extname(f), base = path.basename(f, ext);
  const name = f === 'favicon.svg' ? f : `${base}.${crypto.createHash('sha256').update(buf).digest('hex').slice(0, 10)}${ext}`;
  fs.writeFileSync(path.join(OUT, 'assets', name), buf);
  asset[f] = '/assets/' + name;
}

const TABS = [['/', 'Home'], ['/download/', 'Download'], ['/docs/', 'Docs'], ['/remote/', 'Remote']];
function page({ url, title, desc, body, tab, noindex }) {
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

const KIND_TAG = { pano: '360', flat: 'Media', slides: 'Slides', web: 'Web', cube: 'Cube', model: '3D', visual: 'Visual', text: 'Text', colour: 'Colour', camera: 'Camera', screen: 'Screen' };
const dlButton = (cls = 'primary') => `<a class="btn ${cls}" href="${ZIP_URL}" data-dl>Download for Windows <small>v<span data-ver>${VER}</span> · <span data-size>zip</span></small></a>`;

// ---------- home ----------
write('/', page({
  url: '/', tab: '/', title: 'Engine³ · content engine for immersive rooms',
  desc: 'Engine³ plays content across every surface of an immersive room: the wall, floor and ceiling of a half-cube LED room, a curved wall or a row of monitors.',
  body: `
<section class="hero" aria-label="Engine³">
  <canvas data-scene="hero" aria-hidden="true"></canvas>
  <div class="wrap">
    <h1>ENGINE<sup>3</sup></h1>
    <p class="lead">Plays content across every surface of an immersive room. The wall, floor and ceiling of a half-cube LED room, a curved wall, or a row of monitors on a desk.</p>
    <div class="btns">${dlButton()}<a class="btn" href="/docs/">Read the docs</a></div>
    <div class="meta">Windows 10 and 11 · Updates itself · Latest release <span data-date>${PUBLISHED}</span></div>
  </div>
  <div class="readout mono" aria-hidden="true"></div>
</section>

<div class="band"><div class="wrap"><div class="split">
  <div>
    <span class="label">01 · The canvas</span>
    <h2>The room is one canvas</h2>
    <p>Engine³ treats the ceiling, wall and floor as one surface folded into the room. A picture placed on the wall can carry on over the edge onto the floor, and 360 content fills every surface from where people stand.</p>
    <p>Each display only has to be told which surface it is and which way up it sits. The Help tab has a room check that walks through each screen with a test pattern and fixes rotation and mirroring as you answer.</p>
  </div>
  <div class="vis" data-hover><canvas class="fill" data-scene="fold" aria-label="The ceiling, wall and floor folding from a flat canvas into the room"></canvas><span class="label">Flat canvas ↔ room</span></div>
</div></div></div>

<div class="band dark"><div class="wrap">
  <div class="head"><div><span class="label">02 · Content</span><h2>What it plays</h2></div><p>Drop files into the library or add them with + Add. Every kind of content is a layer, and layers stack like they do in an image editor.</p></div>
  <div class="grid">
${LAYER_HELP.map(([id, title, d]) => `    <div class="cell" data-hover><span class="tag t-${id}">${KIND_TAG[id]}</span><canvas data-icon="${id}" aria-hidden="true"></canvas><h3>${esc(title)}</h3><p>${esc(d)}</p></div>`).join('\n')}
    <div class="cell"><span class="tag">More</span><h3>And the rest</h3><p>Igloo games, PowerPoint decks drawn without PowerPoint, sample content to try, and a library bin that keeps deleted content for 30 days.</p><p><a href="/docs/content/">Everything it plays</a></p></div>
  </div>
  <div class="head"></div>
</div></div>

<div class="band"><div class="wrap">
  <div class="head"><div><span class="label">03 · Rooms</span><h2>Built for real rooms</h2></div><p>One app for every room you work in. Settings holds the shape of the room, and the canvas opens one window for each group of displays.</p></div>
  <div class="rooms">
    <div class="room" data-hover><div class="vis"><canvas class="fill" data-scene="halfcube" aria-hidden="true"></canvas></div><div class="txt"><h3>Half-cube LED room</h3><p>A wall, floor and ceiling fed as three HDMI inputs from an LED processor such as the NovaStar H9.</p></div></div>
    <div class="room" data-hover><div class="vis"><canvas class="fill" data-scene="curved" aria-hidden="true"></canvas></div><div class="txt"><h3>Curved wall</h3><p>A curved wall split into left and right outputs, with a floor and ceiling of its own.</p></div></div>
    <div class="room" data-hover><div class="vis"><canvas class="fill" data-scene="desk" aria-hidden="true"></canvas></div><div class="txt"><h3>A desk of monitors</h3><p>A row of screens, like an ultrawide between two 16:9 monitors. Handy for building content before it goes into the room.</p></div></div>
  </div>
  <div class="head"></div>
</div></div>

<div class="band dark"><div class="wrap"><div class="split flip">
  <div class="vis" data-hover><canvas class="fill" data-scene="nodes" aria-label="Boxes in the node editor passing values along wires to a moving pattern"></canvas><span class="label">Node editor</span></div>
  <div>
    <span class="label">04 · Visuals</span>
    <h2>Make your own visuals</h2>
    <p>The node editor builds moving generative art from connected boxes: noise, shapes, warps, colour and time. Each box shows a small picture of what it is making, so you can see where a look comes from.</p>
    <p>Code boxes take GLSL for anything the boxes don't cover. Errors are explained in plain words with a button that jumps to the line.</p>
  </div>
</div></div></div>

<div class="band"><div class="wrap"><div class="split">
  <div>
    <span class="label">05 · Shows</span>
    <h2>Run a show</h2>
    <p>Save what is on the canvas as a session and come back to it later. Each save keeps the previous version, so an earlier one can be opened from History.</p>
    <p>Cue lists split a session into steps, with a fade or a cut between them, and can move on by themselves after a set time. Run them from the control panel, the keyboard, or a phone or tablet on the same network.</p>
  </div>
  <div class="cuewrap">
    <ol class="cues" aria-label="An example cue list">
      <li><span class="n">01</span><span>Welcome title over the beach 360</span><span class="k">2 LAYERS</span><span class="bar"></span></li>
      <li><span class="n">02</span><span>Slides: the half-cube room</span><span class="k">1 LAYER</span><span class="bar"></span></li>
      <li><span class="n">03</span><span>Ocean at dusk on every surface</span><span class="k">1 LAYER</span><span class="bar"></span></li>
      <li><span class="n">04</span><span>Live camera on the wall</span><span class="k">2 LAYERS</span><span class="bar"></span></li>
      <li><span class="n">05</span><span>Igloo games launcher</span><span class="k">1 LAYER</span><span class="bar"></span></li>
    </ol>
  </div>
</div></div></div>

<div class="band dark"><div class="wrap">
  <div class="head"><div><span class="label">06 · Get it</span><h2>Download</h2></div><p>One zip for Windows. After the first install the app keeps itself up to date.</p></div>
  <ol class="steps">
    <li><b>Download the zip.</b> ${esc(ZIP)} from the download page.</li>
    <li><b>Unzip it somewhere you can write to.</b> Documents is fine. Program Files is not, because the app updates its own files.</li>
    <li><b>Run Cube Engine.exe.</b> Then pick your room in Settings and press Open canvas.</li>
  </ol>
  <div class="btns">${dlButton()}<a class="btn" href="/download/">Older versions and notes</a></div>
  <div class="head"></div>
</div></div>
`,
}));

// ---------- download ----------
write('/download/', page({
  url: '/download/', tab: '/download/', title: 'Download Engine³ for Windows',
  desc: 'Download the latest version of Engine³ for Windows. The app updates itself after the first install.',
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
    <div class="vis" data-hover><canvas class="fill" data-scene="halfcube" aria-hidden="true"></canvas></div>
  </div>

  <div class="docs flat-docs">
    <nav class="side" aria-label="On this page"><a href="#install" class="on">Install</a><a href="#warning">Windows warning</a><a href="#updates">Updates</a><a href="#changes">What changed</a><a href="#older">Older versions</a></nav>
    <div class="doc">
      <section id="install"><h2>Install</h2>
        <ol class="big">
          <li><span><b>Download the zip</b>Use the button above. It always points at the newest release.</span></li>
          <li><span><b>Unzip it somewhere your account can write to</b>Documents or the desktop are fine. Avoid Program Files, because the app writes its own updates into its folder.</span></li>
          <li><span><b>Run Cube Engine.exe</b>The control panel opens. Settings is where you set up the room. The docs cover the rest.</span></li>
        </ol>
      </section>
      <section id="warning"><h2>If Windows shows a warning</h2>
        <div class="note"><p>Engine³ isn't code signed yet, so the first time you run it Windows may show a blue box saying Windows protected your PC. Choose More info, then Run anyway. You only have to do this once for each download.</p></div>
        <p>If your antivirus removes the file, check that the zip came from this site or the GitHub releases page, then report it to your antivirus as a false positive.</p>
      </section>
      <section id="updates"><h2>Updates</h2>
        <p>The app checks for updates itself. Settings &gt; Updates shows the version you have and has a Check for updates button. When an update is ready, a button in the top bar applies it. Most updates only need a reload. Bigger ones restart the app.</p>
        <p>Every update is checked against its SHA-256 hash before it is used.</p>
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
}));

// ---------- docs ----------
const DOCS = [
  ['/docs/', 'Getting started'],
  ['/docs/rooms/', 'Setting up a room'],
  ['/docs/content/', 'Content'],
  ['/docs/shows/', 'Sessions and shows'],
  ['/docs/shortcuts/', 'Shortcuts'],
  ['/docs/troubleshooting/', 'Troubleshooting'],
];
function doc(url, title, desc, html, subs = []) {
  const side = DOCS.map(([u, n]) => `<a href="${u}"${u === url ? ' class="on" aria-current="page"' : ''}>${esc(n)}</a>${u === url ? subs.map(([id, s]) => `<a class="sub" href="#${id}">${esc(s)}</a>`).join('') : ''}`).join('');
  write(url, page({ url, tab: '/docs/', title: `${title} · Engine³ docs`, desc, body: `
<div class="wrap"><div class="docs">
  <nav class="side" aria-label="Docs">${side}</nav>
  <article class="doc">
    <div class="strip"><canvas class="fill" data-scene="strip" aria-hidden="true"></canvas></div>
    <span class="label">Docs</span>
    <h1>${esc(title)}</h1>
${html}
  </article>
</div></div>
` }));
}

doc('/docs/', 'Getting started', 'Set up Engine³ for your room and put your first content on the screens.', `
    <p>Engine³ runs on the PC the room's displays are plugged into. These steps take you from a fresh install to content on the screens. The same steps are in the app's Help tab.</p>
    <ol class="big">
${GETTING_STARTED.map(([t, d]) => `      <li><span><b>${esc(t)}</b>${esc(d)}</span></li>`).join('\n')}
    </ol>
    <section><h2>Next</h2>
      <ul>
        <li><a href="/docs/rooms/">Setting up a room</a> covers each kind of room and the room check.</li>
        <li><a href="/docs/content/">Content</a> covers each kind of layer and what its settings do.</li>
        <li><a href="/docs/shows/">Sessions and shows</a> covers saving, history, cue lists and the network remote.</li>
      </ul>
    </section>
`);

doc('/docs/rooms/', 'Setting up a room', 'Tell Engine³ the shape of your room, which display is which surface, and check each one.', `
    <p>Settings holds the shape of the room. Engine³ uses it to work out which part of the canvas each display shows, so it only has to be set up once for each PC.</p>
    <section id="kinds"><h2>Kinds of room</h2>
      <h3>Half-cube</h3>
      <p>A wall with a floor and a ceiling, each fed as its own HDMI input, for example from a NovaStar H9 LED processor. The canvas is the three surfaces folded together, so content can run from the wall onto the floor or ceiling.</p>
      <h3>Curved wall</h3>
      <p>A curved wall split into Wall L and Wall R outputs, with a floor and ceiling. Engine³ joins the two halves so the wall shows as one picture.</p>
      <h3>A row of screens</h3>
      <p>Monitors side by side, such as an ultrawide between two 16:9 screens. Good for a desk where you build content before taking it into the room.</p>
      <h3>Custom</h3>
      <p>Any other arrangement of surfaces, drawn in the room editor in Settings.</p>
    </section>
    <section id="displays"><h2>Displays</h2>
      <p>Pick which display is which surface, or use Assign automatically, which gets most setups right. Displays that touch each other share one canvas window. A display that is not part of the room is left alone, so the canvas never covers it.</p>
      <p>If a surface is the wrong way round, turn it with Q and E in the room view (Shift for 90°) or flip it. Two surfaces on one display need their own areas of that display, and Settings warns if they overlap.</p>
    </section>
    <section id="check"><h2>Check the room</h2>
      <p>The Help tab has a room check. It shows a labelled test pattern on every surface and asks about each one in turn: whether it shows the right label, the right way up and reading normally. Answering upside down, on its side or reading backwards fixes that surface straight away. Ctrl+Z undoes any change it makes.</p>
      <p>T shows or hides the test pattern at any time.</p>
    </section>
    <section id="live"><h2>The live view</h2>
      <p>The Live view in the control panel shows the room as it is built, with the floor below the wall and the ceiling above it, and lets you click and drag on content there as if you were in the room.</p>
    </section>
`, [['kinds', 'Kinds of room'], ['displays', 'Displays'], ['check', 'Check the room'], ['live', 'The live view']]);

doc('/docs/content/', 'Content', 'Every kind of content Engine³ plays, and what its settings do.', `
    <p>Everything on the canvas is a layer. The layer at the top of the list is in front. Select a layer to see its settings on the right of the control panel. The ? button there opens the matching part of the Help tab.</p>
    <p>Settings for each layer run in the same order: what the layer is, then where it sits (Place for flat content, Aim for 360 content), then Adjust for brightness, colour and opacity. Settings that are rarely needed sit under More.</p>
${LAYER_HELP.map(([id, title, d, tips]) => `    <section id="help-${id}"><h2>${esc(title)}</h2>
      <p>${esc(d)}</p>
${tips.length ? `      <ul>${tips.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
    </section>`).join('\n')}
    <section id="library"><h2>The library</h2>
      <p>The library lists everything in the content folder, sorted into folders by kind. Double-click an item to add it to the canvas. Deleting, renaming and moving can be undone with Ctrl+Z while the Content tab is open.</p>
      <p>Deleted content goes to Recently deleted at the bottom of the Content tab and stays there for 30 days, so it can be put back.</p>
      <p>Sample content, also in the Content tab, downloads ready-made pictures, visuals, cube builds and the Igloo games launcher to try.</p>
    </section>
`, LAYER_HELP.map(([id, t]) => ['help-' + id, t]).concat([['library', 'The library']]));

doc('/docs/shows/', 'Sessions and shows', 'Save what is on the canvas, go back to earlier versions, and run a show with cue lists and the network remote.', `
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
`, [['sessions', 'Sessions'], ['cues', 'Cue lists'], ['remote', 'The network remote'], ['undo', 'Undo']]);

doc('/docs/shortcuts/', 'Shortcuts', 'Every keyboard shortcut in Engine³.', `
    <p>Shortcuts also show in the tooltips of the buttons they belong to.</p>
    <table><thead><tr><th>Keys</th><th>What it does</th><th>Where</th></tr></thead><tbody>
${SHORTCUTS.map(([k, w, where]) => `      <tr><td class="mono">${esc(k)}</td><td>${esc(w)}</td><td>${esc(where)}</td></tr>`).join('\n')}
    </tbody></table>
`);

doc('/docs/troubleshooting/', 'Troubleshooting', 'Fixes for common problems with Engine³.', `
    <section id="warning"><h2>Windows says it protected your PC</h2>
      <p>Engine³ isn't code signed yet. Choose More info, then Run anyway. You only need to do this once for each download.</p>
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
      <p>The app needs to be able to write to its own folder. If it was unzipped into Program Files, move the folder to Documents and run it from there.</p>
    </section>
`, [['warning', 'Windows warning'], ['wrong', 'Wrong surface'], ['slow', 'Slow canvas'], ['blank', 'Blank layers'], ['updates', 'Updates']]);

// ---------- reserved for the online remote ----------
write('/remote/', page({
  url: '/remote/', tab: '/remote/', noindex: true, title: 'Online remote · Engine³',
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
}));

// ---------- 404, robots, sitemap ----------
fs.writeFileSync(path.join(OUT, '404.html'), page({
  url: '/404.html', noindex: true, title: 'Page not found · Engine³', desc: 'This page does not exist.',
  body: `<div class="wrap"><div class="center"><div><span class="label">404</span><h2>Page not found</h2><p>There is nothing at this address. It may have moved.</p><div class="btns"><a class="btn primary" href="/">Home</a><a class="btn" href="/docs/">Docs</a></div></div><div class="vis"><canvas class="fill" data-scene="fold" aria-hidden="true"></canvas></div></div></div>`,
}));
fs.writeFileSync(path.join(OUT, 'robots.txt'), `User-agent: *\nDisallow: /remote/\nDisallow: /account/\nDisallow: /api/\nSitemap: ${SITE}/sitemap.xml\n`);
const urls = ['/', '/download/', ...DOCS.map(([u]) => u)];
fs.writeFileSync(path.join(OUT, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map((u) => `  <url><loc>${SITE}${u}</loc></url>`).join('\n')}\n</urlset>\n`);
fs.writeFileSync(path.join(OUT, 'version.json'), JSON.stringify({ engine: VER, zip: ZIP, url: ZIP_URL, built: new Date().toISOString() }) + '\n');
console.log(`site built in ${path.relative(process.cwd(), OUT) || '.'}: ${urls.length + 2} pages, engine ${VER}`);
