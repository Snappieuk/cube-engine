// Publish the current build as an update: node publish.mjs <repo checkout folder> ["what changed"]
// Writes engine/<version>.tar.gz (and shell/<version>.tar.gz when the app's own files change version) and latest.json.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
const repo = process.argv[2], notes = process.argv[3] || '';
if (!repo) { console.error('usage: node publish.mjs <repo folder> [notes]'); process.exit(1); }
const APP = 'app';
// a plain ustar archive of some files (paths relative to base)
function tar(base, files) {
  const blocks = [];
  for (const rel of files) {
    const data = fs.readFileSync(path.join(base, rel));
    const h = Buffer.alloc(512);
    let name = rel.split(path.sep).join('/'), prefix = '';
    if (name.length > 100) { const i = name.lastIndexOf('/', 155); prefix = name.slice(0, i); name = name.slice(i + 1); }
    h.write(name, 0, 100); h.write('0000644\0', 100); h.write('0000000\0', 108); h.write('0000000\0', 116);
    h.write(data.length.toString(8).padStart(11, '0') + '\0', 124); h.write('00000000000\0', 136);
    h.write('        ', 148); h.write('0', 156); h.write('ustar\0', 257); h.write('00', 263); h.write(prefix, 345, 155);
    let sum = 0; for (const b of h) sum += b; h.write(sum.toString(8).padStart(6, '0') + '\0 ', 148);
    blocks.push(h, data, Buffer.alloc((512 - (data.length % 512)) % 512));
  }
  blocks.push(Buffer.alloc(1024));
  return zlib.gzipSync(Buffer.concat(blocks), { level: 9 });
}
const walk = (dir, base = dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(path.join(dir, e.name), base) : [path.relative(base, path.join(dir, e.name))]);
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
const ev = JSON.parse(fs.readFileSync(path.join(APP, 'engine', 'version.json'), 'utf8'));
const shellVersion = JSON.parse(fs.readFileSync(path.join(APP, 'package.json'), 'utf8')).version;
const latestFile = path.join(repo, 'latest.json');
const latest = fs.existsSync(latestFile) ? JSON.parse(fs.readFileSync(latestFile, 'utf8')) : {};
fs.mkdirSync(path.join(repo, 'engine'), { recursive: true }); fs.mkdirSync(path.join(repo, 'shell'), { recursive: true });
// Each release's packages are also put on its GitHub release by the build workflow, under these names. The app
// downloads from there. The repo keeps only the newest package of each kind, at the path older versions of the app
// look in, so they can still update.
const releaseUrl = (name) => `https://github.com/Snappieuk/cube-engine/releases/download/v${ev.version}/${name}`;
function keepOnly(folder, newest) {
  for (const f of fs.readdirSync(path.join(repo, folder))) if (f.endsWith('.tar.gz') && f !== newest) fs.unlinkSync(path.join(repo, folder, f));
}
// the engine: the control panel and canvas pages
{
  const buf = tar(path.join(APP, 'engine'), walk(path.join(APP, 'engine')));
  const file = `engine/${ev.version}.tar.gz`;
  fs.writeFileSync(path.join(repo, file), buf);
  latest.engine = { version: ev.version, file, url: releaseUrl(`engine-${ev.version}.tar.gz`), sha256: sha(buf), minShell: ev.minShell || '0', size: buf.length };
  keepOnly('engine', `${ev.version}.tar.gz`);
}
// the app's own files and the window icon (everything but the engine and the sample content)
{
  const files = fs.readdirSync(APP).filter((f) => /\.(js|json)$/.test(f) || f === 'icon.png');
  const buf = tar(APP, files);
  const file = `shell/${shellVersion}.tar.gz`;
  fs.writeFileSync(path.join(repo, file), buf);
  latest.shell = { version: shellVersion, file, url: releaseUrl(`app-${shellVersion}.tar.gz`), sha256: sha(buf), size: buf.length };
  keepOnly('shell', `${shellVersion}.tar.gz`);
}
latest.published = new Date().toISOString();
if (notes) latest.notes = notes;
fs.writeFileSync(latestFile, JSON.stringify(latest, null, 2) + '\n');
console.log(`engine ${latest.engine.version} (${(latest.engine.size / 1e6).toFixed(1)} MB), app ${latest.shell.version} (${(latest.shell.size / 1e3).toFixed(0)} KB)`);
