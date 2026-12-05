// Engine³ server (Node port of server.py): engine pages, content library with video seeking, config and sessions.
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');

const VIDEO = new Set(['.mp4', '.m4v', '.webm', '.mov', '.ogv']);
const IMAGE = new Set(['.jpg', '.jpeg', '.png', '.webp', '.gif', '.bmp', '.avif']);
const MODEL = new Set(['.glb', '.gltf', '.obj', '.fbx', '.stl', '.ply']);
// cube is the folder volume pages had before 1.6. It is renamed at start, but a copy left behind still works.
const FOLDER_KINDS = { '360': 'pano', flat: 'flat', slides: 'slides', volume: 'volume', cube: 'volume', web: 'web', '3d': 'model', youtube: 'youtube', visuals: 'visual' };
// saved node networks: .e3nodes, or .cubenodes from before 1.6
const isNodes = (ext) => ext === '.e3nodes' || ext === '.cubenodes';
const { spawn } = require('child_process');
const os = require('os');
function youtubeId(u) {
  const m = String(u || '').match(/(?:youtu\.be\/|youtube(?:-nocookie)?\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/|v\/))([A-Za-z0-9_-]{11})/);
  return m ? m[1] : null;
}
// a name that is safe as a file name on Windows
function cleanName(n) { return String(n || '').replace(/[<>:"/\\|?*\x00-\x1f]/g, ' ').replace(/\s+/g, ' ').trim().replace(/[. ]+$/, '').slice(0, 120) || 'Untitled'; }
// "name.ext", or "name (2).ext" if that is taken
function freePath(dir, base, ext) {
  let f = path.join(dir, base + ext), n = 2;
  while (fs.existsSync(f)) f = path.join(dir, `${base} (${n++})${ext}`);
  return f;
}
function run(cmd, args, opts = {}) {
  return new Promise((resolve) => {
    let out = '', p;
    try { p = spawn(cmd, args, { windowsHide: true, ...opts }); } catch (e) { resolve({ code: -1, out: String(e) }); return; }
    p.stdout && p.stdout.on('data', (d) => { out += d; });
    p.stderr && p.stderr.on('data', (d) => { out += d; });
    p.on('error', (e) => resolve({ code: -1, out: String(e) }));
    const t = setTimeout(() => { try { p.kill(); } catch (e) { /* ignore */ } }, opts.timeout || 180000);
    p.on('close', (code) => { clearTimeout(t); resolve({ code, out }); });
  });
}
// PowerPoint (or LibreOffice) turns a presentation into a PDF, which the control panel turns into slide pictures
const PPT_TO_PDF = `$ErrorActionPreference = 'Stop'
$app = New-Object -ComObject PowerPoint.Application
try {
  $pres = $app.Presentations.Open($env:E3_IN, $true, $false, $false)
  $pres.SaveAs($env:E3_OUT, 32)
  $pres.Close()
} finally { $app.Quit() }`;
async function presentationToPdf(input) {
  const out = input.replace(/\.[^.]+$/, '') + '.pdf';
  const tried = [];
  if (process.platform === 'win32') {
    const r = await run('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', PPT_TO_PDF],
      { env: { ...process.env, E3_IN: input, E3_OUT: out } });
    if (fs.existsSync(out)) return out;
    tried.push('PowerPoint: ' + r.out.trim().split(/\r?\n/)[0]);
  }
  const office = process.platform === 'win32'
    ? ['C:\\Program Files\\LibreOffice\\program\\soffice.exe', 'C:\\Program Files (x86)\\LibreOffice\\program\\soffice.exe'].filter((f) => fs.existsSync(f))
    : ['soffice', 'libreoffice'];
  for (const exe of office) {
    const r = await run(exe, ['--headless', '--convert-to', 'pdf', '--outdir', path.dirname(input), input]);
    if (fs.existsSync(out)) return out;
    tried.push('LibreOffice: ' + r.out.trim().split(/\r?\n/)[0]);
  }
  throw new Error('This PC needs PowerPoint or LibreOffice to open presentations. Or save the presentation as a PDF in PowerPoint and add the PDF.' + (tried.length ? ' (' + tried.join(' | ') + ')' : ''));
}
// save a request body to a file without holding it all in memory
function saveBody(req, file) {
  return new Promise((resolve, reject) => {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const tmp = file + '.part';
    const w = fs.createWriteStream(tmp);
    req.pipe(w);
    w.on('finish', () => { try { fs.renameSync(tmp, file); resolve(); } catch (e) { reject(e); } });
    w.on('error', (e) => { try { fs.unlinkSync(tmp); } catch (e2) { /* ignore */ } reject(e); });
    req.on('error', reject);
  });
}
const MIME = {
  '.html': 'text/html; charset=utf-8', '.htm': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.wasm': 'application/wasm', '.txt': 'text/plain; charset=utf-8',
  '.mp4': 'video/mp4', '.m4v': 'video/mp4', '.webm': 'video/webm', '.mov': 'video/quicktime', '.ogv': 'video/ogg',
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.gif': 'image/gif', '.bmp': 'image/bmp', '.avif': 'image/avif', '.svg': 'image/svg+xml',
  '.glb': 'model/gltf-binary', '.gltf': 'model/gltf+json', '.bin': 'application/octet-stream', '.obj': 'text/plain', '.mtl': 'text/plain',
  '.fbx': 'application/octet-stream', '.stl': 'model/stl', '.ply': 'application/octet-stream', '.ktx2': 'image/ktx2',
  '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.ogg': 'audio/ogg',
};

const naturalKey = (s) => s.split(/(\d+)/).map((t) => (/^\d+$/.test(t) ? t.padStart(12, '0') : t.toLowerCase())).join('');
const byNatural = (a, b) => (naturalKey(a) < naturalKey(b) ? -1 : naturalKey(a) > naturalKey(b) ? 1 : 0);

function readUrlFile(p) {
  try {
    for (let line of fs.readFileSync(p, 'utf8').split(/\r?\n/)) {
      line = line.trim();
      if (/^URL=/i.test(line)) return line.slice(4).trim();
      if (/^https?:\/\//.test(line)) return line;
    }
  } catch (e) { /* ignore */ }
  return null;
}

function scanLibrary(contentDir) {
  const items = [];
  if (!fs.existsSync(contentDir)) return items;
  const walk = (dir, parts) => {
    let entries;
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch (e) { return; }
    const dirs = entries.filter((e) => e.isDirectory() && !e.name.startsWith('.')).map((e) => e.name).sort(byNatural);
    const files = entries.filter((e) => e.isFile()).map((e) => e.name).sort(byNatural);
    const relDir = parts.join('/');
    const top = (parts[0] || '').toLowerCase();
    const hint = FOLDER_KINDS[top];
    if (hint === 'slides' && parts.length >= 2) {
      const imgs = files.filter((f) => IMAGE.has(path.extname(f).toLowerCase()));
      let place = null;
      try { place = JSON.parse(fs.readFileSync(path.join(dir, 'place.json'), 'utf8')).place || null; } catch (e) { /* plain slides */ }
      let size = 0, mtime = 0;
      for (const f of imgs) { try { const st = fs.statSync(path.join(dir, f)); size += st.size; mtime = Math.max(mtime, st.mtimeMs); } catch (e) { /* ignore */ } }
      if (imgs.length && parts.length === 2) items.push({ id: relDir, name: parts[1], folder: parts[0], kind: 'slides', media: 'image', files: imgs.map((f) => relDir + '/' + f), place, size, mtime: Math.round(mtime) });
    } else {
      // a saved visual (node network) can have a picture of itself beside it, with the same name
      const nets = new Set(files.filter((f) => isNodes(path.extname(f).toLowerCase())).map((f) => path.basename(f, path.extname(f))));
      for (const fn of files) {
        if (fn.startsWith('.') || ['thumbs.db', 'desktop.ini'].includes(fn.toLowerCase())) continue;
        const ext = path.extname(fn).toLowerCase();
        const rel = parts.length ? relDir + '/' + fn : fn;
        const item = { id: rel, name: path.basename(fn, path.extname(fn)), folder: parts[0] || '' };
        if (IMAGE.has(ext) && nets.has(item.name)) continue;
        if (isNodes(ext)) {
          const pic = files.find((f) => IMAGE.has(path.extname(f).toLowerCase()) && path.basename(f, path.extname(f)) === item.name);
          Object.assign(item, { media: 'visual', kind: 'visual', src: rel, thumb: pic ? (parts.length ? relDir + '/' + pic : pic) : undefined });
        } else if (VIDEO.has(ext)) Object.assign(item, { media: 'video', kind: hint === 'pano' || hint === 'flat' ? hint : 'auto', src: rel });
        else if (IMAGE.has(ext)) {
          if (hint === 'slides') Object.assign(item, { media: 'image', kind: 'slides', files: [rel] });
          else Object.assign(item, { media: 'image', kind: hint === 'pano' || hint === 'flat' ? hint : 'auto', src: rel });
        } else if (MODEL.has(ext)) Object.assign(item, { media: 'model', kind: 'model', src: rel, fmt: ext.slice(1) });
        else if (ext === '.html' || ext === '.htm') Object.assign(item, { media: 'page', kind: hint === 'web' ? 'web' : hint === 'pano' ? 'web360' : 'volume', src: rel });
        else if (ext === '.url') {
          const url = readUrlFile(path.join(dir, fn));
          if (!url) continue;
          const yt = youtubeId(url);
          if (yt) Object.assign(item, { media: 'video', kind: 'youtube', url, yt });
          else Object.assign(item, { media: 'page', kind: hint === 'pano' ? 'web360' : 'web', url });
        } else continue;
        try { const st = fs.statSync(path.join(dir, fn)); item.size = st.size; item.mtime = Math.round(st.mtimeMs); } catch (e) { /* ignore */ }
        items.push(item);
      }
    }
    for (const d of dirs) walk(path.join(dir, d), [...parts, d]);
  };
  walk(contentDir, []);
  return items;
}

function safeJoin(base, rel) {
  rel = decodeURIComponent(rel).replace(/\\/g, '/');
  const parts = rel.split('/').filter((p) => p && p !== '.' && p !== '..');
  const full = path.resolve(base, ...parts);
  const root = path.resolve(base);
  return full === root || full.startsWith(root + path.sep) ? full : null;
}

function sendJson(res, obj, code = 200) {
  const body = Buffer.from(JSON.stringify(obj));
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': body.length, 'Cache-Control': 'no-store' });
  res.end(body);
}

function sendFile(req, res, file, noCache) {
  let st;
  try { st = fs.statSync(file); } catch (e) { st = null; }
  if (!file || !st || !st.isFile()) { res.writeHead(404); res.end('Not found'); return; }
  const size = st.size;
  const type = MIME[path.extname(file).toLowerCase()] || 'application/octet-stream';
  let start = 0, end = size - 1, partial = false;
  const m = /bytes=(\d*)-(\d*)/.exec(req.headers.range || '');
  if (m) {
    if (m[1]) { start = +m[1]; if (m[2]) end = Math.min(+m[2], size - 1); }
    else if (m[2]) start = Math.max(0, size - +m[2]);
    if (start > end || start >= size) { res.writeHead(416, { 'Content-Range': `bytes */${size}` }); res.end(); return; }
    partial = true;
  }
  const headers = { 'Content-Type': type, 'Content-Length': end - start + 1, 'Accept-Ranges': 'bytes', 'Cache-Control': noCache ? 'no-store' : 'max-age=60' };
  if (partial) headers['Content-Range'] = `bytes ${start}-${end}/${size}`;
  res.writeHead(partial ? 206 : 200, headers);
  if (req.method === 'HEAD') { res.end(); return; }
  fs.createReadStream(file, { start, end }).on('error', () => res.end()).pipe(res);
}

function readBody(req, limit = 20 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = []; let n = 0;
    req.on('data', (c) => { n += c.length; if (n > limit) { reject(new Error('too large')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

const SESSION_RE = /^[\w\- .()']+$/;
function sessionPath(dir, name) {
  name = decodeURIComponent(name).trim();
  if (!name || name.length > 80 || !SESSION_RE.test(name) || name.startsWith('.')) return null;
  return path.join(dir, name + '.json');
}

function writeJsonAtomic(file, data) {
  const tmp = file + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2));
  fs.renameSync(tmp, file);
}

// content browser helpers
const crypto = require('crypto');
const thumbKey = (id) => crypto.createHash('sha1').update(String(id)).digest('hex');
// what deleting or moving an item really means on disk: a model kept in its own folder with its textures goes as a whole folder
function itemTarget(contentDir, id) {
  const full = safeJoin(contentDir, id);
  if (!full || full === path.resolve(contentDir) || !fs.existsSync(full)) return null;
  const rel = path.relative(contentDir, full).split(path.sep);
  if (rel.length < 2) return null;                    // never the top-level folders themselves
  if (fs.statSync(full).isFile() && rel.length >= 3 && rel[0].toLowerCase() === '3d') {
    const dir = path.dirname(full);
    const models = fs.readdirSync(dir).filter((f) => MODEL.has(path.extname(f).toLowerCase()));
    if (models.length === 1) return dir;
  }
  return full;
}
// ------------------------------------------------------------ sample content
// A list of ready-made content kept in the Engine³ repo (samples/index.json). Each item is downloaded into the content
// folder only when someone adds it, so the app stays small and new samples arrive without an update. An item's file
// is in the repo (a path) or anywhere on the web (a full address, like the Igloo games on their own site).
const SAMPLES_BASE = (process.env.E3_UPDATE_BASE || 'https://raw.githubusercontent.com/Snappieuk/cube-engine/main/') + 'samples/';
let sampleList = null, sampleAt = 0;
async function samples() {
  if (sampleList && Date.now() - sampleAt < 10 * 60 * 1000) return sampleList;
  let r;
  try { r = await fetch(SAMPLES_BASE + 'index.json', { cache: 'no-store' }); } catch (e) { throw new Error('The sample list needs the internet, and this PC could not reach it.'); }
  if (!r.ok) throw new Error('The sample list could not be loaded right now. Check the internet connection and try again in a minute.');
  sampleList = await r.json(); sampleAt = Date.now();
  return sampleList;
}
// the sample list is shared with versions before 1.6, so it still uses their names for volume pages and node networks
const withNewNames = (it) => ({ ...it, kind: it.kind === 'cube' ? 'volume' : it.kind, folder: it.folder === 'cube' ? 'volume' : it.folder, save: String(it.save || '').replace(/\.cubenodes$/, '.e3nodes') });
const sampleUrl = (f) => (/^https?:\/\//.test(f) ? f : SAMPLES_BASE + f.split('/').map(encodeURIComponent).join('/'));
const progress = new Map();   // sample id -> { got, total } while it downloads
async function download(url, file, id) {
  let r;
  try { r = await fetch(url); } catch (e) { throw new Error('The download could not start. Check the internet connection and try again.'); }
  if (r.status === 404) throw new Error('That file is no longer where the sample list says. Open Sample content again to refresh the list.');
  if (!r.ok) throw new Error('The download did not finish. Try again in a minute.');
  const tmp = file + '.part';
  fs.mkdirSync(path.dirname(file), { recursive: true });
  // read it in pieces, so the Content tab can show how far it has got
  const total = +r.headers.get('content-length') || 0, parts = [];
  let got = 0;
  const reader = r.body.getReader();
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      parts.push(Buffer.from(value)); got += value.length;
      if (id) progress.set(id, { got, total });
    }
  } finally { if (id) progress.delete(id); }
  fs.writeFileSync(tmp, Buffer.concat(parts));
  fs.renameSync(tmp, file);
}

// start the server; resolves with { server, port }
const LOOPBACK_ADDRESSES = ['127.0.0.1', '::1', '::ffff:127.0.0.1'];

// What a device on the network (not this PC) is allowed to ask for: the remote page, the library list it shows,
// its own side of the remote channel, and sending files to the library. Settings, sessions, deleting and the
// control panel's side of the channel stay on this PC.
function networkMayReach(method, pathname, query) {
  if (method === 'GET' || method === 'HEAD') {
    if (['/', '/index.html', '/remote', '/control', '/api/library'].includes(pathname)) return true;
    return pathname === '/api/remote/events' && query.get('role') !== 'control';
  }
  if (method === 'POST') {
    if (pathname === '/api/upload') return true;
    return pathname === '/api/remote/send' && query.get('to') === 'control';
  }
  return false;
}

function startServer({ engineDir: engineDirOpt, dataDir, port = 8765, host = '127.0.0.1', onConfig }) {
  // the engine folder can change while running (updates): a function is asked each time
  const ED = () => (typeof engineDirOpt === 'function' ? engineDirOpt() : engineDirOpt);
  const contentDir = path.join(dataDir, 'content');
  const sessionsDir = path.join(dataDir, 'sessions');
  const configFile = path.join(dataDir, 'config.json');
  fs.mkdirSync(contentDir, { recursive: true });
  // volume pages were kept in a folder called cube before 1.6
  try { if (fs.existsSync(path.join(contentDir, 'cube')) && !fs.existsSync(path.join(contentDir, 'volume'))) fs.renameSync(path.join(contentDir, 'cube'), path.join(contentDir, 'volume')); } catch (e) { /* the old folder still works */ }
  fs.mkdirSync(sessionsDir, { recursive: true });
  const loadConfig = () => { try { return JSON.parse(fs.readFileSync(configFile, 'utf8')); } catch (e) { return {}; } };

  // the network remote: commands go to the control panel, the state goes back to every remote
  const remote = { clients: new Set(), state: null };
  const relay = (role, body) => { for (const c of remote.clients) if (c.role === role) { try { c.res.write('data: ' + body.replace(/\n/g, ' ') + '\n\n'); } catch (e) { /* gone */ } } };
  // deleted content waits here for 30 days; earlier versions of each session are kept (the last 30)
  const binDir = path.join(dataDir, 'Deleted content');
  function purgeBin() {
    for (const stamp of fs.existsSync(binDir) ? fs.readdirSync(binDir) : []) if (/^\d+$/.test(stamp) && Date.now() - +stamp > 30 * 864e5) fs.rmSync(path.join(binDir, stamp), { recursive: true, force: true });
  }
  const historyDir = (name) => { const f = sessionPath(sessionsDir, name); return f ? path.join(sessionsDir, '_history', path.basename(f, '.json')) : null; };
  function keepVersion(f) {
    if (!fs.existsSync(f)) return;
    const dir = path.join(sessionsDir, '_history', path.basename(f, '.json'));
    fs.mkdirSync(dir, { recursive: true });
    const prev = fs.readdirSync(dir).filter((x) => x.endsWith('.json')).sort();
    // saves less than a minute apart keep only the first version, so a run of small edits doesn't push older ones out
    if (prev.length && Date.now() - +prev[prev.length - 1].slice(0, -5) < 60000) return;
    fs.copyFileSync(f, path.join(dir, Date.now() + '.json'));
    while (prev.length >= 30) fs.unlinkSync(path.join(dir, prev.shift()));
  }
  // Every request the server answers: "METHOD /path" and what to do with it. A path ending in * matches anything
  // that starts with it. GET routes also answer HEAD. Each gets { req, res, url, p, local }: the request, the reply,
  // the parsed address, its path, and whether it came from this PC.
  const routes = {
    'GET /': async ({ req, res, url, p, local }) => {
      res.writeHead(302, { Location: local ? '/control' : '/remote' }); res.end(); return;
    },
    'GET /control': async ({ req, res, url, p, local }) => {
      // another device on the network gets the remote, never the control panel
      if (!local && fs.existsSync(path.join(ED(), 'remote.html'))) { res.writeHead(302, { Location: '/remote' }); res.end(); return; }
      return sendFile(req, res, path.join(ED(), 'control.html'), true);
    },
    'GET /remote': async ({ req, res, url, p, local }) => {
      return sendFile(req, res, path.join(ED(), 'remote.html'), true);
    },
    'GET /api/remote/events': async ({ req, res, url, p, local }) => {
      // Server-Sent Events: the control panel hears commands, remotes hear the state
      const role = url.searchParams.get('role') === 'control' ? 'control' : 'remote';
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
      res.write('retry: 2000\n\n');
      const c = { role, res };
      remote.clients.add(c);
      if (role === 'remote' && remote.state) res.write('data: ' + remote.state + '\n\n');
      if (role === 'remote') relay('control', JSON.stringify({ c: 'hello' }));
      const ping = setInterval(() => { try { res.write(': ping\n\n'); } catch (e) { /* gone */ } }, 20000);
      req.on('close', () => { clearInterval(ping); remote.clients.delete(c); });
      return;
    },
    'GET /output': async ({ req, res, url, p, local }) => {
      return sendFile(req, res, path.join(ED(), 'output.html'), true);
    },
    'GET /engine/*': async ({ req, res, url, p, local }) => {
      return sendFile(req, res, safeJoin(ED(), p.slice(8)), true);
    },
    'GET /content/*': async ({ req, res, url, p, local }) => {
      let full = safeJoin(contentDir, p.slice(9));
      // an address from before 1.6 can still point into the old cube folder
      if (full && /^cube\//.test(p.slice(9)) && !fs.existsSync(full)) full = safeJoin(contentDir, 'volume/' + p.slice(14));
      return sendFile(req, res, full, false);
    },
    'GET /api/library': async ({ req, res, url, p, local }) => {
      return sendJson(res, { items: scanLibrary(contentDir) });
    },
    'GET /api/samples': async ({ req, res, url, p, local }) => {
      try {
        const list = await samples();
        const items = (list.items || []).map(withNewNames).map((it) => ({ ...it, have: !!safeJoin(contentDir, it.folder + '/' + it.save) && fs.existsSync(safeJoin(contentDir, it.folder + '/' + it.save)), thumbUrl: it.thumb ? sampleUrl(it.thumb) : null }));
        return sendJson(res, { ok: true, groups: list.groups || [], items });
      } catch (e) { return sendJson(res, { ok: false, error: String(e && e.message || e) }, 502); }
    },
    'GET /api/thumb': async ({ req, res, url, p, local }) => {
      const f = path.join(dataDir, '.thumbs', thumbKey(url.searchParams.get('id')) + '.jpg');
      if (!fs.existsSync(f) || fs.statSync(f).mtimeMs < +(url.searchParams.get('v') || 0)) { res.writeHead(404); res.end(); return; }
      return sendFile(req, res, f, true);
    },
    'GET /api/config': async ({ req, res, url, p, local }) => {
      return sendJson(res, loadConfig());
    },
    'GET /api/bin': async ({ req, res, url, p, local }) => {
      purgeBin();
      const items = [];
      for (const stamp of fs.existsSync(binDir) ? fs.readdirSync(binDir) : []) {
        try { const m = JSON.parse(fs.readFileSync(path.join(binDir, stamp, '_item.json'), 'utf8')); items.push({ id: stamp, from: m.from, at: m.at, name: path.basename(m.from, path.extname(m.from)) }); } catch (e) { /* not ours */ }
      }
      items.sort((a, b) => b.at - a.at);
      return sendJson(res, { items });
    },
    'GET /api/samples/progress': async ({ req, res, url, p, local }) => {
      return sendJson(res, progress.get(url.searchParams.get('id')) || {});
    },
    'GET /api/sessionHistory/*': async ({ req, res, url, p, local }) => {
      // earlier versions of a session: newest first, or one of them
      const [name, ver] = p.slice(20).split('/').map(decodeURIComponent);
      const dir = historyDir(name); if (!dir) return sendJson(res, { error: 'bad name' }, 400);
      if (ver) { const f = path.join(dir, path.basename(ver) + '.json'); return fs.existsSync(f) ? sendJson(res, JSON.parse(fs.readFileSync(f, 'utf8'))) : sendJson(res, { error: 'not found' }, 404); }
      const list = fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith('.json')).map((f) => +f.slice(0, -5)).sort((a, b) => b - a) : [];
      return sendJson(res, { versions: list });
    },
    'GET /api/sessions': async ({ req, res, url, p, local }) => {
      const list = fs.readdirSync(sessionsDir).filter((f) => f.endsWith('.json') && !f.startsWith('_')).sort(byNatural)
        .map((f) => ({ name: f.slice(0, -5), modified: fs.statSync(path.join(sessionsDir, f)).mtimeMs / 1000 }));
      return sendJson(res, { sessions: list });
    },
    'GET /api/sessions/*': async ({ req, res, url, p, local }) => {
      const f = sessionPath(sessionsDir, p.slice(14));
      if (!f || !fs.existsSync(f)) return sendJson(res, { error: 'not found' }, 404);
      return sendJson(res, JSON.parse(fs.readFileSync(f, 'utf8')));
    },
    'POST /api/remote/send': async ({ req, res, url, p, local }) => {
      const to = url.searchParams.get('to') === 'control' ? 'control' : 'remote';
      const body = String(await readBody(req, 512 * 1024) || '{}');
      JSON.parse(body);   // only JSON is passed on
      if (to === 'remote') remote.state = body;
      relay(to, body);
      return sendJson(res, { ok: true });
    },
    'POST /api/config': async ({ req, res, url, p, local }) => {
      const data = JSON.parse(await readBody(req) || '{}');
      if (typeof data !== 'object' || Array.isArray(data) || !data) return sendJson(res, { ok: false, error: 'config must be an object' }, 400);
      writeJsonAtomic(configFile, data);
      if (onConfig) onConfig(data);
      return sendJson(res, { ok: true });
    },
    'POST /api/bin/restore': async ({ req, res, url, p, local }) => {
      const { id } = JSON.parse(await readBody(req, 4096) || '{}');
      if (p === '/api/bin/empty') { fs.rmSync(binDir, { recursive: true, force: true }); return sendJson(res, { ok: true }); }
      const dir = path.join(binDir, path.basename(String(id || '')));
      let m; try { m = JSON.parse(fs.readFileSync(path.join(dir, '_item.json'), 'utf8')); } catch (e) { return sendJson(res, { ok: false, error: 'That item is no longer in the bin.' }, 404); }
      const src = path.join(dir, ...m.from.split('/'));
      const want = safeJoin(contentDir, m.from); if (!want) return sendJson(res, { ok: false, error: 'bad name' }, 400);
      fs.mkdirSync(path.dirname(want), { recursive: true });
      const ext = m.dir ? '' : path.extname(want);
      const dst = fs.existsSync(want) ? freePath(path.dirname(want), path.basename(want, ext), ext) : want;
      fs.renameSync(src, dst);
      fs.rmSync(dir, { recursive: true, force: true });
      return sendJson(res, { ok: true, id: path.relative(contentDir, dst).split(path.sep).join('/') });
    },
    'POST /api/sessions/*': async ({ req, res, url, p, local }) => {
      const f = sessionPath(sessionsDir, p.slice(14));
      if (!f) return sendJson(res, { ok: false, error: 'bad name' }, 400);
      keepVersion(f);
      writeJsonAtomic(f, JSON.parse(await readBody(req) || '{}'));
      return sendJson(res, { ok: true });
    },
    // add a file to the content folder: ?folder=360&name=Beach.jpg (a taken name gets " (2)")
    // ?dir=1 makes a new empty folder instead (for slides), and returns its name
    'POST /api/upload': async ({ req, res, url, p, local }) => {
      const folder = String(url.searchParams.get('folder') || '').replace(/\\/g, '/');
      const dir = safeJoin(contentDir, folder);
      if (!dir || !folder) return sendJson(res, { ok: false, error: 'bad folder' }, 400);
      const raw = url.searchParams.get('name') || 'Untitled';
      const ext = path.extname(raw).toLowerCase().replace(/[^.a-z0-9]/g, '');
      const base = cleanName(path.basename(raw, path.extname(raw)));
      if (url.searchParams.get('dir') === '1') {
        const d = freePath(dir, cleanName(raw), '');
        fs.mkdirSync(d, { recursive: true });
        req.resume();
        return sendJson(res, { ok: true, folder: path.relative(contentDir, d).split(path.sep).join('/') });
      }
      const f = url.searchParams.get('replace') === '1' ? path.join(dir, base + ext) : freePath(dir, base, ext);
      await saveBody(req, f);
      return sendJson(res, { ok: true, path: path.relative(contentDir, f).split(path.sep).join('/') });
    },
    'POST /api/thumb': async ({ req, res, url, p, local }) => {
      const dir = path.join(dataDir, '.thumbs');
      fs.mkdirSync(dir, { recursive: true });
      await saveBody(req, path.join(dir, thumbKey(url.searchParams.get('id')) + '.jpg'));
      return sendJson(res, { ok: true });
    },
    'POST /api/content/rename': async ({ req, res, url, p, local }) => {
      const data = JSON.parse(await readBody(req) || '{}');
      const target = itemTarget(contentDir, String(data.id || ''));
      if (!target) return sendJson(res, { ok: false, error: 'That item was not found.' }, 404);
      const relOf = (f) => path.relative(contentDir, f).split(path.sep).join('/');
      if (p === '/api/content/delete') {
        // into Engine³'s own bin, where it can be put back from the Content tab (kept for 30 days)
        const stamp = String(Date.now());
        const from = relOf(target), dst = path.join(binDir, stamp, ...from.split('/'));
        fs.mkdirSync(path.dirname(dst), { recursive: true });
        fs.renameSync(target, dst);
        writeJsonAtomic(path.join(binDir, stamp, '_item.json'), { from, at: Date.now(), dir: fs.statSync(dst).isDirectory() });
        return sendJson(res, { ok: true, bin: stamp });
      }
      if (p === '/api/content/rename') {
        const isDir = fs.statSync(target).isDirectory();
        const full = safeJoin(contentDir, String(data.id));
        if (isDir && full !== target) {          // a model in its own folder: rename the model file, keep the folder
          const ext = path.extname(full);
          const dst = freePath(path.dirname(full), cleanName(data.name), ext);
          fs.renameSync(full, dst);
          return sendJson(res, { ok: true, id: relOf(dst) });
        }
        const ext = isDir ? '' : path.extname(target);
        const dst = freePath(path.dirname(target), cleanName(data.name), ext);
        fs.renameSync(target, dst);
        return sendJson(res, { ok: true, id: relOf(dst) });
      }
      const folder = String(data.folder || '');
      if (!FOLDER_KINDS[folder.toLowerCase()]) return sendJson(res, { ok: false, error: 'bad folder' }, 400);
      const dir = path.join(contentDir, folder);
      fs.mkdirSync(dir, { recursive: true });
      const ext = fs.statSync(target).isDirectory() ? '' : path.extname(target);
      const dst = freePath(dir, path.basename(target, ext), ext);
      fs.renameSync(target, dst);
      return sendJson(res, { ok: true, id: relOf(dst) });
    },
    // save a web page or YouTube link in the library as a .url shortcut
    'POST /api/link': async ({ req, res, url, p, local }) => {
      const data = JSON.parse(await readBody(req) || '{}');
      const link = String(data.url || '');
      if (!/^https?:\/\//i.test(link)) return sendJson(res, { ok: false, error: 'bad address' }, 400);
      const folder = youtubeId(link) ? 'youtube' : /igloo/i.test(link) ? '360' : 'web';
      const dir = path.join(contentDir, folder);
      fs.mkdirSync(dir, { recursive: true });
      const same = fs.readdirSync(dir).find((fn) => fn.toLowerCase().endsWith('.url') && readUrlFile(path.join(dir, fn)) === link);
      if (same && data.rename) {
        const f = freePath(dir, cleanName(data.name), '.url');
        fs.renameSync(path.join(dir, same), f);
        return sendJson(res, { ok: true, path: folder + '/' + path.basename(f) });
      }
      if (same) return sendJson(res, { ok: true, path: folder + '/' + same });
      const f = freePath(dir, cleanName(data.name), '.url');
      fs.writeFileSync(f, `[InternetShortcut]\r\nURL=${link}\r\n`);
      return sendJson(res, { ok: true, path: folder + '/' + path.basename(f) });
    },
    // add one sample to the content folder (with its thumbnail beside it, for saved visuals)
    'POST /api/samples/add': async ({ req, res, url, p, local }) => {
      try {
        const { id } = JSON.parse(await readBody(req, 4096) || '{}');
        const found = ((await samples()).items || []).find((x) => x.id === id);
        const it = found && withNewNames(found);
        if (!it) return sendJson(res, { ok: false, error: 'That sample is not in the list.' }, 404);
        const dst = safeJoin(contentDir, it.folder + '/' + it.save);
        if (!dst) return sendJson(res, { ok: false, error: 'bad name' }, 400);
        // a link (like the Igloo games launcher, which must stay on its own site) is saved as a shortcut
        if (it.link) { fs.mkdirSync(path.dirname(dst), { recursive: true }); fs.writeFileSync(dst, '[InternetShortcut]\r\nURL=' + it.link + '\r\n'); }
        else await download(sampleUrl(it.file), dst, it.id);
        if (it.thumb && it.kind === 'visual') { try { await download(sampleUrl(it.thumb), dst.replace(/\.(e3|cube)nodes$/, path.extname(it.thumb))); } catch (e) { /* no picture */ } }
        return sendJson(res, { ok: true, path: path.relative(contentDir, dst).split(path.sep).join('/') });
      } catch (e) { return sendJson(res, { ok: false, error: String(e && e.message || e) }, 502); }
    },
    // PowerPoint file in, PDF out
    'POST /api/convert': async ({ req, res, url, p, local }) => {
      const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'e3-ppt-'));
      const raw = url.searchParams.get('name') || 'slides.pptx';
      const ext = path.extname(raw).toLowerCase().replace(/[^.a-z0-9]/g, '') || '.pptx';
      const input = path.join(tmpDir, 'presentation' + ext);
      try {
        await saveBody(req, input);
        const pdf = await presentationToPdf(input);
        const body = fs.readFileSync(pdf);
        res.writeHead(200, { 'Content-Type': 'application/pdf', 'Content-Length': body.length, 'Cache-Control': 'no-store' });
        res.end(body);
      } catch (e) {
        sendJson(res, { ok: false, error: String(e && e.message || e) }, 501);
      } finally { fs.rmSync(tmpDir, { recursive: true, force: true }); }
      return;
    },
    'DELETE /api/sessions/*': async ({ res, p }) => {
      const f = sessionPath(sessionsDir, p.slice(14));
      if (f && fs.existsSync(f)) { keepVersion(f); fs.unlinkSync(f); }
      return sendJson(res, { ok: true });
    },
  };
  // paths that share a handler with another
  routes['GET /index.html'] = routes['GET /'];
  routes['POST /api/bin/empty'] = routes['POST /api/bin/restore'];
  routes['POST /api/content/move'] = routes['POST /api/content/rename'];
  routes['POST /api/content/delete'] = routes['POST /api/content/rename'];
  const openEnded = Object.keys(routes).filter((key) => key.endsWith('*')).map((key) => ({ start: key.slice(0, -1), run: routes[key] }));
  function routeFor(method, p) {
    const wanted = `${method === 'HEAD' ? 'GET' : method} ${p}`;
    if (routes[wanted]) return routes[wanted];
    const found = openEnded.find((route) => wanted.startsWith(route.start));
    return found ? found.run : null;
  }
  const handler = async (req, res) => {
    try {
      const url = new URL(req.url, 'http://x');
      const p = url.pathname;
      // other devices on the network get the simple remote and nothing else; this PC gets everything
      const local = LOOPBACK_ADDRESSES.includes(req.socket.remoteAddress);
      if (!local && !networkMayReach(req.method, p, url.searchParams)) { res.writeHead(403, { 'Content-Type': 'text/plain' }); res.end('Only available on the engine PC'); return; }
      const run = routeFor(req.method, p);
      if (run) await run({ req, res, url, p, local });
      if (!res.headersSent) { res.writeHead(404); res.end('Not found'); }
    } catch (e) {
      try { sendJson(res, { ok: false, error: String(e && e.message || e) }, 500); } catch (e2) { /* ignore */ }
    }
  };

  return new Promise((resolve, reject) => {
    const tryPort = (pt, left) => {
      const server = http.createServer(handler);
      server.once('error', (err) => { if (err.code === 'EADDRINUSE' && left > 0) tryPort(pt + 1, left - 1); else reject(err); });
      server.listen(pt, host, () => resolve({ server, port: pt, loadConfig, configFile, contentDir }));
    };
    tryPort(port, 10);
  });
}

module.exports = { startServer, scanLibrary };
