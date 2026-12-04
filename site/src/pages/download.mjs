// The download page: the newest version, how to install it, and older versions (filled in from GitHub).

import { escapeHtml } from '../html.mjs';
import { layout, downloadButton } from '../layout.mjs';

export function downloadPage(context) {
  const { release, repo } = context;
  const body = `
<div class="wrap">
  <div class="download-box">
    <div>
      <span class="label">Latest version</span>
      <h1>Engine³ <span data-ver>${release.version}</span></h1>
      <dl class="facts">
        <dt>File</dt><dd data-file>${escapeHtml(release.zipName)}</dd>
        <dt>Size</dt><dd data-size>about 160 MB</dd>
        <dt>Released</dt><dd data-date>${release.published}</dd>
        <dt>System</dt><dd>Windows 10 or 11, 64-bit</dd>
      </dl>
      <div class="button-row">${downloadButton(release)}</div>
    </div>
    <div class="drawing"><canvas data-room="cube" aria-hidden="true"></canvas></div>
  </div>

  <div class="docs">
    <nav class="docs-side" aria-label="On this page"><a href="#install">Install</a><a href="#warning">Windows warning</a><a href="#updates">Updates</a><a href="#changes">What changed</a><a href="#older">Older versions</a></nav>
    <div class="docs-page">
      <section id="install"><h2>Install</h2>
        <ol class="steps">
          <li><span><b>Download the zip</b>The button above always points at the newest release.</span></li>
          <li><span><b>Unzip it somewhere your account can write to</b>Documents or the desktop are fine. Avoid Program Files, because the app writes its own updates into its folder.</span></li>
          <li><span><b>Run Cube Engine.exe</b>The control panel opens. Set up the room in Settings. The docs cover the rest.</span></li>
        </ol>
      </section>
      <section id="warning"><h2>If Windows shows a warning</h2>
        <div class="callout"><p>Engine³ isn't code signed yet, so the first time you run it Windows may show a blue box saying Windows protected your PC. Choose More info, then Run anyway. You only have to do this once for each download.</p></div>
        <p>If your antivirus removes the file, check that the zip came from this site or the GitHub releases page, then report it to your antivirus as a false positive.</p>
      </section>
      <section id="updates"><h2>Updates</h2>
        <p>The app checks for updates itself. Settings &gt; Updates shows the version you have and has a Check for updates button. When an update is ready, a button in the top bar applies it. Most updates only need a reload. Bigger ones restart the app.</p>
        <p>Every update is checked against its SHA-256 hash before it is used.</p>
      </section>
      <section id="changes"><h2>What changed in ${release.version}</h2>
        <p>${escapeHtml(release.notes || 'See the release notes on GitHub.')}</p>
      </section>
      <section id="older"><h2>Older versions</h2>
        <table><thead><tr><th>Version</th><th>Released</th><th>Size</th><th>File</th></tr></thead>
        <tbody data-older><tr><td colspan="4"><a href="https://github.com/${repo}/releases">All releases on GitHub</a></td></tr></tbody></table>
      </section>
    </div>
  </div>
</div>`;
  return {
    url: '/download/',
    html: layout(context, {
      url: '/download/',
      tab: '/download/',
      title: 'Download Engine³ for Windows',
      description: 'Download the latest version of Engine³ for Windows. The app updates itself after the first install.',
      body,
    }),
  };
}
