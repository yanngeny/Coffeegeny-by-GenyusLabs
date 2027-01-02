// Entretien de la machine : nettoyage du groupe (filtre aveugle) et détartrage, comptés en tasses d'espresso du poste,
// tout le foyer compris. Rien n'est compté tant qu'on ne l'a pas demandé. Gardé sur le poste :
// setups.care = { group: { on, every, from, snooze }, scale: {…}, seen }. Calcul pur, testable.
import { methodOf } from './model.js';

export const CARE = { group: { every: 50, step: 5, min: 10, max: 300 }, scale: { every: 200, step: 25, min: 25, max: 1000 } };
export const CARE_LATER = 10; // « Plus tard » : on en reparle dans 10 tasses
const DAY = 86400000;

const isEspresso = (id) => {
  const m = methodOf(id);
  return (m?.base || m?.id) === 'm-espresso';
};
export const hasCare = (setup) => (setup?.methods || []).some(isEspresso);
export const careOf = (setup, kind) => ({ on: null, every: CARE[kind].every, from: '', snooze: 0, ...(setup?.care?.[kind] || {}) });
const shots = (setup, brews) => brews.filter((b) => b.setup_id === setup.id && isEspresso(b.method_id));
export function careCount(setup, kind, brews) {
  const from = Date.parse(careOf(setup, kind).from) || 0;
  return shots(setup, brews).filter((b) => Date.parse(b.brewed_at) > from).length;
}
// Ce qui est à faire ce matin : un seul rappel à la fois, le plus en retard, et pas deux le même jour.
export function careDue(setup, brews, today) {
  if (!hasCare(setup) || setup.care?.seen === today) return null;
  return (
    Object.keys(CARE)
      .map((kind) => ({ kind, ...careOf(setup, kind), n: careCount(setup, kind, brews) }))
      .filter((c) => c.on && c.n >= Math.max(c.every, c.snooze))
      .sort((a, b) => b.n / b.every - a.n / a.every)[0] || null
  );
}
// Tasses par jour sur les 30 derniers jours ; null tant qu'il y en a trop peu pour le dire.
export function careRate(setup, brews, now = Date.now()) {
  const days = shots(setup, brews).map((b) => (now - Date.parse(b.brewed_at)) / DAY).filter((d) => d >= 0 && d <= 30);
  return days.length < 5 ? null : days.length / Math.max(7, ...days);
}
// Jour choisi au calendrier : les tasses de ce jour-là sont comptées comme faites avant.
export const careFrom = (day, today, now = new Date()) => (day && day !== today ? new Date(`${day}T23:59:59`) : now).toISOString();
