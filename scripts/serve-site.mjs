import { createServer } from 'node:http';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, extname, join, posix, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const siteDir = resolve(root, '_site');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
};

export function createSiteServer(baseDir = siteDir) {
  return createServer((req, res) => {
    const reqUrl = new URL(req.url || '/', 'http://127.0.0.1');
    const rawPath = decodeURIComponent(reqUrl.pathname);
    const normPosix = posix.normalize(rawPath);

    if (!normPosix.startsWith('/')) {
      res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Bad request');
      return;
    }

    const rel = normPosix.replace(/^\/+/, '');
    const candidate = join(baseDir, rel);

    if (candidate.startsWith(baseDir) && existsSync(candidate)) {
      const st = statSync(candidate);
      if (st.isDirectory()) {
        if (!rawPath.endsWith('/')) {
          res.writeHead(301, { Location: `${rawPath}/${reqUrl.search}` });
          res.end();
          return;
        }
        const indexHtml = join(candidate, 'index.html');
        if (existsSync(indexHtml) && statSync(indexHtml).isFile()) {
          res.writeHead(200, {
            'Content-Type': MIME['.html'],
            'Cache-Control': 'no-store',
          });
          res.end(readFileSync(indexHtml));
          return;
        }
      } else if (st.isFile()) {
        res.writeHead(200, {
          'Content-Type': MIME[extname(candidate).toLowerCase()] || 'application/octet-stream',
          'Cache-Control': 'no-store',
        });
        res.end(readFileSync(candidate));
        return;
      }
    }

    const notFoundHtml = join(baseDir, '404.html');
    if (existsSync(notFoundHtml)) {
      res.writeHead(404, {
        'Content-Type': MIME['.html'],
        'Cache-Control': 'no-store',
      });
      res.end(readFileSync(notFoundHtml));
      return;
    }

    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not found');
  });
}

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  if (!existsSync(join(siteDir, 'index.html'))) {
    console.error('Missing _site/index.html. Run "npm run build:site" first.');
    process.exit(1);
  }
  const port = Number(process.env.PORT) || 4174;
  const server = createSiteServer(siteDir);
  server.listen(port, '127.0.0.1', () => {
    console.log(`C3G Tools static site running at http://localhost:${port}/`);
  });
}
