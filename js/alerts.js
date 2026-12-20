// Signaux du minuteur guidé et rappels : bip et vibration quand l'appli est à l'écran, notifications du
// téléphone quand elle ne l'est plus (écran verrouillé, autre appli). Tout est local : rien ne passe par Internet.
const P = () => window.Capacitor?.Plugins || {};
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
    if (P().Haptics) P().Haptics.vibrate({ duration: final ? 600 : 250 });
    else navigator.vibrate?.(final ? [200, 100, 200, 100, 300] : [180, 80, 180]);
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

const LN = () => P().LocalNotifications;
export const notificationsAvailable = () => !!LN();
// État de l'autorisation : 'granted', 'denied', 'prompt' (pas encore demandée) ou 'unavailable'.
export async function notificationState() {
  const ln = LN();
  if (!ln) return 'unavailable';
  try {
    const st = await ln.checkPermissions();
    return st.display === 'granted' ? 'granted' : st.display === 'denied' ? 'denied' : 'prompt';
  } catch {
    return 'unavailable';
  }
}
// Demande explicite (bouton) : renvoie le nouvel état.
export async function askNotifications() {
  const ln = LN();
  if (!ln) return 'unavailable';
  try {
    const st = await ln.requestPermissions();
    asked = true;
    return st.display === 'granted' ? 'granted' : st.display === 'denied' ? 'denied' : 'prompt';
  } catch {
    return 'denied';
  }
}
let asked = false;
async function allowed() {
  const ln = LN();
  if (!ln) return false;
  try {
    let st = await ln.checkPermissions();
    if (st.display !== 'granted' && !asked) {
      asked = true;
      st = await ln.requestPermissions();
    }
    return st.display === 'granted';
  } catch {
    return false;
  }
}

// Notifications des étapes à venir : identifiants 500 à 599, annulées à l'arrêt du minuteur.
const STEP_IDS = Array.from({ length: 100 }, (_, i) => 500 + i);
export async function scheduleSteps(items) {
  await cancelSteps();
  if (!items.length || !(await allowed())) return;
  try {
    await LN().schedule({
      notifications: items.slice(0, 100).map((it, i) => ({ id: STEP_IDS[i], title: it.title, body: it.body || '', schedule: { at: new Date(it.at), allowWhileIdle: true } })),
    });
  } catch {
    /* sans notification : le bip à l'écran reste */
  }
}
export async function cancelSteps() {
  try {
    await LN()?.cancel({ notifications: STEP_IDS.map((id) => ({ id })) });
  } catch {
    /* ignore */
  }
}

// Rappels (fraîcheur, paquet, cold brew) : identifiants 1000 à 1999, remplacés à chaque calcul.
export async function scheduleReminders(items) {
  const ln = LN();
  if (!ln) return;
  try {
    const { notifications } = await ln.getPending();
    const old = (notifications || []).filter((n) => n.id >= 1000 && n.id < 2000).map((n) => ({ id: n.id }));
    if (old.length) await ln.cancel({ notifications: old });
    const future = items.filter((it) => it.at > Date.now() + 60000).slice(0, 60);
    // Les rappels ne demandent jamais l'autorisation d'eux-mêmes : c'est le bandeau ou les réglages qui le font.
    if (!future.length || (await notificationState()) !== 'granted') return;
    await ln.schedule({ notifications: future.map((it) => ({ id: it.id, title: it.title, body: it.body, schedule: { at: new Date(it.at), allowWhileIdle: true } })) });
  } catch {
    /* rappels indisponibles : sans gravité */
  }
}
