// Mapping a screen: the wizard's handles change the saved mapping, and the canvas keeps drawing with it.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startApp, waitFor } from './harness.mjs';

let app;
before(async () => { app = await startApp({ content: { flat: ['Test card.png'], models: ['Toy car.glb'] } }); });
after(async () => { if (app) await app.close(); });

const savedMaps = () => app.control.evaluate(() => window.__ctl.cfg.map || {});

test('dragging a corner and an edge handle in the wizard saves a mapping with a curved edge', async () => {
  await app.press('Open canvas');
  await waitFor('the canvas to report', () => app.status());
  await app.press('Settings');
  await waitFor('the mapping section', () => app.control.evaluate(() => [...document.querySelectorAll('button')].some((b) => b.textContent.trim() === 'Start mapping')));
  await app.press('Start mapping');
  await waitFor('the wizard', () => app.control.evaluate(() => !!document.querySelector('.wizbox')));
  await app.control.evaluate(() => [...document.querySelectorAll('.wizbox button')].find((b) => /Next|Start/.test(b.textContent)).click());
  const box = await waitFor('the diagram of the display', () => app.control.locator('canvas.wizcv').boundingBox().catch(() => null));
  // the diagram draws the display inside a 40 pixel margin, with y running down
  const at = (x, y) => [box.x + 40 + x * (box.width - 80), box.y + 40 + y * (box.height - 80)];
  const drag = async (from, to) => {
    await app.control.mouse.move(...at(...from));
    await app.control.mouse.down();
    await app.control.mouse.move(...at(...to), { steps: 4 });
    await app.control.mouse.up();
  };
  await drag([0, 1], [0.06, 0.94]);     // the bottom left corner, inwards
  await drag([0.5, 0], [0.5, 0.1]);     // the middle handle of the top edge, downwards
  const map = await waitFor('the mapping to be saved', async () => {
    const maps = Object.values(await savedMaps());
    return maps.find((saved) => saved.pins && saved.bows) || null;
  });
  assert.equal(map.bows.length, 4, 'four edges');
  assert.ok(map.bows.some((edge) => edge.some((bow) => Math.hypot(bow[0], bow[1]) > 0.02)), 'one edge is pulled into a curve');
  assert.ok(map.pins.some((pin) => Math.abs(pin[0] - 0.06) < 0.02), 'the corner moved');
});

test('content still loads and draws on the mapped canvas', async () => {
  await app.control.evaluate(() => { document.querySelector('.wizbox') && [...document.querySelectorAll('.wizbox button')].find((b) => /Finish|Done|Close|Next/.test(b.textContent)).click(); });
  await app.control.evaluate(() => { const ctl = window.__ctl, find = (name) => ctl.library.find((item) => item.name === name); ctl.showItem(find('Toy car')); ctl.addItem(find('Test card')); });
  await waitFor('both layers to load', async () => {
    const status = await app.status();
    const list = status ? Object.values(status.layers) : [];
    return list.length === 2 && list.every((layer) => layer.loaded && !layer.error);
  });
  const first = (await app.status()).stats, later = await waitFor('the canvas to keep reporting', async () => { const stats = (await app.status()).stats; return stats && first && stats.n > first.n ? stats : null; });
  assert.ok(later.n > first.n);
});

test('nothing threw an error along the way', () => assert.deepEqual(app.errors, []));
