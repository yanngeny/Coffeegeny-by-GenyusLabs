// Rappels par notifications push (appli web, Android et iPhone). Le téléphone s'abonne auprès de son navigateur
// avec la clé publique VAPID ci-dessous, l'abonnement est rangé dans Supabase, et les rappels à venir y sont
// déposés ; la fonction Edge send-reminders les envoie à l'heure dite, appli fermée comprise.
// Mise en place côté serveur : docs/NOTIFICATIONS.md.
import { sb } from './supa.js';

// Clé publique VAPID (la clé privée reste dans les secrets de la fonction Edge). Vide : rappels indisponibles.
export const VAPID_PUBLIC_KEY = 'BIQmOayIfn0Fks-Y88-9GfPS-3czgS6mpYaOLwatyM2GC0Sq7iiDeVO7-rlezXPZ8itAvT1rcxtjx9OLG-nUxRs';
const vapid = () => (typeof window !== 'undefined' && window.__VAPID) || VAPID_PUBLIC_KEY; // les tests posent window.__VAPID

const b64ToBytes = (b64) => {
  const s = (b64 + '='.repeat((4 - (b64.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/');
  return Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
};
const iOS = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const standalone = () => !!(matchMedia?.('(display-mode: standalone)').matches || navigator.standalone);
const supported = () => typeof window !== 'undefined' && 'Notification' in window && 'serviceWorker' in navigator && 'PushManager' in window;

// 'granted' (autorisées et abonné), 'denied', 'prompt' (à demander), 'install' (iPhone : il faut d'abord
// installer l'appli sur l'écran d'accueil) ou 'unavailable' (navigateur sans notifications, ou serveur pas prêt).
export async function pushState() {
  if (!vapid()) return 'unavailable';
  if (!supported()) return iOS() && !standalone() ? 'install' : 'unavailable';
  if (Notification.permission === 'denied') return 'denied';
  if (Notification.permission !== 'granted') return 'prompt';
  const reg = await navigator.serviceWorker.getRegistration();
  const sub = await reg?.pushManager.getSubscription();
  return sub ? 'granted' : 'prompt';
}

// Demande l'autorisation (sur un appui), abonne le téléphone et range l'abonnement sur le compte.
export async function subscribePush() {
  if (!vapid() || !supported()) return 'unavailable';
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') return perm === 'denied' ? 'denied' : 'prompt';
  const reg = await navigator.serviceWorker.ready;
  const sub = (await reg.pushManager.getSubscription()) || (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(vapid()) }));
  const j = sub.toJSON();
  const { error } = await sb.rpc('save_push_subscription', { p_endpoint: j.endpoint, p_p256dh: j.keys.p256dh, p_auth: j.keys.auth });
  if (error) throw error;
  return 'granted';
}

// Rappels à venir ({ id, at, title, body }) : remplacent ceux déjà déposés pour ce compte.
let last = '';
export async function syncPushReminders(items) {
  const payload = items
    .filter((it) => it.at > Date.now() + 60000)
    .slice(0, 60)
    .map((it) => ({ rid: it.id, at: new Date(it.at).toISOString(), title: it.title, body: it.body || '' }));
  const key = JSON.stringify(payload);
  if (key === last) return;
  const { error } = await sb.rpc('set_reminders', { p_items: payload });
  if (!error) last = key;
}
