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
  { id: 'm-chemex', name: 'Chemex', ratio: 'water', clock: 'time', fields: ['dose', 'water', 'grind', 'bloom', 'pours', 'time', 'temp'] },
  { id: 'm-kalita', name: 'Kalita Wave', ratio: 'water', clock: 'time', fields: ['dose', 'water', 'grind', 'bloom', 'pours', 'time', 'temp'] },
  { id: 'm-clever', name: 'Clever Dripper', ratio: 'water', clock: 'steep', fields: ['dose', 'water', 'grind', 'steep', 'temp'] },
  { id: 'm-siphon', name: 'Siphon', ratio: 'water', clock: 'steep', fields: ['dose', 'water', 'grind', 'steep', 'temp'] },
  { id: 'm-turc', name: 'Café turc', ratio: 'water', clock: 'time', fields: ['dose', 'water', 'grind', 'time'] },
];

// Méthodes personnalisées du foyer : un nom, et une méthode modèle dont elles reprennent champs, ratio et chrono.
let CUSTOM = [];
export function setCustomMethods(rows = []) {
  CUSTOM = rows
    .map((r) => {
      const base = METHODS.find((m) => m.id === r.base_method);
      return base ? { ...base, id: `x-${r.id}`, name: r.name, base: base.id, custom: true, rowId: r.id } : null;
    })
    .filter(Boolean);
}
export const allMethods = () => [...METHODS, ...CUSTOM];
export const methodOf = (id) => METHODS.find((m) => m.id === id) || CUSTOM.find((m) => m.id === id) || null;
// Valeurs de départ d'une méthode (une méthode perso prend celles de son modèle).
export const defaultsOf = (id) => ({ ...(DEFAULTS[methodOf(id)?.base || id] || {}) });

// Valeurs proposées pour une toute première recette.
export const DEFAULTS = {
  'm-espresso': { dose: 18, out: 36, temp: 93 },
  'm-piston': { dose: 30, water: 480, steep: 240, temp: 94 },
  'm-pourover': { dose: 15, water: 250, bloom: 30, pours: 3, temp: 94 },
  'm-aeropress': { dose: 15, water: 220, steep: 90, temp: 90 },
  'm-moka': { dose: 15, water: 150 },
  'm-filtre': { dose: 30, water: 500 },
  'm-coldbrew': { dose: 80, water: 1000, steepH: 16 },
  'm-chemex': { dose: 30, water: 500, bloom: 45, pours: 3, temp: 94 },
  'm-kalita': { dose: 15, water: 250, bloom: 30, pours: 4, temp: 93 },
  'm-clever': { dose: 18, water: 300, steep: 180, temp: 94 },
  'm-siphon': { dose: 20, water: 300, steep: 75, temp: 92 },
  'm-turc': { dose: 8, water: 80 },
};

// Dégustation : liste fixe, notée de 0 à 5 ; un critère jamais touché n'est pas enregistré.
export const TASTE = [
  ['acidity', 'Acidité'],
  ['bitterness', 'Amertume'],
  ['body', 'Corps'],
  ['sweetness', 'Douceur'],
  ['astringency', 'Astringence'],
];

// Explication de chaque critère de dégustation, avec des repères du quotidien (traduite à l'affichage).
export const TASTE_HELP = {
  acidity: ['Une sensation vive qui fait saliver, sur les côtés de la langue. Comme le citron, la pomme verte ou le kiwi.', 'Un peu, c’est vif et fruité. Trop, ça pique et c’est aigre.'],
  bitterness: ['Le goût du café très torréfié, de la chicorée ou du chocolat noir, plutôt au fond de la langue.', 'Un peu, ça donne de la profondeur. Trop, c’est âpre, comme brûlé.'],
  body: ['L’épaisseur du café en bouche : léger comme de l’eau ou un thé, ou épais et rond comme du lait entier.', 'Ni bon ni mauvais en soi : c’est une question de goût.'],
  sweetness: ['Une impression sucrée sans sucre ajouté : caramel, miel, chocolat au lait, fruits bien mûrs.', 'Plus il y en a, plus la tasse est agréable et équilibrée.'],
  astringency: ['Ça assèche la bouche et accroche les dents, comme un thé trop infusé, une banane pas mûre ou un vin rouge tannique.', 'Mieux vaut qu’il n’y en ait pas ou très peu.'],
};

// Suggestions de matériel (traduites à l'affichage ; texte libre accepté).
export const BASKETS = ['Simple 7 g', 'Double 18 g', 'Double 20 g', 'Triple 21 g', 'IMS 18 g', 'VST 18 g', 'Porte-filtre sans fond'];
export const WATERS = ['Robinet', 'Filtrée', 'Minérale', 'Eau de recette (minéralisée)'];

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

/* ---------- conseil pour la tasse suivante : voir advice.js ---------- */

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
  const base = methodOf(methodId)?.base || methodId;
  const [rest, peak, ok] = FRESH[base === 'm-espresso' || base === 'm-moka' ? 'espresso' : 'filter'];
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

/* ---------- catalogue commun de matériel ---------- */

export const gearLabel = (g) => (g ? `${g.brand} ${g.model}`.trim() : '');
// Clé de comparaison d'un nom de matériel : sans accents, espaces ni ponctuation, et avec les marques
// vendues sous un autre nom ramenées à celui du catalogue (Breville = Sage, Turin = DF).
const BRAND_ALIASES = [
  [/^breville/, 'sage'],
  [/^turin/, 'df'],
];
const gearKey = (s) => BRAND_ALIASES.reduce((k, [re, to]) => k.replace(re, to), norm(s).replace(/ /g, ''));
// Modèle du catalogue écrit dans un champ (« df54 », « DF DF54 », « Breville Barista Express »…), ou null.
// Les modèles vérifiés par l'équipe passent devant les anciens ajouts d'utilisateurs.
export function findGear(catalog, kind, text) {
  const k = gearKey(text);
  if (!k) return null;
  const list = catalog.filter((g) => g.kind === kind).sort((a, b) => (b.verified === true) - (a.verified === true));
  return list.find((g) => gearKey(gearLabel(g)) === k) || list.find((g) => gearKey(g.model) === k) || null;
}
// « Eureka Mignon Specialità » → marque « Eureka », modèle « Mignon Specialità » ; un seul mot : les deux.
export function splitGear(text) {
  const s = String(text || '').trim().replace(/\s+/g, ' ');
  const i = s.indexOf(' ');
  return i < 0 ? { brand: s, model: s } : { brand: s.slice(0, i), model: s.slice(i + 1) };
}

/* ---------- prix, assemblage, note ---------- */

// Montant en euros au format de la langue (« 0,58 € », « €0.58 »).
export const money = (n) => (n === null || n === undefined || !Number.isFinite(+n) ? '' : (+n).toLocaleString(locale(), { style: 'currency', currency: 'EUR', minimumFractionDigits: 2, maximumFractionDigits: 2 }));
// Coût d'une tasse : prix du paquet ÷ son poids × la dose. null si une donnée manque.
export function costPerCup(coffee, dose) {
  const p = num(coffee?.price);
  const w = num(coffee?.bag_weight);
  const d = num(dose);
  return p !== null && w > 0 && d > 0 ? Math.round(((p / w) * d) * 100) / 100 : null;
}
// Composition d'un assemblage : lignes { name, pct } nettoyées (nom obligatoire, pourcentage de 0 à 100).
export function cleanBlend(rows) {
  return (rows || [])
    .map((r) => ({ name: String(r?.name || '').trim().slice(0, 40), pct: num(r?.pct) }))
    .filter((r) => r.name)
    .map((r) => (r.pct !== null && r.pct >= 0 && r.pct <= 100 ? { name: r.name, pct: Math.round(r.pct) } : { name: r.name }));
}
export const blendLine = (rows) => cleanBlend(rows).map((r) => (r.pct !== undefined ? `${r.name} ${r.pct} %` : r.name)).join(' · ');
export const blendTotal = (rows) => cleanBlend(rows).reduce((s, r) => s + (r.pct || 0), 0);
// Note globale de 1 à 5 en étoiles.
export const stars = (n) => (n >= 1 && n <= 5 ? '★'.repeat(n) + '☆'.repeat(5 - n) : '');
// Note moyenne des tasses notées, arrondie au dixième ; { avg, n }.
export function ratingAverage(brews) {
  const r = brews.map((b) => b.rating).filter((x) => x >= 1 && x <= 5);
  return r.length ? { avg: Math.round((r.reduce((a, b) => a + b, 0) / r.length) * 10) / 10, n: r.length } : { avg: null, n: 0 };
}

/* ---------- TDS et rendement d'extraction (réfractomètre, facultatif) ---------- */

// Repères SCA : extraction 18–22 % ; TDS 8–12 % pour l'espresso, 1,15–1,45 % pour un filtre.
export const EY_RANGE = [18, 22];
export const tdsRange = (method) => ((method?.base || method?.id) === 'm-espresso' || method?.ratio === 'out' ? [8, 12] : [1.15, 1.45]);

// Rendement d'extraction = TDS × boisson ÷ café. La boisson est le poids en tasse s'il est connu ; sinon, pour un
// filtre ou une infusion, l'eau moins ce que retient la mouture (≈ 2 g par gramme de café) : la valeur est estimée.
// Renvoie { tds, ey, status: 'under' | 'ok' | 'over', estimated } ou null.
export function extraction(method, p = {}) {
  const tds = num(p.tds);
  const dose = num(p.dose);
  if (!(tds > 0) || !(dose > 0)) return null;
  let bev = num(p.out);
  let estimated = false;
  if (!(bev > 0) && num(p.water) > 0) {
    bev = num(p.water) - 2 * dose;
    estimated = true;
  }
  if (!(bev > 0)) return null;
  const ey = Math.round(((tds * bev) / dose) * 10) / 10;
  return { tds, ey, status: ey < EY_RANGE[0] ? 'under' : ey > EY_RANGE[1] ? 'over' : 'ok', estimated };
}
export const extractionLine = (method, p) => {
  const x = extraction(method, p);
  return x ? `TDS ${fr(x.tds, 2)} % · ${t('Extraction')} ${x.estimated ? '≈ ' : ''}${fr(x.ey, 1)} %` : '';
};
