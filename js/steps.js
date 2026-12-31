// Minuteur guidé : les étapes d'une infusion (verser, remuer, presser…) et la mise à l'échelle d'une recette.
// Une étape : { at: secondes depuis le départ, key: 'bloom' | 'pour' | 'stir' | 'swirl' | 'press' | 'drain' |
// 'serve' | 'custom', text: texte libre (étape perso), water: grammes d'eau cumulés à atteindre (facultatif) }.
import { num, methodOf } from './model.js';
import { ADDS, hotWater } from './drink.js';
import { t } from './i18n.js';

const base = (m) => m?.base || m?.id;

// Étapes proposées d'après la recette ; [] pour les méthodes sans étapes (espresso, moka, filtre, cold brew).
export function defaultSteps(method, p = {}) {
  const b = base(method);
  const dose = num(p.dose) || 15;
  const water = hotWater(method, p); // les glaçons sont déjà dans le récipient
  const steep = num(p.steep);
  if (['m-pourover', 'm-v60', 'm-chemex', 'm-kalita'].includes(b) && water) {
    const bloomW = Math.min(water, Math.round(dose * 2.5));
    const bloomS = num(p.bloom) || 30;
    const n = Math.max(1, Math.round(num(p.pours) || 3) - 1); // versements après le bloom
    const gap = b === 'm-chemex' ? 45 : 30;
    const steps = [{ at: 0, key: 'bloom', water: bloomW }];
    for (let i = 1; i <= n; i++) steps.push({ at: bloomS + (i - 1) * gap, key: 'pour', water: Math.round(bloomW + ((water - bloomW) * i) / n) });
    const end = num(p.time) && num(p.time) > steps[steps.length - 1].at + 20 ? num(p.time) : steps[steps.length - 1].at + (b === 'm-chemex' ? 120 : 75);
    steps.push({ at: end, key: 'serve' });
    return steps;
  }
  if (b === 'm-piston' && steep) return [{ at: 0, key: 'pour', water: water || null }, ...(steep > 90 ? [{ at: 60, key: 'stir' }] : []), { at: steep, key: 'press' }];
  if (b === 'm-aeropress' && steep) return [{ at: 0, key: 'pour', water: water || null }, { at: Math.min(10, Math.round(steep / 3)), key: 'stir' }, { at: steep, key: 'press' }];
  if (b === 'm-clever' && steep) return [{ at: 0, key: 'pour', water: water || null }, { at: Math.round(steep / 2), key: 'stir' }, { at: steep, key: 'drain' }];
  if (b === 'm-siphon' && steep) return [{ at: 0, key: 'stir' }, { at: steep, key: 'serve' }];
  return [];
}

// Étapes de la recette (personnalisées si elle en a), triées.
export function stepsOf(method, p = {}) {
  const own = Array.isArray(p.steps) ? cleanSteps(p.steps) : null;
  return own && own.length ? own : defaultSteps(method, p);
}
export function cleanSteps(rows) {
  return (rows || [])
    .map((s) => ({ at: Math.max(0, Math.round(num(s.at) ?? -1)), key: s.key || 'custom', ...(s.text ? { text: String(s.text).slice(0, 60) } : {}), ...(num(s.water) > 0 ? { water: Math.round(num(s.water)) } : {}) }))
    .filter((s) => s.at >= 0 && s.at <= 24 * 3600 && (s.key !== 'custom' || s.text))
    .sort((a, b) => a.at - b.at);
}

const LABELS = {
  bloom: 'Bloom : verse jusqu’à {w} g',
  bloomNoW: 'Bloom : mouille tout le café',
  pour: 'Verse jusqu’à {w} g',
  pourNoW: 'Verse l’eau',
  stir: 'Remue doucement',
  swirl: 'Fais tourner le récipient',
  press: 'Presse et sers',
  drain: 'Pose sur la tasse : ça s’écoule',
  serve: 'C’est prêt, sers',
};
export const STEP_KEYS = Object.keys(LABELS).filter((k) => !k.endsWith('NoW'));
export const stepLabel = (s) => (s.key === 'custom' ? (s.water ? `${s.text} (${s.water} g)` : s.text) : s.water ? t(LABELS[s.key] || LABELS.pour, { w: s.water }) : t(LABELS[`${s.key}NoW`] || LABELS[s.key] || s.text || ''));
export const STEP_TEXTS = Object.values(LABELS);

// Où en est-on à `secs` : l'étape en cours, la suivante et le temps qu'il reste avant elle.
export function stepAt(steps, secs) {
  let i = -1;
  for (let k = 0; k < steps.length; k++) if (steps[k].at <= secs) i = k;
  const next = steps[i + 1] || null;
  return { index: i, current: steps[i] || null, next, inSecs: next ? next.at - secs : null };
}

// Recette pour une autre dose : le café, l'eau ou le poids en tasse et l'eau des étapes suivent ; la mouture et les
// temps ne bougent pas. Arrondi au dixième de gramme pour la dose et le poids en tasse, au gramme pour l'eau.
export function scaleParams(method, p, dose) {
  const d0 = num(p.dose);
  const d1 = Math.round(num(dose) * 10) / 10;
  if (!(d0 > 0) || !(d1 > 0)) return { ...p };
  const f = d1 / d0;
  const out = { ...p, dose: d1 };
  if (num(p.out) > 0) out.out = Math.round(num(p.out) * f * 10) / 10;
  if (num(p.water) > 0) out.water = Math.round(num(p.water) * f);
  for (const k of ADDS) if (num(p[k]) > 0) out[k] = Math.round(num(p[k]) * f);
  if (Array.isArray(p.steps)) out.steps = p.steps.map((s) => (num(s.water) > 0 ? { ...s, water: Math.round(num(s.water) * f) } : s));
  return out;
}
export const scaleOf = (p, dose) => (num(p?.dose) > 0 && num(dose) > 0 ? num(dose) / num(p.dose) : 1);
export { methodOf };
