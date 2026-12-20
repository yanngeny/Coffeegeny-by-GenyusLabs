// Lecture d'une étiquette de paquet de café : à partir du texte reconnu sur la photo, repère les champs
// de la fiche (pays, région, procédé, altitude, variété, score SCA, torréfaction, notes aromatiques,
// torréfacteur, nom). Tout est proposé, rien n'est enregistré sans que l'utilisateur valide le formulaire.

import { locale } from './i18n.js';

const strip = (s) =>
  String(s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[’']/g, ' ');

// Pays producteurs : variantes lues (français, anglais, espagnol…) → nom affiché.
const COUNTRIES = [
  ['Éthiopie', ['ethiopie', 'ethiopia', 'etiopia']],
  ['Kenya', ['kenya']],
  ['Burundi', ['burundi']],
  ['Rwanda', ['rwanda']],
  ['Tanzanie', ['tanzanie', 'tanzania']],
  ['Ouganda', ['ouganda', 'uganda']],
  ['RD Congo', ['rd congo', 'rdc', 'congo', 'kivu']],
  ['Malawi', ['malawi']],
  ['Zambie', ['zambie', 'zambia']],
  ['Cameroun', ['cameroun', 'cameroon']],
  ['Yémen', ['yemen']],
  ['Inde', ['inde', 'india', 'malabar']],
  ['Indonésie', ['indonesie', 'indonesia', 'sumatra', 'sulawesi', 'java', 'bali']],
  ['Papouasie-Nouvelle-Guinée', ['papouasie', 'papua']],
  ['Vietnam', ['vietnam', 'viet nam']],
  ['Chine', ['chine', 'china', 'yunnan']],
  ['Laos', ['laos']],
  ['Thaïlande', ['thailande', 'thailand']],
  ['Colombie', ['colombie', 'colombia']],
  ['Brésil', ['bresil', 'brazil', 'brasil']],
  ['Pérou', ['perou', 'peru']],
  ['Bolivie', ['bolivie', 'bolivia']],
  ['Équateur', ['equateur', 'ecuador']],
  ['Guatemala', ['guatemala']],
  ['Honduras', ['honduras']],
  ['Costa Rica', ['costa rica']],
  ['Salvador', ['el salvador', 'salvador']],
  ['Nicaragua', ['nicaragua']],
  ['Mexique', ['mexique', 'mexico']],
  ['Panama', ['panama']],
  ['Jamaïque', ['jamaique', 'jamaica']],
  ['Haïti', ['haiti']],
  ['Cuba', ['cuba']],
  ['Hawaï', ['hawai', 'hawaii', 'kona']],
];

// Régions connues (affichées telles quelles), avec leur pays quand il n'est pas écrit sur le paquet.
const REGIONS = [
  ['Sidamo', 'Éthiopie', ['sidamo', 'sidama']],
  ['Yirgacheffe', 'Éthiopie', ['yirgacheffe', 'yirgachefe', 'yirga cheffe']],
  ['Guji', 'Éthiopie', ['guji']],
  ['Harrar', 'Éthiopie', ['harrar', 'harar']],
  ['Limu', 'Éthiopie', ['limu']],
  ['Djimmah', 'Éthiopie', ['djimmah', 'jimma']],
  ['Kayanza', 'Burundi', ['kayanza']],
  ['Ngozi', 'Burundi', ['ngozi']],
  ['Nyeri', 'Kenya', ['nyeri']],
  ['Kirinyaga', 'Kenya', ['kirinyaga']],
  ['Kiambu', 'Kenya', ['kiambu']],
  ['Huila', 'Colombie', ['huila']],
  ['Cauca', 'Colombie', ['cauca']],
  ['Nariño', 'Colombie', ['narino']],
  ['Quindío', 'Colombie', ['quindio']],
  ['Antioquia', 'Colombie', ['antioquia']],
  ['Tolima', 'Colombie', ['tolima']],
  ['Minas Gerais', 'Brésil', ['minas gerais']],
  ['Cerrado', 'Brésil', ['cerrado']],
  ['Mogiana', 'Brésil', ['mogiana']],
  ['Sul de Minas', 'Brésil', ['sul de minas']],
  ['Antigua', 'Guatemala', ['antigua']],
  ['Huehuetenango', 'Guatemala', ['huehuetenango']],
  ['Atitlán', 'Guatemala', ['atitlan']],
  ['Tarrazú', 'Costa Rica', ['tarrazu']],
  ['Chiapas', 'Mexique', ['chiapas']],
  ['Oaxaca', 'Mexique', ['oaxaca']],
  ['Veracruz', 'Mexique', ['veracruz']],
  ['Boquete', 'Panama', ['boquete']],
  ['Karnataka', 'Inde', ['karnataka']],
  ['Lac Kivu', 'RD Congo', ['lac kivu', 'lake kivu']],
  ['Aceh', 'Indonésie', ['aceh', 'gayo']],
  ['Toraja', 'Indonésie', ['toraja']],
  ['Cajamarca', 'Pérou', ['cajamarca']],
  ['Marcala', 'Honduras', ['marcala']],
  ['Santa Bárbara', 'Honduras', ['santa barbara']],
];

const PROCESSES = [
  ['Semi-lavé', /semi[\s-]?lav|semi[\s-]?wash|pulped natural|wet[\s-]?hull/],
  ['Moussonné', /mousson|monsoon/],
  ['Anaérobie', /anaerob/],
  ['Honey', /\bhoney\b|\bmiel\b/],
  ['Nature', /\bnature\b|\bnaturel|\bnatural\b|\bsec\b|\bdry process|\bseche?\b/],
  ['Lavé', /\blave\b|\bwashed\b|\blavado\b|voie humide|fully washed/],
];

const VARIETIES = ['Pink Bourbon', 'Yellow Bourbon', 'Red Bourbon', 'Bourbon', 'Typica', 'Caturra', 'Catuai', 'Catimor', 'Geisha', 'Gesha', 'SL28', 'SL34', 'Pacamara', 'Maragogype', 'Heirloom', 'Castillo', 'Mundo Novo', 'Sidra', 'Ruiru 11', 'Batian', 'Laurina', 'Villa Sarchi', 'Parainema', 'Marsellesa', 'Java', '74110', '74112', 'Wush Wush', 'Kent', 'S795', 'Obata', 'Tabi'];

const ROASTS = [
  ['claire', /\b(claire|light|blonde|legere?)\b/],
  ['moyenne', /\b(moyenne|medium|mi[\s-]?brune)\b/],
  ['foncée', /\b(foncee|dark|brune|italienne|corsee)\b/],
];

// Mots d'arômes : une ligne qui en contient deux ou plus est un profil aromatique.
const FLAVORS = ['chocolat', 'cacao', 'caramel', 'noisette', 'amande', 'noix', 'vanille', 'miel', 'sucre', 'agrume', 'citron', 'orange', 'bergamote', 'pamplemousse', 'fruits rouges', 'fruit rouge', 'fraise', 'framboise', 'cerise', 'cassis', 'myrtille', 'mure', 'abricot', 'peche', 'prune', 'pomme', 'poire', 'raisin', 'figue', 'datte', 'ananas', 'mangue', 'fruits a noyau', 'fruits exotiques', 'floral', 'jasmin', 'rose', 'fleur', 'the noir', 'the vert', 'epice', 'epices', 'cannelle', 'poivre', 'boise', 'tabac', 'malt', 'cereale', 'biscuit', 'pain grille', 'reglisse', 'chocolate', 'nutty', 'berry', 'citrus', 'stone fruit', 'jasmine', 'tea', 'spice', 'sweet', 'fruity', 'fruite', 'gourmand', 'rond', 'acidulé', 'acidule'];

const ROASTER_WORDS = /\b(torref|torrefacteur|torrefaction|brulerie|roaster|roasters|roastery|coffee roasters|cafes?|maison|atelier|kaffee|coffee)\b/;

// Lignes « Étiquette : valeur » courantes sur les paquets.
const LABELS = [
  ['region', /^(region|origine region|zone|terroir|province)\s*[:\-–]\s*(.+)$/],
  ['country', /^(pays|origine|origin|country)\s*[:\-–]\s*(.+)$/],
  ['variety', /^(varietes?|variety|varieties|cultivars?)\s*[:\-–]\s*(.+)$/],
  ['process', /^(process(us)?|procede|traitement|methode)\s*[:\-–]\s*(.+)$/],
  ['profile', /^(notes?( de degustation| aromatiques?)?|profil( aromatique)?|aromes?|tasting notes?|en tasse|saveurs?)\s*[:\-–]\s*(.+)$/],
  ['farm', /^(ferme|finca|farm|station|lavage|washing station|cooperative|producteur|producer|domaine|estate)\s*[:\-–]\s*(.+)$/],
];

const SMALL = new Set(['de', 'des', 'du', 'la', 'le', 'les', 'et', 'd', 'l', 'y', 'el']);
const cap = (s) =>
  s.replace(/(^|[\s'’-])(\p{L}+)/gu, (m, a, w) => a + (a !== '' && SMALL.has(w) && !(w === 'el' || w === 'les') ? w : w[0].toUpperCase() + w.slice(1)));
const tidy = (s) =>
  String(s)
    .replace(/[|•·*_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
const findWord = (t, w) => new RegExp(`(^|[^a-z0-9])${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^a-z0-9]|$)`).test(t);

// Altitude : « 1900-2100 m », « 1 800 m », « 1.500 masl », « altitude : 1200 »
function altitude(flat) {
  const n = (s) => parseInt(String(s).replace(/[\s.,]/g, ''), 10);
  const fmt = (v) => v.toLocaleString(locale()).replace(/\u202f/g, ' ');
  const N = '(\\d{1,2}[\\s.,]?\\d{3}|\\d{3,4})';
  let m = flat.match(new RegExp(`(?<![\\d.,])${N}\\s*(?:-|–|à|a|to|\\/)\\s*${N}\\s*(?:m\\b|m[eè]tres|msnm|masl|m\\.?a\\.?s\\.?l)`, 'i'));
  if (m && n(m[1]) >= 300 && n(m[2]) <= 3000 && n(m[1]) < n(m[2])) return `${fmt(n(m[1]))} – ${fmt(n(m[2]))} m`;
  m = flat.match(new RegExp(`(?<![\\d.,])${N}\\s*(?:m\\b|m[eè]tres|msnm|masl|m\\.?a\\.?s\\.?l)`, 'i')) || flat.match(new RegExp(`altitude\\s*:?\\s*${N}`, 'i'));
  if (m && n(m[1]) >= 300 && n(m[1]) <= 3000) return `${fmt(n(m[1]))} m`;
  return '';
}

export function parseLabel(text, roasters = [], now = new Date()) {
  const raw = String(text || '');
  const lines = raw
    .split(/\r?\n/)
    .map(tidy)
    .filter((l) => l.length > 1);
  const low = lines.map(strip);
  const flat = strip(raw).replace(/\s+/g, ' ');
  const out = {};

  // 1) lignes « étiquette : valeur »
  const tagged = {};
  low.forEach((l, i) => {
    for (const [k, re] of LABELS) {
      const m = l.match(re);
      if (m && !tagged[k]) tagged[k] = tidy(lines[i].slice(lines[i].length - m[m.length - 1].length));
    }
  });

  // 2) pays et région
  const countries = COUNTRIES.filter(([, keys]) => keys.some((k) => findWord(flat, k))).map(([name]) => name);
  if (countries.length) out.country = countries.join(', ');
  const regions = REGIONS.filter(([, , keys]) => keys.some((k) => findWord(flat, k)));
  if (regions.length) {
    out.region = regions.map(([r]) => r).join(', ');
    if (!out.country) out.country = regions[0][1];
  } else if (tagged.region) out.region = cap(tagged.region.toLowerCase());
  if (tagged.country && !out.country) out.country = cap(tagged.country.toLowerCase());

  // 3) procédé, assemblage, décaféiné
  const procSrc = strip(tagged.process || '') || flat;
  for (const [p, re] of PROCESSES) {
    if (re.test(procSrc)) {
      out.process = p;
      break;
    }
  }
  if ((/\b(assemblage|blend|melange)\b/.test(flat) || countries.length > 1) && !out.process) out.process = 'Assemblage';
  if (/\bdeca(f|fe|feine|feinated)?\b|decaffeinated|sans cafeine/.test(flat)) out.decaf = true;

  // 4) altitude, score, variété, torréfaction, espèce
  const alt = altitude(flat);
  if (alt) out.altitude = alt;
  const sca = flat.match(/\b(?:sca|score|cupping|cup score|note sca)\s*:?\s*(\d{2}(?:[.,]\d{1,2})?)(?:\s*[-–\/]\s*(\d{2}(?:[.,]\d{1,2})?))?/) || flat.match(/\b(8\d(?:[.,]\d{1,2})?)\s*(?:pts|points|\/\s*100)\b/);
  if (sca && +sca[1].replace(',', '.') >= 70 && +sca[1].replace(',', '.') <= 100) out.sca = sca[2] ? `${sca[1]}-${sca[2]}` : sca[1];
  const vars = VARIETIES.filter((v) => findWord(flat, strip(v)));
  const uniq = vars.filter((v) => !vars.some((w) => w !== v && w.endsWith(' ' + v)));
  if (tagged.variety) out.variety = cap(tagged.variety.toLowerCase());
  else if (uniq.length) out.variety = uniq.map((v) => (v === 'Gesha' ? 'Geisha' : v)).filter((v, i, a) => a.indexOf(v) === i).join(', ');
  const roastLine = low.find((l) => /torrefaction|roast|torrefie/.test(l)) || '';
  for (const [r, re] of ROASTS) {
    if (re.test(roastLine)) {
      out.roast = r;
      break;
    }
  }
  const sp = flat.match(/100\s*%\s*(arabica|robusta)/) || flat.match(/\b(arabica|robusta)\b/);
  if (sp) out.species = sp[0].includes('100') ? `100 % ${cap(sp[1])}` : cap(sp[1]);

  // 5) profil aromatique
  if (tagged.profile) out.profile = tagged.profile;
  else {
    const scored = low.map((l, i) => [FLAVORS.filter((f) => findWord(l, f)).length, i]).filter(([s]) => s >= 2);
    if (scored.length) out.profile = scored.map(([, i]) => lines[i]).join(', ').slice(0, 160);
  }

  // 6) torréfacteur : un connu du foyer, sinon une ligne qui en a l'air
  const known = roasters.find((r) => {
    const n = strip(r.name).replace(/\b(les|la|le|de|des|du)\b/g, ' ').replace(/\s+/g, ' ').trim();
    return n.length >= 3 && flat.includes(n);
  });
  if (known) out.roaster = known.name;
  else {
    const i = low.findIndex((l) => ROASTER_WORDS.test(l) && l.length <= 40 && !/\d{2,}/.test(l) && !LABELS.some(([, re]) => re.test(l)));
    if (i >= 0) out.roaster = cap(lines[i].toLowerCase());
  }

  // 7) nom du café : pays + région / ferme, sinon la ligne la plus « titre » qui contient le pays
  const farm = tagged.farm ? cap(tagged.farm.toLowerCase()) : '';
  const printed = lines.find((x, i) => {
    const l = low[i];
    if (x.length > 40 || ROASTER_WORDS.test(l) || LABELS.some(([, re]) => re.test(l)) || /\d/.test(l)) return false;
    return REGIONS.some(([, , keys]) => keys.some((k) => findWord(l, k))) || (/\bmoka\b/.test(l) && !!out.country);
  });
  if (printed && countries.length <= 1 && out.process !== 'Assemblage') {
    const hasCountry = COUNTRIES.some(([, keys]) => keys.some((k) => findWord(strip(printed), k)));
    let nm = cap(printed.toLowerCase());
    // Pays écrit en anglais ou en espagnol sur le paquet : on l'affiche en français.
    for (const [display, keys] of COUNTRIES) for (const k of keys) if (k !== 'kivu' && strip(display) !== k && findWord(strip(nm), k)) nm = nm.replace(new RegExp(k, 'i'), display);
    nm = nm.replace(/\s*[-–\/]\s*/g, ' ');
    out.name = hasCountry || /\bmoka\b/i.test(nm) || !out.country ? nm : `${out.country} ${nm}`;
    if (farm && !strip(out.name).includes(strip(farm))) out.name += ` ${farm}`;
  } else if (out.country && countries.length <= 1 && out.process !== 'Assemblage') {
    const firstRegion = out.region ? out.region.split(',')[0] : '';
    out.name = [out.country === 'RD Congo' && /kivu/.test(flat) ? 'Congo' : out.country, firstRegion !== 'Lac Kivu' ? firstRegion : 'Lac Kivu', farm].filter(Boolean).join(' ');
  } else if (out.process === 'Assemblage') {
    const l = lines.find((x) => /\b(blend|assemblage|melange)\b/.test(strip(x)) && x.length <= 40 && !/[:,]/.test(x));
    out.name = l ? cap(l.toLowerCase()) : 'Assemblage';
  } else {
    const l = lines.find((x, i) => x.length >= 4 && x.length <= 32 && /^[\p{L}\s'’-]+$/u.test(x) && !ROASTER_WORDS.test(low[i]) && !/torref|roast|best|poids|weight|ddm|dluo|consommer/.test(low[i]) && !LABELS.some(([, re]) => re.test(low[i])));
    if (l) out.name = cap(l.toLowerCase());
  }
  if (out.decaf && out.name && !/deca/i.test(strip(out.name))) out.name = `Décaféiné ${out.name}`;

  // 8) producteur, lot, récolte
  if (tagged.farm) out.producer = cap(tagged.farm.toLowerCase());
  const lot = raw.match(/\b(?:lot|batch)\s*(?:n°|no\.?|#|:)?\s*([A-Z0-9][A-Z0-9/-]{1,15})\b/i);
  if (lot && /\d/.test(lot[1])) out.lot = lot[1].toUpperCase();
  const harv = flat.match(/\b(?:recolte|harvest|cosecha|crop)\s*:?\s*((?:20)?\d{2}(?:\s*[\/-]\s*(?:20)?\d{2})?)\b/);
  if (harv) out.harvest = harv[1].replace(/\s+/g, '');

  // 9) date de torréfaction et poids du paquet
  const rd = roastDate(low, now);
  if (rd) out.roast_date = rd;
  const w = bagWeight(flat);
  if (w) out.bag_weight = w;
  for (const k of Object.keys(out)) if (out[k] === '' || out[k] === undefined) delete out[k];
  return out;
}

// Valeurs que la lecture d'étiquette peut produire (traduites à l'affichage, voir i18n).
export const LABEL_VALUES = [...COUNTRIES.map(([c]) => c), ...PROCESSES.map(([p]) => p), ...ROASTS.map(([r]) => r), 'Assemblage', 'Décaféiné'];

export const LABEL_KEYS = ['name', 'roaster', 'country', 'region', 'process', 'altitude', 'sca', 'variety', 'roast', 'species', 'profile', 'decaf', 'roast_date', 'bag_weight', 'producer', 'lot', 'harvest'];

/* ---------- date de torréfaction ---------- */
const MONTHS = [[/^jan/, 1], [/^fe[vb]/, 2], [/^mar/, 3], [/^(avr|apr)/, 4], [/^(mai|may)/, 5], [/^(juin|jun)/, 6], [/^(juil|jul)/, 7], [/^(aou|aug)/, 8], [/^sep/, 9], [/^oct/, 10], [/^nov/, 11], [/^dec/, 12]];
const iso = (y, m, d) => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
// Toutes les dates d'une ligne : 12/12/2026, 12.12.26, 12-12-2026, 2026-12-12, 12 déc. 2026, 12 december 2026.
function datesIn(l) {
  const out = [];
  for (const m of l.matchAll(/\b(\d{4})[-\/.](\d{1,2})[-\/.](\d{1,2})\b/g)) out.push([+m[1], +m[2], +m[3], m.index]);
  for (const m of l.matchAll(/\b(\d{1,2})\s*[\/.-]\s*(\d{1,2})\s*[\/.-]\s*(\d{2}|\d{4})\b/g)) out.push([m[3].length === 2 ? 2000 + +m[3] : +m[3], +m[2], +m[1], m.index]);
  for (const m of l.matchAll(/\b(\d{1,2})(?:er)?\s+([a-z]{3,9})\.?\s+(\d{4})\b/g)) {
    const mo = (MONTHS.find(([re]) => re.test(m[2])) || [, 0])[1] - 1;
    if (mo >= 0) out.push([+m[3], mo + 1, +m[1], m.index]);
  }
  return out.filter(([y, mo, d]) => mo >= 1 && mo <= 12 && d >= 1 && d <= 31 && y >= 2000 && y <= 2100);
}
// La date proche de « torréfié / roasted » ; à défaut, une date passée récente qui n'est pas une date limite.
export function roastDate(lines, now = new Date()) {
  const valid = ([y, m, d]) => {
    const t = new Date(`${iso(y, m, d)}T12:00:00`);
    return t.getMonth() + 1 === m && t <= new Date(+now + 86400000) && now - t < 400 * 86400000;
  };
  const ROAST = /torref|roast|tostad|geroest/;
  const LIMIT = /\b(ddm|dluo|dlc|avant|before|exp|best|bbe|a consommer|use by|lot)\b/;
  for (let i = 0; i < lines.length; i++) {
    if (!ROAST.test(lines[i])) continue;
    const here = datesIn(lines[i]).filter(valid);
    const next = i + 1 < lines.length && !LIMIT.test(lines[i + 1]) ? datesIn(lines[i + 1]).filter(valid) : [];
    const d = here[0] || next[0];
    if (d) return iso(d[0], d[1], d[2]);
  }
  const loose = lines.filter((l) => !LIMIT.test(l)).flatMap(datesIn).filter(valid);
  return loose.length === 1 ? iso(loose[0][0], loose[0][1], loose[0][2]) : null;
}

/* ---------- poids du paquet ---------- */
// « 250 g », « 250g », « 1 kg », « 0,5 kg », « 12 oz » ; un paquet pèse entre 100 g et 5 kg.
export function bagWeight(flat) {
  const c = [];
  for (const m of flat.matchAll(/\b(\d+(?:[.,]\d+)?)\s*(kg|kgs|g|gr|grammes|grams|oz)\b/g)) {
    const v = parseFloat(m[1].replace(',', '.'));
    const g = m[2].startsWith('k') ? v * 1000 : m[2] === 'oz' ? Math.round((v * 28.35) / 10) * 10 : v;
    if (g >= 100 && g <= 5000) c.push(Math.round(g));
  }
  const net = flat.match(/\b(?:poids net|net weight|net wt|contenance|poids)\s*:?\s*(\d+(?:[.,]\d+)?)\s*(kg|g|gr)\b/);
  if (net) {
    const v = parseFloat(net[1].replace(',', '.'));
    return Math.round(net[2] === 'kg' ? v * 1000 : v);
  }
  return c.length ? c[0] : null;
}
