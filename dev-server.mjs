// Servidor estático mínimo para desarrollo: `node dev-server.mjs`
// Hace falta porque los ES modules nativos no cargan desde file://.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('.', import.meta.url)).replace(/\/$/, '');
const PORT = Number(process.env.PORT ?? 8000);
// Sólo esta computadora. Para probar desde el teléfono: HOST=0.0.0.0 node dev-server.mjs
const HOST = process.env.HOST ?? '127.0.0.1';
// Sólo lo que la app necesita: el resto de la carpeta (.git, .claude, notas) no se sirve.
const PUBLIC = /^\/(index\.html|test\.html|(js|css|vendor|test)\/[^\\]*)$/;
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.json': 'application/json',
};

createServer(async (req, res) => {
  let pathname;
  try {
    pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
  } catch {
    res.writeHead(400).end('bad request');
    return;
  }
  const path = normalize(pathname === '/' ? '/index.html' : pathname);
  if (!PUBLIC.test(path) || path.includes('/.')) {
    res.writeHead(404).end('not found');
    return;
  }
  const target = join(ROOT, path);
  if (target !== ROOT && !target.startsWith(ROOT + sep)) {
    res.writeHead(403).end('forbidden');
    return;
  }
  try {
    const data = await readFile(target);
    res.writeHead(200, {
      'content-type': TYPES[extname(target)] ?? 'application/octet-stream',
      'cache-control': 'no-store',
    });
    res.end(data);
  } catch {
    res.writeHead(404).end('not found');
  }
}).listen(PORT, HOST, () => console.log(`BoxMaker en http://localhost:${PORT}`));
