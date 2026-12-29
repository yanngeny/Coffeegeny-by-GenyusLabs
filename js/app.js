import { init as initUi, refresh } from './ui.js';

initUi(document.getElementById('app'));

// Retour dans l'appli : on recharge (un autre membre du foyer a pu enregistrer une tasse).
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) refresh();
});
