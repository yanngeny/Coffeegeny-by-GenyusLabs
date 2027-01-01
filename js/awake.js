// Écran gardé allumé (Screen Wake Lock). Toujours pendant le chrono ; du matin à la fin de la tasse si l'option de cet
// appareil est cochée. Le navigateur lâche le verrou dès que l'appli passe derrière : on le reprend au retour, et au
// premier toucher si iOS l'a refusé entre-temps.
const KEY = 'coffeegeny.stayon.v1';
const IDLE = 10 * 60000; // sans toucher l'écran, la veille normale revient
const PREP = ['matin', 'recipe', 'chrono', 'result', 'done'];

export const canStayOn = () => !!navigator.wakeLock;
export function stayOn() {
  try {
    return localStorage.getItem(KEY) === '1';
  } catch {
    return false;
  }
}
export function setStayOn(on) {
  try {
    if (on) localStorage.setItem(KEY, '1');
    else localStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
}

// running : chrono en marche (aucune limite). idle : temps écoulé depuis le dernier toucher.
export const wantsAwake = ({ screen, running, option, idle }) =>
  running || (idle < IDLE && (screen === 'chrono' || (option && PREP.includes(screen))));

let state = () => ({});
let lock = null;
let asking = false;
let touched = Date.now();
const wanted = () => !document.hidden && wantsAwake({ ...state(), option: stayOn(), idle: Date.now() - touched });

export async function syncAwake() {
  if (!canStayOn() || asking) return;
  if (!wanted()) {
    const l = lock;
    lock = null;
    l?.release().catch(() => {});
    return;
  }
  if (lock) return;
  asking = true;
  try {
    const l = await navigator.wakeLock.request('screen');
    lock = l;
    l.addEventListener?.('release', () => lock === l && (lock = null));
  } catch {
    /* batterie faible ou refus du système : nouvel essai au prochain toucher */
  }
  asking = false;
  if (lock && !wanted()) syncAwake(); // l'écran a changé pendant la demande
}
export function initAwake(getState) {
  state = getState;
  const touch = () => {
    touched = Date.now();
    syncAwake();
  };
  for (const e of ['pointerdown', 'keydown']) document.addEventListener(e, touch, { capture: true, passive: true });
  document.addEventListener('visibilitychange', () => (document.hidden ? syncAwake() : touch()));
  setInterval(syncAwake, 30000);
}
