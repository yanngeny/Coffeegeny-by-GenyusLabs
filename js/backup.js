// Restauration d'une sauvegarde (fichier « Exporter mes données ») dans le foyer actuel. Tout reçoit un nouvel
// identifiant (rien ne peut entrer en collision avec un autre foyer) et les liens sont refaits ; ce qui existe
// déjà (même nom, même café, même tasse) n'est pas recopié. Calcul pur, testable ; l'envoi est dans data.js.
import { norm } from './model.js';

const uuid = () => (globalThis.crypto?.randomUUID ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => ((Math.random() * 16) | (c === 'x' ? 0 : 8)).toString(16)));
const pick = (row, keys) => Object.fromEntries(keys.filter((k) => row[k] !== undefined).map((k) => [k, row[k]]));

const SETUP = ['name', 'machine', 'grinder', 'grind_step', 'grind_stepless', 'grind_min', 'grind_max', 'coarser_up', 'grinder_builtin', 'methods', 'basket', 'water', 'scale', 'refractometer', 'care'];
const COFFEE = ['name', 'country', 'region', 'process', 'altitude', 'sca', 'variety', 'roast', 'species', 'profile', 'notes', 'decaf', 'status', 'roast_date', 'bag_weight', 'stock_g', 'stock_at', 'producer', 'lot', 'harvest', 'price', 'blend'];
const RECIPE = ['method_id', 'variant', 'status', 'params', 'target_lo', 'target_hi', 'notes'];
const BREW = ['method_id', 'params', 'taste', 'notes', 'brewed_at', 'rating', 'flavors'];

// Lit le fichier : renvoie la sauvegarde ou null si ce n'en est pas une.
export function readBackup(text) {
  try {
    const b = JSON.parse(text);
    return b && b.app === 'Coffeegeny' && Array.isArray(b.coffees) ? b : null;
  } catch {
    return null;
  }
}

// backup : contenu du fichier ; d : données du foyer actuel. Renvoie { rows: { coll: [...] }, counts, skipped }.
export function planRestore(backup, d) {
  const rows = { custom_methods: [], setups: [], roasters: [], coffees: [], recipes: [], brews: [] };
  const skipped = { custom_methods: 0, setups: 0, roasters: 0, coffees: 0, recipes: 0, brews: 0 };
  const map = {}; // ancien identifiant → nouveau (ou existant)

  // Méthodes perso : par nom ; les identifiants « x-… » des recettes et des postes suivent.
  for (const m of backup.custom_methods || []) {
    const same = d.custom_methods?.find((x) => norm(x.name) === norm(m.name));
    if (same) {
      map[`x-${m.id}`] = `x-${same.id}`;
      skipped.custom_methods++;
      continue;
    }
    const id = uuid();
    map[`x-${m.id}`] = `x-${id}`;
    rows.custom_methods.push({ id, name: m.name, base_method: m.base_method });
  }
  const method = (id) => map[id] || id;

  for (const s of backup.setups || []) {
    const same = d.setups.find((x) => norm(x.name) === norm(s.name));
    if (same) {
      map[s.id] = same.id;
      skipped.setups++;
      continue;
    }
    map[s.id] = uuid();
    rows.setups.push({ ...pick(s, SETUP), id: map[s.id], methods: (s.methods || []).map(method) });
  }
  for (const r of backup.roasters || []) {
    const same = d.roasters.find((x) => norm(x.name) === norm(r.name)) || rows.roasters.find((x) => norm(x.name) === norm(r.name));
    if (same) {
      map[r.id] = same.id;
      skipped.roasters++;
      continue;
    }
    map[r.id] = uuid();
    rows.roasters.push({ id: map[r.id], name: r.name });
  }
  for (const c of backup.coffees) {
    const roaster_id = c.roaster_id ? map[c.roaster_id] || null : null;
    const same = d.coffees.find((x) => norm(x.name) === norm(c.name) && (x.roaster_id || null) === roaster_id);
    if (same) {
      map[c.id] = same.id;
      skipped.coffees++;
      continue;
    }
    map[c.id] = uuid();
    rows.coffees.push({ ...pick(c, COFFEE), id: map[c.id], roaster_id });
  }
  for (const r of backup.recipes || []) {
    const coffee_id = map[r.coffee_id];
    const setup_id = map[r.setup_id];
    if (!coffee_id || !setup_id) continue; // café ou poste absents du fichier
    const m = method(r.method_id);
    const same = d.recipes.find((x) => x.coffee_id === coffee_id && x.setup_id === setup_id && x.method_id === m && norm(x.variant) === norm(r.variant));
    if (same) {
      map[r.id] = same.id;
      skipped.recipes++;
      continue;
    }
    map[r.id] = uuid();
    rows.recipes.push({ ...pick(r, RECIPE), id: map[r.id], coffee_id, setup_id, method_id: m });
  }
  // Tasses : les miennes ; une tasse déjà là (même café, même méthode, même heure) n'est pas recopiée.
  const seen = new Set(d.brews.map((b) => `${b.coffee_id}|${b.method_id}|${new Date(b.brewed_at).getTime()}`));
  for (const b of backup.my_brews || []) {
    const coffee_id = map[b.coffee_id];
    if (!coffee_id) continue;
    const m = method(b.method_id);
    const key = `${coffee_id}|${m}|${new Date(b.brewed_at).getTime()}`;
    if (seen.has(key)) {
      skipped.brews++;
      continue;
    }
    seen.add(key);
    rows.brews.push({ ...pick(b, BREW), id: uuid(), coffee_id, method_id: m, setup_id: b.setup_id ? map[b.setup_id] || null : null, recipe_id: b.recipe_id ? map[b.recipe_id] || null : null });
  }
  const counts = Object.fromEntries(Object.entries(rows).map(([k, v]) => [k, v.length]));
  return { rows, counts, skipped };
}
