// Not a test: saves a picture of every tab of the control panel, to compare before and after a change to its look.
//   node test/tab-pictures.mjs <folder to save into>
import fs from 'node:fs';
import path from 'node:path';
import { startApp } from './harness.mjs';

const folder = process.argv[2] || 'tab-pictures';
fs.mkdirSync(folder, { recursive: true });
const app = await startApp({ content: { models: ['Toy car.glb'], flat: ['Test card.png'] } });
try {
  await app.control.evaluate(() => { const ctl = window.__ctl; ctl.showItem(ctl.library.find((item) => item.name === 'Test card')); });
  await new Promise((done) => setTimeout(done, 2500));
  for (const tab of ['canvas', 'nodes', 'content', 'setup', 'perf', 'help']) {
    await app.control.evaluate((id) => document.getElementById(`tab-${id}`).click(), tab);
    await new Promise((done) => setTimeout(done, 1800));
    await app.control.screenshot({ path: path.join(folder, `${tab}.png`), timeout: 60000 });
  }
  console.log('saved to', folder, 'errors', app.errors);
} finally { await app.close(); }
