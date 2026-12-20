// Service worker de la version web (GitHub Pages) : garde les fichiers de l'appli pour qu'elle s'ouvre
// même sans réseau. Il ne touche qu'aux fichiers de l'appli (même adresse) : Supabase, Google et GitHub
// passent directement par le réseau, sans cache.
// La version arrive dans l'adresse du script (sw.js?v=2.19.1) : à chaque nouvelle version, le navigateur
// installe un nouveau service worker et l'ancien cache est effacé.
const VERSION = new URL(self.location.href).searchParams.get('v') || 'dev';
const CACHE = `coffeegeny-${VERSION}`;
// Liste remplie par scripts/build-pages.js au moment de la publication (vide en développement).
const FILES = [];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches
      .open(CACHE)
      .then((c) => c.addAll(['./', ...FILES]))
      .catch(() => {})
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('coffeegeny-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

// Réseau d'abord (la version en ligne est toujours la plus récente), le cache seulement hors ligne.
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  e.respondWith(
    fetch(req)
      .then((res) => {
        if (res.ok && res.type === 'basic') {
          const copy = res.clone();
          // L'écran d'accueil est rangé sans ses paramètres (?code=… au retour de Google, ?r=… d'une recette).
          const key = req.mode === 'navigate' ? './' : req;
          caches.open(CACHE).then((c) => c.put(key, copy)).catch(() => {});
        }
        return res;
      })
      .catch(async () => (await caches.match(req, { ignoreSearch: true })) || (req.mode === 'navigate' && (await caches.match('./'))) || Response.error()),
  );
});
