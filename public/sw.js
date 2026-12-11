/* ASPHALT OUTLAWS — Service Worker (gerado por build.py; não edite à mão)
 * - Cada versão tem o PRÓPRIO cache ("ao-static-<versão>"): arquivos antigos e novos nunca se misturam.
 * - A nova versão só é ativada depois de baixar TODOS os arquivos e conferir o SHA-256 de cada um.
 *   Se qualquer arquivo falhar/divergir, a instalação é abortada e a versão atual continua intacta.
 * - Ativação só quando o jogador toca em ATUALIZAR AGORA (mensagem SKIP_WAITING).
 * - Abre offline a última versão instalada. Nunca toca em /ws, /health, Supabase nem salvamentos. */
'use strict';
const VERSION = '2026.12.11-1';
const BUILD_HASH = 'f58c06b09214c42f';
const FILES = {
  "/index.html": "f58c06b09214c42ffc8cc7232891365ab1a6fd9456d6f1c96dee7bc7efdcda1f",
  "/manifest.webmanifest": "a032300930d554092791ea13895dacd3089a8df4f707cc079d010438fa9ea1c0",
  "/icon-192.png": "70ed9b5de43610fadf4aa7c650777e4c10404c97a0f1c390d6c745cf37dff5c0",
  "/icon-512.png": "33a62dddb6a8f02ed92fd0299161a68b005da7b2e7e023de4bd78a0f58e87a6c",
  "/icon-maskable-512.png": "174144f3f3a3295930af008daf82fcd5f1e4fee2261080133d4baa2513c9b980"
};                 /* { "/index.html": "sha256…", … } */
const STRICT = true;                     /* false = só avisa no console quando o hash diverge (veja LEIA-ME) */
const STATIC = 'ao-static-' + VERSION, RT = 'ao-rt2';   /* novo nome: descarta caches de bibliotecas que possam ter sido gravados com erro */
const CDN = ['https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js', 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2'];
const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');

self.addEventListener('install', e => {
  e.waitUntil((async () => {
    const cache = await caches.open(STATIC);
    try {
      for (const path of Object.keys(FILES)) {
        const res = await fetch(path + '?v=' + BUILD_HASH, { cache: 'reload' });
        if (!res.ok) throw new Error('HTTP ' + res.status + ' ' + path);
        const buf = await res.arrayBuffer();
        const got = hex(await crypto.subtle.digest('SHA-256', buf));
        if (got !== FILES[path]) { if (STRICT) throw new Error('hash divergente: ' + path); console.warn('[sw] hash divergente (STRICT off):', path); }
        const headers = { 'Content-Type': res.headers.get('Content-Type') || 'application/octet-stream' };
        await cache.put(path, new Response(buf, { status: 200, headers }));   /* resposta nova: sem redirecionamentos */
      }
    } catch (err) { await caches.delete(STATIC); throw err; }               /* aborta: versão atual continua funcionando */
    const rt = await caches.open(RT);                                         /* bibliotecas externas: melhor esforço */
    await Promise.all(CDN.map(u => fetch(u, { mode: 'cors' }).then(r => r.ok && rt.put(u, r)).catch(() => { })));
  })());
});

self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k !== STATIC && k !== RT) await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener('message', e => {
  const d = e.data || {};
  if (d.type === 'SKIP_WAITING') self.skipWaiting();
  else if (d.type === 'GET_VERSION' && e.ports && e.ports[0]) e.ports[0].postMessage({ version: VERSION, hash: BUILD_HASH });
});

async function swr(req) {
  /* só grava no cache respostas VERIFICADAS (cors + ok). Antes, respostas "opacas" eram gravadas mesmo quando o CDN
     devolvia erro, e o jogo ficava preso com uma biblioteca quebrada até limpar os dados do Chrome. */
  const c = await caches.open(RT), hit = await c.match(req.url);
  const net = fetch(req.url, { mode: 'cors', credentials: 'omit' })
    .then(r => { if (r && r.ok) { c.put(req.url, r.clone()); return r; } return null; }).catch(() => null);
  if (hit) return hit;
  return (await net) || fetch(req).catch(() => Response.error());
}

self.addEventListener('fetch', e => {
  const req = e.request; if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin === self.location.origin) {
    const p = url.pathname;
    if (p === '/ws' || p === '/health' || p === '/version.json' || p === '/sw.js') return;   /* sempre rede */
    if (req.mode === 'navigate') { e.respondWith(caches.open(STATIC).then(c => c.match('/index.html')).then(r => r || fetch(req))); return; }
    if (FILES[p]) { e.respondWith(caches.open(STATIC).then(c => c.match(p)).then(r => r || fetch(req))); return; }
    return;
  }
  if (CDN.includes(req.url) || /(^|\.)(cdnjs\.cloudflare\.com|cdn\.jsdelivr\.net|fonts\.googleapis\.com|fonts\.gstatic\.com)$/.test(url.hostname)) e.respondWith(swr(req));
});