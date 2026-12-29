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
  ['Honey', /\bhoney\b|(?:process|procede|traitement|methode)[^a-z]{0,3}miel\b/],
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
const FLAVORS = ['chocolat', 'cacao', 'caramel', 'noisette', 'amande', 'noix', 'vanille', 'miel', 'sucre', 'agrume', 'citron', 'orange', 'bergamote', 'pamplemousse', 'fruits rouges', 'fruit rouge', 'fraise', 'framboise', 'cerise', 'cassis', 'myrtille', 'mure', 'abricot', 'peche', 'prune', 'pomme', 'poire', 'raisin', 'figue', 'datte', 'ananas', 'mangue', 'fruits a noyau', 'fruits exotiques', 'floral', 'jasmin', 'rose', 'fleur', 'the noir', 'the vert', 'epice', 'epices', 'cannelle', 'poivre', 'boise', 'tabac', 'malt', 'cereale', 'biscuit', 'pain grille', 'reglisse', 'chocolate', 'nutty', 'berry', 'citrus', 'stone fruit', 'jasmine', 'tea', 'spice', 'sweet', 'fruity', 'fruite', 'gourmand', 'rond', 'acidule', 'papaye', 'fruit de la passion', 'litchi', 'fruits jaunes', 'fruits tropicaux', 'praline', 'toffee', 'brioche', 'melasse', 'nougat', 'hibiscus', 'groseille', 'melon', 'pasteque', 'rhubarbe', 'coco', 'cola', 'vin rouge', 'beurre', 'cremeux', 'pistache', 'cacahuete'];

const ROASTER_WORDS = /\b(torref|torrefacteur|torrefaction|brulerie|roaster|roasters|roastery|coffee roasters|cafes?|maison|atelier|kaffee|coffee)\b/;

// Lignes « Étiquette : valeur » courantes sur les paquets.
const LABELS = [
  ['region', /^(region|etat|departement|origine region|zone|terroir|province)\s*[:\-–]\s*(.+)$/],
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
// Un arôme, au singulier ou au pluriel.
const hasFlavor = (t, w) => new RegExp(`(^|[^a-z0-9])${w}(e|s|es|x)?([^a-z0-9]|$)`).test(t);
const flavorsIn = (t) => FLAVORS.filter((f) => hasFlavor(t, f)).length;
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

/* ---------- mise en page ---------- */
// Lignes lues sur la photo ({ text, x, y, w, h }, voir ocr.js) → paragraphes de haut en bas : les morceaux d'une même
// ligne sont recollés, puis les lignes proches, alignées et de même taille sont regroupées.
export function toBlocks(read) {
  const rows = [];
  for (const l of [...read].sort((a, b) => a.x - b.x)) {
    const words = (t) => t.split(/\s+/).length;
    const row = l.off
      ? null
      : rows.find((o) => {
          const h = Math.min(o.h, l.h);
          const gap = l.x - l.w / 2 - o.right;
          return !o.off && Math.abs(o.ye - l.y) < h * 0.6 && Math.max(o.h, l.h) / h < 1.6 && gap > -h && gap < h * (words(o.text) <= 2 && words(l.text) <= 2 ? 4 : 2);
        });
    if (row) {
      row.text += ` ${l.text}`;
      row.right = l.x + l.w / 2;
      row.h = Math.max(row.h, l.h);
      row.ye = l.y;
    } else rows.push({ text: l.text, y: l.y, ye: l.y, h: l.h, left: l.x - l.w / 2, right: l.x + l.w / 2, off: !!l.off });
  }
  rows.sort((a, b) => a.y - b.y || a.left - b.left);
  const blocks = [];
  for (const o of rows) {
    const near = o.off
      ? null
      : blocks.findLast((b) => {
          const q = b.rows[b.rows.length - 1];
          const overlap = Math.min(q.right, o.right) - Math.max(q.left, o.left);
          const step = o.y - q.y;
          return !q.off && step < 3 * Math.min(q.h, o.h) && step <= 1.3 * (b.step || step) && Math.max(q.h, o.h) / Math.min(q.h, o.h) < 1.4 && overlap > 0.3 * Math.min(q.right - q.left, o.right - o.left);
        });
    if (near) {
      near.step ||= o.y - near.rows[near.rows.length - 1].y;
      near.rows.push(o);
    } else blocks.push({ rows: [o] });
  }
  return blocks;
}

// Mots qui ne font jamais un nom de café ni de torréfacteur.
const GENERIC = /torref|efaction|\broast|arabica|robusta|\bcafes?\b|coffee|espresso|expresso|\bpoids\b|\bnet\b|\bbio|organic|agricult|conserver|consommer|preference|emballage|classement|mondial|\bsca\b|\bnotes?\b|variet|process|procede|altitude|recolte|espece|famille|aromati|profil|origine?|region|\bpays\b|artisan|\bgrains?\b|\bmoulu|mouture|intensite|acidite|\bcorps\b|sucrosite|equilibre|equitable|fairtrade|\bblend\b|assemblage|www|https?|\.(fr|com|coffee)\b|@|dluo|\bddm\b|\blot\b|\bbase en\b|fabrique|made in|\bmicro|filtre|filter|\bnoel\b|numero|\bdark\b|\blight\b|\bmedium\b/;
const ROASTER_STRONG = /\b(brulerie|roasters?|roastery|roasting|torrefacteurs?|torrefaction|cafes?|maison|atelier|kaffee|coffee)\b/g;
const isPlace = (l) => [...COUNTRIES, ...REGIONS.map(([a, , k]) => [a, k])].some(([, keys]) => keys.some((k) => findWord(l, k)));
// « LA — FUMISTERIE » → « La Fumisterie » (et « A FUMISTERIE », première lettre d'un arc perdue)
const title = (x) => cap(x.replace(/Brül/gi, (m) => (m[1] === 'R' ? 'BRÛL' : 'Brûl')).replace(/^A (?=\p{Lu}{5,}$)/u, 'LA ').replace(/^(la|le|les)\s*[-–—−]\s*/i, '$1 ').replace(/^[^\p{L}\d]+|[^\p{L}\d)!?]+$/gu, '').toLowerCase());

// Nom du café et torréfacteur d'après la mise en page : les textes les plus gros qui ne sont ni un lieu, ni un
// arôme, ni une mention. Le nom est le plus proche de l'origine du café, le torréfacteur est l'autre.
function titles(blocks, known) {
  const all = blocks.flatMap((b) => b.rows.map((o) => ({ ...o, b, l: strip(o.text) })));
  const place = all.filter((o) => isPlace(o.l)).sort((a, b) => b.h - a.h)[0];
  const hs = all.map((o) => o.h).sort((a, b) => a - b);
  const ref = place?.h || hs[hs.length >> 1] || 1;
  const out = {};
  if (!known) {
    for (const o of all) {
      if (o.b.rows.length > 2 || o.text.length > 40 || /\d|%/.test(o.l) || isPlace(o.l) || /\bcafe (de|du|d)\b|\bdark\b|\blight\b|\bmedium\b|artisan|micro|issu|origine|village|station|torrefie|noel|moyen|clair|leger|fonce|grains?\b|moulu/.test(o.l) || !o.l.match(ROASTER_STRONG)) continue;
      const t = o.b.rows.map((x) => x.text).join(' ');
      // Il faut un vrai nom en plus du mot « brûlerie », « cafés », « torréfacteur »…
      if (strip(t).replace(ROASTER_STRONG, '').replace(/\b(la|le|les|de|des|du|d|et)\b/g, '').replace(/[^a-z]/g, '').length < 3 || t.length > 45 || /\b(dark|light|medium)\b/.test(strip(t))) continue;
      out.roaster = title(t);
      out.used = o.b;
      break;
    }
  }
  const cands = all.filter(
    (o) => o.b !== out.used && o.b.rows.length <= 2 && o.h >= ref * 1.1 && o.text.split(/\s+/).length <= 4 && o.l.replace(/[^a-z]/g, '').length >= 3 && !/\d{2,}|[,:;]$/.test(o.l) && !GENERIC.test(o.l) && !/brulerie|roaster/.test(o.l) && !/torrefi|\bbase\b/.test(strip(o.b.rows.map((x) => x.text).join(' '))) && !isPlace(o.l) && !flavorsIn(o.l) && !(known && strip(known).includes(o.l.replace(/^(la|le|les)\W+/, '').trim())),
  );
  const far = (o) => (place ? Math.abs(o.y - place.y) : -o.h);
  cands.sort((a, b) => far(a) - far(b));
  if (cands[0]) out.name = title(cands[0].text);
  if (!out.roaster && !known) {
    const other = cands.slice(1).sort((a, b) => b.h - a.h)[0];
    if (other) out.roaster = title(other.text);
  }
  return out;
}

// Paragraphe d'arômes : tout le texte, remis sur une ligne.
const FIELD = /\b(torref\w*|altitude|variet\w*|process\w*|procede|recolte|poids|sca|origine|region|espece|ferme|finca|producteur)\b/;
function flavorText(blocks) {
  let best = null;
  for (const b of blocks) {
    let t = '';
    for (const { text } of b.rows) {
      const x = tidy(text);
      if (!t) t = x;
      else t += (/[\p{Ll}\d]$/u.test(t) && /^\p{Lu}\p{Ll}/u.test(x) ? ', ' : ' ') + (/[\p{Ll}\d,]$/u.test(t) && /^\p{Lu}\p{Ll}/u.test(x) ? x[0].toLowerCase() + x.slice(1) : x);
    }
    let l = strip(t);
    const tag = l.match(/\b(?:notes?(?: de degustation| aromatiques?)?|profil(?: aromatique)?|aromes?|tasting notes?|en tasse|saveurs?)\s*:\s*/);
    let from = tag ? tag.index + tag[0].length : l.search(/\bnotes? (d |de |gourmand|floral|fruit)/);
    if (from > 0 || tag) {
      t = t.slice(from);
      l = l.slice(from);
    }
    const stop = l.search(FIELD);
    if (stop > 0) t = t.slice(0, stop);
    const n = flavorsIn(strip(t));
    if (stop === 0 || (!tag && n < 2)) continue;
    const score = n + (tag ? 10 : 0);
    if (n && (!best || score > best.score)) best = { t, score };
  }
  // Arômes écrits séparément (en arc, dans des cases…) : « Chocolat noir », « Caramel ».
  if (!best) {
    const solo = blocks.flatMap((b) => b.rows).map((o) => tidy(o.text)).filter((x) => x.split(/\s+/).length <= 4 && flavorsIn(strip(x)) && !GENERIC.test(strip(x)) && !VARIETIES.some((v) => findWord(strip(x), strip(v))));
    if (solo.length) best = { t: solo.map((x) => x.replace(/^[^\p{L}]+|[^\p{L}]+$/gu, '')).reverse().join(', ') };
  }
  if (!best) return '';
  let t = best.t.replace(/\s+[-–—•·]\s+/g, ', ').replace(/\s+([,.])/g, '$1').replace(/\.(?=\s+(\p{Lu}{2}|\p{Ll}))/gu, ',').replace(/[\s.,:;–-]+$/, '').trim();
  if (t === t.toUpperCase()) t = t.toLowerCase();
  t = t.slice(0, 160);
  return t ? t[0].toUpperCase() + t.slice(1) : '';
}

// Ferme, coopérative ou station de lavage citée dans le texte : « Efren Echeverry Ortega, Finca Las Palmas ».
function producerIn(blocks) {
  for (const b of blocks) {
    const t = b.rows.map((o) => o.text).join(' ').replace(/[·•]/g, ' · ');
    const W = "\\p{Lu}[\\p{L}'’]+";
    const m = t.match(new RegExp(`((?:${W}\\s+){1,3}${W}\\s*,\\s*)?\\b(Finca|Fazenda|Hacienda|Sitio|Ferme|FINCA|FAZENDA|HACIENDA)((?:\\s+(?:de|del|la|las|los|el|do|da|DE|DEL|LA|${W}))+)`, 'u'));
    if (m) {
      // On s'arrête à la région ou au pays qui suit.
      const farm = [];
      for (const w of m[3].trim().split(/\s+/)) {
        if (isPlace(strip(w))) break;
        farm.push(w);
      }
      if (farm.length) return `${(m[1] || '').replace(/^.*?\bCaf[ée]\s+de\s+\S+\s+/, '')}${cap(m[2].toLowerCase())} ${cap(farm.join(' ').toLowerCase())}`.trim();
    }
    const c = t.match(/\(?\s*([\p{L}'’ -]{3,40}?\s(?:coffee village|washing station|cws|cooperative|coopérative|estate))\b/iu);
    if (c && c[1].split(/\s+/).length <= 5) return cap(c[1].replace(/^.*\(/, '').trim().toLowerCase());
  }
  return '';
}

// `read` : lignes avec leur place sur la photo (ocr.js) ; sans elles, seul le texte compte.
export function parseLabel(text, roasters = [], now = new Date(), read = null) {
  const blocks = read?.length ? toBlocks(read) : null;
  const raw = blocks ? blocks.map((b) => b.rows.map((o) => o.text).join('\n')).join('\n') : String(text || '');
  const lines = raw
    .split(/\r?\n/)
    .map(tidy)
    .filter((l) => l.length > 1);
  const low = lines.map(strip);
  // Conseils de conservation à part : « endroit sec » n'est pas un procédé.
  const flat = strip(raw.split(/\r?\n/).filter((l) => !/conserver|endroit|a l abri/.test(strip(l))).join('\n')).replace(/\s+/g, ' ');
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
  // Dans l'ordre du paquet : « Brésil / Ouganda ».
  const place = (name) => Math.min(...COUNTRIES.find(([c]) => c === name)[1].map((k) => flat.search(new RegExp(`\\b${k}\\b`))).filter((i) => i >= 0));
  countries.sort((a, b) => place(a) - place(b));
  if (countries.length) out.country = countries.join(', ');
  const regions = REGIONS.filter(([, , keys]) => keys.some((k) => findWord(flat, k)));
  if (regions.length) {
    out.region = regions.map(([r]) => r).join(', ');
    if (!out.country) out.country = regions[0][1];
  } else if (tagged.region) out.region = cap(tagged.region.toLowerCase());
  if (tagged.country && !out.country) out.country = cap(tagged.country.toLowerCase());

  // 3) procédé, assemblage, décaféiné
  const procSrc = strip(tagged.process || '') || flat;
  // Plusieurs possibles : « Nature, fermentation anaérobie » → « Nature, Anaérobie ».
  let src = procSrc;
  const procs = [];
  for (const [p, re] of PROCESSES) {
    if (!re.test(src)) continue;
    procs.push(p);
    src = src.replace(new RegExp(re.source, 'g'), ' '); // « semi-lavé » ne compte pas aussi comme « lavé »
  }
  const order = ['Lavé', 'Semi-lavé', 'Honey', 'Nature', 'Moussonné', 'Anaérobie'];
  if (procs.length) out.process = procs.sort((a, b) => order.indexOf(a) - order.indexOf(b)).join(', ');
  if ((/\b(assemblage|blend|melange)\b/.test(flat) || countries.length > 1) && !out.process) out.process = 'Assemblage';
  if (/\bdeca(f|fe|feine|feinated)?\b|decaffeinated|sans cafeine/.test(flat)) out.decaf = true;

  // 4) altitude, score, variété, torréfaction, espèce
  const alt = altitude(flat);
  if (alt) out.altitude = alt;
  const sca = flat.match(/\b(?:sca|score|cupping|cup score|note sca)(?:\s+mondial)?\s*[:\-–]?\s*(\d{2}(?:[.,]\d{1,2})?)(?!\d)(?:\s*[-–\/]\s*([89]\d(?:[.,]\d{1,2})?)(?!\d))?/) || flat.match(/\b(8\d(?:[.,]\d{1,2})?)\s*(?:pts|points|\/\s*100)\b/);
  if (sca && +sca[1].replace(',', '.') >= 70 && +sca[1].replace(',', '.') <= 100) out.sca = (sca[2] ? `${sca[1]}-${sca[2]}` : sca[1]).replace(/\./g, blocks && locale().startsWith('fr') ? ',' : '.');
  const vars = VARIETIES.filter((v) => findWord(flat, strip(v)));
  const uniq = vars.filter((v) => !vars.some((w) => w !== v && w.endsWith(' ' + v)));
  const frBourbon = flat.match(/\bbourbon (rose|rouge|jaune|orange)\b/);
  // « Variété - Arabica » : c'est l'espèce, pas la variété.
  if (tagged.variety && !/^(100\s*%\s*)?(blend|assemblage)?\s*(d |de )?(arabicas?|robustas?)$/.test(strip(tagged.variety))) out.variety = cap(tagged.variety.toLowerCase());
  else if (frBourbon) out.variety = { rose: 'Pink Bourbon', rouge: 'Red Bourbon', jaune: 'Yellow Bourbon', orange: 'Orange Bourbon' }[frBourbon[1]];
  else if (uniq.length) out.variety = uniq.map((v) => (v === 'Gesha' ? 'Geisha' : v)).filter((v, i, a) => a.indexOf(v) === i).join(', ');
  const roastLine = low.find((l) => /torrefaction|roast|torrefie/.test(l)) || '';
  for (const [r, re] of ROASTS) {
    if (re.test(roastLine)) {
      out.roast = r;
      break;
    }
  }
  if (!out.roast) {
    // « Torréfaction / légère » coupé en fin de ligne, « Dark ··· roast » en deux morceaux.
    const m = flat.match(/\b(?:t?orrefaction|torrefie|roast(?:ed)?)[^a-z0-9]{1,4}([a-z-]+)/);
    const e = flat.match(/\b([a-z-]+)[^a-z0-9]{1,4}roast\b/);
    for (const [k, re] of ROASTS) if ((m && re.test(m[1])) || (e && re.test(e[1]))) out.roast ||= k;
    const alone = low.some((l) => l === 'roast') && low.find((l) => /^(dark|medium|light)$/.test(l));
    if (alone) out.roast ||= { dark: 'foncée', medium: 'moyenne', light: 'claire' }[alone];
  }
  const sp = flat.match(/100\s*%\s*(arabica|robusta)/) || flat.match(/\b(arabica|robusta)s?\b/);
  if (sp) out.species = sp[0].includes('100') ? `100 % ${cap(sp[1])}` : cap(sp[1]);

  // 5) profil aromatique
  if (blocks) out.profile = flavorText(blocks) || tagged.profile;
  else if (tagged.profile) out.profile = tagged.profile;
  else {
    const scored = low.map((l, i) => [flavorsIn(l), i]).filter(([s]) => s >= 2);
    if (scored.length) out.profile = scored.map(([, i]) => lines[i]).join(', ').slice(0, 160);
  }

  // 6) torréfacteur : un connu du foyer, sinon une ligne qui en a l'air
  const known = roasters.find((r) => {
    const n = strip(r.name).replace(/\b(les|la|le|de|des|du)\b/g, ' ').replace(/\s+/g, ' ').trim();
    return n.length >= 3 && flat.includes(n);
  });
  const big = blocks ? titles(blocks, known?.name || '') : {};
  if (known) out.roaster = known.name;
  else if (blocks) out.roaster = big.roaster;
  else {
    const i = low.findIndex((l) => ROASTER_WORDS.test(l) && l.length <= 40 && !/\d{2,}/.test(l) && !LABELS.some(([, re]) => re.test(l)));
    if (i >= 0) out.roaster = cap(lines[i].toLowerCase());
  }

  // 7) nom du café : pays + région / ferme, sinon la ligne la plus « titre » qui contient le pays
  const inText = blocks && !tagged.farm ? producerIn(blocks) : '';
  const farm = tagged.farm ? cap(tagged.farm.toLowerCase()) : out.region ? '' : inText;
  const printed = lines.find((x, i) => {
    const l = low[i];
    if (x.length > 40 || ROASTER_WORDS.test(l) || LABELS.some(([, re]) => re.test(l)) || /\d/.test(l)) return false;
    return REGIONS.some(([, , keys]) => keys.some((k) => findWord(l, k))) || (/\bmoka\b/.test(l) && !!out.country);
  });
  if (big.name) out.name = big.name;
  else if (printed && countries.length <= 1 && out.process !== 'Assemblage') {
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
  } else if (!blocks) {
    const l = lines.find((x, i) => x.length >= 4 && x.length <= 32 && /^[\p{L}\s'’-]+$/u.test(x) && !ROASTER_WORDS.test(low[i]) && !/torref|roast|best|poids|weight|ddm|dluo|consommer/.test(low[i]) && !LABELS.some(([, re]) => re.test(low[i])));
    if (l) out.name = cap(l.toLowerCase());
  }
  if (out.decaf && out.name && !/deca/i.test(strip(out.name))) out.name = `Décaféiné ${out.name}`;

  // 8) producteur, lot, récolte
  if (tagged.farm) out.producer = cap(tagged.farm.toLowerCase());
  else if (inText) out.producer = inText;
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
  // « 250 g  500 g  1 kg » : formats au choix, entourés à la main ; on ne devine pas.
  if (new Set(c).size > 1 && /\d\s*k?g\W{1,4}\d+\s*k?g\b/.test(flat)) return null;
  return c.length ? c[0] : null;
}
