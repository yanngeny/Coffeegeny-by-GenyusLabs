// Partager une recette hors du foyer : un lien (ou un QR code) qui contient le café et sa recette, sans rien
// d'autre du foyer. Celui qui l'ouvre l'ajoute à ses propres cafés.
import { methodOf, num, cleanParams, norm } from './model.js';

export const IMPORT_URL = 'com.genyuslabs.coffeegeny://import';
const COFFEE_KEYS = ['name', 'country', 'region', 'process', 'altitude', 'sca', 'variety', 'roast', 'species', 'profile', 'producer', 'lot', 'harvest', 'decaf'];

const b64u = (s) => btoa(String.fromCharCode(...new TextEncoder().encode(s))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64u = (s) => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0)));

// Paquet de partage : version, café, torréfacteur, recette (méthode de base, réglages, cible), moulin, prénom.
export function sharePayload({ coffee, roaster, recipe, setup, from = '' }) {
  const m = methodOf(recipe.method_id);
  const c = {};
  for (const k of COFFEE_KEYS) if (coffee[k]) c[k] = coffee[k];
  const params = cleanParams(m, recipe.params);
  if (Array.isArray(recipe.params?.steps) && recipe.params.steps.length) params.steps = recipe.params.steps;
  return {
    v: 1,
    c,
    ro: roaster || '',
    r: { m: m?.base || m?.id || 'm-espresso', mn: m?.custom ? m.name : '', n: recipe.variant || '', p: params, tl: recipe.target_lo ?? null, th: recipe.target_hi ?? null },
    g: setup?.grinder || '',
    f: String(from || '').slice(0, 40),
  };
}
export const shareCode = (payload) => b64u(JSON.stringify(payload));
// base : lien de l'appli Android par défaut ; sur la version web, l'adresse de la page (le lien s'ouvre alors
// dans n'importe quel navigateur, iPhone compris).
export const shareLink = (payload, base = IMPORT_URL) => `${base}?r=${shareCode(payload)}`;

// Lien, code seul, ou texte collé qui contient le lien : renvoie le paquet ou null.
export function readShare(text) {
  const s = String(text || '').trim();
  const m = s.match(/[?&]r=([A-Za-z0-9_-]+)/) || s.match(/^([A-Za-z0-9_-]{20,})$/);
  if (!m) return null;
  try {
    const p = JSON.parse(unb64u(m[1]));
    if (p?.v !== 1 || !p.c?.name || !methodOf(p.r?.m)) return null;
    return p;
  } catch {
    return null;
  }
}

// La mouture ne vaut que pour le même moulin.
export const sameGrinder = (payload, setup) => !!(payload.g && setup?.grinder && norm(payload.g) === norm(setup.grinder));
export function importParams(payload, setup) {
  const m = methodOf(payload.r.m);
  const p = { ...cleanParams(m, payload.r.p || {}) };
  if (Array.isArray(payload.r.p?.steps)) p.steps = payload.r.p.steps;
  if (!sameGrinder(payload, setup)) delete p.grind;
  for (const k of Object.keys(p)) if (k !== 'steps' && num(p[k]) === null && typeof p[k] !== 'boolean' && typeof p[k] !== 'string') delete p[k];
  return p;
}
export { COFFEE_KEYS };
