// Petit serveur statique pour l'apercu navigateur du prototype (sans dependance).
// Usage : node tools/serve.mjs [port]
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'src');
const port = Number(process.argv[2] || 8108);
const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.woff2': 'font/woff2',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.json': 'application/json'
};

http.createServer((req, res) => {
  const urlPath = decodeURIComponent((req.url || '/').split('?')[0]);
  const target = path.normalize(path.join(root, urlPath === '/' ? 'index.html' : urlPath));
  if (!target.startsWith(root)) { res.writeHead(403); res.end('Interdit'); return; }
  fs.readFile(target, (error, data) => {
    if (error) { res.writeHead(404); res.end('Introuvable'); return; }
    res.writeHead(200, {
      'Content-Type': types[path.extname(target)] || 'application/octet-stream',
      'Cache-Control': 'no-store, no-cache, must-revalidate'
    });
    res.end(data);
  });
}).listen(port, '127.0.0.1', () => {
  console.log('ScribeMD 8 — aperçu : http://127.0.0.1:' + port + '/');
});
