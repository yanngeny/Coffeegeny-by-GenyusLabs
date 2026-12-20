// Statistiques et bilan : combien de tasses, quels cafés, quelles origines, combien de café et d'argent, quels
// arômes. Calculé sur le téléphone à partir des tasses chargées.
import { methodOf, num, costPerCup, ratingAverage } from './model.js';
import { flavorCounts } from './flavors.js';
import { brewCaffeine } from './caffeine.js';

// Coût d'une tasse : celui figé à l'enregistrement, sinon calculé au prix actuel du paquet.
export const brewCost = (b, c) => num(b.params?.cost) ?? (c ? costPerCup(c, b.params?.dose) : null);

const top = (map, n = 5) => [...map.entries()].sort((a, b) => b[1] - a[1]).slice(0, n).map(([key, count]) => ({ key, count }));
const inc = (m, k, by = 1) => k && m.set(k, (m.get(k) || 0) + by);

// opts : { from: Date|null, to: Date|null, who: 'all' | <user id> }
export function computeStats(d, { from = null, to = null, who = 'all' } = {}) {
  const brews = d.brews.filter((b) => {
    const at = new Date(b.brewed_at);
    return (!from || at >= from) && (!to || at < to) && (who === 'all' || b.user_id === who);
  });
  const coffee = new Map(d.coffees.map((c) => [c.id, c]));
  const roaster = new Map(d.roasters.map((r) => [r.id, r.name]));
  const byCoffee = new Map();
  const byRoaster = new Map();
  const byCountry = new Map();
  const byMethod = new Map();
  const byDay = new Map();
  let grams = 0;
  let spent = 0;
  let priced = 0;
  let caffeine = 0;
  for (const b of brews) {
    const c = coffee.get(b.coffee_id);
    inc(byCoffee, b.coffee_id);
    inc(byRoaster, c && roaster.get(c.roaster_id));
    for (const k of String(c?.country || '').split(',').map((x) => x.trim()).filter(Boolean)) inc(byCountry, k);
    inc(byMethod, methodOf(b.method_id)?.base || b.method_id);
    inc(byDay, String(b.brewed_at).slice(0, 10));
    const dose = num(b.params?.dose) || 0;
    grams += dose;
    caffeine += brewCaffeine(b, c) || 0;
    const cost = brewCost(b, c);
    if (cost !== null) {
      spent += cost;
      priced++;
    }
  }
  // Meilleur café : la meilleure note moyenne, sur au moins 2 tasses notées.
  let best = null;
  for (const id of byCoffee.keys()) {
    const r = ratingAverage(brews.filter((b) => b.coffee_id === id));
    if (r.n >= 2 && (!best || r.avg > best.avg)) best = { id, avg: r.avg, n: r.n };
  }
  const days = byDay.size;
  const first = brews.length ? new Date(Math.min(...brews.map((b) => +new Date(b.brewed_at)))) : null;
  // Moyenne par semaine depuis la première tasse de la période (et pas depuis le début d'une année entamée).
  const start = first && from ? new Date(Math.max(+first, +from)) : first;
  const spanDays = first ? Math.max(7, Math.round(((to || new Date()) - start) / 86400000)) : 0;
  return {
    cups: brews.length,
    days,
    perWeek: spanDays ? Math.round((brews.length / spanDays) * 7 * 10) / 10 : 0,
    grams: Math.round(grams),
    spent: Math.round(spent * 100) / 100,
    priced,
    perCup: priced ? Math.round((spent / priced) * 100) / 100 : null,
    caffeinePerDay: days ? Math.round(caffeine / days / 5) * 5 : 0,
    rating: ratingAverage(brews),
    coffees: top(byCoffee).map((x) => ({ ...x, name: coffee.get(x.key)?.name || '?' })),
    roasters: top(byRoaster),
    countries: top(byCountry),
    methods: top(byMethod, 8),
    best: best && { ...best, name: coffee.get(best.id)?.name || '?' },
    flavors: flavorCounts(brews, 6),
    byDay,
  };
}

// Dépenses des 12 derniers mois (le mois en cours compris), du plus ancien au plus récent : [{ month: 'AAAA-MM', spent, cups }].
export function monthlySpend(d, { who = 'all', now = new Date(), months = 12 } = {}) {
  const coffee = new Map(d.coffees.map((c) => [c.id, c]));
  const out = [];
  for (let i = months - 1; i >= 0; i--) {
    const m = new Date(now.getFullYear(), now.getMonth() - i, 1);
    out.push({ month: `${m.getFullYear()}-${String(m.getMonth() + 1).padStart(2, '0')}`, spent: 0, cups: 0 });
  }
  const at = new Map(out.map((x) => [x.month, x]));
  for (const b of d.brews) {
    if (who !== 'all' && b.user_id !== who) continue;
    const dt = new Date(b.brewed_at);
    const row = at.get(`${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`);
    const cost = row && brewCost(b, coffee.get(b.coffee_id));
    if (cost !== null && cost !== undefined) {
      row.spent = Math.round((row.spent + cost) * 100) / 100;
      row.cups++;
    }
  }
  return out;
}

// Calendrier de l'année : 53 colonnes (semaines, du lundi) × 7 lignes, intensité selon le nombre de tasses.
export function yearHeatmap(byDay, year) {
  const jan1 = new Date(year, 0, 1, 12);
  const offset = (jan1.getDay() + 6) % 7; // lundi = 0
  const cells = [];
  for (let d = new Date(jan1); d.getFullYear() === year; d.setDate(d.getDate() + 1)) {
    const i = Math.round((d - jan1) / 86400000) + offset;
    const key = `${year}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    cells.push({ x: Math.floor(i / 7), y: i % 7, n: byDay.get(key) || 0, key });
  }
  const S = 11;
  const lvl = (n) => (n === 0 ? 0 : n === 1 ? 1 : n === 2 ? 2 : n <= 4 ? 3 : 4);
  return `<svg class="heat" viewBox="0 0 ${53 * S} ${7 * S}" role="img">${cells.map((c) => `<rect x="${c.x * S}" y="${c.y * S}" width="${S - 2}" height="${S - 2}" rx="2" class="h${lvl(c.n)}"><title>${c.key} : ${c.n}</title></rect>`).join('')}</svg>`;
}
