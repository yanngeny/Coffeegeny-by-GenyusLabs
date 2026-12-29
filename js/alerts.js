// Signaux du minuteur guidé et rappels. Minuteur : bip et vibration à l'écran (l'écran reste allumé pendant le
// minuteur). Rappels : notifications push envoyées par Supabase à l'heure dite, appli fermée comprise (push.js).
import { pushState, subscribePush, syncPushReminders } from './push.js';
const SOUND_KEY = 'coffeegeny.sound';

export const soundOn = () => {
  try {
    return localStorage.getItem(SOUND_KEY) !== 'off';
  } catch {
    return true;
  }
};
export const setSound = (on) => {
  try {
    localStorage.setItem(SOUND_KEY, on ? 'on' : 'off');
  } catch {
    /* ignore */
  }
};

let audio;
// Deux notes courtes (ou trois pour la fin), assez fortes pour s'entendre par-dessus une bouilloire.
export function beep(final = false) {
  if (soundOn()) {
    try {
      audio ||= new (window.AudioContext || window.webkitAudioContext)();
      const notes = final ? [880, 1175, 1568] : [988, 1319];
      notes.forEach((f, i) => {
        const o = audio.createOscillator();
        const g = audio.createGain();
        const t0 = audio.currentTime + i * 0.18;
        o.frequency.value = f;
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.exponentialRampToValueAtTime(0.35, t0 + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.16);
        o.connect(g).connect(audio.destination);
        o.start(t0);
        o.stop(t0 + 0.17);
      });
    } catch {
      /* pas de son disponible */
    }
  }
  try {
    navigator.vibrate?.(final ? [200, 100, 200, 100, 300] : [180, 80, 180]);
  } catch {
    /* pas de vibration */
  }
}
// À appeler sur un geste de l'utilisateur (Lancer) : le navigateur n'autorise le son qu'après une interaction.
export function unlockAudio() {
  try {
    audio ||= new (window.AudioContext || window.webkitAudioContext)();
    if (audio.state === 'suspended') audio.resume();
  } catch {
    /* ignore */
  }
}

// État des notifications : 'granted', 'denied', 'prompt', 'install' (iPhone : appli à installer d'abord) ou
// 'unavailable'. Mis en cache pour les écrans, rafraîchi par notificationState().
let state = 'unavailable';
export const notificationsAvailable = () => state !== 'unavailable';
export async function notificationState() {
  try {
    state = await pushState();
  } catch {
    state = 'unavailable';
  }
  return state;
}
// Demande explicite (bouton) : renvoie le nouvel état.
export async function askNotifications() {
  try {
    state = await subscribePush();
  } catch {
    state = await notificationState();
  }
  return state;
}

// Étapes du minuteur : signalées à l'écran (bip, vibration), l'écran restant allumé ; pas de notification.
export async function scheduleSteps() {}
export async function cancelSteps() {}

// Rappels (fraîcheur, paquet, cold brew) : déposés sur le serveur, qui les enverra à l'heure dite.
export async function scheduleReminders(items) {
  if (state !== 'granted') return;
  try {
    await syncPushReminders(items);
  } catch {
    /* hors ligne : on réessaiera au prochain calcul */
  }
}
