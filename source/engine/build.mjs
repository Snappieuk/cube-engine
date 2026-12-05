import { build } from 'esbuild';
import fs from 'fs';
const out = 'dist/engine/';
for (const name of ['output', 'control']) {
  await build({ entryPoints: [`src/${name}.js`], bundle: true, format: 'iife', minify: true, outfile: out + name + '.js', target: 'es2020' });
  fs.copyFileSync(`src/${name}.html`, out + name + '.html');
}
// the control panel's stylesheets go into its page, so it stays one file
{
  // the order matters: a later file's rule wins over an earlier one
  const styles = ['tokens', 'layout', 'panels', 'look', 'nodeeditor', 'finish', 'live-performance'].map((name) => fs.readFileSync(`src/styles/${name}.css`, 'utf8')).join('\n');
  const page = fs.readFileSync('src/control.html', 'utf8').replace('/* styles: the files in src/styles are put here by build.mjs */', () => styles);
  fs.writeFileSync(out + 'control.html', page);
}
fs.copyFileSync('src/remote.html', out + 'remote.html');
for (const name of ['pdfrender', 'pptxrender', 'pptxtemplate', 'roomedit']) {
  await build({ entryPoints: [`src/${name}.js`], bundle: true, format: 'esm', minify: true, outfile: out + name + '.js', target: 'es2022',
    platform: 'browser', external: ['fs', 'https', 'image-size', 'node:fs', 'node:https', 'node:url'], logLevel: 'error' });
}
fs.copyFileSync('node_modules/pdfjs-dist/build/pdf.worker.min.mjs', out + 'pdf.worker.min.mjs');
// the engine's version, for updates: minShell is the oldest desktop app it runs in
fs.writeFileSync(out + 'version.json', JSON.stringify({ version: fs.readFileSync('VERSION', 'utf8').trim(), minShell: '1.6.0' }));
fs.cpSync('node_modules/three/examples/jsm/libs/draco/gltf', out + 'draco', { recursive: true });
fs.cpSync('node_modules/three/examples/jsm/libs/basis', out + 'basis', { recursive: true });
fs.cpSync('src/samples', out + 'samples', { recursive: true });
for (const f of ['basis/README.md', 'draco/draco_encoder.js']) try { fs.rmSync(out + f); } catch (e) {}
console.log('built', fs.readdirSync(out).map((f) => f + ' ' + (fs.statSync(out + f).size / 1024).toFixed(0) + 'KB').join(', '));
