import { init as initUi, refresh } from './ui.js';
import { VERSION } from './version.js';

initUi(document.getElementById('app'));

// Retour dans l'appli : on recharge (un autre membre du foyer a pu enregistrer une tasse).
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) refresh();
});

// Appli installée sur l'écran d'accueil : le service worker garde les fichiers pour ouvrir l'appli sans
// réseau. Son adresse porte la version, pour qu'une nouvelle version remplace l'ancienne d'elle-même.
if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register(`sw.js?v=${VERSION}`, { scope: './' }).catch(() => {});
}
