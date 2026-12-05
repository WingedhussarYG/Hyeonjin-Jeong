// Lucid Studio service worker for static hosts that cannot set response headers.
// 1. Adds the cross-origin isolation headers the Office engine needs (SharedArrayBuffer).
// 2. Serves the engine files from their .gz copies, unpacked on the fly.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));
self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET' || (request.cache === 'only-if-cached' && request.mode !== 'same-origin')) return;
  const url = new URL(request.url);
  if (url.origin !== location.origin) return;
  const engine = /\/office\/runtime\/soffice\.(wasm|data)$/.test(url.pathname);
  event.respondWith((async () => {
    const response = await (engine ? fetch(url.href + '.gz') : fetch(request));
    if (!response.ok && response.status !== 206 && response.status !== 304) return response;
    const headers = new Headers(response.headers);
    headers.set('Cross-Origin-Embedder-Policy', 'require-corp');
    headers.set('Cross-Origin-Opener-Policy', 'same-origin');
    headers.set('Cross-Origin-Resource-Policy', 'same-origin');
    let body = response.body;
    if (engine) {
      body = response.body.pipeThrough(new DecompressionStream('gzip'));
      headers.delete('Content-Length'); headers.delete('Content-Encoding');
      headers.set('Content-Type', url.pathname.endsWith('.wasm') ? 'application/wasm' : 'application/octet-stream');
    }
    return new Response(response.status === 304 ? null : body, {status:response.status, statusText:response.statusText, headers});
  })());
});
