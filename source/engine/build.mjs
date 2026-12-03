import { build } from 'esbuild';
import fs from 'fs';
const out = 'CubeEngine/engine/';
for (const name of ['output', 'control']) {
  await build({ entryPoints: [`src/${name}.js`], bundle: true, format: 'iife', minify: true, outfile: out + name + '.js', target: 'es2020' });
  fs.copyFileSync(`src/${name}.html`, out + name + '.html');
}
fs.copyFileSync('src/remote.html', out + 'remote.html');
for (const name of ['pdfrender', 'pptxrender', 'pptxtemplate', 'roomedit']) {
  await build({ entryPoints: [`src/${name}.js`], bundle: true, format: 'esm', minify: true, outfile: out + name + '.js', target: 'es2022',
    platform: 'browser', external: ['fs', 'https', 'image-size', 'node:fs', 'node:https', 'node:url'], logLevel: 'error' });
}
fs.copyFileSync('node_modules/pdfjs-dist/build/pdf.worker.min.mjs', out + 'pdf.worker.min.mjs');
// the engine's version, for updates: minShell is the oldest desktop app it runs in
fs.writeFileSync(out + 'version.json', JSON.stringify({ version: fs.readFileSync('VERSION', 'utf8').trim(), minShell: '1.1.0' }));
fs.cpSync('node_modules/three/examples/jsm/libs/draco/gltf', out + 'draco', { recursive: true });
fs.cpSync('node_modules/three/examples/jsm/libs/basis', out + 'basis', { recursive: true });
fs.cpSync('src/samples', out + 'samples', { recursive: true });
for (const f of ['basis/README.md', 'draco/draco_encoder.js']) try { fs.rmSync(out + f); } catch (e) {}
console.log('built', fs.readdirSync(out).map((f) => f + ' ' + (fs.statSync(out + f).size / 1024).toFixed(0) + 'KB').join(', '));
