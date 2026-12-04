// Builds the engine3.snappie.uk website into site/dist: node site/build.mjs
//
// The docs come from the app's own Help text (source/engine/src/help.js) and the version details from latest.json,
// so the site stays in step with the app. Words for the home page are in src/content, page layouts in src/pages,
// styles in src/styles and the page scripts in src/scripts (bundled into one file with esbuild).

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build as bundle } from 'esbuild';
import { homePage } from './src/pages/home.mjs';
import { downloadPage } from './src/pages/download.mjs';
import { docsPages, DOCS_URLS } from './src/pages/docs.mjs';
import { remotePage, notFoundPage } from './src/pages/notices.mjs';

const SITE_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_DIR = path.resolve(SITE_DIR, '..');
const OUT_DIR = path.join(SITE_DIR, 'dist');
const SITE_URL = process.env.SITE_URL || 'https://engine3.snappie.uk';
const REPO = 'Snappieuk/cube-engine';
// the order matters: tokens first, then the shared frame, then each kind of page
const STYLESHEETS = ['tokens.css', 'base.css', 'home.css', 'depth.css', 'docs.css'];

fs.rmSync(OUT_DIR, { recursive: true, force: true });
fs.mkdirSync(path.join(OUT_DIR, 'assets'), { recursive: true });

// ---- assets: each gets a hash of its content in its name, so browsers can keep it for a year ----
const builtAssets = new Map();

function writeAsset(name, content) {
  const extension = path.extname(name);
  const hash = crypto.createHash('sha256').update(content).digest('hex').slice(0, 10);
  const builtName = name === 'favicon.svg' ? name : `${name.slice(0, -extension.length)}.${hash}${extension}`;
  const file = path.join(OUT_DIR, 'assets', builtName);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
  builtAssets.set(name, `/assets/${builtName}`);
}

function copyAssets(folder, prefix = '') {
  for (const entry of fs.readdirSync(folder, { withFileTypes: true })) {
    const name = path.posix.join(prefix, entry.name);
    if (entry.isDirectory()) copyAssets(path.join(folder, entry.name), name);
    else writeAsset(name, fs.readFileSync(path.join(folder, entry.name)));
  }
}

function asset(name) {
  if (!builtAssets.has(name)) throw new Error(`No asset called ${name}`);
  return builtAssets.get(name);
}

copyAssets(path.join(SITE_DIR, 'src/assets'));
writeAsset('site.css', STYLESHEETS.map((name) => fs.readFileSync(path.join(SITE_DIR, 'src/styles', name), 'utf8')).join('\n'));
const script = await bundle({
  entryPoints: [path.join(SITE_DIR, 'src/scripts/main.js')],
  bundle: true,
  format: 'iife',
  minify: true,
  target: 'es2020',
  write: false,
});
writeAsset('site.js', script.outputFiles[0].text);

// ---- what the pages are built from ----
const latest = JSON.parse(fs.readFileSync(path.join(REPO_DIR, 'latest.json'), 'utf8'));
const version = latest.engine.version;
const zipName = `CubeEngine-${version}-Windows.zip`;
const context = {
  asset,
  repo: REPO,
  siteUrl: SITE_URL,
  help: await loadHelp(),
  sampleVisuals: readSampleVisuals(),
  release: {
    version,
    zipName,
    zipUrl: `https://github.com/${REPO}/releases/download/v${version}/${zipName}`,
    published: new Date(latest.published).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }),
    notes: latest.notes,
  },
};

/** The app's Help text. It is an ES module in a folder without "type": "module", so a .mjs copy is loaded. */
async function loadHelp() {
  const copy = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'engine3-site-')), 'help.mjs');
  fs.copyFileSync(path.join(REPO_DIR, 'source/engine/src/help.js'), copy);
  return import(pathToFileURL(copy).href);
}

/** The sample visuals that have a picture in src/assets/visuals, with their names and descriptions. */
function readSampleVisuals() {
  const samplesFolder = path.join(REPO_DIR, 'samples/visuals');
  const slugOf = (name) =>
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
  return fs
    .readdirSync(samplesFolder)
    .filter((file) => file.endsWith('.cubenodes'))
    .map((file) => {
      const visual = JSON.parse(fs.readFileSync(path.join(samplesFolder, file), 'utf8'));
      return { slug: slugOf(visual.name), name: visual.name, description: visual.description || '' };
    })
    .filter((visual) => builtAssets.has(`visuals/${visual.slug}.webp`));
}

// ---- pages ----
const pages = [homePage(context), downloadPage(context), ...docsPages(context), remotePage(context), notFoundPage(context)];
for (const { url, html } of pages) {
  const file = url.endsWith('.html') ? path.join(OUT_DIR, url) : path.join(OUT_DIR, url, 'index.html');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, html);
}

const listedUrls = ['/', '/download/', ...DOCS_URLS];
fs.writeFileSync(
  path.join(OUT_DIR, 'robots.txt'),
  `User-agent: *\nDisallow: /remote/\nDisallow: /account/\nDisallow: /api/\nSitemap: ${SITE_URL}/sitemap.xml\n`,
);
fs.writeFileSync(
  path.join(OUT_DIR, 'sitemap.xml'),
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${listedUrls.map((url) => `  <url><loc>${SITE_URL}${url}</loc></url>`).join('\n')}\n</urlset>\n`,
);
console.log(`site built: ${pages.length} pages, engine ${version}`);
