// The app's small web server, on its own: the routes answer as the control panel expects.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const { startServer } = createRequire(import.meta.url)('../app/server.js');
let running, base, data, engine;

before(async () => {
  data = fs.mkdtempSync(path.join(os.tmpdir(), 'engine3-server-data-'));
  engine = fs.mkdtempSync(path.join(os.tmpdir(), 'engine3-server-engine-'));
  for (const page of ['control.html', 'output.html', 'remote.html']) fs.writeFileSync(path.join(engine, page), `<title>${page}</title>`);
  fs.mkdirSync(path.join(data, 'content', 'flat'), { recursive: true });
  fs.writeFileSync(path.join(data, 'content', 'flat', 'Card.png'), 'not really a picture');
  // content saved by a version before 1.6: a volume page in the old cube folder and a node network
  fs.mkdirSync(path.join(data, 'content', 'cube'), { recursive: true });
  fs.writeFileSync(path.join(data, 'content', 'cube', 'Lake.html'), '<title>lake</title>');
  fs.mkdirSync(path.join(data, 'content', 'visuals'), { recursive: true });
  fs.writeFileSync(path.join(data, 'content', 'visuals', 'Rain.cubenodes'), '{}');
  running = await startServer({ engineDir: engine, dataDir: data, port: 18765 });
  base = `http://127.0.0.1:${running.port}`;
});
after(() => { running.server.close(); for (const folder of [data, engine]) fs.rmSync(folder, { recursive: true, force: true }); });

const get = (address, options) => fetch(base + address, { redirect: 'manual', ...options });

test('this PC is sent to the control panel', async () => {
  const reply = await get('/');
  assert.equal(reply.status, 302);
  assert.equal(reply.headers.get('location'), '/control');
  assert.match(await (await get('/control')).text(), /control\.html/);
});
test('engine files and content files are served, and nothing outside them', async () => {
  assert.match(await (await get('/engine/output.html')).text(), /output\.html/);
  assert.equal(await (await get('/content/flat/Card.png')).text(), 'not really a picture');
  assert.equal((await get('/engine/..%2F..%2Fetc%2Fpasswd')).status, 404);
});
test('the library lists what is in the content folder', async () => {
  const { items } = await (await get('/api/library')).json();
  assert.deepEqual(items.map((item) => [item.name, item.kind]).sort(), [['Card', 'flat'], ['Lake', 'volume'], ['Rain', 'visual']]);
});
test('content from before 1.6 moves to the new folder, and its old addresses still work', async () => {
  assert.ok(fs.existsSync(path.join(data, 'content', 'volume', 'Lake.html')));
  assert.ok(!fs.existsSync(path.join(data, 'content', 'cube')));
  const { items } = await (await get('/api/library')).json();
  assert.equal(items.find((item) => item.name === 'Lake').id, 'volume/Lake.html');
  assert.match(await (await get('/content/cube/Lake.html')).text(), /lake/);
  assert.match(await (await get('/content/volume/Lake.html')).text(), /lake/);
});
test('settings are saved and read back', async () => {
  await get('/api/config', { method: 'POST', body: JSON.stringify({ perf: 'fastest' }) });
  assert.equal((await (await get('/api/config')).json()).perf, 'fastest');
});
test('a session is saved, listed, read and deleted', async () => {
  await get('/api/sessions/Open%20day', { method: 'POST', body: JSON.stringify({ layers: [] }) });
  const listed = await (await get('/api/sessions')).json();
  assert.ok(JSON.stringify(listed).includes('Open day'));
  assert.deepEqual(await (await get('/api/sessions/Open%20day')).json(), { layers: [] });
  await get('/api/sessions/Open%20day', { method: 'DELETE' });
  assert.ok(!JSON.stringify(await (await get('/api/sessions')).json()).includes('Open day'));
});
test('HEAD is answered like GET, without a body', async () => {
  const reply = await get('/control', { method: 'HEAD' });
  assert.equal(reply.status, 200);
  assert.equal(await reply.text(), '');
});
test('an address the server does not know gets a 404', async () => {
  assert.equal((await get('/api/nothing-here')).status, 404);
  assert.equal((await get('/api/library', { method: 'DELETE' })).status, 404);
});
