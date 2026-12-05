// Displays that do not touch: the canvas becomes one window per group of touching displays.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startApp, waitFor, SPLIT_ROOM_DISPLAYS } from './harness.mjs';

let app;
before(async () => { app = await startApp({ displays: SPLIT_ROOM_DISPLAYS, content: { models: ['Toy car.glb'], flat: ['Test card.png'] } }); });
after(async () => { if (app) await app.close(); });

test('the canvas opens as two windows', async () => {
  await app.press('Open canvas');
  const status = await waitFor('the canvas to report', () => app.status());
  assert.equal(status.windows, 2);
});

test('both windows send a copy of their picture for the preview and Live view', async () => {
  await app.control.evaluate(() => { const ctl = window.__ctl; ctl.showItem(ctl.library.find((item) => item.name === 'Test card')); });
  const sizes = await waitFor('a copy from each window', () => app.control.evaluate(() => {
    const copies = [0, 1].map((group) => window.__canvasPicture(group));
    return copies.every((copy) => copy && copy.tagName === 'CANVAS' && copy.width > 0) ? copies.map((copy) => [copy.width, copy.height]) : null;
  }));
  // a copy is the window's own picture, shrunk if it has more pixels than the preview needs
  const shape = ([width, height]) => width / height;
  assert.ok(Math.abs(shape(sizes[0]) - 640 / 360) < 0.02, 'the first window covers one output');
  assert.ok(Math.abs(shape(sizes[1]) - 1280 / 360) < 0.02, 'the second covers two');
});

test('a model loads with the canvas split', async () => {
  // sure: the made-up displays draw slowly, and a slow canvas asks before it adds a model
  await app.control.evaluate(() => { const ctl = window.__ctl; ctl.addItem({ ...ctl.library.find((item) => item.name === 'Toy car'), sure: true }); });
  await waitFor('the model to load', async () => {
    const status = await app.status();
    const list = status ? Object.values(status.layers) : [];
    return list.length === 2 && list.every((layer) => layer.loaded && !layer.error);
  });
});

test('nothing threw an error along the way', () => assert.deepEqual(app.errors, []));
