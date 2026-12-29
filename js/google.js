// Bouton officiel « Continuer avec Google » (Google Identity Services). Google répond directement à l'appli, qui
// transmet le jeton à Supabase : l'écran de Google affiche l'adresse de l'appli, et non celle de la base.
// S'il ne peut pas servir (adresse non déclarée, hors ligne, script bloqué, appli installée sur iPhone), le bouton
// d'origine reste à sa place.
import { isStandalone } from './install.js';
import { lang } from './i18n.js';

// Identifiant public du client OAuth. Chaque adresse doit aussi figurer dans ses « Origines JavaScript autorisées ».
const CLIENT_ID = '698236217431-7uorgk6a2cjs3j4ln8e38c9l5t7utpk1.apps.googleusercontent.com';
const ORIGINS = ['https://yanngeny.github.io'];

const usable = () => (ORIGINS.includes(window.location.origin) || !!window.__testGoogle) && !(isStandalone() && /iPhone|iPad|iPod/.test(navigator.userAgent));
let script;
function load() {
  if (window.google?.accounts?.id) return Promise.resolve();
  script ||= new Promise((done, fail) => {
    const s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client';
    s.async = true;
    s.onload = done;
    s.onerror = () => {
      script = null; // nouvel essai au prochain affichage
      s.remove();
      fail(new Error('gsi'));
    };
    document.head.append(s);
  });
  return script;
}
const hex = (buf) => [...new Uint8Array(buf)].map((x) => x.toString(16).padStart(2, '0')).join('');

let host = null; // le bouton de Google, gardé d'un affichage à l'autre
let making = null;
async function make(width, onToken, onClick) {
  await load();
  // Jeton lié à cette page : Google reçoit l'empreinte du nonce, Supabase vérifie avec l'original.
  const nonce = hex(crypto.getRandomValues(new Uint8Array(16)));
  const hashed = hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(nonce)));
  const id = window.google.accounts.id;
  id.initialize({
    client_id: CLIENT_ID,
    nonce: hashed,
    ux_mode: 'popup',
    callback: (r) => {
      host = null; // un nonce ne sert qu'une fois
      if (r?.credential) onToken(r.credential, nonce);
    },
  });
  const el = document.createElement('div');
  el.className = 'gsi';
  const dark = window.matchMedia?.('(prefers-color-scheme: dark)').matches;
  id.renderButton(el, { type: 'standard', theme: dark ? 'filled_black' : 'outline', size: 'large', text: 'continue_with', shape: 'pill', logo_alignment: 'center', width: Math.min(400, Math.round(width)), locale: lang(), click_listener: onClick });
  return el;
}
// Remplace le contenu de `slot` (le bouton d'origine) quand celui de Google est prêt.
export async function mountGoogle(slot, onToken, onClick) {
  if (!slot || !usable()) return;
  try {
    if (!host) {
      making ||= make(slot.clientWidth, onToken, onClick).finally(() => (making = null));
      host = await making;
    }
    if (!slot.isConnected || !host) return;
    slot.append(host);
    slot.classList.add('ready');
  } catch {
    /* le bouton d'origine reste */
  }
}
