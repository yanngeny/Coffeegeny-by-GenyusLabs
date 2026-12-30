// Connexion à Supabase et authentification (e-mail + mot de passe, ou Google).
// La clé « publishable » est faite pour être embarquée dans l'appli : la sécurité repose sur les règles RLS
// de la base (voir supabase/schema.sql), pas sur le secret de cette clé.
export const SUPABASE_URL = 'https://eptsdtqyqyopkkratzay.supabase.co';
export const SUPABASE_KEY = 'sb_publishable_VYqK9IqLn5i_ckwSbIYT1Q_VK_OW0My';

// Coffeegeny est une appli web installable (PWA) : plus d'APK depuis la 2.33.0.
export const isWeb = () => true;

export const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: { flowType: 'pkce', persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
});

import { t } from './i18n.js';

// Compteurs de la première page et de la démo : des totaux par jour, sans rien sur la personne (voir demo_stats).
// Une fois par ouverture de l'appli, et sans jamais gêner : hors ligne ou en cas d'erreur, tant pis.
const counted = new Set();
export function countEvent(name) {
  if (counted.has(name)) return;
  counted.add(name);
  sb.rpc('count_event', { p_event: name }).then(
    () => {},
    () => {},
  );
}

// Sur le web, retour sur la page même (https://yanngeny.github.io/Coffeegeny-by-GenyusLabs/), sans ses
// paramètres : l'adresse doit figurer dans les Redirect URLs de Supabase (voir docs/CONFIGURATION.md).
const redirect = () => window.location.origin + window.location.pathname;

const FR = [
  [/invalid login credentials/i, () => t('E-mail ou mot de passe incorrect.')],
  [/email not confirmed/i, () => t('Confirme d’abord ton adresse : clique sur le lien reçu par e-mail.')],
  [/user already registered/i, () => t('Un compte existe déjà avec cet e-mail. Connecte-toi.')],
  [/password should be at least (\d+)/i, (m) => t('Le mot de passe doit faire au moins {n} caractères.', { n: m[1] })],
  [/unable to validate email address|invalid email/i, () => t('Adresse e-mail invalide.')],
  [/rate limit|too many requests|security purposes/i, () => t('Trop de tentatives : réessaie dans une minute.')],
  [/provider is not enabled/i, () => t('La connexion Google n’est pas encore activée dans Supabase.')],
  [/failed to fetch|network/i, () => t('Pas de connexion Internet.')],
];
export function frError(e) {
  const msg = String(e?.message || e || t('Erreur'));
  for (const [re, out] of FR) {
    const m = msg.match(re);
    if (m) return out(m);
  }
  return msg;
}
const ok = ({ data, error }) => {
  if (error) throw new Error(frError(error));
  return data;
};

export const getSession = async () => ok(await sb.auth.getSession()).session;
export const onAuth = (fn) => sb.auth.onAuthStateChange((event, session) => fn(event, session));

export const signIn = async (email, password) => ok(await sb.auth.signInWithPassword({ email: email.trim(), password }));

// Renvoie { session } si le compte est utilisable tout de suite, sinon il faut confirmer l'e-mail.
export const signUp = async (email, password, name) =>
  ok(await sb.auth.signUp({ email: email.trim(), password, options: { data: { display_name: name.trim() }, emailRedirectTo: redirect() } }));

export const resetPassword = async (email) => ok(await sb.auth.resetPasswordForEmail(email.trim(), { redirectTo: redirect() }));
export const setPassword = async (password) => ok(await sb.auth.updateUser({ password }));
export const signOut = async () => ok(await sb.auth.signOut());

// Partage ou téléchargement d'un fichier texte (export des données).
// Texte à partager (lien d'une recette) : feuille de partage du téléphone, sinon presse-papiers.
export async function shareText(text, title = 'Coffeegeny') {
  if (navigator.share) return navigator.share({ title, text }).catch(() => {});
  await navigator.clipboard?.writeText(text);
}

// Fichier binaire : data en base64 avec { base64: true, mime }. title : texte de la feuille de partage.
export async function shareFile(name, data, { base64 = false, mime = 'application/json', title = t('Mes données Coffeegeny') } = {}) {
  const blob = base64 ? new Blob([Uint8Array.from(atob(data), (ch) => ch.charCodeAt(0))], { type: mime }) : new Blob([data], { type: mime });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

// Image par le menu de partage du téléphone ; à défaut (ordinateur), téléchargement. À appeler pendant le toucher.
// Renvoie 'shared', 'cancelled' ou 'saved'.
export async function shareImage(name, b64, { title = 'Coffeegeny', text = '' } = {}) {
  const file = new File([Uint8Array.from(atob(b64), (ch) => ch.charCodeAt(0))], name, { type: 'image/png' });
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title, ...(text ? { text } : {}) });
      return 'shared';
    } catch (e) {
      if (e?.name === 'AbortError') return 'cancelled';
    }
  }
  await shareFile(name, b64, { base64: true, mime: 'image/png', title });
  return 'saved';
}

// Jeton reçu du bouton de Google (js/google.js).
export async function signInGoogleToken(token, nonce) {
  ok(await sb.auth.signInWithIdToken({ provider: 'google', token, nonce }));
}

export async function signInGoogle() {
  ok(await sb.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: redirect() } }));
}

export async function openUrl(url) {
  window.open(url, '_blank', 'noopener');
}
