// One worker for Web/PWA. Online navigation gets fresh HTML; never cache API data.
const CACHE = 'lexuan-__BUILD_VERSION__';

self.addEventListener('install', () => self.skipWaiting());

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const old = (await caches.keys()).filter(k => k.startsWith('lexuan-') && k !== CACHE);
    // Keep two previous asset generations for tabs still running an older bundle.
    await Promise.all(old.slice(0, Math.max(0, old.length - 2)).map(k => caches.delete(k)));
    await self.clients.claim();
  })());
});

async function fallback(req) {
  const current = await caches.open(CACHE);
  const cached = await current.match(req);
  if (cached) return cached;
  const keys = await caches.keys();
  const ordered = keys.filter(k => k.startsWith('lexuan-') && k !== CACHE).reverse();
  for (const key of ordered) {
    const cache = await caches.open(key);
    const hit = await cache.match(req);
    if (hit) return hit;
  }
  return undefined;
}
async function remember(req,res) {
  if (!res.ok || res.redirected) return;
  try {
    const copy = res.clone();
    await (await caches.open(CACHE)).put(req,copy);
  } catch { /* cache quota must not break online app */ }
}
self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (req.mode === 'navigate') {
    // Keep the two HTML entry points isolated, including offline fallback.
    const entry = url.pathname === '/v2' || url.pathname.startsWith('/v2/') ? '/v2/' : '/';
    event.respondWith((async () => {
      try {
        const res = await fetch(req, {cache:'no-cache'});
        if (res.headers.get('content-type')?.includes('text/html')) event.waitUntil(remember(entry,res));
        return res;
      } catch {
        return (await fallback(entry)) || new Response('Không có kết nối mạng. Vui lòng kết nối lại.',{status:503,headers:{'Content-Type':'text/plain; charset=utf-8'}});
      }
    })());
    return;
  }
  if (!url.pathname.startsWith('/assets/')) return;
  event.respondWith((async () => {
    // Versioned entry URLs and hashed chunks use exact keys; unversioned app entry revalidates.
    const mutable = ['/assets/app.js','/assets/app.css','/assets/v2.css','/assets/retail.css'].includes(url.pathname) && !url.searchParams.has('v');
    if (!mutable) {
      const hit = await caches.match(req,{cacheName:CACHE});
      if (hit) return hit;
    }
    try {
      const res = await fetch(req, mutable ? {cache:'no-cache'} : undefined);
      const type = res.headers.get('content-type') || '';
      // A missing hashed chunk may belong to an older tab. Never serve HTML as JS.
      if(!res.ok||type.includes('text/html'))return (await fallback(req))||res;
      event.waitUntil(remember(req,res));
      return res;
    } catch {
      const hit = await fallback(req);
      return hit || Response.error();
    }
  })());
});
