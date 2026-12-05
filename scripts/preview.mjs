// Local preview of the web edition:  python3 scripts/build.py web  &&  node scripts/preview.mjs [--port 3000]
// Sends the cross-origin isolation headers the Office engine needs and marks the engine files as Brotli.
import {createServer} from 'node:http';
import {createReadStream} from 'node:fs';
import {stat} from 'node:fs/promises';
import {resolve, extname, sep, dirname} from 'node:path';
import {fileURLToPath} from 'node:url';

const args = process.argv.slice(2);
const option = (name, fallback) => { const at = args.indexOf(name); return at !== -1 && args[at + 1] ? args[at + 1] : fallback; };
const root = resolve(option('--root', resolve(dirname(fileURLToPath(import.meta.url)), '../dist/web')));
const port = Number(option('--port', process.env.PORT || 3000));
const types = {'.js':'text/javascript', '.mjs':'text/javascript', '.html':'text/html; charset=utf-8', '.css':'text/css', '.json':'application/json',
  '.wasm':'application/wasm', '.woff2':'font/woff2', '.ttf':'font/ttf', '.png':'image/png', '.svg':'image/svg+xml', '.mp4':'video/mp4',
  '.ogg':'audio/ogg', '.wav':'audio/wav', '.zip':'application/zip', '.txt':'text/plain; charset=utf-8', '.md':'text/plain; charset=utf-8'};

createServer(async (request, response) => {
  try {
    if (!['GET', 'HEAD'].includes(request.method)) { response.writeHead(405); response.end(); return; }
    const path = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
    if (path.startsWith('/api/')) {
      response.writeHead(401, {'Content-Type':'application/json'});
      response.end(JSON.stringify({error:'로컬 미리보기에서는 클라우드 로그인이 제공되지 않습니다.'}));
      return;
    }
    let file = resolve(root, '.' + path);
    if (file !== root && !file.startsWith(root + sep)) { response.writeHead(404); response.end(); return; }
    let info = await stat(file);
    if (info.isDirectory()) { file = resolve(file, 'index.html'); info = await stat(file); }
    const headers = {'Content-Type':types[extname(file).toLowerCase()] || 'application/octet-stream', 'Content-Length':info.size,
      'Cross-Origin-Embedder-Policy':'require-corp', 'Cross-Origin-Opener-Policy':'same-origin', 'Cross-Origin-Resource-Policy':'same-origin', 'Cache-Control':'no-store'};
    if (/\/office\/runtime\/soffice\.(wasm|data)$/.test(path)) headers['Content-Encoding'] = 'br';
    response.writeHead(200, headers);
    if (request.method === 'HEAD') { response.end(); return; }
    createReadStream(file).on('error', () => response.destroy()).pipe(response);
  } catch { response.writeHead(404); response.end('Not found'); }
}).listen(port, '0.0.0.0', () => console.log('Lucid Studio web preview: http://localhost:' + port + '/  (' + root + ')'));
