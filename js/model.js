// Modèle de données Coffeegeny : un seul objet JSON, fusionnable ligne par ligne (même principe que Budgeny).
//
//   postes   : un coin café = machine + moulin + méthodes utilisées (partagé dans un foyer, ou propre à chacun)
//   methods  : méthodes personnalisées (les méthodes de base sont dans le code : BUILTIN)
//   roasters : torréfacteurs
//   coffees  : fiches café, communes à tous les postes
//   recipes  : recette de référence pour un café × une méthode × un poste × une variante
//   brews    : journal, une ligne par tasse, avec son auteur
//   deleted  : suppressions (tombstones) pour que la fusion ne ressuscite pas une ligne effacée

export const SCHEMA = 1;
export const COLLECTIONS = ['postes', 'methods', 'roasters', 'coffees', 'recipes', 'brews'];

export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

/* ---------- champs et méthodes ---------- */

// Bibliothèque de champs : chaque méthode en choisit une partie.
// type : num (nombre), time (secondes, saisi « 32 » ou « 4:00 »), text, bool
export const FIELDS = {
  dose: { label: 'Café', unit: 'g', type: 'num' },
  out: { label: 'Boisson', unit: 'g', type: 'num' },
  water: { label: 'Eau', unit: 'g', type: 'num' },
  grind: { label: 'Mouture', unit: '', type: 'num' },
  time: { label: 'Temps', unit: '', type: 'time' },
  temp: { label: 'Température', unit: '°C', type: 'num' },
  preinf: { label: 'Préinfusion', unit: '', type: 'time' },
  pressure: { label: 'Pression', unit: 'bar', type: 'num' },
  bloom: { label: 'Bloom', unit: '', type: 'time' },
  pours: { label: 'Versements', unit: '', type: 'num' },
  steep: { label: 'Infusion', unit: '', type: 'time' },
  steepH: { label: 'Infusion', unit: 'h', type: 'num' },
  inverted: { label: 'Inversée', unit: '', type: 'bool' },
  filter: { label: 'Filtre', unit: '', type: 'text' },
};
export const FIELD_KEYS = Object.keys(FIELDS);

// ratio : 'out' = café / boisson (espresso), 'water' = café / eau (infusions et filtres)
export const BUILTIN = [
  { id: 'm-espresso', name: 'Espresso', ratio: 'out', fields: ['dose', 'out', 'grind', 'time', 'temp', 'preinf'], target: [25, 33] },
  { id: 'm-piston', name: 'Piston', ratio: 'water', fields: ['dose', 'water', 'grind', 'steep', 'temp'] },
  { id: 'm-pourover', name: 'Pour-over', ratio: 'water', fields: ['dose', 'water', 'grind', 'bloom', 'pours', 'time', 'temp', 'filter'] },
  { id: 'm-aeropress', name: 'AeroPress', ratio: 'water', fields: ['dose', 'water', 'grind', 'steep', 'temp', 'inverted', 'filter'] },
  { id: 'm-moka', name: 'Moka', ratio: 'water', fields: ['dose', 'water', 'grind', 'time'] },
  { id: 'm-filtre', name: 'Filtre', ratio: 'water', fields: ['dose', 'water', 'grind'] },
  { id: 'm-coldbrew', name: 'Cold brew', ratio: 'water', fields: ['dose', 'water', 'grind', 'steepH'] },
].map((m) => ({ ...m, builtin: true }));

// Valeurs proposées quand on crée une première recette pour une méthode.
export const DEFAULTS = {
  'm-espresso': { dose: 18, out: 36, temp: 93 },
  'm-piston': { dose: 30, water: 480, steep: 240, temp: 94 },
  'm-pourover': { dose: 15, water: 250, bloom: 30, pours: 3, temp: 94 },
  'm-aeropress': { dose: 15, water: 220, steep: 90, temp: 90 },
  'm-moka': { dose: 15, water: 150 },
  'm-filtre': { dose: 30, water: 500 },
  'm-coldbrew': { dose: 80, water: 1000, steepH: 16 },
};

export const allMethods = (d) => [...BUILTIN, ...(d.methods || [])];
export const methodOf = (d, id) => allMethods(d).find((m) => m.id === id) || null;

export const PROCESSES = ['Lavé', 'Nature', 'Honey', 'Semi-lavé', 'Moussonné', 'Anaérobie', 'Assemblage'];
export const DEFAULT_CRITERIA = ['Acidité', 'Amertume', 'Corps', 'Douceur', 'Astringence'];
export const STATUS = { test: 'À tester', tune: 'À affiner', ok: 'Validée' };

/* ---------- nombres, temps, ratio ---------- */

export const num = (v) => {
  if (v === null || v === undefined || v === '') return null;
  const n = typeof v === 'number' ? v : parseFloat(String(v).replace(',', '.').replace(/\s/g, ''));
  return Number.isFinite(n) ? n : null;
};
// Nombre à la française : 18,5 ; pas de décimales inutiles.
export const fr = (n, d = 1) => (n === null || n === undefined ? '' : Number(n.toFixed(d)).toLocaleString('fr-FR', { maximumFractionDigits: d }));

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

// Ratio 1:x à partir des paramètres et de la méthode.
export function ratioOf(method, p = {}) {
  const dose = num(p.dose);
  const other = num(method?.ratio === 'out' ? p.out : p.water);
  if (!(dose > 0) || !(other > 0)) return null;
  return other / dose;
}
export const fmtRatio = (r) => (r ? `1:${fr(r, 1)}` : '');

// Valeur d'un champ, prête à afficher (« 18 g », « 4:00 », « oui »).
export function fmtField(key, v) {
  const f = FIELDS[key];
  if (!f || v === null || v === undefined || v === '') return '';
  if (f.type === 'time') return fmtTime(v);
  if (f.type === 'bool') return v ? 'oui' : 'non';
  if (f.type === 'num') return `${fr(num(v), 2)}${f.unit ? ' ' + f.unit : ''}`;
  return String(v);
}

// Résumé d'une recette ou d'une tasse : « 18 → 36 g · Mouture 18 · 32 s »
export function summary(method, p = {}, grinderName = '') {
  if (!method) return '';
  const parts = [];
  const dose = num(p.dose);
  if (method.ratio === 'out' && dose && num(p.out)) parts.push(`${fr(dose)} → ${fr(num(p.out))} g`);
  else if (dose && num(p.water)) parts.push(`${fr(dose)} g / ${fr(num(p.water), 0)} g`);
  else if (dose) parts.push(`${fr(dose)} g`);
  if (num(p.grind) !== null) parts.push(`${grinderName || 'Mouture'} ${fr(num(p.grind), 2)}`);
  const t = p.time ?? p.steep;
  if (t !== null && t !== undefined && t !== '' && method.fields.some((k) => k === 'time' || k === 'steep')) parts.push(fmtTime(t));
  if (num(p.steepH)) parts.push(`${fr(num(p.steepH))} h`);
  return parts.join(' · ');
}

/* ---------- aide au réglage ---------- */

// Conseil d'après le temps obtenu, pour les méthodes qui ont une plage de temps cible (espresso).
// coarserUp : true si un chiffre plus haut donne une mouture plus grosse (ex. DF54).
export function advice(method, p, target, poste) {
  const range = target || method?.target;
  const t = num(p?.time);
  if (!range || t === null) return null;
  const [lo, hi] = range;
  const up = poste?.coarserUp !== false;
  const g = num(p.grind);
  const step = num(poste?.grindStep) || 0.5;
  if (t > hi) {
    const n = g !== null ? ` (${fr(up ? g + step : g - step, 2)})` : '';
    return { level: 'slow', text: `${fmtTime(t)} : trop lent pour la cible ${lo}–${hi} s. Ouvre la mouture d’un cran${n}.` };
  }
  if (t < lo) {
    const n = g !== null ? ` (${fr(up ? g - step : g + step, 2)})` : '';
    return { level: 'fast', text: `${fmtTime(t)} : trop rapide pour la cible ${lo}–${hi} s. Affine la mouture d’un cran${n}.` };
  }
  return { level: 'ok', text: `${fmtTime(t)} : dans la cible ${lo}–${hi} s.` };
}

/* ---------- données ---------- */

export function defaultSettings() {
  return { criteria: [...DEFAULT_CRITERIA], _m: 0, _f: {} };
}

export function emptyData() {
  return {
    _note: 'Base de données Coffeegeny (JSON). Fusionnée automatiquement : évite de la modifier à la main.',
    app: 'coffeegeny',
    schema: SCHEMA,
    updatedAt: new Date().toISOString(),
    settings: defaultSettings(),
    postes: [],
    methods: [],
    roasters: [],
    coffees: [],
    recipes: [],
    brews: [],
    deleted: [],
  };
}

const rowsOf = (v) => (Array.isArray(v) ? v.filter((r) => r && typeof r === 'object' && r.id) : []);

export function normalize(d) {
  const base = emptyData();
  if (!d || typeof d !== 'object') return base;
  if (d.app && d.app !== 'coffeegeny') throw new Error('Ce fichier appartient à une autre appli.');
  const s = { ...(d.settings || {}) };
  const out = {
    ...base,
    ...d,
    schema: SCHEMA,
    settings: { ...base.settings, ...s, _f: { ...(s._f || {}) } },
    deleted: Array.isArray(d.deleted) ? d.deleted.filter((t) => t && t.id) : [],
  };
  if (!Array.isArray(out.settings.criteria) || !out.settings.criteria.length) out.settings.criteria = [...DEFAULT_CRITERIA];
  for (const c of COLLECTIONS) out[c] = rowsOf(d[c]);
  return out;
}

const byId = (x, y) => (x.id < y.id ? -1 : x.id > y.id ? 1 : 0);

function mergeRows(a, b, tomb) {
  const m = new Map();
  for (const r of [...a, ...b]) {
    const p = m.get(r.id);
    if (!p || (r._m || 0) > (p._m || 0)) m.set(r.id, r);
  }
  return [...m.values()].filter((r) => (tomb.get(r.id) ?? -1) < (r._m || 0)).sort(byId);
}

// Réglages fusionnés un par un : deux téléphones qui changent deux réglages différents gardent les deux.
function mergeSettings(a, b) {
  const fa = a._f || {};
  const fb = b._f || {};
  const out = { ...a, _f: { ...fa } };
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
    if (k === '_m' || k === '_f') continue;
    const ta = fa[k] ?? 0;
    const tb = fb[k] ?? 0;
    if (tb > ta || !(k in a)) {
      out[k] = b[k];
      out._f[k] = tb;
    } else out._f[k] = ta;
  }
  out._m = Math.max(a._m || 0, b._m || 0);
  return out;
}

export const YEAR_MS = 365 * 86400000;

export function maxStamp(d) {
  let m = d.settings?._m || 0;
  for (const v of Object.values(d.settings?._f || {})) m = Math.max(m, v || 0);
  for (const c of [...COLLECTIONS, 'deleted']) for (const r of d[c] || []) m = Math.max(m, r._m || 0);
  return m;
}

// Fusion « dernier écrit gagne » par ligne ; suppressions gardées un an d'activité puis purgées.
export function mergeData(a, b) {
  const tomb = new Map();
  for (const t of [...a.deleted, ...b.deleted]) tomb.set(t.id, Math.max(tomb.get(t.id) ?? -1, t._m || 0));
  const merged = { ...a, settings: mergeSettings(a.settings, b.settings), updatedAt: a.updatedAt > b.updatedAt ? a.updatedAt : b.updatedAt };
  for (const c of COLLECTIONS) merged[c] = mergeRows(a[c] || [], b[c] || [], tomb);
  const cutoff = Math.max(maxStamp(a), maxStamp(b)) - YEAR_MS;
  merged.deleted = [...tomb.entries()].filter(([, m]) => m >= cutoff).map(([id, _m]) => ({ id, _m })).sort(byId);
  return merged;
}

export function fingerprint(d) {
  return JSON.stringify([d.settings, ...COLLECTIONS.map((c) => [...(d[c] || [])].sort(byId)), [...d.deleted].sort(byId)]);
}

/* ---------- requêtes ---------- */

export const find = (d, c, id) => (d[c] || []).find((r) => r.id === id) || null;
export const roasterName = (d, id) => find(d, 'roasters', id)?.name || '';
const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
export { norm };

// Torréfacteur existant au nom proche (accents, casse, une lettre d'écart : « Pitecus » = « Pithecus »).
export function similarRoaster(d, name) {
  const n = norm(name);
  if (!n) return null;
  return d.roasters.find((r) => norm(r.name) === n) || d.roasters.find((r) => lev(norm(r.name), n) <= Math.max(1, Math.floor(n.length / 10))) || null;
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

export const brewsSorted = (d) => [...d.brews].sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
export const recipesOf = (d, coffeeId, posteId) => d.recipes.filter((r) => r.coffeeId === coffeeId && (!posteId || r.posteId === posteId));

// Recette d'un autre poste qui peut servir de point de départ : dose, ratio et temps visé se transposent ;
// la mouture seulement si le moulin est le même modèle.
export function startingPoint(d, coffeeId, methodId, poste) {
  const cands = d.recipes.filter((r) => r.coffeeId === coffeeId && r.methodId === methodId && r.posteId !== poste?.id);
  if (!cands.length) return null;
  const rank = { ok: 0, tune: 1, test: 2 };
  const r = [...cands].sort((a, b) => (rank[a.status] ?? 3) - (rank[b.status] ?? 3) || (b._m || 0) - (a._m || 0))[0];
  const from = find(d, 'postes', r.posteId);
  const sameGrinder = from && poste && norm(from.grinder) && norm(from.grinder) === norm(poste.grinder);
  const params = { ...r.params };
  if (!sameGrinder) delete params.grind;
  return { recipe: r, from, params, sameGrinder: !!sameGrinder };
}

// Café du moment sur un poste : celui de la dernière tasse sur ce poste, sinon le dernier café ajouté.
export function currentCoffee(d, posteId) {
  const b = brewsSorted(d).find((x) => x.posteId === posteId && find(d, 'coffees', x.coffeeId));
  if (b) return { coffee: find(d, 'coffees', b.coffeeId), brew: b };
  const c = [...d.coffees].filter((x) => x.status !== 'done').sort((a, b2) => (b2._m || 0) - (a._m || 0))[0];
  return c ? { coffee: c, brew: null } : null;
}

// Personnes qui ont déjà noté une tasse dans ce fichier.
export const people = (d) => [...new Set(d.brews.map((b) => b.who).filter(Boolean))].sort();

// Notes de dégustation non vides seulement (un curseur jamais touché n'est pas enregistré).
export function cleanTaste(t) {
  const out = {};
  for (const [k, v] of Object.entries(t || {})) if (v !== null && v !== undefined && Number.isFinite(+v)) out[k] = Math.max(0, Math.min(5, Math.round(+v)));
  return out;
}

export const localDay = (iso) => {
  const t = new Date(iso);
  return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
};
