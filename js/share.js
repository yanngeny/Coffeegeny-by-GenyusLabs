// Partager une recette hors du foyer : un lien (ou un QR code) qui contient le café et sa recette, sans rien
// d'autre du foyer. Celui qui l'ouvre l'ajoute à ses propres cafés.
import { methodOf, num, cleanParams, norm } from './model.js';
import { cleanFlavors } from './flavors.js';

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

/* ---------- partager un café ---------- */
// Tout tient dans le lien (?cafe=…) : la page s'ouvre sans compte et rien n'est gardé dans la base. Une simple liste,
// dans cet ordre, pour un lien court : café, torréfacteur, étoiles, arômes, phrase, recette, moulin.
const CAFE_KEYS = ['name', 'country', 'region', 'process', 'altitude', 'sca', 'variety', 'roast', 'profile', 'producer'];
export const WORD_MAX = 140;
const cut = (v, n = 80) => (typeof v === 'string' || typeof v === 'number' ? String(v) : '').replace(/\s+/g, ' ').trim().slice(0, n);
const max = (k) => (k === 'profile' ? 160 : 80);
export function cafeCode({ coffee, roaster = '', rating = 0, flavors = [], word = '', recipe = null, grinder = '' }) {
  const m = recipe && methodOf(recipe.method_id);
  const params = m ? Object.fromEntries(Object.entries(cleanParams(m, recipe.params)).filter(([, v]) => typeof v === 'number')) : null;
  const L = [1, CAFE_KEYS.map((k) => cut(coffee[k], max(k))), coffee.decaf ? 1 : 0, cut(roaster), rating || 0, cleanFlavors(flavors).slice(0, 6).join(), cut(word, WORD_MAX)];
  if (params && Object.keys(params).length) L.push([m.base || m.id, m.custom ? cut(m.name, 40) : '', params, recipe.target_lo ?? 0, recipe.target_hi ?? 0], cut(grinder));
  return b64u(JSON.stringify(L));
}
// Lien reçu : chaque champ est vérifié et raccourci, un lien bricolé ne peut rien afficher d'autre.
export function readCafe(text) {
  const m = String(text || '').match(/[?&]cafe=([A-Za-z0-9_-]{8,6000})/);
  if (!m) return null;
  try {
    const [v, c, decaf, ro, rating, fl, word, r, g] = JSON.parse(unb64u(m[1]));
    if (v !== 1 || !Array.isArray(c) || !cut(c[0])) return null;
    const coffee = Object.fromEntries(CAFE_KEYS.map((k, i) => [k, cut(c[i], max(k))]).filter(([, x]) => x));
    if (decaf === 1) coffee.decaf = true;
    const base = Array.isArray(r) && /^m-/.test(r[0]) ? methodOf(r[0]) : null;
    const pos = (x) => (num(x) > 0 && num(x) < 1e6 ? num(x) : null);
    const params = base && r[2] && typeof r[2] === 'object' ? Object.fromEntries(Object.entries(cleanParams(base, r[2])).filter(([, x]) => typeof x === 'number' && x >= 0 && x < 1e6)) : {};
    const recipe = Object.keys(params).length ? { m: base.id, mn: cut(r[1], 40), n: '', p: params, tl: pos(r[3]), th: pos(r[4]) } : null;
    return { coffee, roaster: cut(ro), rating: Math.max(0, Math.min(5, Math.round(num(rating) || 0))), flavors: cleanFlavors(cut(fl, 200).split(',')).slice(0, 6), word: cut(word, WORD_MAX), recipe, grinder: cut(g) };
  } catch {
    return null;
  }
}
