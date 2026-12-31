// Logique pure de Coffeegeny (aucun accès réseau) : méthodes, champs, temps, ratio, conseils de réglage.
// Les lignes manipulées sont celles de la base Supabase (noms de colonnes en snake_case).
// Les libellés sont en français ; ils passent par t() à l'affichage (voir i18n.js).
import { t, tn, locale } from './i18n.js';
import { hotWater, drinkNote, cleanDrink, isMilky } from './drink.js';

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
  { id: 'm-v60', name: 'V60', ratio: 'water', clock: 'time', fields: ['dose', 'water', 'grind', 'bloom', 'pours', 'time', 'temp', 'filter'] },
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
  'm-v60': { dose: 15, water: 250, bloom: 45, pours: 3, temp: 94 },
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

// Petites explications ouvertes par les « ? » de l'appli : à quoi sert chaque notion et comment la régler.
// title : nom de la notion ; body : paragraphes courts ; see : autres notions liées (traduits à l'affichage).
export const HELP = {
  ratio: {
    title: 'Ratio',
    body: [
      'Le ratio, c’est la quantité de boisson (ou d’eau) pour 1 g de café. 1:2, c’est par exemple 18 g de café pour 36 g d’espresso.',
      'C’est lui qui décide de la force et de l’équilibre : court (1:1,5), la tasse est dense et intense ; long (1:2,5 et plus), elle est plus légère et plus claire, parfois plus amère.',
      'Repères : espresso 1:2 (de 1:1,5 à 1:2,5) ; pour-over et filtre 1:15 à 1:17 ; piston 1:14 à 1:16 ; AeroPress 1:12 à 1:16 ; moka environ 1:8 ; cold brew environ 1:8, à diluer à ton goût.',
      'Si le temps est bon mais la tasse acide, allonger un peu le ratio aide souvent ; amère ou plate, le raccourcir. C’est ce que l’appli te propose.',
    ],
    see: ['dose', 'out', 'water'],
  },
  dose: {
    title: 'Dose de café',
    body: [
      'La quantité de café moulu. Pèse-la au dixième de gramme : 1 g d’écart sur 18 g, c’est plus de 5 %, et le goût change.',
      'En espresso, elle dépend du panier : environ 7 à 10 g en simple, 14 à 20 g en double. Un panier trop rempli touche la douche et s’extrait mal.',
      'La dose sert à faire plus ou moins de café. Pour corriger le goût, joue plutôt sur la mouture et le ratio.',
    ],
    see: ['ratio', 'grind'],
  },
  out: {
    title: 'Poids en tasse',
    body: [
      'Le poids de l’espresso dans la tasse, pesé sur la balance pendant l’extraction. C’est plus fiable que le volume : la crème fausse les millilitres.',
      'Avec la dose, il donne le ratio : 18 g de café et 36 g en tasse, c’est un 1:2.',
    ],
    see: ['ratio', 'time'],
  },
  water: {
    title: 'Eau',
    body: [
      'L’eau versée sur le café. Avec la dose, elle donne le ratio.',
      'Une eau filtrée ou peu minéralisée donne un goût plus net. Une eau très calcaire écrase les arômes et entartre le matériel.',
    ],
    see: ['ratio', 'temp'],
  },
  grind: {
    title: 'Mouture',
    body: [
      'La finesse de mouture règle la vitesse à laquelle l’eau traverse le café, et donc ce qu’elle en extrait.',
      'Plus fin : l’eau passe plus lentement et extrait plus (plus corsé, risque d’amertume). Plus gros : elle passe plus vite et extrait moins (plus léger, risque d’acidité).',
      'C’est le premier réglage à toucher quand le temps sort de la cible. Change une seule chose à la fois, pour savoir ce qui a marché.',
      'Les chiffres ne valent que pour ton moulin : 15 sur un moulin, ce n’est pas 15 sur un autre.',
    ],
    see: ['time', 'grinder', 'fresh'],
  },
  time: {
    title: 'Temps d’extraction',
    body: [
      'En espresso, on compte du lancement de la pompe jusqu’à l’arrêt, préinfusion comprise. Repère : 25 à 33 s pour un ratio de 1:2.',
      'Trop court (moins de 20 s environ), la tasse est souvent acide et creuse : moud plus fin. Trop long (plus de 35 s environ), elle est souvent amère et sèche : moud plus gros.',
      'Le temps est un indice, pas un but : si c’est bon en tasse à 22 s ou à 36 s, c’est bon.',
      'En pour-over, le temps total, bloom compris, tourne autour de 2 min 30 à 4 min selon la dose.',
    ],
    see: ['grind', 'target', 'preinf'],
  },
  target: {
    title: 'Temps cible',
    body: [
      'La fourchette de temps où tu veux tomber. Après chaque tasse, l’appli compare ton temps à cette cible pour te dire de moudre plus fin ou plus gros.',
      'Change-la si ton café ou ton goût le demande : une torréfaction très claire aime souvent un peu plus long.',
    ],
    see: ['time', 'advice'],
  },
  temp: {
    title: 'Température de l’eau',
    body: [
      'Repères : 90 à 96 °C pour l’espresso et le filtre. Plus chaud pour les torréfactions claires, un peu moins pour les foncées, qui deviennent vite amères.',
      'Trop froide, l’eau extrait moins (tasse acide) ; trop chaude, elle extrait plus (tasse amère).',
      'Sans thermomètre, laisse reposer 30 secondes l’eau qui vient de bouillir.',
    ],
    see: ['water', 'grind'],
  },
  preinf: {
    title: 'Préinfusion',
    body: [
      'On mouille la galette à basse pression quelques secondes avant la pleine pression. Le café gonfle et l’eau passe plus régulièrement.',
      'Ça limite la canalisation : des passages où l’eau file trop vite, qui donnent une tasse à la fois acide et amère.',
      'Compte-la dans le temps total.',
    ],
    see: ['time'],
  },
  bloom: {
    title: 'Bloom',
    body: [
      'On verse un peu d’eau, environ deux fois le poids du café, et on attend 30 à 45 secondes avant la suite.',
      'Le café frais relâche son gaz carbonique et gonfle. Sans cette pause, l’eau glisse dessus et extrait mal.',
      'Plus le café est frais, plus il gonfle.',
    ],
    see: ['pours', 'fresh'],
  },
  pours: {
    title: 'Versements',
    body: [
      'Verser en plusieurs fois garde le café à une hauteur régulière et l’extraction homogène. De 2 à 5 versements, c’est courant.',
      'Garder les mêmes d’une fois sur l’autre aide à comparer tes tasses.',
    ],
    see: ['bloom', 'time'],
  },
  steep: {
    title: 'Temps d’infusion',
    body: [
      'Le temps où le café trempe dans l’eau (piston, AeroPress, Clever…). Plus long, il extrait plus.',
      'Repères : piston environ 4 min ; AeroPress 1 à 2 min.',
    ],
    see: ['grind', 'ratio'],
  },
  steepH: {
    title: 'Infusion du cold brew',
    body: [
      'Le café infuse à froid de 12 à 24 h, au frigo ou à température ambiante (plus court quand il fait chaud).',
      'Au-delà, il devient boisé et amer. Filtre-le ensuite et garde-le au frais.',
    ],
    see: ['ratio'],
  },
  fresh: {
    title: 'Fraîcheur du café',
    body: [
      'Juste après la torréfaction, le café dégaze : trop frais, il gonfle, s’extrait de façon irrégulière et a un goût vif, parfois piquant. On le laisse reposer, environ une semaine pour l’espresso et quelques jours pour le filtre.',
      'Il est ensuite au mieux pendant plusieurs semaines, puis perd peu à peu ses arômes. En vieillissant, il s’écoule plus vite : on moud un peu plus fin au fil du paquet.',
      'L’appli mesure sur tes tasses de combien ton café se décale avec l’âge, et recale d’avance la mouture du jour. À chaque nouveau paquet, elle repart de ses tasses à lui, et pendant le repos elle corrige deux fois moins fort.',
      'Garde le paquet bien fermé, à l’abri de l’air, de la lumière et de la chaleur.',
    ],
    see: ['grind', 'bloom'],
  },
  tds: {
    title: 'TDS et extraction',
    body: [
      'Le TDS, mesuré au réfractomètre, est la part de café dissous dans la boisson : environ 8 à 12 % pour un espresso, 1,2 à 1,5 % pour un filtre. Il dit la force de la tasse.',
      'L’extraction est la part du café moulu passée dans la tasse : TDS × poids de la boisson ÷ dose. Repère : 18 à 22 %.',
      'En dessous, le café est sous-extrait (acide, creux) ; au-dessus, sur-extrait (amer, sec).',
    ],
    see: ['ratio', 'grind'],
  },
  grinder: {
    title: 'Crans ou sans cran',
    body: [
      'Un moulin à crans s’arrête sur des positions fixes : indique la taille d’un cran (souvent 1, parfois 0,5). Un moulin sans cran se règle en continu : l’appli propose alors des réglages au dixième.',
      'Ça lui permet de te proposer des corrections que ton moulin sait vraiment faire.',
    ],
    see: ['grind_range', 'grind'],
  },
  grind_range: {
    title: 'Graduation du moulin',
    body: [
      'Les chiffres extrêmes de ta molette. L’appli en déduit l’ampleur d’une correction : bouger de 2 sur une molette de 1 à 16, ce n’est pas comme sur une molette de 0 à 90.',
      'Indique aussi dans quel sens tourner : sur la plupart des moulins, un chiffre plus haut donne une mouture plus grosse.',
    ],
    see: ['grinder', 'advice'],
  },
  advice: {
    title: 'Comment marche le conseil',
    body: [
      'Après chaque tasse, l’appli compare ton temps à la cible et lit ta dégustation.',
      'Temps hors cible : elle te propose de changer la mouture. Temps bon : la dégustation décide ; acide, on allonge le ratio ; amère ou plate, on le raccourcit. Acide et amère à la fois : c’est souvent la préparation (répartition, tassage).',
      'Elle apprend sur tes dernières tasses de ce café et tient compte de sa fraîcheur. Un seul changement à la fois, pour savoir ce qui marche.',
    ],
    see: ['grind', 'ratio', 'time'],
  },
};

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

// « 32 », « 32s », « 27,4 », « 4:00 », « 4min », « 1m30 », « 1:05,3 » → secondes, au dixième près.
const tenthSec = (x) => Math.round(x * 10) / 10;
export function parseTime(v) {
  if (v === null || v === undefined || v === '') return null;
  if (typeof v === 'number') return Number.isFinite(v) ? tenthSec(v) : null;
  const s = String(v).trim().toLowerCase().replace(',', '.');
  let m = s.match(/^(\d+)\s*[:']\s*(\d{1,2}(?:\.\d+)?)$/) || s.match(/^(\d+)\s*m(?:in)?\s*(\d{1,2}(?:\.\d+)?)?\s*s?$/);
  if (m) return tenthSec(+m[1] * 60 + (parseFloat(m[2]) || 0));
  m = s.match(/^(\d+(?:\.\d+)?)\s*s?$/);
  return m ? tenthSec(parseFloat(m[1])) : null;
}
// Temps affiché au dixième de seconde quand il y en a un : « 27,4 s », « 1:05,3 » ; les secondes rondes restent « 28 s ».
const secPart = (s) => {
  const r = tenthSec(s % 60);
  return r % 1 ? `${String(Math.floor(r)).padStart(2, '0')}${fr(r % 1, 1).replace(/^0/, '')}` : String(r).padStart(2, '0');
};
export const fmtTime = (s) => (s === null || s === undefined ? '' : (s = tenthSec(+s)) < 60 ? `${fr(s, 1)} s` : `${Math.floor(s / 60)}:${secPart(s)}`);
export const timeInput = (s) => (s === null || s === undefined ? '' : (s = tenthSec(+s)) < 60 ? fr(s, 1) : `${Math.floor(s / 60)}:${secPart(s)}`);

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
  return num(p.water) ? `${fr(dose)} g · ${t('{g} g d’eau', { g: fr(hotWater(method, p), 0) })}` : `${fr(dose)} g`;
}

// Résumé d'une tasse : « 18 → 36 g · DF54 18 · 32 s »
export function summary(method, p = {}, grinderName = '') {
  if (!method) return '';
  const parts = [];
  const dose = num(p.dose);
  if (method.ratio === 'out' && dose && num(p.out)) parts.push(`${fr(dose)} → ${fr(num(p.out))} g`);
  else if (dose && num(p.water)) parts.push(`${fr(dose)} g / ${fr(hotWater(method, p), 0)} g`);
  else if (dose) parts.push(`${fr(dose)} g`);
  if (drinkNote(method, p)) parts.push(drinkNote(method, p));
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

// Torréfacteur existant au nom proche (accents, casse, article, une lettre d'écart : « La Brûlerie de Pitecus » = « Brulerie de Pithecus »).
const bareName = (s) => norm(s).replace(/^(la|le|les|l|the) (?=.)/, '');
const closeRoaster = (a, b) => lev(a, b) <= Math.max(1, Math.floor(b.length / 10));
export function similarRoaster(roasters, name) {
  const n = bareName(name);
  if (!n) return null;
  return roasters.find((r) => bareName(r.name) === n) || roasters.find((r) => closeRoaster(bareName(r.name), n)) || null;
}

/* ---------- le même café, déjà là ? ---------- */
// Mots qui ne distinguent pas un café d'un autre.
const PLAIN = new Set('cafe cafes coffee blend melange assemblage grain grains espresso filtre pure origine single origin bio decafeine decaf de du des la le les l d et the of 100 arabica robusta specialite'.split(' '));
const PROCESS = { washed: 'lave', natural: 'nature', naturel: 'nature', naturelle: 'nature', miel: 'honey', anaerobic: 'anaerobie', anaerobique: 'anaerobie' };
const words = (s) => norm(s).split(' ').filter((w) => w && !PLAIN.has(w));
const sameWord = (a, b) => a === b || (Math.min(a.length, b.length) >= 5 && lev(a, b) <= (Math.min(a.length, b.length) >= 8 ? 2 : 1));
// Part de mots communs, de 0 à 1 ; null si l'un des deux ne dit rien.
function wordSim(a, b) {
  if (!a.length || !b.length) return null;
  const hit = a.filter((x) => b.some((y) => sameWord(x, y))).length;
  return Math.min(1, (2 * hit) / (a.length + b.length));
}
// Le pays écrit dans le nom ne compte pas : il a sa propre ligne.
function nameSim(a, b) {
  const land = [...words(a.country), ...words(b.country)];
  const [x, y] = [a, b].map((c) => words(c.name).filter((w) => !land.some((l) => sameWord(w, l))));
  if (x.length && y.length) return wordSim(x, y);
  if (x.length || y.length) return wordSim(words(a.country), words(b.country)) ? 0.6 : 0; // « Mexique » et « Mexique Chiapas »
  return norm(a.name) === norm(b.name) || (land.length && wordSim(words(a.name), words(b.name)) === 1) ? 1 : 0;
}
const spanOf = (s, re) => {
  const n = (String(s || '').match(re) || []).map((x) => num(x.replace(/[\s.\u00a0\u202f](?=\d{3})/g, ''))).filter((x) => x !== null);
  return n.length ? [Math.min(...n), Math.max(...n)] : null;
};
const gap = (a, b) => (a && b ? Math.max(0, a[0] - b[1], b[0] - a[1]) : null);
const steps = (g, near, far) => (g === null ? null : g <= near ? 1 : g <= far ? 0.5 : 0);
const ALT = /\d{1,2}[\s.\u00a0\u202f]?\d{3}|\d{3}/g;

// Ressemblance de deux cafés, en pourcentage. Seuls comptent les champs remplis des deux côtés. Un torréfacteur, un pays,
// un procédé ou un déca différent empêche de conclure au même café, même si tout le reste concorde.
export function coffeeMatch(a, ra, b, rb) {
  const rows = [
    ['name', 40, nameSim(a, b)],
    ['roaster', 25, bareName(ra) && bareName(rb) ? (closeRoaster(bareName(ra), bareName(rb)) ? 1 : 0) : null],
    ['country', 8, wordSim(words(a.country), words(b.country))],
    ['region', 8, wordSim(words(a.region), words(b.region))],
    ['process', 8, wordSim(...[a, b].map((c) => words(c.process).map((w) => PROCESS[w] || w)))],
    ['altitude', 6, steps(gap(spanOf(a.altitude, ALT), spanOf(b.altitude, ALT)), 0, 150)],
    ['sca', 8, steps(gap(...[a, b].map((c) => spanOf(c.sca, /\d+(?:[.,]\d+)?/g))), 0.5, 1.5)],
    ['variety', 4, wordSim(words(a.variety), words(b.variety))],
    ['roast', 3, wordSim(words(a.roast), words(b.roast))],
    ['producer', 4, wordSim(words(a.producer), words(b.producer))],
  ].filter((r) => r[2] !== null);
  const at = Object.fromEntries(rows.map(([k, , v]) => [k, v]));
  let pct = (100 * rows.reduce((s, [, w, v]) => s + w * v, 0)) / rows.reduce((s, [, w]) => s + w, 0);
  const cap = (n, when) => when && (pct = Math.min(pct, n));
  cap(40, !!a.decaf !== !!b.decaf || at.country === 0);
  cap(50, at.name < 0.34);
  cap(60, at.roaster === 0);
  cap(75, at.process === 0);
  cap(99, norm(a.name) !== norm(b.name));
  cap(80, at.roaster === undefined); // torréfacteur inconnu d'un côté : on ne peut pas être sûr
  return { pct: Math.round(pct), same: rows.filter((r) => r[2] >= 0.5).map((r) => r[0]), diff: rows.filter((r) => r[2] < 0.5).map((r) => r[0]) };
}
export const MATCH_ASK = 65; // au-dessus, on demande
export const MATCH_SURE = 85;
export const OTHERS_MATCH = 80; // réglages d'autres personnes : mieux vaut en rater que d'en montrer d'un autre café
// Le café du foyer qui ressemble le plus à celui qu'on veut ajouter, ou null.
export function closestCoffee(d, coffee, roaster) {
  let best = null;
  for (const c of d.coffees) {
    const m = coffeeMatch(coffee, roaster, c, d.roasters.find((r) => r.id === c.roaster_id)?.name);
    if (m.pct >= MATCH_ASK && (!best || m.pct > best.pct || (m.pct === best.pct && best.coffee.status === 'done' && c.status !== 'done'))) best = { ...m, coffee: c };
  }
  return best;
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
  return { ...out, ...cleanDrink(method, f) };
}

/* ---------- fraîcheur et stock ---------- */

// Âge du café depuis la torréfaction, en jours ; repères différents pour l'espresso (repos plus long) et les filtres.
//   rest : trop frais, peak : au meilleur, ok : encore bon, old : vieillit
const FRESH = { espresso: [7, 35, 60], filter: [3, 28, 50] };
const freshKind = (methodId) => {
  const base = methodOf(methodId)?.base || methodId;
  return base === 'm-espresso' || base === 'm-moka' ? 'espresso' : 'filter';
};
// Jours de repos après torréfaction : avant, le café dégaze et les tasses ne disent pas grand-chose.
export const restDays = (methodId) => FRESH[freshKind(methodId)][0];
export function freshness(roastDate, methodId, now = new Date()) {
  if (!roastDate) return null;
  const d = new Date(`${String(roastDate).slice(0, 10)}T12:00:00`);
  if (Number.isNaN(+d)) return null;
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12);
  const days = Math.max(0, Math.round((today - d) / 86400000)); // en jours calendaires
  const [rest, peak, ok] = FRESH[freshKind(methodId)];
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
// Une marque sans modèle (« Sage ») : son nom dans le catalogue, sinon ''.
export function brandOnly(catalog, kind, text) {
  const k = gearKey(text);
  return (k && catalog.find((g) => g.kind === kind && gearKey(g.brand) === k && gearKey(g.model) !== k)?.brand) || '';
}
export const sameGear = (a, b) => gearKey(a) === gearKey(b);
// Marque et modèle devinés dans un texte libre, d'après les marques connues.
export function guessGear(catalog, text) {
  const v = String(text || '').trim().replace(/\s+/g, ' ');
  const k = gearKey(v);
  const brand = [...new Set(catalog.map((g) => g.brand))].filter((b) => k.startsWith(gearKey(b))).sort((a, b) => b.length - a.length)[0];
  if (!brand) return v.includes(' ') ? splitGear(v) : { brand: '', model: v };
  let i = 1;
  while (i < v.length && gearKey(v.slice(0, i)) !== gearKey(brand)) i++;
  return { brand, model: v.slice(i).trim() };
}
// Modèle du catalogue écrit dans un champ (« df54 », « DF DF54 », « Breville Barista Express »…), ou null.
// Les modèles vérifiés par l'équipe passent devant les anciens ajouts d'utilisateurs.
export function findGear(catalog, kind, text) {
  const k = gearKey(text);
  if (!k) return null;
  const list = catalog.filter((g) => g.kind === kind).sort((a, b) => (b.verified === true) - (a.verified === true));
  return list.find((g) => gearKey(gearLabel(g)) === k) || list.find((g) => gearKey(g.model) === k) || null;
}
// Modèle du catalogue le plus proche d'un nom qui ne correspond exactement à aucun : un mot oublié (« Lelit
// PL41EM » pour « Lelit Anna PL41EM ») ou une faute de frappe (« Magnica evo » pour « Magnifica Evo »). Renvoie
// le modèle seulement s'il n'y a pas d'hésitation (un seul candidat, ou un nettement meilleur), sinon null.
const tokens = (s) => norm(s).split(' ').filter(Boolean);
function editDistance(a, b, max) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let before = [];
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let best = i;
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      // Deux lettres inversées (« Leilt ») : une seule faute.
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) cur[j] = Math.min(cur[j], before[j - 2] + 1);
      best = Math.min(best, cur[j]);
    }
    if (best > max) return max + 1;
    before = prev;
    prev = cur;
  }
  return prev[b.length];
}
// Mots de gamme qu'on lit sur la machine mais pas toujours dans le nom du catalogue (« Philips LatteGo 2200 » pour
// « Philips Série 2200 ») : ils aident à classer, sans jamais empêcher de trouver.
const GENERIC = /^(lattego|series?|seria|machine|moulin|cafe|coffee|automatique|expresso|espresso|broyeur|grains?|a|et|de|avec|the|noire?|inox|(19[89]|20[0-2])\d)$/;
// Références de la plaque ou de la facture → nom du modèle. L'ordre compte (ECAM220 avant ECAM22).
const REFS = [
  [/ecam ?310/, 'delonghi magnifica evo next'],
  [/ecam ?29\d/, 'delonghi magnifica evo'],
  [/ecam ?220/, 'delonghi magnifica start'],
  [/ecam ?22/, 'delonghi magnifica s'],
  [/ecam ?350/, 'delonghi dinamica'],
  [/ecam ?370/, 'delonghi dinamica plus'],
  [/ecam ?450/, 'delonghi eletta explore'],
  [/exam ?440/, 'delonghi rivelia'],
  [/etam ?29/, 'delonghi autentica'],
  [/ec ?9335/, 'delonghi la specialista'],
  [/ec ?9355/, 'delonghi la specialista prestigio'],
  [/ec ?9155/, 'delonghi la specialista arte'],
  [/ec ?9255/, 'delonghi la specialista arte evo'],
  [/ec ?9665/, 'delonghi la specialista maestro'],
  [/ec ?685/, 'delonghi dedica'],
  [/ec ?885/, 'delonghi dedica arte'],
  [/ep ?(12|22|23|32|33)\d\d/, (m) => `philips serie ${m[1]}00`],
  [/ep ?(43|54|55)\d\d/, (m) => `philips ${m[1]}00 series lattego`],
  [/[bs]es ?87[05]/, 'sage barista express'],
  [/[bs]es ?876/, 'sage barista express impress'],
  [/[bs]es ?878/, 'sage barista pro'],
  [/[bs]es ?880/, 'sage barista touch'],
  [/[bs]es ?881/, 'sage barista touch impress'],
  [/[bs]es ?920/, 'sage dual boiler'],
  [/[bs]es ?450/, 'sage bambino'],
  [/[bs]es ?500/, 'sage bambino plus'],
].map(([re, to]) => [new RegExp(`\\b${re.source}`), to]);
const refName = (text) => {
  const s = norm(text);
  for (const [re, to] of REFS) {
    const m = s.match(re);
    if (m) return typeof to === 'function' ? to(m) : to;
  }
  return '';
};
// À quel point un mot tapé se retrouve dans un modèle : 1 = mot exact, 0 = absent.
function wordScore(w, g) {
  if (g.words.includes(w)) return 1;
  if (g.words.some((x) => x.startsWith(w))) return 0.9;
  if (w.length < 2) return 0;
  if (g.key.includes(w)) return 0.8;
  if (w.length < 4 || /\d/.test(w)) return 0; // un chiffre de travers, c'est un autre modèle
  const max = w.length >= 8 ? 2 : 1;
  let d = max + 1;
  // Mot entier, ou début d'un mot encore en train d'être tapé.
  for (const x of g.words) for (const y of [x, x.slice(0, w.length), x.slice(0, w.length + 1)]) if (y.length > 2) d = Math.min(d, editDistance(w, y, max));
  return d > max ? 0 : 0.7 - 0.1 * d;
}
const gearIndex = new WeakMap();
function indexed(g) {
  if (!gearIndex.has(g)) {
    const brand = gearKey(g.brand);
    const model = tokens(g.model);
    gearIndex.set(g, { key: gearKey(gearLabel(g)), model: gearKey(g.model), brand, words: [...new Set([brand, ...tokens(g.brand), ...model, model.join('')])] });
  }
  return gearIndex.get(g);
}
// Recherche pendant la frappe : l'ordre des mots, les accents, les espaces, les fautes et les références de la plaque
// ne gênent pas. S'il manque un mot au catalogue, on montre les modèles les plus proches plutôt que rien.
export function gearSearch(catalog, kind, text, limit = 4) {
  const all = gearKey(text);
  if (all.length < 2) return [];
  const ref = refName(text);
  if (ref) {
    const hits = gearSearch(catalog, kind, ref, limit);
    if (hits.length) return hits;
  }
  const typed = tokens(text).map((w) => gearKey(w));
  const main = typed.filter((w) => !GENERIC.test(w));
  const words = main.length ? main : typed;
  const extra = main.length ? typed.filter((w) => GENERIC.test(w)) : [];
  const weight = (w) => (/\d/.test(w) ? 2 : w.length < 3 ? 0.3 : 1);
  const total = words.reduce((n, w) => n + weight(w), 0);
  const rows = [];
  for (const g of catalog) {
    if (g.kind !== kind || g.verified === false) continue;
    const x = indexed(g);
    let sum = 0;
    let found = 0;
    let own = false; // un vrai mot du modèle, pas seulement la marque
    for (const w of words) {
      const p = wordScore(w, x);
      if (!p) continue;
      sum += p * weight(w);
      found += weight(w);
      if (w.length > 2 && !wordScore(w, { words: [x.brand, ...tokens(g.brand)], key: x.brand })) own = true;
    }
    const joined = x.key.includes(all);
    const full = joined || found > total - 0.01;
    if (!full && !(own && found >= total / 2)) continue;
    let score = joined ? 1 : sum / total;
    if (x.key === all || x.model === all) score += 1;
    else if (x.key.startsWith(all) || x.model.startsWith(all)) score += 0.3;
    for (const w of extra) if (wordScore(w, x) >= 0.9) score += 0.05;
    rows.push({ g, full, score, key: x.key });
  }
  const some = rows.some((r) => r.full);
  return rows
    .filter((r) => r.full || !some)
    .sort((a, b) => Math.round((b.score - a.score) * 50) || a.key.length - b.key.length || a.key.localeCompare(b.key))
    .slice(0, limit)
    .map(({ g }) => g);
}
export function gearSuggest(catalog, kind, text) {
  const k = gearKey(text);
  if (!k || k.length < 4 || findGear(catalog, kind, text)) return null;
  const list = catalog.filter((g) => g.kind === kind && g.verified !== false);
  // 0. Une référence de la plaque (« EP2231 »), ou un mot de gamme en trop (« Philips LatteGo 2200 »).
  const all = tokens(text);
  const kept = all.filter((w) => !GENERIC.test(w));
  for (const less of [refName(text), kept.length && kept.length < all.length ? kept.join(' ') : '']) {
    if (!less || gearKey(less) === k) continue;
    const g = findGear(list, kind, less) || gearSuggest(list, kind, less);
    if (g) return g;
  }
  // 1. Tous les mots tapés se retrouvent dans le nom du catalogue, dont un assez parlant (un code avec des chiffres
  //    ou un mot de 5 lettres et plus) : on garde le nom le plus court qui les contient.
  const words = tokens(text).map((w) => gearKey(w)).filter(Boolean);
  if (words.some((w) => /\d/.test(w) || w.length >= 5)) {
    // La marque seule (« Lelit ») ne désigne aucun modèle.
    const hits = list.filter((g) => {
      const gk = gearKey(gearLabel(g));
      return words.every((w) => gk.includes(w)) && words.some((w) => !gearKey(g.brand).includes(w));
    });
    if (hits.length === 1) return hits[0];
    // Plusieurs modèles contiennent ces mots (« Magnifica » : S, Evo, Plus…) : on ne choisit pas à sa place.
    if (hits.length > 1) return null;
  }
  // 2. Faute de frappe : au plus une erreur pour 5 lettres (2 au maximum), avec ou sans la marque.
  const max = Math.min(2, Math.max(1, Math.floor(k.length / 5)));
  let best = null;
  let second = Infinity;
  for (const g of list) {
    const d = Math.min(editDistance(k, gearKey(gearLabel(g)), max), editDistance(k, gearKey(g.model), max));
    if (d > max) continue;
    if (!best || d < best.d) {
      second = best ? best.d : second;
      best = { g, d };
    } else if (d <= second) second = d;
  }
  return best && best.d < second ? best.g : null;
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
// Les étoiles d'un latte parlent surtout du latte : elles ne comptent que si le café n'a jamais été noté nature.
export function ratingAverage(brews) {
  const ok = (b) => b.rating >= 1 && b.rating <= 5;
  const plain = brews.filter((b) => ok(b) && !isMilky(b.params));
  const r = (plain.length ? plain : brews.filter(ok)).map((b) => b.rating);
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

// Sous-pages des réglages (écrans « set-<clé> ») et leur titre.
export const SET_PAGES = { compte: 'Mon compte', comptoir: 'Mon pseudo', avant: 'Mise en avant', signal: 'Signalements', materiel: 'Demandes de matériel', postes: 'Postes café', mesure: 'Mesure et chrono', foyer: 'Foyer et membres', communaute: 'Communauté', recette: 'Recette reçue', rappels: 'Rappels', sante: 'Santé Connect', langue: 'Langue', exports: 'Exports', donnees: 'Données et confidentialité' };
