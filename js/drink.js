// Boissons : ce qu'on ajoute au café (lait, eau, tonic, glaçons). La méthode ne change pas : c'est la même extraction.
// Tout tient dans params, en nombres : milk, added (eau), tonic en grammes, un seul à la fois ; iced = 1 (sur glaçons) ;
// foam = 1 (mousse d'un cappuccino, même quantité de lait qu'un flat white). Le nom se déduit des quantités.
import { num, fr, ratioOf, fmtRatio } from './model.js';
import { t } from './i18n.js';

export const ADDS = ['milk', 'added', 'tonic'];
const base = (m) => m?.base || m?.id;
const STRONG = ['m-espresso', 'm-moka', 'm-aeropress']; // cafés courts : les boissons du comptoir
// Méthodes où une partie de l'eau devient des glaçons, dans le récipient (café glacé à la japonaise).
const SPLIT = ['m-pourover', 'm-v60', 'm-aeropress', 'm-filtre', 'm-chemex', 'm-kalita', 'm-clever', 'm-siphon', 'm-piston'];
const ICE = 0.4; // 1:9:6, café, eau chaude, glace
const round5 = (x) => Math.round(x / 5) * 5;

export const isStrong = (m) => STRONG.includes(base(m));
export const addsOf = (m) => (isStrong(m) || base(m) === 'm-coldbrew' ? ADDS : ['milk']);
export const kindOf = (p = {}) => ADDS.find((k) => num(p?.[k]) > 0) || '';
// Le lait et le tonic masquent le goût du café ; l'eau et les glaçons, non.
export const isMilky = (p) => ['milk', 'tonic'].includes(kindOf(p));
const methodName = (m) => (m ? t(m.name) : '');

// Grammes de café dans la tasse, avant l'ajout.
export function coffeeIn(m, p = {}) {
  if (m?.ratio === 'out') return num(p.out) || 0;
  return Math.max(0, (num(p.water) || 0) - 2 * (num(p.dose) || 0));
}
export const iceOf = (m, p = {}) => (num(p.iced) && SPLIT.includes(base(m)) && num(p.water) > 0 ? round5(num(p.water) * ICE) : 0);
export const hotWater = (m, p = {}) => (num(p.water) === null ? null : num(p.water) - iceOf(m, p));

// Lait pour 1 g d'espresso : quantité de départ, puis bornes entre lesquelles le nom reste juste. Les sources ne sont
// pas d'accord entre elles : ces limites sont les nôtres.
const MILK = [
  { id: 'macchiato', name: () => t('Macchiato'), x: 0.3, to: 0.5 },
  { id: 'cortado', name: () => t('Cortado'), x: 1, to: 1.5 },
  { id: 'flat', name: () => t('Flat white'), x: 2.2, to: 3 },
  { id: 'cappuccino', name: () => t('Cappuccino'), x: 2.5, foam: true },
  { id: 'latte', name: () => t('Latte'), x: 4, to: Infinity },
];
function milkOf(m, p) {
  const x = num(p.milk) / (coffeeIn(m, p) || 1);
  if (num(p.foam) && x >= 1.5 && x <= 3.4) return MILK[3];
  return MILK.find((d) => d.to && x <= d.to);
}
// Raccourcis de la fiche recette : [{ id, name, on, params }]
export const milkChoices = (m, p) => (isStrong(m) && kindOf(p) === 'milk' ? MILK.map((d) => ({ id: d.id, name: d.name(), on: milkOf(m, p) === d, milk: Math.max(5, round5(coffeeIn(m, p) * d.x)), foam: d.foam ? 1 : 0 })) : []);

// « Latte », « Americano glacé »… ; '' pour un café nature.
export function drinkName(m, p = {}) {
  if (!m) return '';
  const kind = kindOf(p);
  const cold = base(m) === 'm-coldbrew';
  let name = '';
  if (kind === 'milk') name = isStrong(m) ? milkOf(m, p).name() : cold ? t('{m} au lait', { m: methodName(m) }) : t('Café au lait');
  else if (kind === 'added') name = base(m) === 'm-espresso' ? t('Americano') : t('{m} allongé', { m: methodName(m) });
  else if (kind === 'tonic') name = t('{m} tonic', { m: methodName(m) });
  if (!num(p.iced) || cold || kind === 'tonic') return name;
  return t('{x} glacé', { x: name || methodName(m) });
}
// « + 145 g de lait », « + 95 g de glaçons », « sur glaçons »
export function drinkLine(m, p = {}) {
  const kind = kindOf(p);
  const g = kind ? fr(num(p[kind]), 1) : '';
  const ice = iceOf(m, p);
  const cold = num(p.iced) || base(m) === 'm-coldbrew';
  const add = { milk: () => t('{g} g de lait', { g }), tonic: () => t('{g} g de tonic', { g }), added: () => (cold ? t('{g} g d’eau', { g }) : t('{g} g d’eau chaude', { g })) }[kind]?.();
  const parts = [ice ? t('{g} g de glaçons', { g: ice }) : '', add || ''].filter(Boolean);
  return `${parts.length ? `+ ${parts.join(' + ')}` : ''}${num(p.iced) && !ice ? `${parts.length ? ', ' : ''}${t('sur glaçons')}` : ''}`;
}
export const drinkNote = (m, p) => drinkLine(m, p).replace(/^\+ /, '');

// Nom donné par défaut à une recette ; tant qu'il n'a pas été changé à la main, il suit les quantités.
export const autoName = (m, p) => drinkName(m, p) || `${methodName(m)} ${fmtRatio(ratioOf(m, p))}`.trim();
export const isAuto = (m, r) => !r?.variant || r.variant === autoName(m, r.params);
export const renamed = (m, r, params) => (isAuto(m, r) ? { variant: autoName(m, params) } : {});
// Nom court, pour les onglets du matin : « Latte », « Espresso », « V60 ».
export function shortName(m, p) {
  const r = ratioOf(m, p);
  return drinkName(m, p) || (base(m) === 'm-espresso' && r && r < 1.5 ? t('Ristretto') : base(m) === 'm-espresso' && r > 2.75 ? t('Lungo') : methodName(m));
}

// Champs de la boisson, propres : un seul ajout, quantités plausibles.
export function cleanDrink(m, f = {}) {
  const kind = addsOf(m).find((k) => num(f[k]) > 0);
  const out = {};
  if (kind) out[kind] = Math.min(2000, Math.round(num(f[kind]) * 10) / 10);
  if (num(f.iced) > 0) out.iced = 1;
  if (kind === 'milk' && num(f.foam) > 0 && isStrong(m)) out.foam = 1;
  return out;
}
// Quantité proposée quand on choisit un ajout.
export function startAmount(m, p, kind) {
  const c = coffeeIn(m, p) || 36;
  if (kind === 'milk') return Math.max(5, round5(isStrong(m) ? c * 4 : c));
  return kind === 'added' && !isStrong(m) ? Math.max(5, round5(c)) : 120;
}
export const addMax = (m, p, kind) => Math.max(250, Math.ceil(((kind === 'milk' && isStrong(m) ? 6 : 1.5) * coffeeIn(m, p)) / 10) * 10, num(p[kind]) || 0);

// « Le café, dans le lait » : trop discret (-1) ou trop fort (1) → quantité de la prochaine tasse.
export function nextAmount(p) {
  const key = kindOf(p);
  const mix = num(p.mix);
  const was = num(p[key]);
  if (!isMilky(p) || !mix) return null;
  const value = mix < 0 ? Math.max(5, Math.min(was - 5, round5((was * 5) / 6))) : Math.max(was + 5, round5(was * 1.2));
  return value === was || value <= 0 ? null : { key, was, value };
}
