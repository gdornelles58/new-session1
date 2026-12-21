/* Deixa o aplicativo instalável e abre rápido mesmo com internet fraca.
   Só guarda os arquivos do próprio app. Nunca guarda dados de login,
   pedidos ou qualquer resposta do servidor (Supabase). */
const VERSAO = 'pedidos-v3';
const ARQUIVOS = ['./', 'index.html', 'estilo.css', 'app.js', 'catalogo.js', 'lote.js', 'olho.js', 'nav.js', 'instalar.js', 'tema.js', 'config.js',
  'manifest.json', 'icones/icon-192.png', 'icones/icon-512.png', 'icones/icon-maskable-512.png', 'icones/apple-touch-icon.png',
  'icones/favicon-32.png', 'icones/icon.svg'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSAO).then(c => c.addAll(ARQUIVOS)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSAO).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;          // Supabase, fontes, CDN: direto pela rede
  // Rede primeiro (sempre a versão mais nova); se estiver sem internet, usa a cópia guardada.
  e.respondWith(fetch(req).then(res => {
    if (res.ok && res.type === 'basic') { const cp = res.clone(); caches.open(VERSAO).then(c => c.put(req, cp)); }
    return res;
  }).catch(() => caches.match(req, { ignoreSearch: true }).then(r => r || (req.mode === 'navigate' ? caches.match('index.html') : Response.error()))));
});
