import {createServer} from 'node:http';
import {createReadStream} from 'node:fs';
import {stat} from 'node:fs/promises';
import {extname} from 'node:path';

const root = new URL('./dist/', import.meta.url);
const types = {'.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.mjs': 'text/javascript',
  '.json': 'application/json', '.map': 'application/json', '.txt': 'text/plain', '.png': 'image/png',
  '.webmanifest': 'application/manifest+json'};
const server = createServer(async (request, response) => {
  try {
    const path = new URL(request.url, 'http://localhost').pathname;
    const file = new URL('.' + (path === '/' ? '/index.html' : path), root);
    if (!file.href.startsWith(root.href) || !(await stat(file)).isFile()) throw new Error('Not found');
    response.setHeader('Content-Type', (types[extname(file.pathname)] || 'application/octet-stream') + '; charset=utf-8');
    createReadStream(file).pipe(response);
  } catch {
    response.writeHead(404).end('Arquivo não encontrado');
  }
});
server.listen(Number(process.argv[2] || 4180), '127.0.0.1', () =>
  console.log('http://127.0.0.1:' + server.address().port));
