import { init as initUi, goBack, refresh } from './ui.js';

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
