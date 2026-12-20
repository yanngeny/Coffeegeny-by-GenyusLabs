// Traduction de l'appli. Le texte français sert de clé : t('Bonne dégustation') → « Enjoy your coffee » en anglais.
// Paramètres entre accolades : t('Reste ~{g} g', { g: 50 }). Pluriels : tn(n, '{n} tasse', '{n} tasses').
// Langue : choix de l'utilisateur (retenu par compte), sinon celle du téléphone (français si le téléphone est
// en français, anglais sinon). Le français est complet par construction ; un test vérifie que chaque texte de
// l'appli a sa traduction anglaise (tests/run.js).
import EN from './lang/en.js';

export const LANGS = { fr: 'Français', en: 'English' };
const DICTS = { en: EN };
const LOCALES = { fr: 'fr-FR', en: 'en-GB' };
const KEY = 'coffeegeny.lang';

const device = () => {
  const l = (globalThis.navigator?.languages?.[0] || globalThis.navigator?.language || 'fr').toLowerCase();
  return l.startsWith('fr') ? 'fr' : 'en';
};
const stored = () => {
  try {
    return globalThis.localStorage?.getItem(KEY) || '';
  } catch {
    return '';
  }
};

let pref = stored(); // '' = automatique
let cur = LANGS[pref] ? pref : device();

export const lang = () => cur;
export const langPref = () => pref;
export const locale = () => LOCALES[cur];

// p : 'fr' | 'en' | '' (automatique). Renvoie true si la langue affichée change.
export function setLang(p) {
  pref = LANGS[p] ? p : '';
  try {
    if (pref) globalThis.localStorage?.setItem(KEY, pref);
    else globalThis.localStorage?.removeItem(KEY);
  } catch {
    /* ignore */
  }
  const next = pref || device();
  const changed = next !== cur;
  cur = next;
  if (globalThis.document?.documentElement) document.documentElement.lang = cur;
  return changed;
}

const fill = (s, p) => (p ? s.replace(/\{(\w+)\}/g, (m, k) => (p[k] !== undefined ? p[k] : m)) : s);

export function t(fr, params) {
  const s = cur === 'fr' ? fr : DICTS[cur]?.[fr] ?? fr;
  return fill(s, params);
}
// Pluriel : en français comme en anglais, 0 et 1 au singulier en français, 1 seul au singulier en anglais.
export function tn(n, one, many, params = {}) {
  const single = cur === 'fr' ? Math.abs(n) < 2 : Math.abs(n) === 1;
  return t(single ? one : many, { n, ...params });
}

if (globalThis.document?.documentElement) document.documentElement.lang = cur;
