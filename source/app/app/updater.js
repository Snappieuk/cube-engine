// Cube Engine updates, from the GitHub repo Snappieuk/cube-engine.
// The repo holds latest.json: the newest versions and where to get their packages. A package is the engine (the
// control panel and canvas pages) or the shell (this desktop app's own files: main.js, the server and so on). Each is
// downloaded from its GitHub release, or from the copy of the newest package that the repo keeps for older versions
// of this app (engine/<version>.tar.gz and shell/<version>.tar.gz).
// Engine updates are unpacked into the data folder and used after a reload. If a new engine does not report in
// within 30 seconds of loading, the previous one comes back. Shell updates are written over the app's files on
// a restart.
const https = require('https');
const http = require('http');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const crypto = require('crypto');

const REPO = 'Snappieuk/cube-engine';
const RAW = process.env.CUBE_UPDATE_BASE || `https://raw.githubusercontent.com/${REPO}/main/`;   // CUBE_UPDATE_BASE: a test server
const PAGE = `https://github.com/${REPO}`;

// "1.10.2" > "1.9.0"
function newer(a, b) {
  const pa = String(a || '0').split('.').map((x) => parseInt(x, 10) || 0), pb = String(b || '0').split('.').map((x) => parseInt(x, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) { if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) > (pb[i] || 0); }
  return false;
}
function get(url, max = 64 * 1024 * 1024, hops = 0) {
  return new Promise((resolve, reject) => {
    const req = (url.startsWith('http:') ? http : https).get(url, { headers: { 'User-Agent': 'CubeEngine-updater', 'Cache-Control': 'no-cache' }, timeout: 30000 }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location && hops < 5) { res.resume(); resolve(get(new URL(res.headers.location, url).toString(), max, hops + 1)); return; }
      if (res.statusCode !== 200) { res.resume(); reject(new Error(`${res.statusCode} from ${url}`)); return; }
      const parts = []; let n = 0;
      res.on('data', (c) => { n += c.length; if (n > max) { req.destroy(new Error('Download too large')); return; } parts.push(c); });
      res.on('end', () => resolve(Buffer.concat(parts)));
      res.on('error', reject);
    });
    req.on('timeout', () => req.destroy(new Error('Timed out')));
    req.on('error', reject);
  });
}
// a .tar.gz -> files in a folder (plain ustar, as made by publish.mjs), refusing any path that leaves the folder
function untarGz(buf, dir) {
  const tar = zlib.gunzipSync(buf);
  let off = 0, count = 0;
  const str = (a, b) => tar.toString('utf8', a, b).replace(/\0.*$/s, '');
  while (off + 512 <= tar.length) {
    const name = str(off, off + 100);
    if (!name) break;
    const size = parseInt(str(off + 124, off + 136).trim() || '0', 8);
    const type = String.fromCharCode(tar[off + 156] || 48);
    const prefix = str(off + 345, off + 500);
    const rel = (prefix ? prefix + '/' : '') + name;
    const out = path.resolve(dir, rel);
    if (!out.startsWith(path.resolve(dir) + path.sep)) throw new Error('Bad path in package: ' + rel);
    if (type === '5') fs.mkdirSync(out, { recursive: true });
    else if (type === '0' || type === '\0') { fs.mkdirSync(path.dirname(out), { recursive: true }); fs.writeFileSync(out, tar.subarray(off + 512, off + 512 + size)); count++; }
    off += 512 + Math.ceil(size / 512) * 512;
  }
  return count;
}
const sha256 = (b) => crypto.createHash('sha256').update(b).digest('hex');
// Where an update package can be downloaded from, best first: its address on GitHub Releases, then its file in the
// repo. Older versions of latest.json have no address, and a release can take a few minutes to appear after a new
// version is published, so the repo copy is the fallback.
function packageSources(pkg, rawBase) {
  return [pkg.url, pkg.file ? rawBase + pkg.file : null].filter(Boolean);
}
// Downloads a package from the first source that gives the right file. `fetchFrom` is get(), or a stand-in in tests.
async function downloadPackage(pkg, rawBase, what, fetchFrom) {
  let lastError = new Error(`The ${what} update has nowhere to download from`);
  for (const source of packageSources(pkg, rawBase)) {
    try {
      const buf = await fetchFrom(source);
      if (sha256(buf) === pkg.sha256) return buf;
      lastError = new Error(`The ${what} update did not match its checksum`);
    } catch (err) { lastError = err; }
  }
  throw lastError;
}
function readJson(f, d) { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { return d; } }

function createUpdater({ dataDir, appDir, bundledEngine, shellVersion, onState, reloadAll, relaunch, log = () => {} }) {
  const root = path.join(dataDir, 'updates');
  const engRoot = path.join(root, 'engine');
  const stateFile = path.join(root, 'state.json');
  fs.mkdirSync(engRoot, { recursive: true });
  let st = readJson(stateFile, {});             // { current, previous, trying, bad: [] }
  st.bad = st.bad || [];
  const save = () => { try { fs.writeFileSync(stateFile, JSON.stringify(st, null, 2)); } catch (e) { log('updater: ' + e.message); } };
  const bundledVersion = (readJson(path.join(bundledEngine, 'version.json'), {}).version) || '0';
  const engDir = (v) => path.join(engRoot, v);
  const okEngine = (v) => v && fs.existsSync(path.join(engDir(v), 'control.html')) && fs.existsSync(path.join(engDir(v), 'output.html'));

  // the engine in use: a downloaded one if it is newer than the one that came with the app
  function engineDir() {
    if (okEngine(st.current) && newer(st.current, bundledVersion)) return engDir(st.current);
    return bundledEngine;
  }
  const engineVersion = () => (engineDir() === bundledEngine ? bundledVersion : st.current);

  const ui = { status: 'idle', message: '', checkedAt: 0, latest: null, engineReady: null, shellReady: null, page: PAGE };
  const state = () => ({ ...ui, shell: shellVersion, engine: engineVersion(), bundled: bundledVersion, trying: st.trying || null });
  const emit = (patch) => { Object.assign(ui, patch); onState(state()); };

  let busy = null;
  async function check({ download = true } = {}) {
    if (busy) return busy;
    busy = (async () => {
      emit({ status: 'checking', message: 'Checking for updates…' });
      try {
        const latest = JSON.parse((await get(RAW + 'latest.json?t=' + Date.now(), 1024 * 1024)).toString('utf8'));
        ui.latest = latest; ui.checkedAt = Date.now();
        const e = latest.engine, s = latest.shell;
        const wantShell = s && newer(s.version, shellVersion);
        const wantEngine = e && newer(e.version, engineVersion()) && !st.bad.includes(e.version);
        if (!wantShell && !wantEngine) { emit({ status: 'uptodate', message: 'Up to date', engineReady: null, shellReady: null }); return state(); }
        if (!download) { emit({ status: 'available', message: 'An update is available' }); return state(); }
        if (wantShell) {
          emit({ status: 'downloading', message: `Downloading app ${s.version}…` });
          const buf = await downloadPackage(s, RAW, 'app', get);
          const dir = path.join(root, 'shell-' + s.version);
          fs.rmSync(dir, { recursive: true, force: true }); untarGz(buf, dir);
          ui.shellReady = s.version;
        }
        // an engine that needs a newer app waits for the app update
        if (wantEngine && !(e.minShell && newer(e.minShell, shellVersion) && !ui.shellReady)) {
          if (!okEngine(e.version)) {
            emit({ status: 'downloading', message: `Downloading engine ${e.version}…` });
            const buf = await downloadPackage(e, RAW, 'engine', get);
            const tmp = engDir(e.version) + '.tmp';
            fs.rmSync(tmp, { recursive: true, force: true }); untarGz(buf, tmp);
            fs.rmSync(engDir(e.version), { recursive: true, force: true }); fs.renameSync(tmp, engDir(e.version));
          }
          if (!(e.minShell && newer(e.minShell, shellVersion))) ui.engineReady = e.version;
        }
        emit({ status: 'ready', message: ui.shellReady ? `App ${ui.shellReady} is ready: restart to update` : `Engine ${ui.engineReady} is ready: reload to update` });
      } catch (err) {
        log('updater: ' + err.message);
        emit({ status: 'error', message: /ENOTFOUND|EAI_AGAIN|ECONN|Timed out/.test(err.message) ? 'Could not reach GitHub. Check the internet connection.' : /^404/.test(err.message) ? 'No updates have been published yet.' : err.message });
      }
      return state();
    })();
    try { return await busy; } finally { busy = null; }
  }

  // switch to the downloaded engine and reload the windows. It must report in, or the previous one returns.
  let trial = null;
  function applyEngine() {
    const v = ui.engineReady;
    if (!v || !okEngine(v)) return state();
    st.previous = st.current || null; st.current = v; st.trying = v; save();
    ui.engineReady = null;
    emit({ status: 'applying', message: `Starting engine ${v}…` });
    clearTimeout(trial);
    trial = setTimeout(() => {
      if (st.trying !== v) return;
      log(`updater: engine ${v} did not start, going back`);
      st.bad.push(v); st.current = st.previous; st.trying = null; save();
      emit({ status: 'error', message: `Engine ${v} did not start properly, so the previous version is back.` });
      reloadAll();
    }, 30000);
    reloadAll();
    return state();
  }
  // the control panel reports in once it has started
  function engineOk() {
    if (st.trying) { const v = st.trying; st.trying = null; save(); clearTimeout(trial); emit({ status: 'uptodate', message: `Updated to engine ${v}` }); }
  }
  // write the downloaded app files over this app, then restart
  function applyShell() {
    const v = ui.shellReady; if (!v) return state();
    const src = path.join(root, 'shell-' + v);
    try {
      const copy = (from, to) => {
        for (const ent of fs.readdirSync(from, { withFileTypes: true })) {
          const a = path.join(from, ent.name), b = path.join(to, ent.name);
          if (ent.isDirectory()) { fs.mkdirSync(b, { recursive: true }); copy(a, b); } else fs.copyFileSync(a, b);
        }
      };
      copy(src, appDir);
    } catch (err) {
      emit({ status: 'error', message: `Could not write the app files (${err.code || err.message}). Download the full app from ${PAGE} instead.` });
      return state();
    }
    relaunch();
    return state();
  }
  // a startup check: an engine left 'trying' from a crash does not get a second chance
  if (st.trying) { st.bad.push(st.trying); st.current = st.previous; st.trying = null; save(); }
  return { engineDir, check, applyEngine, applyShell, engineOk, state };
}
module.exports = { createUpdater, newer, packageSources, downloadPackage };
