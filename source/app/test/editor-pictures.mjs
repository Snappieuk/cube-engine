// Not a test: saves pictures of the node editor and the room editor, to compare before and after a change to them.
//   node test/editor-pictures.mjs <folder to save into>
import fs from 'node:fs';
import path from 'node:path';
import { startApp } from './harness.mjs';

const folder = process.argv[2] || 'editor-pictures';
fs.mkdirSync(folder, { recursive: true });
const wait = (ms) => new Promise((done) => setTimeout(done, ms));
const app = await startApp({ content: { flat: ['Test card.png'] } });
const shot = (name) => app.control.screenshot({ path: path.join(folder, `${name}.png`), timeout: 60000 });
try {
  await app.control.evaluate(() => { const ctl = window.__ctl; ctl.addItem({ id: 'visual/test', kind: 'visual', name: 'Test visual', sure: true }); });
  await wait(1500);
  await app.control.evaluate(() => { const ctl = window.__ctl; ctl.editInNodes(ctl.layers.find((layer) => layer.type === 'visual')); });
  await wait(2500);
  await shot('nodes-open');
  await app.press('Samples'); await wait(600);
  await shot('nodes-samples-menu');
  await app.control.evaluate(() => [...document.querySelectorAll('.ctxitem')].find((item) => item.textContent.includes('Water droplet')).click()); await wait(2500);
  await shot('nodes-sample-added');
  await app.control.evaluate(() => document.getElementById('tab-setup').click()); await wait(1200);
  await app.press('Advanced'); await wait(3000);
  await shot('room-editor');
  console.log('saved to', folder, 'layers', await app.control.evaluate(() => window.__ctl.layers.map((layer) => layer.type).join(',')), 'errors', app.errors);
} finally { await app.close(); }
