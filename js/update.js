// Mises à jour automatiques. Chargé à part de l'appli (index.html) et sans rien importer : si une version avait un
// problème, la suivante s'installerait quand même.
// Le service worker (sw.js) télécharge la nouvelle version en arrière-plan ; ici, on vérifie souvent s'il y en a une,
// et on bascule dessus quand l'appli est au repos : jamais pendant une tasse, une saisie ou une fenêtre ouverte.
const CHECK = 30 * 60000; // appli laissée ouverte : une vérification toutes les 30 min
const CALM = 3000; // rien touché depuis 3 s

let reg = null;
let lastCheck = 0;
let lastTouch = 0;
let changed = false; // la nouvelle version est en place : il reste à recharger la page
let reloading = false;

function quiet() {
  // Retour de connexion Google ou lien de recette : on laisse l'appli le traiter d'abord.
  if (/[?&#](code|access_token|r|go|sos|cafe)=/.test(location.search + location.hash)) return false;
  if (document.getElementById('splash') && performance.now() < 12000) return false; // démarrage en cours
  if (!document.hidden && Date.now() - lastTouch < CALM) return false;
  return window.__coffeegenyQuiet ? window.__coffeegenyQuiet(document.hidden) : true; // posé par ui.js
}
function step() {
  if (reloading || !quiet()) return;
  if (changed) {
    reloading = true;
    try {
      sessionStorage.setItem('coffeegeny.nosplash', '1'); // pas d'animation de démarrage pour ce rechargement
    } catch {
      /* ignore */
    }
    location.reload();
  } else reg?.waiting?.postMessage({ type: 'apply' });
}
function check() {
  if (!reg || navigator.onLine === false || Date.now() - lastCheck < 60000) return;
  lastCheck = Date.now();
  reg.update().catch(() => {});
}

if ('serviceWorker' in navigator && (location.protocol === 'https:' || window.__swTest)) {
  let controlled = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    // Toute première visite : la page vient du réseau, elle est déjà à jour.
    if (!controlled) return void (controlled = true);
    changed = true;
    step();
  });
  for (const ev of ['pointerdown', 'keydown', 'input', 'scroll']) addEventListener(ev, () => (lastTouch = Date.now()), { capture: true, passive: true });
  // updateViaCache 'none' : le script du service worker ne vient jamais du cache du navigateur.
  navigator.serviceWorker
    .register('sw.js', { scope: './', updateViaCache: 'none' })
    .then((r) => {
      reg = r;
      check();
    })
    .catch(() => {});
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) check();
    step();
  });
  addEventListener('online', check);
  setInterval(check, CHECK);
  setInterval(step, 2000);
}
