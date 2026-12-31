// Recherche dans les cafés et les tasses : sans accents ni casse, tous les mots doivent se retrouver quelque part
// (nom, torréfacteur, pays, région, procédé, variété, arômes, notes, méthode). « kenya lavé » trouve un Kenya lavé.
import { norm, methodOf } from './model.js';
import { t } from './i18n.js';
import { flavorLine } from './flavors.js';
import { drinkName, isMilky } from './drink.js';

const words = (q) => norm(q).split(' ').filter(Boolean);

// Texte cherchable d'un café (avec les traductions affichées : « washed » trouve « Lavé » en anglais).
export function coffeeText(c, roasterName = '') {
  const parts = [c.name, roasterName, c.country, c.region, c.process, c.variety, c.roast, c.species, c.profile, c.notes, c.producer, c.lot];
  for (const p of [c.country, c.process, c.roast]) if (p) parts.push(...String(p).split(', ').map((x) => t(x)));
  if (c.decaf) parts.push(t('Décaféiné'), 'decaf');
  return norm(parts.filter(Boolean).join(' '));
}

export function matches(text, q) {
  const ws = words(q);
  return ws.every((w) => text.includes(w));
}

// Cafés du foyer qui correspondent à la recherche.
export function searchCoffees(d, q) {
  if (!words(q).length) return d.coffees;
  const roaster = (c) => d.roasters.find((r) => r.id === c.roaster_id)?.name || '';
  return d.coffees.filter((c) => matches(coffeeText(c, roaster(c)), q));
}

// Tasses : le texte du café, plus la méthode et les notes de la tasse. methodId : filtre facultatif.
export function searchBrews(d, q, { methodId = '', minRating = 0, milky = false } = {}) {
  const ws = words(q);
  const cache = new Map();
  const ctext = (id) => {
    if (!cache.has(id)) {
      const c = d.coffees.find((x) => x.id === id);
      cache.set(id, c ? coffeeText(c, d.roasters.find((r) => r.id === c.roaster_id)?.name || '') : '');
    }
    return cache.get(id);
  };
  return d.brews.filter((b) => {
    if (methodId && b.method_id !== methodId) return false;
    if (minRating && !((b.rating ?? 0) >= minRating)) return false;
    if (milky && !isMilky(b.params)) return false;
    if (!ws.length) return true;
    const m = methodOf(b.method_id);
    const text = `${ctext(b.coffee_id)} ${norm(`${m?.name || ''} ${m ? t(m.name) : ''} ${drinkName(m, b.params)} ${b.notes || ''} ${flavorLine(b.flavors)}`)}`;
    return ws.every((w) => text.includes(w));
  });
}
