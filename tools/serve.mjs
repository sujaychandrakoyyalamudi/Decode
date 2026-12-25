// A tiny static server for local development and the end-to-end checks.
//   node tools/serve.mjs [--port 4173] [--content path/to/other/content]
// --content serves another folder at /content/, which lets tests run against
// a synthetic content set without touching the real one.

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.ics': 'text/calendar; charset=utf-8',
};

export function startServer({ port = 4173, content = null, base = '', overrides = null } = {}) {
  const contentDir = content ? path.resolve(content) : null;
  const server = http.createServer((req, res) => {
    let url = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (base) {
      if (!url.startsWith(base)) {
        res.writeHead(404).end('Not found');
        return;
      }
      url = url.slice(base.length) || '/';
    }
    if (url.endsWith('/')) url += 'index.html';
    // overrides: { '/path': 'body' } replaces single files, for tests.
    if (overrides && Object.hasOwn(overrides, url)) {
      res.writeHead(200, { 'content-type': TYPES[path.extname(url)] || 'application/octet-stream', 'cache-control': 'no-store' });
      res.end(overrides[url]);
      return;
    }
    let file;
    if (contentDir && url.startsWith('/content/')) file = path.join(contentDir, url.slice('/content/'.length));
    else file = path.join(ROOT, url);
    const inside = (dir) => file === dir || file.startsWith(dir + path.sep);
    const allowed = inside(ROOT) || (contentDir && inside(contentDir));
    if (!allowed || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
      res.writeHead(404, { 'content-type': 'text/plain' }).end('Not found');
      return;
    }
    res.writeHead(200, {
      'content-type': TYPES[path.extname(file)] || 'application/octet-stream',
      'cache-control': 'no-store',
    });
    fs.createReadStream(file).pipe(res);
  });
  return new Promise((resolve) => server.listen(port, '127.0.0.1', () => resolve(server)));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const arg = (name, fallback) => {
    const i = process.argv.indexOf(`--${name}`);
    return i > 0 ? process.argv[i + 1] : fallback;
  };
  const port = Number(arg('port', 4173));
  const content = arg('content', null);
  await startServer({ port, content });
  console.log(`Decode is running at http://127.0.0.1:${port}/${content ? ` (content from ${content})` : ''}`);
}
