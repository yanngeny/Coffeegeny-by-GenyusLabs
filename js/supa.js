// Connexion à Supabase et authentification (e-mail + mot de passe, ou Google).
// La clé « publishable » est faite pour être embarquée dans l'appli : la sécurité repose sur les règles RLS
// de la base (voir supabase/schema.sql), pas sur le secret de cette clé.
export const SUPABASE_URL = 'https://eptsdtqyqyopkkratzay.supabase.co';
export const SUPABASE_KEY = 'sb_publishable_VYqK9IqLn5i_ckwSbIYT1Q_VK_OW0My';

// Retour dans l'appli Android après Google, la confirmation d'e-mail ou le changement de mot de passe.
export const APP_REDIRECT = 'com.genyuslabs.coffeegeny://auth';

const Cap = () => window.Capacitor;
export const isNative = () => !!Cap()?.isNativePlatform?.();
// Version web (GitHub Pages, ouverte dans Safari ou Chrome) : aucun pont Capacitor, donc ni appareil photo
// natif, ni widget, ni notifications, ni Santé Connect. Dans l'appli Android, le pont est toujours là.
export const isWeb = () => !Cap();
const Browser = () => Cap()?.Plugins?.Browser;
const App = () => Cap()?.Plugins?.App;

export const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: { flowType: 'pkce', persistSession: true, autoRefreshToken: true, detectSessionInUrl: !isNative() },
});

import { t } from './i18n.js';

// Sur le web, retour sur la page même (https://yanngeny.github.io/Coffeegeny-by-GenyusLabs/), sans ses
// paramètres : l'adresse doit figurer dans les Redirect URLs de Supabase (voir docs/CONFIGURATION.md).
const redirect = () => (isNative() ? APP_REDIRECT : window.location.origin + window.location.pathname);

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
  const P = Cap()?.Plugins;
  if (isNative() && P?.Share) return P.Share.share({ title, text, dialogTitle: t('Enregistrer ou envoyer') });
  if (navigator.share) return navigator.share({ title, text }).catch(() => {});
  await navigator.clipboard?.writeText(text);
}

// Fichier binaire : data en base64 avec { base64: true, mime }. title : texte de la feuille de partage.
export async function shareFile(name, data, { base64 = false, mime = 'application/json', title = t('Mes données Coffeegeny') } = {}) {
  const P = Cap()?.Plugins;
  if (isNative() && P?.Filesystem && P?.Share) {
    await P.Filesystem.writeFile({ path: name, data, directory: 'CACHE', ...(base64 ? {} : { encoding: 'utf8' }) });
    const { uri } = await P.Filesystem.getUri({ path: name, directory: 'CACHE' });
    await P.Share.share({ title, url: uri, dialogTitle: t('Enregistrer ou envoyer') });
    return;
  }
  const blob = base64 ? new Blob([Uint8Array.from(atob(data), (ch) => ch.charCodeAt(0))], { type: mime }) : new Blob([data], { type: mime });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

export async function signInGoogle() {
  if (!isNative()) {
    ok(await sb.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: redirect() } }));
    return;
  }
  const data = ok(await sb.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: APP_REDIRECT, skipBrowserRedirect: true } }));
  await Browser().open({ url: data.url, presentationStyle: 'popover' });
}

// Android : le lien com.genyuslabs.coffeegeny://auth?code=… rouvre l'appli ; on échange le code contre une session.
export function listenDeepLinks(onError) {
  App()?.addListener?.('appUrlOpen', async ({ url }) => {
    if (!url || !url.startsWith(APP_REDIRECT)) return;
    try {
      await Browser()?.close?.();
    } catch {
      /* déjà fermé */
    }
    const u = new URL(url.replace(APP_REDIRECT, 'https://app.local/auth'));
    const q = new URLSearchParams(u.search);
    const h = new URLSearchParams(u.hash.replace(/^#/, ''));
    const err = q.get('error_description') || h.get('error_description');
    if (err) return onError(frError(err));
    try {
      const code = q.get('code');
      if (code) ok(await sb.auth.exchangeCodeForSession(code));
      else if (h.get('access_token')) ok(await sb.auth.setSession({ access_token: h.get('access_token'), refresh_token: h.get('refresh_token') }));
    } catch (e) {
      onError(frError(e));
    }
  });
}

export async function openUrl(url) {
  if (isNative() && Browser()) return Browser().open({ url });
  window.open(url, '_blank', 'noopener');
}
