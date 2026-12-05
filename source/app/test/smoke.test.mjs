// The app starts, opens its canvas across a half-cube room's outputs, and shows content without errors.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startApp, waitFor } from './harness.mjs';

let app;
before(async () => { app = await startApp({ content: { models: ['Toy car.glb'], flat: ['Test card.png'], 360: ['Panorama sample (360 x 60).jpg'] } }); });
after(async () => { if (app) await app.close(); });

test('the control panel lists the library', async () => {
  const wanted = ['Toy car', 'Test card'];
  const names = await waitFor('the library to be read', async () => {
    const found = await app.control.evaluate(() => window.__ctl.library.map((item) => item.name));
    return wanted.every((name) => found.includes(name)) ? found : null;
  }, { timeout: 20000 });
  assert.ok(names.length >= wanted.length);
});

test('the canvas opens across the three outputs', async () => {
  await app.control.getByRole('button', { name: 'Open canvas' }).click();
  const status = await waitFor('the canvas to report', () => app.status());
  assert.deepEqual(status.render, [1920, 360], 'three 640 by 360 outputs make one 1920 by 360 canvas');
});

test('a model and a boxed picture load on the canvas', async () => {
  await app.control.evaluate(() => {
    const ctl = window.__ctl, find = (name) => ctl.library.find((item) => item.name === name);
    ctl.showItem(find('Toy car'));
    ctl.addItem(find('Test card'));
  });
  const layers = await waitFor('both layers to load', async () => {
    const status = await app.status();
    const list = status ? Object.values(status.layers) : [];
    return list.length === 2 && list.every((layer) => layer.loaded) ? list : null;
  });
  assert.deepEqual(layers.map((layer) => layer.kind).sort(), ['flat', 'model']);
  assert.ok(layers.every((layer) => !layer.error));
});

test('the canvas measures itself for the performance log', async () => {
  const stats = await waitFor('a sample that names the model', async () => {
    const status = await app.status();
    return status && status.stats && status.stats.showing.includes('3D model') ? status.stats : null;
  });
  assert.ok(stats.offered >= 0 && stats.longestWait >= 0);
});

test('the preview and Live view get a small copy of the canvas', async () => {
  const copy = await waitFor('a copy of the canvas', () => app.control.evaluate(() => { const picture = window.__canvasPicture(0); return picture && picture.tagName === 'CANVAS' ? [picture.width, picture.height] : null; }));
  assert.ok(copy[0] > 0 && copy[0] <= 1920 && copy[1] > 0);
});

test('a hidden web page can be made and recorded as a stream', async () => {
  const result = await app.control.evaluate(async () => {
    const shell = window.engineShell;
    const made = await shell.webCreate({ id: 'test-page', url: 'data:text/html,<body style="background:rgb(0,200,80)">', width: 800, height: 400, zoom: 1, stream: true });
    const source = await shell.webStream('test-page');
    const stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { mandatory: { chromeMediaSource: 'tab', chromeMediaSourceId: source, maxWidth: made.width, maxHeight: made.height } } });
    const video = Object.assign(document.createElement('video'), { muted: true, srcObject: stream });
    video.play().catch(() => {});
    // a stream has its first picture once the video knows its size. A still page is asked to draw again until then.
    // If that is not enough it is loaded again once, as the canvas does.
    for (let i = 0; i < 40 && !video.videoWidth; i++) {
      if (i === 6) shell.webNav('test-page', 'reload'); else shell.webInvalidate('test-page');
      await new Promise((done) => setTimeout(done, 200));
    }
    const size = [video.videoWidth, video.videoHeight];
    stream.getTracks().forEach((track) => track.stop());
    await shell.webDestroy('test-page');
    return { made, size };
  });
  assert.equal(result.made.stream, true);
  assert.deepEqual(result.size, [result.made.width, result.made.height]);
});

test('the app reports the graphics card and displays', async () => {
  const graphics = await app.control.evaluate(() => window.engineShell.graphics());
  assert.equal(graphics.displays.length, 4);
  assert.ok(graphics.features, 'which features run on the card');
});

test('nothing threw an error along the way', () => assert.deepEqual(app.errors, []));
