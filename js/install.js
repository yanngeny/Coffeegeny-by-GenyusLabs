// Installation de la version web sur l'écran d'accueil (PWA) : quand la proposer, et comment selon l'appareil.
// Calcul pur (testable) ; l'affichage de la popup est dans ui.js.
const KEY = 'coffeegeny.web.install';
export const DAY = 86400000;
export const MAX_OFFERS = 3;

// { never, shown, last } : « Ne plus afficher », nombre de propositions, date de la dernière.
export function installState() {
  try {
    return JSON.parse(localStorage.getItem(KEY)) || {};
  } catch {
    return {};
  }
}
export function saveInstallState(st) {
  try {
    localStorage.setItem(KEY, JSON.stringify(st));
  } catch {
    /* ignore */
  }
}

// Proposer l'installation ? Jamais si elle est déjà faite ou refusée ; au premier lancement, puis au plus une
// fois par jour, et pas plus de 3 fois en tout.
export function installOffer(st = {}, now = Date.now(), standalone = false) {
  if (standalone || st.never) return false;
  if ((st.shown || 0) >= MAX_OFFERS) return false;
  return !st.last || now - st.last >= DAY;
}

// Appli déjà ouverte depuis l'écran d'accueil.
export const isStandalone = () => !!(globalThis.matchMedia?.('(display-mode: standalone)').matches || globalThis.navigator?.standalone);

// 'ios-safari' (bouton Partager), 'ios-other' (Chrome, Facebook… : il faut passer par Safari) ou 'other'
// (Android, ordinateur : bouton Installer ou menu ⋮ du navigateur).
export function installTarget(ua = globalThis.navigator?.userAgent || '', touchMac = (globalThis.navigator?.platform === 'MacIntel' && globalThis.navigator?.maxTouchPoints > 1)) {
  const ios = /iPhone|iPad|iPod/.test(ua) || touchMac;
  if (!ios) return 'other';
  return /CriOS|FxiOS|EdgiOS|OPiOS|FBAN|FBAV|Instagram|GSA\/|Line\/|Snapchat|LinkedInApp|Twitter/.test(ua) ? 'ios-other' : 'ios-safari';
}
