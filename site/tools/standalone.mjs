// Makes one self-contained copy of the home page, with its styles, script and pictures inside it, so it can be
// opened straight from disk or sent to someone: node site/tools/standalone.mjs [output file]
// Run the build first. The real pages load these from /assets and only look right when served.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DIST_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'dist');
const OUTPUT = process.argv[2] || path.join(DIST_DIR, 'engine3-home-standalone.html');
const MIME_TYPES = { '.webp': 'image/webp', '.svg': 'image/svg+xml' };

const readAsset = (url) => fs.readFileSync(path.join(DIST_DIR, url));
const dataUrl = (url) => `data:${MIME_TYPES[path.extname(url)]};base64,${readAsset(url).toString('base64')}`;

let html = fs.readFileSync(path.join(DIST_DIR, 'index.html'), 'utf8');
html = html.replace(/<link rel="stylesheet" href="([^"]+)">/, (_, url) => `<style>\n${readAsset(url)}\n</style>`);
html = html.replace(/<script src="([^"]+)" defer><\/script>/, '<!--script-->');
const scriptUrl = /<script src="([^"]+)" defer>/.exec(fs.readFileSync(path.join(DIST_DIR, 'index.html'), 'utf8'))[1];
html = html
  .replace('<!--script-->', '')
  .replace('</body>', () => `<script>\n${String(readAsset(scriptUrl)).replace(/<\/script/g, '<\\/script')}\n</script>\n</body>`);
html = html.replace(/(src|href)="(\/assets\/[^"]+\.(?:webp|svg))"/g, (_, attribute, url) => `${attribute}="${dataUrl(url)}"`);

fs.writeFileSync(OUTPUT, html);
console.log(`${OUTPUT} (${Math.round(fs.statSync(OUTPUT).size / 1024)} KB)`);
