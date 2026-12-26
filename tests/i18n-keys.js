// Tous les textes de l'appli à traduire : les chaînes écrites dans t(…) / tn(…) du code, plus les libellés
// fixes passés à t() au moment de l'affichage (méthodes, champs, critères, procédés, pays…).
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { METHODS, FIELDS, TASTE, TASTE_HELP, HELP, STATUS, PROCESSES, BASKETS, WATERS, SET_PAGES } from '../js/model.js';
import { MEASURE_MODES } from '../js/scale.js';
import { LABEL_VALUES } from '../js/label.js';
import { STEP_TEXTS } from '../js/steps.js';
import { ALL_FLAVOR_TEXTS } from '../js/flavors.js';

// Chaînes entre apostrophes à l'intérieur de chaque appel t( … ) ou tn( … ).
export function keysIn(src) {
  const out = new Set();
  const re = /(?<![\w.$])tn?\(/g;
  let m;
  while ((m = re.exec(src))) {
    let i = m.index + m[0].length;
    let depth = 1;
    let q = null;
    let cur = '';
    for (; i < src.length && depth; i++) {
      const c = src[i];
      if (q) {
        if (c === '\\') {
          if (q === "'") cur += src[i + 1];
          i++;
        } else if (c === q) {
          if (q === "'") out.add(cur);
          q = null;
        } else if (q === "'") cur += c;
        continue;
      }
      if (c === "'" || c === '`' || c === '"') {
        q = c;
        cur = '';
      } else if (c === '(') depth++;
      else if (c === ')') depth--;
    }
  }
  return out;
}

export function allKeys() {
  const dir = new URL('../js/', import.meta.url);
  const keys = new Set();
  for (const f of readdirSync(dir).filter((x) => x.endsWith('.js') && x !== 'i18n.js')) for (const k of keysIn(readFileSync(fileURLToPath(new URL(f, dir)), 'utf8'))) keys.add(k);
  for (const m of METHODS) keys.add(m.name);
  for (const f of Object.values(FIELDS)) keys.add(f.label);
  for (const [, l] of TASTE) keys.add(l);
  for (const texts of Object.values(TASTE_HELP)) texts.forEach((x) => keys.add(x));
  for (const h of Object.values(HELP)) [h.title, ...h.body].forEach((x) => keys.add(x));
  Object.values(SET_PAGES).forEach((x) => keys.add(x));
  for (const l of Object.values(STATUS)) keys.add(l);
  for (const p of [...PROCESSES, ...BASKETS, ...WATERS]) keys.add(p);
  for (const m of Object.values(MEASURE_MODES)) keys.add(m.label), keys.add(m.hint);
  for (const v of [...LABEL_VALUES, ...STEP_TEXTS, ...ALL_FLAVOR_TEXTS]) keys.add(v);
  // valeurs techniques lues dans les conditions des appels (« dir === 'coarser' ? … ») : pas du texte affiché
  const TECH = new Set(['coarser', 'done', 'owner', 'reset', 'time', 'up', 'in', 'ok', 'fast', 'slow', 'coffee', 'coffees', 'under', 'granted']);
  return [...keys].filter((k) => k.trim() && /[A-Za-zÀ-ÿ]/.test(k) && !TECH.has(k)).sort();
}
