// The app starts, opens its canvas across a cube room's outputs, and shows content without errors.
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

test('nothing threw an error along the way', () => assert.deepEqual(app.errors, []));
