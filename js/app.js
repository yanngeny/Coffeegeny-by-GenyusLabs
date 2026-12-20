import { init as initUi, goBack, refresh } from './ui.js';
import { isWeb } from './supa.js';
import { VERSION } from './version.js';

initUi(document.getElementById('app'));

// Retour dans l'appli : on recharge (un autre membre du foyer a pu enregistrer une tasse).
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) refresh();
});
const AppPlugin = window.Capacitor?.Plugins?.App;
AppPlugin?.addListener?.('appStateChange', (s) => {
  if (s.isActive) refresh();
});
// Bouton retour d'Android : remonte d'un écran ; sur l'écran du matin, il quitte l'appli.
AppPlugin?.addListener?.('backButton', () => {
  if (!goBack()) AppPlugin.exitApp?.();
});

// Version web installée sur l'écran d'accueil : le service worker garde les fichiers pour ouvrir l'appli sans
// réseau. Son adresse porte la version, pour qu'une nouvelle version remplace l'ancienne d'elle-même.
if (isWeb() && 'serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register(`sw.js?v=${VERSION}`, { scope: './' }).catch(() => {});
}
