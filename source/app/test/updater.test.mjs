// Where the app downloads an update from, and what it does when a source fails.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';

const { newer, packageSources, downloadPackage } = createRequire(import.meta.url)('../app/updater.js');
const RAW = 'https://raw.example/repo/';
const good = Buffer.from('the real package'), sha = (buf) => crypto.createHash('sha256').update(buf).digest('hex');
const pkg = { version: '2.0.0', file: 'engine/2.0.0.tar.gz', url: 'https://releases.example/engine-2.0.0.tar.gz', sha256: sha(good) };

test('versions compare by number, not as text', () => {
  assert.ok(newer('1.10.0', '1.9.9'));
  assert.ok(!newer('1.8.6', '1.8.6'));
  assert.ok(!newer('1.8.5', '1.8.6'));
});
test('the release address is tried before the copy in the repo', () => {
  assert.deepEqual(packageSources(pkg, RAW), [pkg.url, RAW + pkg.file]);
});
test('a latest.json from before releases were used still works', () => {
  assert.deepEqual(packageSources({ file: pkg.file }, RAW), [RAW + pkg.file]);
});
test('a package comes from the release when it is there', async () => {
  const asked = [];
  const buf = await downloadPackage(pkg, RAW, 'engine', async (url) => { asked.push(url); return good; });
  assert.equal(buf, good);
  assert.deepEqual(asked, [pkg.url]);
});
test('if the release is not there yet, the repo copy is used', async () => {
  const buf = await downloadPackage(pkg, RAW, 'engine', async (url) => { if (url === pkg.url) throw new Error('404'); return good; });
  assert.equal(buf, good);
});
test('a file that does not match its checksum is not used, and the next source is tried', async () => {
  const buf = await downloadPackage(pkg, RAW, 'engine', async (url) => (url === pkg.url ? Buffer.from('something else') : good));
  assert.equal(buf, good);
});
test('when every source fails, the update fails with the last reason', async () => {
  await assert.rejects(downloadPackage(pkg, RAW, 'engine', async () => Buffer.from('wrong')), /did not match its checksum/);
  await assert.rejects(downloadPackage(pkg, RAW, 'engine', async () => { throw new Error('Timed out'); }), /Timed out/);
});
