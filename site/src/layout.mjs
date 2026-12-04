// The frame every page shares: head, header tabs and footer.

import { escapeHtml } from './html.mjs';

const SITE_TABS = [
  ['/', 'Home'],
  ['/download/', 'Download'],
  ['/docs/', 'Docs'],
  ['/remote/', 'Remote'],
];

export function layout(context, { url, title, description, body, tab, noIndex = false }) {
  const { asset, release, repo, siteUrl } = context;
  const tabs = SITE_TABS.map(
    ([href, name]) => `<a class="site-tab" href="${href}"${tab === href ? ' aria-current="page"' : ''}>${name}</a>`,
  ).join('');
  return `<!DOCTYPE html>
<html lang="en-GB" data-repo="${repo}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)}</title>
<meta name="description" content="${escapeHtml(description)}">
${noIndex ? '<meta name="robots" content="noindex">' : `<link rel="canonical" href="${siteUrl}${url}">`}
<meta name="theme-color" content="#0e0e10">
<meta property="og:title" content="${escapeHtml(title)}">
<meta property="og:description" content="${escapeHtml(description)}">
<meta property="og:type" content="website">
<link rel="icon" href="/assets/favicon.svg" type="image/svg+xml">
<link rel="stylesheet" href="${asset('site.css')}">
<script src="${asset('site.js')}" defer></script>
</head>
<body>
<a class="skip" href="#main">Skip to the content</a>
<header class="site-header"><div class="wrap">
  <a class="brand" href="/"><img src="${asset('logo.svg')}" alt="" width="22" height="22"><span class="wordmark">Engine<sup>3</sup></span></a>
  <button class="menu-button" type="button" data-menu aria-expanded="false" aria-controls="site-tabs">Menu</button>
  <nav class="site-tabs" id="site-tabs" data-site-tabs aria-label="Site">${tabs}</nav>
</div></header>
<main id="main">
${body}
</main>
<footer class="site-footer"><div class="wrap">
  <span><span class="wordmark">Engine<sup>3</sup></span> <span data-ver>${release.version}</span></span>
  <a href="https://github.com/${repo}">Source on GitHub</a>
  <a href="/docs/">Docs</a>
</div></footer>
</body>
</html>
`;
}

/** The download button, used on the home and download pages. The page script updates it from GitHub. */
export function downloadButton(release) {
  return `<a class="button primary" href="${release.zipUrl}" data-dl>Download for Windows <small>v<span data-ver>${release.version}</span> · <span data-size>zip</span></small></a>`;
}
