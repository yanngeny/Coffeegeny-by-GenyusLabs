// Service worker de l'appli (GitHub Pages) : une version s'installe en entier ou pas du tout.
// À la publication, scripts/build-pages.js inscrit ici la version et l'empreinte (SHA-256) de chaque fichier. Ce script
// change donc à chaque publication : le navigateur le voit, télécharge la nouvelle version à côté de l'ancienne, en
// contournant ses caches, et vérifie chaque fichier. Un seul fichier périmé ou manquant : on garde l'ancienne version
// et on réessaie plus tard. L'appli ne mélange ainsi jamais deux versions.
// js/update.js décide du moment de passer à la nouvelle version (jamais pendant une tasse ou une saisie).
// Supabase, Google et GitHub passent directement par le réseau, sans cache.
const VERSION = 'dev';
const FILES = {}; // { 'js/app.js': empreinte } ; vide en développement : tout passe par le réseau
const OCR = 'dev'; // empreinte du lecteur d'étiquette (plusieurs Mo), gardé d'une version à l'autre s'il ne change pas
const CACHE = `coffeegeny-${VERSION}`;
const OCR_CACHE = `coffeegeny-ocr-${OCR}`;
const urlOf = (f) => new URL(f, self.registration.scope).href;

const hex = (buf) => [...new Uint8Array(buf)].map((x) => x.toString(16).padStart(2, '0')).join('');
async function fetchFile(cache, file, hash) {
  // Fichier inchangé depuis la version en place : on le recopie, sans le retélécharger.
  const old = await caches.match(urlOf(file));
  if (old && old.headers.get('x-hash') === hash) return cache.put(urlOf(file), old);
  const res = await fetch(`${urlOf(file)}?h=${hash.slice(0, 16)}`, { cache: 'no-store' });
  if (!res.ok) throw new Error(`${file} : ${res.status}`);
  const buf = await res.arrayBuffer();
  if (hex(await crypto.subtle.digest('SHA-256', buf)) !== hash) throw new Error(`${file} : pas la bonne version`);
  return cache.put(urlOf(file), new Response(buf, { headers: { 'content-type': res.headers.get('content-type') || 'application/octet-stream', 'x-hash': hash } }));
}

self.addEventListener('install', (e) => {
  e.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      try {
        await Promise.all(Object.entries(FILES).map(([f, h]) => fetchFile(cache, f, h)));
      } catch (err) {
        await caches.delete(CACHE);
        throw err; // installation refusée : la version en place continue, nouvel essai à la prochaine vérification
      }
      // Versions 2.34.1 et plus anciennes (sw.js?v=…) : elles ne savent pas demander le passage, on le fait d'office ;
      // la page ouverte continue telle quelle et la nouvelle version s'affiche à l'ouverture suivante.
      if (self.registration.active?.scriptURL.includes('?v=')) await self.skipWaiting();
    })(),
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('coffeegeny-') && k !== CACHE && k !== OCR_CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

// L'appli est au repos : la nouvelle version, déjà téléchargée, prend la place de l'ancienne.
self.addEventListener('message', (e) => {
  if (e.data?.type === 'apply') self.skipWaiting();
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  const scope = new URL(self.registration.scope);
  if (url.origin !== scope.origin || !url.pathname.startsWith(scope.pathname)) return;
  const path = url.pathname.slice(scope.pathname.length);
  // L'écran d'accueil s'ouvre avec ou sans paramètres (?code=… au retour de Google, ?r=… d'une recette).
  const file = path === '' && req.mode === 'navigate' ? 'index.html' : path;
  if (FILES[file]) {
    e.respondWith(
      caches
        .open(CACHE)
        .then((c) => c.match(urlOf(file)))
        .then((hit) => hit || fetch(req, { cache: 'no-cache' })),
    );
  } else if (path.startsWith('vendor/ocr/') && OCR !== 'dev') {
    e.respondWith(
      caches.open(OCR_CACHE).then(async (c) => {
        const hit = await c.match(req, { ignoreSearch: true });
        if (hit) return hit;
        const res = await fetch(req, { cache: 'no-cache' });
        if (res.status === 200) c.put(req, res.clone()).catch(() => {});
        return res;
      }),
    );
  }
});

// Rappels envoyés par le serveur (fonction Edge send-reminders) : { title, body, tag }.
// badge : petite icône de la barre d'état ; Android n'en garde que la silhouette, il faut donc un fond transparent.
self.addEventListener('push', (e) => {
  let d = {};
  try {
    d = e.data ? e.data.json() : {};
  } catch {
    d = { title: 'Coffeegeny', body: e.data ? e.data.text() : '' };
  }
  e.waitUntil(self.registration.showNotification(d.title || 'Coffeegeny', { body: d.body || '', tag: d.tag, icon: 'icons/icon-192.png', badge: 'icons/badge-96.png', data: { url: './' } }));
});
// Appui sur la notification : on rouvre l'appli (ou on la ramène devant si elle est déjà ouverte).
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      const home = new URL(self.registration.scope).pathname;
      // La page de présentation (decouvrir/) est sous la même adresse, mais ce n'est pas l'appli.
      const open = list.find((c) => [home, `${home}index.html`].includes(new URL(c.url).pathname));
      return open ? open.focus() : self.clients.openWindow(self.registration.scope);
    }),
  );
});
