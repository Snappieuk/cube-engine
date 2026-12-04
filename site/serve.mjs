// Previews the built site on this PC: node site/serve.mjs [port]
// It sends the same security headers as the real server by reading them from deploy/nginx/security.conf.

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SITE_DIR = path.dirname(fileURLToPath(import.meta.url));
const DIST_DIR = path.join(SITE_DIR, 'dist');
const PORT = Number(process.argv[2]) || 8080;
const CONTENT_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css',
  '.js': 'text/javascript',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.xml': 'application/xml',
  '.txt': 'text/plain',
};

/** Every `add_header Name "value" always;` line in the nginx snippet, as a headers object. */
function securityHeaders() {
  const snippet = fs.readFileSync(path.join(SITE_DIR, 'deploy/nginx/security.conf'), 'utf8');
  return Object.fromEntries([...snippet.matchAll(/^add_header (\S+) "([^"]*)" always;/gm)].map(([, name, value]) => [name, value]));
}

const HEADERS = securityHeaders();

function send(response, status, headers = {}, body = '') {
  response.writeHead(status, { ...HEADERS, ...headers });
  response.end(body);
}

http
  .createServer((request, response) => {
    const pathname = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
    if (pathname === '/health') return send(response, 200, { 'Content-Type': 'text/plain' }, 'ok');
    if (pathname === '/remote') return send(response, 308, { Location: '/remote/' });
    if (pathname.startsWith('/api/') || pathname.startsWith('/account')) return send(response, 404);

    let file = path.join(DIST_DIR, path.normalize(pathname));
    if (file.startsWith(DIST_DIR) && fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, 'index.html');
    if (!file.startsWith(DIST_DIR) || !fs.existsSync(file)) {
      return send(response, 404, { 'Content-Type': CONTENT_TYPES['.html'] }, fs.readFileSync(path.join(DIST_DIR, '404.html')));
    }
    send(response, 200, { 'Content-Type': CONTENT_TYPES[path.extname(file)] || 'application/octet-stream' }, fs.readFileSync(file));
  })
  .listen(PORT, () => console.log(`http://localhost:${PORT}`));
