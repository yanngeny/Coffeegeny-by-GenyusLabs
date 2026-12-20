// Caféine estimée d'une tasse, en mg. Ordre de grandeur, pas une mesure :
//   café torréfié : environ 1,2 % de caféine pour l'arabica, 2,2 % pour le robusta, 1,7 % pour un mélange des deux,
//   0,08 % pour un décaféiné (la loi européenne impose moins de 0,1 %) ;
//   part extraite : environ 80 % pour les extractions courtes ou très fines (espresso, moka, turc, cold brew),
//   90 % pour les infusions et filtres.
// Arrondi à 5 mg près.
import { methodOf, num } from './model.js';

const SHORT = new Set(['m-espresso', 'm-moka', 'm-turc', 'm-coldbrew']);

export function caffeineRate(coffee) {
  if (coffee?.decaf) return 0.0008;
  const s = `${coffee?.species || ''} ${(coffee?.blend || []).map((r) => r.name).join(' ')}`.toLowerCase();
  const rob = /robusta|canephora/.test(s);
  const ara = /arabica/.test(s);
  return rob && ara ? 0.017 : rob ? 0.022 : 0.012;
}

export function caffeineMg(coffee, methodId, dose) {
  const d = num(dose);
  if (!(d > 0)) return null;
  const base = methodOf(methodId)?.base || methodId;
  const mg = d * 1000 * caffeineRate(coffee) * (SHORT.has(base) ? 0.8 : 0.9);
  return Math.max(0, Math.round(mg / 5) * 5);
}

export const brewCaffeine = (brew, coffee) => caffeineMg(coffee, brew?.method_id, brew?.params?.dose);
