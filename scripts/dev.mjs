import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { watch } from 'node:fs';
import { extname, resolve, sep } from 'node:path';
import { build } from './build.mjs';
import { rootDirs } from './modules.mjs';

const mime = {
  '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css',
  '.mp3': 'audio/mpeg', '.ttf': 'font/ttf', '.svg': 'image/svg+xml', '.txt': 'text/plain',
};
const port = Number(process.env.PORT || 4173);
const root = resolve('dist');
createServer(async (req, res) => {
  try {
    const pathname = new URL(req.url, 'http://localhost').pathname;
    const file = resolve(root, pathname === '/' ? 'index.html' : '.' + decodeURIComponent(pathname));
    if (!file.startsWith(root + sep) || !mime[extname(file)]) throw new Error();
    const bytes = await readFile(file);
    res.writeHead(200, { 'Content-Type': mime[extname(file)], 'Cache-Control': 'no-store' });
    res.end(bytes);
  } catch {
    res.writeHead(404).end('Not found');
  }
}).listen(port, '127.0.0.1', () => console.log(`Murmur Studio  http://127.0.0.1:${port}/`));

let timer;
for (const dir of [...rootDirs.map(root => root + '/src'), 'apps/studio/public']) {
  watch(dir, { recursive: true }, () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      try { build(); } catch (error) { console.error(error.message); }
    }, 140);
  });
}
