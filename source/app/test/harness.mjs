// Starts the real app for a test: made-up displays, its own empty data folder, and a way to drive its windows.
// Needs the engine built into app/engine first (npm run build in ../engine, then copy, or node ../release.mjs build).
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const APP_FOLDER = path.join(HERE, '..');
const SAMPLES = path.join(HERE, '..', '..', '..', 'samples', 'media');
const display = (id, label, left, width, height, isPrimary = false) => ({ id, label, left, top: 0, width, height, availLeft: left, availTop: 0, availWidth: width, availHeight: height, devicePixelRatio: 1, isPrimary });

// A control screen and three outputs side by side, as a half-cube room's wall, ceiling and floor.
export const HALF_CUBE_ROOM_DISPLAYS = [display(1, 'Main', 0, 1600, 1000, true), display(2, 'H9 output 1', 1600, 640, 360), display(3, 'H9 output 2', 2240, 640, 360), display(4, 'H9 output 3', 2880, 640, 360)];
// The same room with a gap after the first output, so the canvas has to be two windows.
export const SPLIT_ROOM_DISPLAYS = [display(1, 'Main', 0, 1600, 1000, true), display(2, 'H9 output 1', 1600, 640, 360), display(3, 'H9 output 2', 2400, 640, 360), display(4, 'H9 output 3', 3040, 640, 360)];
export const HALF_CUBE_ROOM_CONFIG = JSON.parse(fs.readFileSync(path.join(HERE, 'fixtures', 'half-cube-room.json'), 'utf8'));

function freePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => { const { port } = server.address(); server.close(() => resolve(port)); });
  });
}
async function connect(port, tries = 60) {
  for (let i = 0; i < tries; i++) {
    try { return await chromium.connectOverCDP(`http://127.0.0.1:${port}`); } catch (e) { await new Promise((done) => setTimeout(done, 500)); }
  }
  throw new Error('The app did not start.');
}
export async function waitFor(what, check, { timeout = 90000, every = 500 } = {}) {
  const until = Date.now() + timeout;
  for (;;) {
    const value = await check();
    if (value) return value;
    if (Date.now() > until) throw new Error(`Timed out waiting for ${what}.`);
    await new Promise((done) => setTimeout(done, every));
  }
}

// content: { folder: [sample file names] }, copied from the repo's samples into the library.
export async function startApp({ displays = HALF_CUBE_ROOM_DISPLAYS, config = HALF_CUBE_ROOM_CONFIG, content = {} } = {}) {
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'engine3-test-'));
  fs.writeFileSync(path.join(data, 'config.json'), JSON.stringify(config));
  for (const [folder, files] of Object.entries(content)) {
    fs.mkdirSync(path.join(data, 'content', folder), { recursive: true });
    for (const file of files) fs.copyFileSync(path.join(SAMPLES, file), path.join(data, 'content', folder, file));
  }
  const port = await freePort();
  const electron = path.join(APP_FOLDER, 'node_modules', 'electron', 'dist', process.platform === 'win32' ? 'electron.exe' : 'electron');
  // without a graphics card (a build server), draw in software
  const flags = process.env.ENGINE3_TEST_GPU ? [] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'];
  const args = ['--no-sandbox', ...flags, 'app'];
  const headless = process.platform === 'linux' && !process.env.DISPLAY;
  const width = Math.max(...displays.map((d) => d.left + d.width)) + 80, height = Math.max(...displays.map((d) => d.height)) + 100;
  const child = headless
    ? spawn('xvfb-run', ['-a', '-s', `-screen 0 ${width}x${height}x24`, electron, ...args], { cwd: APP_FOLDER, env: appEnv(), stdio: 'ignore', detached: true })
    : spawn(electron, args, { cwd: APP_FOLDER, env: appEnv(), stdio: 'ignore', detached: process.platform !== 'win32' });
  function appEnv() { return { ...process.env, E3_DATA: data, E3_DEBUG_PORT: String(port), E3_FAKE_DISPLAYS: JSON.stringify(displays) }; }

  const browser = await connect(port);
  const pages = () => browser.contexts().flatMap((context) => context.pages());
  const errors = [];
  const watch = (page) => page.on('pageerror', (error) => errors.push(`${page.url().split('/').pop()}: ${error.message}`));
  browser.contexts().forEach((context) => { context.pages().forEach(watch); context.on('page', watch); });
  const control = await waitFor('the control panel', () => pages().find((page) => page.url().includes('/control')));
  // if the page never loads, say what it reported: that is nearly always the reason
  await waitFor('the control panel to load', () => control.evaluate(() => !!(window.__ctl && window.__ctl.library)).catch(() => false))
    .catch((timeout) => { throw new Error(`${timeout.message} Page errors: ${errors.join(' | ') || 'none'}`); });

  return {
    control,
    errors,
    canvas: () => pages().find((page) => page.url().includes('/output') && !page.url().includes('preview')),
    // presses a button of the control panel by its text. (A real click waits for the page to settle, which a busy
    // canvas drawn in software can hold up for a long time.)
    press: (text) => control.evaluate((label) => {
      const button = [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === label && b.offsetParent !== null);
      if (!button) throw new Error(`No "${label}" button on screen.`);
      button.click();
    }, text),
    // what the canvas last reported, or null while it is closed
    status: () => control.evaluate(() => window.__ctl.status),
    async close() {
      await browser.close().catch(() => {});
      // the app starts helper processes of its own: stop the whole group, so none is left holding the app's lock
      try { if (process.platform === 'win32') child.kill(); else process.kill(-child.pid, 'SIGKILL'); } catch (e) { /* already gone */ }
      fs.rmSync(data, { recursive: true, force: true });
    },
  };
}
