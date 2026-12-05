// Not a test: saves a picture of a model with glass in front of a 360 picture, to look at by eye.
//   node test/glass-look.mjs <file to save>
import { startApp, waitFor } from './harness.mjs';
const app = await startApp({ content: { models: ['Toy car.glb'], 360: ['Panorama sample (360 x 60).jpg'] } });
try {
  await app.control.evaluate(() => {
    const ctl = window.__ctl, find = (name) => ctl.library.find((item) => item.name.startsWith(name));
    ctl.showItem(find('Panorama')); ctl.addItem({ ...find('Toy car'), sure: true });
  });
  await new Promise((done) => setTimeout(done, 1500));
  await app.control.evaluate(() => { const ctl = window.__ctl, car = ctl.layers.find((layer) => layer.type === 'model'); ctl.updateLayer(car.id, { model: { ...(car.model || {}), size: 2.6, distance: 1.6, ground: false } }, true); });
  await app.press('Open canvas');
  await waitFor('both layers to load', async () => { const status = await app.status(); const list = status ? Object.values(status.layers) : []; return list.length === 2 && list.every((layer) => layer.loaded); });
  await new Promise((done) => setTimeout(done, 9000));
  await app.canvas().screenshot({ path: process.argv[2] || 'glass.png', timeout: 90000 });
  console.log('errors', app.errors);
} finally { await app.close(); }
