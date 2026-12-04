// The docs pages. Getting started, the layer help and the shortcuts come from the app's own Help text, so the
// two always say the same thing. The rest is written here.

import { escapeHtml } from '../html.mjs';
import { layout } from '../layout.mjs';

const DOCS = [
  ['/docs/', 'Getting started'],
  ['/docs/rooms/', 'Setting up a room'],
  ['/docs/content/', 'Content'],
  ['/docs/shows/', 'Sessions and shows'],
  ['/docs/shortcuts/', 'Shortcuts'],
  ['/docs/troubleshooting/', 'Troubleshooting'],
];

export function docsPages(context) {
  const { help } = context;
  const pages = [];

  /** Adds one docs page: its side list (with links to its own sections) and its text. */
  function doc(url, title, description, html, sections = []) {
    const sideLinks = DOCS.map(([docUrl, name]) => {
      const current = docUrl === url;
      const sectionLinks = current ? sections.map(([id, label]) => `<a class="sub" href="#${id}">${escapeHtml(label)}</a>`).join('') : '';
      return `<a href="${docUrl}"${current ? ' aria-current="page"' : ''}>${escapeHtml(name)}</a>${sectionLinks}`;
    }).join('');
    const body = `
<div class="wrap"><div class="docs">
  <nav class="docs-side" aria-label="Docs">${sideLinks}</nav>
  <article class="docs-page">
    <span class="label">Docs</span>
    <h1>${escapeHtml(title)}</h1>
${html}
  </article>
</div></div>`;
    pages.push({ url, html: layout(context, { url, tab: '/docs/', title: `${title} · Engine³ docs`, description, body }) });
  }

  doc(
    '/docs/',
    'Getting started',
    'Set up Engine³ for your room and put your first content on the screens.',
    `
      <p>Engine³ runs on the PC the room's displays are plugged into. These steps take you from a fresh install to content on the screens. The same steps are in the app's Help tab.</p>
      <ol class="steps">
  ${help.GETTING_STARTED.map(([t, d]) => `      <li><span><b>${escapeHtml(t)}</b>${escapeHtml(d)}</span></li>`).join('\n')}
      </ol>
      <section><h2>Next</h2>
        <ul>
          <li><a href="/docs/rooms/">Setting up a room</a> covers each kind of room and the room check.</li>
          <li><a href="/docs/content/">Content</a> covers each kind of layer and what its settings do.</li>
          <li><a href="/docs/shows/">Sessions and shows</a> covers saving, history, cue lists and the network remote.</li>
        </ul>
      </section>
  `,
  );

  doc(
    '/docs/rooms/',
    'Setting up a room',
    'Tell Engine³ the shape of your room, which display is which surface, and check each one.',
    `
      <p>Settings holds the shape of the room. Engine³ uses it to work out which part of the canvas each display shows, so it only has to be set up once for each PC.</p>
      <section id="kinds"><h2>Kinds of room</h2>
        <h3>The cube</h3>
        <p>Three walls, a floor and a ceiling, open at the front. In Settings this is the Half-cube layout. The left, back and right walls run as one strip on one display, and the floor and ceiling each have their own. The canvas is all five surfaces folded together, so content can run round the corners from wall to wall and onto the floor or ceiling.</p>
        <h3>Curved wall</h3>
        <p>A curved wall split into Wall L and Wall R outputs, with a floor and ceiling. Engine³ joins the two halves so the wall shows as one picture.</p>
        <h3>A row of screens</h3>
        <p>Monitors side by side. Good for a desk where you build content before taking it into the room.</p>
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
        <p>The Live view in the control panel shows the room as it is built, with the floor below the walls and the ceiling above them, and lets you click and drag on content there as if you were in the room.</p>
      </section>
  `,
    [
      ['kinds', 'Kinds of room'],
      ['displays', 'Displays'],
      ['check', 'Check the room'],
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
  ${help.LAYER_HELP.map(
    ([id, title, d, tips]) => `    <section id="help-${id}"><h2>${escapeHtml(title)}</h2>
        <p>${escapeHtml(d)}</p>
  ${tips.length ? `      <ul>${tips.map((x) => `<li>${escapeHtml(x)}</li>`).join('')}</ul>` : ''}
      </section>`,
  ).join('\n')}
      <section id="library"><h2>The library</h2>
        <p>The library lists everything in the content folder, sorted into folders by kind. Double-click an item to add it to the canvas. Deleting, renaming and moving can be undone with Ctrl+Z while the Content tab is open.</p>
        <p>Deleted content goes to Recently deleted at the bottom of the Content tab and stays there for 30 days, so it can be put back.</p>
        <p>Sample content, also in the Content tab, downloads ready-made pictures, visuals and cube builds to try.</p>
      </section>
  `,
    help.LAYER_HELP.map(([id, t]) => ['help-' + id, t]).concat([['library', 'The library']]),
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
  ${help.SHORTCUTS.map(([k, w, where]) => `      <tr><td class="mono">${escapeHtml(k)}</td><td>${escapeHtml(w)}</td><td>${escapeHtml(where)}</td></tr>`).join('\n')}
      </tbody></table>
  `,
  );

  doc(
    '/docs/troubleshooting/',
    'Troubleshooting',
    'Fixes for common problems with Engine³.',
    `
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
  `,
    [
      ['warning', 'Windows warning'],
      ['wrong', 'Wrong surface'],
      ['slow', 'Slow canvas'],
      ['blank', 'Blank layers'],
      ['updates', 'Updates'],
    ],
  );

  return pages;
}

export const DOCS_URLS = DOCS.map(([url]) => url);
