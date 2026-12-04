// One command to release: checks the code, builds the engine into the app, runs the app's tests and writes the
// update files into this repo. Committing and pushing are left to you, so you can read the changes first.
//
//   node source/release.mjs <engine version> "<what changed>" [--app <app version>] [--skip-app-tests] [--dry]
//
// --app             also gives the app (the Electron shell) a new version, when its own files changed
// --skip-app-tests  leaves out the tests that start the real app (they need a display, or xvfb on Linux)
// --dry             does everything except set the versions and write the update files
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SOURCE = path.dirname(fileURLToPath(import.meta.url));
const ENGINE = path.join(SOURCE, 'engine'), APP = path.join(SOURCE, 'app'), REPO = path.join(SOURCE, '..');
const VERSION = /^\d+\.\d+\.\d+$/;

function readArguments(argv) {
  const flags = { app: null, skipAppTests: false, dry: false }, plain = [];
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--app') flags.app = argv[++i];
    else if (argv[i] === '--skip-app-tests') flags.skipAppTests = true;
    else if (argv[i] === '--dry') flags.dry = true;
    else plain.push(argv[i]);
  }
  const [engine, notes] = plain;
  if (!VERSION.test(engine || '') || !notes || (flags.app && !VERSION.test(flags.app))) {
    console.error('usage: node source/release.mjs <engine version> "<what changed>" [--app <app version>] [--skip-app-tests] [--dry]');
    process.exit(1);
  }
  return { engine, notes, ...flags };
}
function step(title, command, args, cwd) {
  console.log(`\n== ${title}`);
  execFileSync(command, args, { cwd, stdio: 'inherit', shell: process.platform === 'win32' });
}
function setVersions({ engine, app }) {
  fs.writeFileSync(path.join(ENGINE, 'VERSION'), engine + '\n');
  if (!app) return;
  const file = path.join(APP, 'app', 'package.json'), pkg = JSON.parse(fs.readFileSync(file, 'utf8'));
  pkg.version = app;
  fs.writeFileSync(file, JSON.stringify(pkg, null, 2) + '\n');
}
function copyEngineIntoApp() {
  const built = path.join(ENGINE, 'CubeEngine', 'engine'), target = path.join(APP, 'app', 'engine');
  fs.rmSync(target, { recursive: true, force: true });
  fs.cpSync(built, target, { recursive: true });
}

const release = readArguments(process.argv.slice(2));
if (!release.dry) setVersions(release);
step('Engine: lint and unit tests', 'npm', ['run', 'check', '--silent'], ENGINE);
step('Engine: build', 'npm', ['run', 'build', '--silent'], ENGINE);
copyEngineIntoApp();
if (!release.skipAppTests) step('App: tests against the real app', 'npm', ['test', '--silent'], APP);
if (release.dry) { console.log('\nDry run: checks passed, nothing was published.'); process.exit(0); }
step('Write the update files', 'node', ['publish.mjs', REPO, release.notes], APP);
console.log(`\nReleased engine ${release.engine}${release.app ? ` and app ${release.app}` : ''}. Read the changes with "git status", then commit and push.`);
