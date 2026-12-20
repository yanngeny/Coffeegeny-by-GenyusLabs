// Logique pure de Coffeegeny (aucun accès réseau) : méthodes, champs, temps, ratio, conseils de réglage.
// Les lignes manipulées sont celles de la base Supabase (noms de colonnes en snake_case).
// Les libellés sont en français ; ils passent par t() à l'affichage (voir i18n.js).
import { t, tn, locale } from './i18n.js';

/* ---------- champs et méthodes ---------- */

// type : num (nombre), time (secondes, saisi « 32 » ou « 4:00 »), text, bool
export const FIELDS = {
  dose: { label: 'Café', unit: 'g', type: 'num' },
  out: { label: 'En tasse', unit: 'g', type: 'num' },
  water: { label: 'Eau', unit: 'g', type: 'num' },
  grind: { label: 'Mouture', unit: '', type: 'num' },
  time: { label: 'Temps', unit: 's', type: 'time' },
  temp: { label: 'Température', unit: '°C', type: 'num' },
  preinf: { label: 'Préinfusion', unit: 's', type: 'time' },
  bloom: { label: 'Bloom', unit: 's', type: 'time' },
  pours: { label: 'Versements', unit: '', type: 'num' },
  steep: { label: 'Infusion', unit: '', type: 'time' },
  steepH: { label: 'Infusion', unit: 'h', type: 'num' },
  inverted: { label: 'Inversée', unit: '', type: 'bool' },
  filter: { label: 'Filtre', unit: '', type: 'text' },
};

// ratio : 'out' = café / boisson (espresso), 'water' = café / eau (infusions et filtres)
// clock : champ rempli par le chrono (null = pas de chrono pour cette méthode)
export const METHODS = [
  { id: 'm-espresso', name: 'Espresso', ratio: 'out', clock: 'time', fields: ['dose', 'out', 'grind', 'time', 'temp', 'preinf'], target: [25, 33] },
  { id: 'm-piston', name: 'Piston', ratio: 'water', clock: 'steep', fields: ['dose', 'water', 'grind', 'steep', 'temp'] },
  { id: 'm-pourover', name: 'Pour-over', ratio: 'water', clock: 'time', fields: ['dose', 'water', 'grind', 'bloom', 'pours', 'time', 'temp', 'filter'] },
  { id: 'm-aeropress', name: 'AeroPress', ratio: 'water', clock: 'steep', fields: ['dose', 'water', 'grind', 'steep', 'temp', 'inverted', 'filter'] },
  { id: 'm-moka', name: 'Moka', ratio: 'water', clock: 'time', fields: ['dose', 'water', 'grind', 'time'] },
  { id: 'm-filtre', name: 'Filtre', ratio: 'water', clock: null, fields: ['dose', 'water', 'grind'] },
  { id: 'm-coldbrew', name: 'Cold brew', ratio: 'water', clock: null, fields: ['dose', 'water', 'grind', 'steepH'] },
];
export const methodOf = (id) => METHODS.find((m) => m.id === id) || null;

// Valeurs proposées pour une toute première recette.
export const DEFAULTS = {
  'm-espresso': { dose: 18, out: 36, temp: 93 },
  'm-piston': { dose: 30, water: 480, steep: 240, temp: 94 },
  'm-pourover': { dose: 15, water: 250, bloom: 30, pours: 3, temp: 94 },
  'm-aeropress': { dose: 15, water: 220, steep: 90, temp: 90 },
  'm-moka': { dose: 15, water: 150 },
  'm-filtre': { dose: 30, water: 500 },
  'm-coldbrew': { dose: 80, water: 1000, steepH: 16 },
};

// Dégustation : liste fixe, notée de 0 à 5 ; un critère jamais touché n'est pas enregistré.
export const TASTE = [
  ['acidity', 'Acidité'],
  ['bitterness', 'Amertume'],
  ['body', 'Corps'],
  ['sweetness', 'Douceur'],
  ['astringency', 'Astringence'],
];

export const PROCESSES = ['Lavé', 'Nature', 'Honey', 'Semi-lavé', 'Moussonné', 'Anaérobie', 'Assemblage'];
export const STATUS = { test: 'À tester', tune: 'À affiner', ok: 'Validée' };

/* ---------- nombres, temps, ratio ---------- */

export const num = (v) => {
  if (v === null || v === undefined || v === '') return null;
  const n = typeof v === 'number' ? v : parseFloat(String(v).replace(',', '.').replace(/\s/g, ''));
  return Number.isFinite(n) ? n : null;
};
// Nombre à la française : 18,5 ; pas de décimales inutiles.
export const fr = (n, d = 1) => (n === null || n === undefined || !Number.isFinite(+n) ? '' : Number((+n).toFixed(d)).toLocaleString(locale(), { maximumFractionDigits: d }));

// « 32 », « 32s », « 4:00 », « 4min », « 1m30 » → secondes
export function parseTime(v) {
  if (v === null || v === undefined || v === '') return null;
  if (typeof v === 'number') return Number.isFinite(v) ? Math.round(v) : null;
  const s = String(v).trim().toLowerCase().replace(',', '.');
  let m = s.match(/^(\d+)\s*[:']\s*(\d{1,2})$/) || s.match(/^(\d+)\s*m(?:in)?\s*(\d{1,2})?\s*s?$/);
  if (m) return +m[1] * 60 + (+m[2] || 0);
  m = s.match(/^(\d+(?:\.\d+)?)\s*s?$/);
  return m ? Math.round(parseFloat(m[1])) : null;
}
export const fmtTime = (s) => (s === null || s === undefined ? '' : s < 60 ? `${s} s` : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`);
export const timeInput = (s) => (s === null || s === undefined ? '' : s < 60 ? String(s) : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`);

export function ratioOf(method, p = {}) {
  const dose = num(p.dose);
  const other = num(method?.ratio === 'out' ? p.out : p.water);
  if (!(dose > 0) || !(other > 0)) return null;
  return other / dose;
}
export const fmtRatio = (r) => (r ? `1:${fr(r, 1)}` : '');

export function fmtField(key, v) {
  const f = FIELDS[key];
  if (!f || v === null || v === undefined || v === '') return '';
  if (f.type === 'time') return fmtTime(v);
  if (f.type === 'bool') return v ? 'oui' : 'non';
  if (f.type === 'num') return `${fr(num(v), 2)}${f.unit ? ' ' + f.unit : ''}`;
  return String(v);
}

// Ligne principale d'une recette : « 18 g → 36 g » ou « 30 g · 480 g d'eau »
export function headline(method, p = {}) {
  const dose = num(p.dose);
  if (!method || !dose) return '';
  if (method.ratio === 'out') return num(p.out) ? `${fr(dose)} g → ${fr(num(p.out))} g` : `${fr(dose)} g`;
  return num(p.water) ? `${fr(dose)} g · ${t('{g} g d’eau', { g: fr(num(p.water), 0) })}` : `${fr(dose)} g`;
}

// Résumé d'une tasse : « 18 → 36 g · DF54 18 · 32 s »
export function summary(method, p = {}, grinderName = '') {
  if (!method) return '';
  const parts = [];
  const dose = num(p.dose);
  if (method.ratio === 'out' && dose && num(p.out)) parts.push(`${fr(dose)} → ${fr(num(p.out))} g`);
  else if (dose && num(p.water)) parts.push(`${fr(dose)} g / ${fr(num(p.water), 0)} g`);
  else if (dose) parts.push(`${fr(dose)} g`);
  if (num(p.grind) !== null) parts.push(`${grinderName || t('Mouture')} ${fr(num(p.grind), 2)}`);
  if (method.clock && p[method.clock] !== undefined && p[method.clock] !== null) parts.push(fmtTime(p[method.clock]));
  if (num(p.steepH)) parts.push(`${fr(num(p.steepH))} h`);
  return parts.join(' · ');
}

export const targetOf = (recipe, method) => (recipe?.target_lo && recipe?.target_hi ? [recipe.target_lo, recipe.target_hi] : method?.target || null);

/* ---------- conseil pour la tasse suivante ---------- */

// D'après la dégustation d'abord (amertume / astringence → ouvrir ; acidité → affiner), puis d'après le temps
// quand la méthode a une plage cible. Renvoie { dir: 'coarser' | 'finer' | null, grind, text }.
export function nextAdvice(method, params, taste, target, setup, fresh = null) {
  const a = baseAdvice(method, params, taste, target, setup);
  const hint = freshHint(fresh, method, a.dir);
  if (hint) a.text = `${a.text} ${hint}`;
  return a;
}
// Ce que l'âge du café change au réglage : trop frais il dégaze (tasses irrégulières), en vieillissant il coule plus vite.
function freshHint(fresh, method, dir) {
  if (!fresh) return '';
  if (fresh.phase === 'rest') return t('Café torréfié il y a {n} j : il dégaze encore et les tasses varient d’un jour à l’autre, corrige par petites touches.', { n: fresh.days });
  if (fresh.phase === 'old' && (dir === 'finer' || (method?.clock === 'time' && dir === null))) return t('À {n} j, le café coule plus vite en vieillissant : affiner peu à peu est normal.', { n: fresh.days });
  return '';
}
function baseAdvice(method, params, taste, target, setup) {
  const secs = num(params?.[method?.clock]);
  const g = num(params?.grind);
  const up = setup?.coarser_up !== false;
  const step = num(setup?.grind_step) || 0.5;
  const tooBitter = (taste?.bitterness ?? -1) >= 4 || (taste?.astringency ?? -1) >= 4;
  const tooSour = (taste?.acidity ?? -1) >= 4;
  let dir = null;
  let why = '';
  if (tooBitter && !tooSour) {
    dir = 'coarser';
    why = t((taste.bitterness ?? 0) >= 4 ? 'Amer' : 'Astringent');
  } else if (tooSour && !tooBitter) {
    dir = 'finer';
    why = t('Acide');
  } else if (target && secs !== null && method?.clock === 'time') {
    if (secs > target[1]) {
      dir = 'coarser';
      why = t('{time}, trop lent', { time: fmtTime(secs) });
    } else if (secs < target[0]) {
      dir = 'finer';
      why = t('{time}, trop rapide', { time: fmtTime(secs) });
    }
  }
  if (!dir) {
    const inTarget = target && secs !== null && method?.clock === 'time' ? ` ${t('{time}, dans la cible {lo}–{hi} s.', { time: fmtTime(secs), lo: target[0], hi: target[1] })}` : '';
    return { dir: null, grind: g, text: `${t('Rien à changer.')}${inTarget}` };
  }
  const grind = g === null ? null : Math.round((dir === 'coarser' ? (up ? g + step : g - step) : up ? g - step : g + step) * 100) / 100;
  const effect = t(dir === 'coarser' ? 'un cran plus gros adoucit la tasse' : 'un cran plus fin donne plus de corps et de douceur');
  const title = dir === 'coarser' ? (grind === null ? t('Ouvre la mouture d’un cran') : t('Ouvre la mouture à {g}', { g: fr(grind, 2) })) : grind === null ? t('Affine la mouture d’un cran') : t('Affine la mouture à {g}', { g: fr(grind, 2) });
  return { dir, grind, text: t('{why} : {effect}.', { why, effect }), title };
}

/* ---------- recettes ---------- */

const norm = (s) =>
  String(s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
export { norm };

// Recette d'un autre poste qui peut servir de point de départ : dose, ratio et temps visé se transposent ;
// la mouture seulement si le moulin est le même modèle.
export function startingPoint(d, coffeeId, methodId, setup) {
  const cands = d.recipes.filter((r) => r.coffee_id === coffeeId && r.method_id === methodId && r.setup_id !== setup?.id);
  if (!cands.length) return null;
  const rank = { ok: 0, tune: 1, test: 2 };
  const r = [...cands].sort((a, b) => (rank[a.status] ?? 3) - (rank[b.status] ?? 3) || String(b.updated_at).localeCompare(String(a.updated_at)))[0];
  const from = d.setups.find((s) => s.id === r.setup_id);
  const sameGrinder = !!(from && setup && norm(from.grinder) && norm(from.grinder) === norm(setup.grinder));
  const params = { ...r.params };
  if (!sameGrinder) delete params.grind;
  return { recipe: r, from, params, sameGrinder };
}

// Torréfacteur existant au nom proche (accents, casse, une lettre d'écart : « Pitecus » = « Pithecus »).
export function similarRoaster(roasters, name) {
  const n = norm(name);
  if (!n) return null;
  return roasters.find((r) => norm(r.name) === n) || roasters.find((r) => lev(norm(r.name), n) <= Math.max(1, Math.floor(n.length / 10))) || null;
}
function lev(a, b) {
  if (Math.abs(a.length - b.length) > 3) return 99;
  const dp = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = dp[j];
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = tmp;
    }
  }
  return dp[b.length];
}

export function cleanTaste(t) {
  const out = {};
  for (const [k] of TASTE) {
    const v = t?.[k];
    if (v !== null && v !== undefined && v !== '' && Number.isFinite(+v)) out[k] = Math.max(0, Math.min(5, Math.round(+v)));
  }
  return out;
}
export const tasteLine = (taste) =>
  TASTE.filter(([k]) => taste?.[k] !== undefined)
    .map(([k, l]) => `${t(l)} ${taste[k]}`)
    .join(' · ');

// Paramètres saisis (texte) → valeurs propres pour la base.
export function cleanParams(method, f = {}) {
  const out = {};
  for (const k of method.fields) {
    const v = f[k];
    const t = FIELDS[k].type;
    if (t === 'bool') {
      if (v === true || v === 'true') out[k] = true;
    } else if (t === 'time') {
      const s = parseTime(v);
      if (s !== null) out[k] = s;
    } else if (t === 'num') {
      const n = num(v);
      if (n !== null) out[k] = n;
    } else if (String(v ?? '').trim()) out[k] = String(v).trim();
  }
  return out;
}

/* ---------- fraîcheur et stock ---------- */

// Âge du café depuis la torréfaction, en jours ; repères différents pour l'espresso (repos plus long) et les filtres.
//   rest : trop frais, peak : au meilleur, ok : encore bon, old : vieillit
const FRESH = { espresso: [7, 35, 60], filter: [3, 28, 50] };
export function freshness(roastDate, methodId, now = new Date()) {
  if (!roastDate) return null;
  const d = new Date(`${String(roastDate).slice(0, 10)}T12:00:00`);
  if (Number.isNaN(+d)) return null;
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12);
  const days = Math.max(0, Math.round((today - d) / 86400000)); // en jours calendaires
  const [rest, peak, ok] = FRESH[methodId === 'm-espresso' || methodId === 'm-moka' ? 'espresso' : 'filter'];
  const phase = days < rest ? 'rest' : days <= peak ? 'peak' : days <= ok ? 'ok' : 'old';
  const label = t({ rest: 'au repos', peak: 'au top', ok: 'encore bon', old: 'vieillit' }[phase]);
  return { days, phase, label, readyIn: phase === 'rest' ? rest - days : 0 };
}
export const freshLine = (f) => (f ? `${t('J+{n}', { n: f.days })} · ${f.label}${f.readyIn ? ` ${t('(prêt dans {n} j)', { n: f.readyIn })}` : ''}` : '');

// Grammes restants : le stock noté à stock_at, moins les doses des tasses de ce café depuis.
export function stockLeft(coffee, brews) {
  const s = num(coffee?.stock_g);
  if (s === null) return null;
  const from = coffee.stock_at ? Date.parse(coffee.stock_at) : 0;
  let used = 0;
  for (const b of brews) if (b.coffee_id === coffee.id && Date.parse(b.brewed_at) >= from) used += num(b.params?.dose) || 0;
  return Math.max(0, Math.round((s - used) * 10) / 10);
}
// État du paquet pour l'écran du matin : bientôt fini quand il reste moins de 3 tasses.
export function stockState(left, dose) {
  if (left === null || left === undefined) return null;
  const d = num(dose) || 18;
  const cups = Math.floor(left / d);
  return { left, cups, low: cups < 3, empty: left < d * 0.5 };
}

/* ---------- profil de dégustation (toile d'araignée) ---------- */

// Moyenne par critère des tasses notées ; n = nombre de tasses ayant au moins une note.
export function tasteAverage(brews) {
  const sum = {};
  const cnt = {};
  let n = 0;
  for (const b of brews) {
    const t = b.taste || {};
    let any = false;
    for (const [k] of TASTE) {
      if (Number.isFinite(t[k])) {
        sum[k] = (sum[k] || 0) + t[k];
        cnt[k] = (cnt[k] || 0) + 1;
        any = true;
      }
    }
    if (any) n++;
  }
  const values = {};
  for (const k of Object.keys(sum)) values[k] = Math.round((sum[k] / cnt[k]) * 10) / 10;
  return { values, n };
}
