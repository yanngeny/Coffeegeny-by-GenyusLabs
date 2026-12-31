// Conseil pour la tasse suivante : mouture apprise sur les tasses enregistrées, ou ratio, ou préparation.
//
// Mouture. Sur une plage où l'on règle un espresso, le temps d'extraction varie à peu près linéairement avec la
// mouture : t ≈ a − k·c, où c est la « grosseur » (le chiffre du moulin, retourné si un chiffre plus haut donne
// plus fin) et k le nombre de secondes gagnées par cran plus fin. k dépend du moulin : on le mesure sur les tasses
// du poste (pente calculée café par café, puis mise en commun), en partant d'une valeur standard tant qu'il y a
// peu de tasses. Le réglage idéal est celui qui ramène chacune des dernières tasses au milieu de la cible ; on
// fait la moyenne de ces estimations, les plus récentes comptant le plus.
//
// Âge du paquet. Un café coule plus vite en vieillissant : on mesure, sur les tasses chronométrées hors repos,
// de combien la mouture idéale se déplace par jour (régression dans chaque paquet, mise en commun). Chaque tasse
// passée est recalée à l'âge d'aujourd'hui avant de servir, et la recette du jour est décalée d'avance. Un nouveau
// paquet repart de ses propres tasses : l'ancien, plus vieux, ne sert que recalé.
//
// Ratio. Quand le temps est bon, c'est la dégustation qui décide : acide → tasse plus longue, amer ou plate →
// plus courte. Acide et amer à la fois : extraction inégale, on garde les réglages et on soigne la préparation.
import { nextAmount } from './drink.js';
import { num, fr, fmtTime, fmtRatio, ratioOf, methodOf, extraction, restDays } from './model.js';
import { t } from './i18n.js';

// Graduation du moulin : plage (mini, maxi) si connue, précision d'un réglage et sens.
//   stepless : réglage continu, précision 0,1 ; à crans : la taille d'un cran (grind_step).
//   unit : un « pas » de correction quand la plage est inconnue (0,5 en continu, un cran sinon).
export function grindScale(setup) {
  const lo = num(setup?.grind_min);
  const hi = num(setup?.grind_max);
  const up = setup?.coarser_up !== false;
  const stepless = !!setup?.grind_stepless;
  const res = stepless ? 0.1 : num(setup?.grind_step) || 0.5;
  const unit = stepless ? 0.5 : res;
  if (lo !== null && hi !== null && hi > lo) return { min: lo, max: hi, range: hi - lo, res, unit, stepless, up };
  return { min: null, max: null, range: null, res, unit, stepless, up };
}

// Pente standard (secondes par unité de graduation) tant qu'on n'a pas assez de tasses :
// environ 3,5 s pour 1 % de la plage du moulin, ou 3 s par pas si la plage est inconnue.
export const priorSlope = (sc) => (sc.range ? 3.5 / (sc.range / 100) : 3 / sc.unit);

const coarse = (g, sc) => (sc.up ? g : -g);
const fromCoarse = (c, sc) => (sc.up ? c : -c);
const roundTo = (x, r) => Math.round(Math.round(x / r) * r * 1000) / 1000;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

// Temps ramené au même poids en tasse : une tasse plus longue coule plus longtemps, sans rien dire de la mouture.
function timeAt(b, out) {
  const tm = num(b.params?.time);
  const o = num(b.params?.out);
  return tm !== null && o && out ? (tm * out) / o : tm;
}

// Pente apprise sur les tasses chronométrées du poste (espresso) : régression dans chaque café, mise en commun,
// puis rapprochée de la pente standard tant qu'il y a peu de points. Renvoie { k, n } (n = points utiles).
export function learnSlope(brews, sc) {
  const groups = {};
  for (const b of brews) {
    const g = num(b.params?.grind);
    const tm = num(b.params?.time);
    if (g === null || tm === null || tm <= 0) continue;
    (groups[b.coffee_id] ||= []).push(b);
  }
  let sxy = 0;
  let sxx = 0;
  let n = 0;
  for (const bs of Object.values(groups)) {
    if (bs.length < 2) continue;
    const ref = num(bs[0].params?.out); // temps ramenés au poids en tasse de la tasse la plus récente
    const pts = bs.map((b) => ({ c: coarse(num(b.params.grind), sc), t: timeAt(b, ref) }));
    const mc = pts.reduce((s, p) => s + p.c, 0) / pts.length;
    const mt = pts.reduce((s, p) => s + p.t, 0) / pts.length;
    for (const p of pts) {
      sxy += (p.c - mc) * (p.t - mt);
      sxx += (p.c - mc) ** 2;
    }
    n += pts.length - 1;
  }
  const k0 = priorSlope(sc);
  if (!sxx || n < 2) return { k: k0, n: 0 };
  const fit = clamp(-sxy / sxx, k0 / 3, k0 * 3); // plus gros → plus rapide : pente positive attendue
  const w = Math.min(n, 12);
  return { k: (w * fit + 3 * k0) / (w + 3), n };
}

// Réglage qui ramène les dernières tasses (la plus récente en premier) au milieu de la cible.
// age = { drift, now } : chaque tasse est recalée de drift × (âge d'aujourd'hui − âge de la tasse).
export function idealGrind(history, target, k, sc, out, age = null) {
  const T = (target[0] + target[1]) / 2;
  let sw = 0;
  let sc2 = 0;
  let used = 0;
  history.slice(0, 5).forEach((b, i) => {
    const g = num(b.params?.grind);
    const tm = timeAt(b, out);
    if (g === null || tm === null) return;
    const w = 0.6 ** i;
    const a = brewAge(b);
    const shift = age?.drift && a !== null && age.now !== null ? age.drift * (age.now - a) : 0;
    sc2 += w * (coarse(g, sc) + (tm - T) / k + shift);
    sw += w;
    used++;
  });
  if (!sw) return null;
  return { c: sc2 / sw, used };
}

// Date de torréfaction du paquet utilisé, notée sur la tasse (params.roasted, AAAA-MM-JJ).
const dayOf = (s) => {
  const d = new Date(`${String(s).slice(0, 10)}T12:00:00`);
  return Number.isNaN(+d) ? null : Math.round(+d / 86400000);
};
// Âge du paquet le jour de la tasse, en jours ; null si la tasse ne dit pas de quel paquet elle vient.
export function brewAge(b) {
  if (!b?.params?.roasted || !b.brewed_at) return null;
  const r = dayOf(b.params.roasted);
  const d = dayOf(String(new Date(b.brewed_at).toISOString()));
  return r === null || d === null ? null : Math.max(0, d - r);
}
// Âge aujourd'hui d'un paquet torréfié le roastDate.
export function ageNow(roastDate, now = new Date()) {
  if (!roastDate) return null;
  const r = dayOf(roastDate);
  const d = dayOf(`${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`);
  return r === null || d === null ? null : Math.max(0, d - r);
}
// Tasses du même paquet que la plus récente (même date de torréfaction). Une tasse d'avant le suivi des paquets
// (sans date notée) compte si elle a été faite après la torréfaction de ce paquet. Sans date du tout : toutes.
export function sameBag(history) {
  const r = history[0]?.params?.roasted;
  if (!r) return history;
  const from = dayOf(r);
  return history.filter((b) => (b.params?.roasted ? b.params.roasted === r : b.brewed_at && dayOf(new Date(b.brewed_at).toISOString()) >= from));
}

// Dérive de la mouture idéale avec l'âge du café (unités de « grosseur » par jour, négative : plus fin en
// vieillissant). Mesurée sur les tasses chronométrées hors repos, paquet par paquet ; il faut au moins 4 tasses
// étalées sur une semaine. Renvoie { drift, n } ou { drift: 0, n: 0 } si on ne sait pas encore.
export function learnDrift(brews, sc, k, target) {
  if (!target) return { drift: 0, n: 0 };
  const T = (target[0] + target[1]) / 2;
  const groups = {};
  for (const b of brews) {
    const g = num(b.params?.grind);
    const tm = num(b.params?.time);
    const a = brewAge(b);
    if (g === null || tm === null || tm <= 0 || a === null || a < restDays(b.method_id)) continue;
    (groups[`${b.coffee_id}|${b.params.roasted}`] ||= []).push({ a, b });
  }
  let sxy = 0;
  let sxx = 0;
  let n = 0;
  let span = 0;
  for (const pts0 of Object.values(groups)) {
    if (pts0.length < 2) continue;
    const ref = num(pts0[0].b.params?.out);
    const pts = pts0.map(({ a, b }) => ({ a, c: coarse(num(b.params.grind), sc) + (timeAt(b, ref) - T) / k }));
    const ma = pts.reduce((s, p) => s + p.a, 0) / pts.length;
    const mc = pts.reduce((s, p) => s + p.c, 0) / pts.length;
    for (const p of pts) {
      sxy += (p.a - ma) * (p.c - mc);
      sxx += (p.a - ma) ** 2;
    }
    n += pts.length;
    span = Math.max(span, Math.max(...pts.map((p) => p.a)) - Math.min(...pts.map((p) => p.a)));
  }
  if (!sxx || n < 4 || span < 7) return { drift: 0, n: 0 };
  // Au plus 2 pas par semaine, et jamais « plus gros en vieillissant » : ce serait du bruit.
  const max = (sc.range ? sc.range * 0.02 : sc.unit * 2) / 7;
  return { drift: clamp(sxy / sxx, -max, 0), n };
}

// Mouture du jour recalée sur l'âge du paquet : la recette a été trouvée sur la dernière tasse (à l'âge de
// celle-ci) ; aujourd'hui le café a vieilli, ou c'est un paquet plus frais. Le repos compte comme sa fin
// (un café qui dégaze n'est pas « plus frais » au sens de la mouture). Renvoie { grind, delta, why } ou null.
export function ageAdjust(grind, pool, coffee, methodId, setup, target, now = new Date()) {
  const g = num(grind);
  const today = ageNow(coffee?.roast_date, now);
  if (g === null || today === null || !target || methodOf(methodId)?.clock !== 'time') return null;
  const last = pool.find((b) => b.coffee_id === coffee.id && num(b.params?.grind) !== null && brewAge(b) !== null);
  const then = brewAge(last);
  if (then === null) return null;
  const sc = grindScale(setup);
  const { k } = learnSlope(pool, sc);
  const { drift } = learnDrift(pool, sc, k, target);
  if (!drift) return null;
  const rest = restDays(methodId);
  const cap = sc.range ? sc.range * 0.06 : sc.unit * 4;
  const move = clamp(drift * (Math.max(today, rest) - Math.max(then, rest)), -cap, cap);
  let out = roundTo(fromCoarse(coarse(g, sc) + move, sc), sc.res);
  if (sc.min !== null) out = clamp(out, sc.min, sc.max);
  if (Math.abs(out - g) < sc.res / 2) return null;
  const fresher = last.params.roasted !== coffee.roast_date && today < then;
  return { grind: out, delta: Math.round((out - g) * 1000) / 1000, why: fresher ? 'fresher' : 'older' };
}

const RATIO = { out: { step: 0.25, min: 1.5, max: 3.5 }, water: { step: 1, min: 12, max: 18 } };

// Nouveau ratio : plus long (+1) ou plus court (−1), arrondi au gramme. null si hors des bornes raisonnables.
function shiftRatio(method, params, sign) {
  if ((method.base || method.id) === 'm-coldbrew') return null;
  const R = RATIO[method.ratio];
  const r = ratioOf(method, params);
  const dose = num(params.dose);
  if (!r || !dose) return null;
  const nr = clamp(Math.round((r + sign * R.step) / R.step) * R.step, R.min, R.max);
  if (Math.abs(nr - r) < R.step / 2) return null;
  const key = method.ratio === 'out' ? 'out' : 'water';
  return { key, value: Math.round(dose * nr), ratio: nr };
}

// method, params de la tasse, taste {acidity…}, target [lo, hi] ou null, setup, fresh (voir freshness),
// learn = { history: tasses de ce café et cette méthode sur ce poste, la plus récente d'abord (celle-ci incluse),
//           pool: tasses de cette méthode sur ce poste, tous cafés }.
// Renvoie { kind: 'grind' | 'ratio' | 'prep' | null, grind, change: { key, value }, title, text, basis }.
export function nextAdvice(method, params, taste, target, setup, fresh = null, learn = {}) {
  const a = baseAdvice(method, params, taste || {}, target, setup, { ...learn, fresh });
  // Café au lait ou au tonic, extraction bonne : c'est la quantité ajoutée qu'on règle.
  const add = a.kind === null ? nextAmount(params) : null;
  if (add) {
    const less = add.value < add.was;
    const d = fr(Math.abs(add.value - add.was), 1);
    const what = add.key === 'milk' ? (less ? t('Un peu moins de lait') : t('Un peu plus de lait')) : less ? t('Un peu moins de tonic') : t('Un peu plus de tonic');
    const why = less ? t('Le café était trop discret : avec {g} g de moins, il ressort mieux.', { g: d }) : t('Le café prenait toute la place : {g} g de plus l’adoucissent.', { g: d });
    return { kind: 'add', change: { key: add.key, value: add.value }, was: add.was, grind: a.grind, title: what, text: a.grind !== null ? `${why} ${t('Garde la mouture à {g}.', { g: fr(a.grind, 2) })}` : why };
  }
  const hint = freshHint(fresh, method, a);
  if (hint) a.text = `${a.text} ${hint}`;
  return a;
}

function baseAdvice(method, params, taste, target, setup, learn) {
  const sc = grindScale(setup);
  const g = num(params?.grind);
  const secs = num(params?.[method?.clock]);
  const sour = (taste.acidity ?? -1) >= 4;
  const bitter = (taste.bitterness ?? -1) >= 4 || (taste.astringency ?? -1) >= 4;
  const thin = (taste.body ?? 9) <= 1;
  const heavy = (taste.body ?? -1) >= 5;
  const timed = !!(target && secs !== null && method?.clock === 'time');
  const speed = timed ? (secs < target[0] ? 'fast' : secs > target[1] ? 'slow' : 'ok') : null;
  const none = (text) => ({ kind: null, grind: g, text, title: '' });

  // 1. Acide et amer à la fois : la mouture n'y est pour rien, l'eau passe mal à travers la galette.
  if (sour && bitter) return { kind: 'prep', grind: g, title: t('Soigne la préparation'), text: t('Acide et amer à la fois : l’extraction est inégale. Garde les réglages ; répartis bien la mouture et tasse bien à plat.') };

  // 2. Temps hors de la cible : la mouture d'abord, calculée sur les dernières tasses.
  if (speed === 'fast' || speed === 'slow') {
    const why = speed === 'slow' ? t('{time}, trop lent', { time: fmtTime(secs) }) : t('{time}, trop rapide', { time: fmtTime(secs) });
    return grindMove(speed === 'slow' ? 'coarser' : 'finer', why, method, params, target, sc, learn);
  }

  // 3. Temps bon (ou méthode sans cible) : la dégustation choisit entre ratio et mouture.
  if (sour) {
    // Espresso dans la cible : on allonge la tasse. Sans cible (filtre, piston…) : on moud plus fin.
    if (speed === 'ok') {
      const r = shiftRatio(method, params, +1);
      if (r) return ratioMove(r, method, t('Acide'), t('une tasse plus longue extrait davantage et adoucit l’acidité'));
    }
    return grindMove('finer', t('Acide'), method, params, target, sc, learn);
  }
  if (bitter) {
    if (speed === 'ok') {
      const r = shiftRatio(method, params, -1);
      if (r) return ratioMove(r, method, t('Amer'), t('une tasse plus courte extrait moins et retire l’amertume'));
    }
    if (heavy && speed === null) {
      const r = shiftRatio(method, params, +1);
      if (r) return ratioMove(r, method, t('Amer et très corsé'), t('un peu plus d’eau allège la tasse'));
    }
    return grindMove('coarser', t((taste.bitterness ?? 0) >= 4 ? 'Amer' : 'Astringent'), method, params, target, sc, learn);
  }
  // Mesure du réfractomètre, sans défaut de goût signalé : sous-extrait → extraire plus, sur-extrait → moins.
  const x = extraction(method, params);
  if (x && x.status !== 'ok' && speed !== 'fast' && speed !== 'slow') {
    const why = t(x.status === 'under' ? 'Extraction {ey} %, sous-extraite' : 'Extraction {ey} %, sur-extraite', { ey: fr(x.ey, 1) });
    if (speed === 'ok') {
      const r = shiftRatio(method, params, x.status === 'under' ? +1 : -1);
      if (r) return ratioMove(r, method, why, t(x.status === 'under' ? 'une tasse plus longue extrait davantage' : 'une tasse plus courte extrait moins'));
    }
    return grindMove(x.status === 'under' ? 'finer' : 'coarser', why, method, params, target, sc, learn);
  }
  if (thin) {
    const r = shiftRatio(method, params, -1);
    if (r) return ratioMove(r, method, t('Tasse plate'), t('moins d’eau pour le même café donne plus de corps'));
  }
  // 4. Rien à redire : en espresso, on vérifie quand même que l'apprentissage ne propose pas mieux.
  if (speed === 'ok') return none(`${t('Rien à changer.')} ${t('{time}, dans la cible {lo}–{hi} s.', { time: fmtTime(secs), lo: target[0], hi: target[1] })}`);
  return none(t('Rien à changer.'));
}

function grindMove(dir, why, method, params, target, sc, learn) {
  const g = num(params?.grind);
  const effect = t(dir === 'coarser' ? 'une mouture plus grosse adoucit la tasse' : 'une mouture plus fine donne plus de corps et de douceur');
  if (g === null) return { kind: 'grind', dir, grind: null, title: t(dir === 'coarser' ? 'Ouvre la mouture d’un cran' : 'Affine la mouture d’un cran'), text: t('{why} : {effect}.', { why, effect }) };
  // Écart maximal d'une fois sur l'autre : 5 % de la plage du moulin (ou 4 pas), pour ne jamais sur-corriger.
  // Café au repos : il dégaze, les tasses varient d'un jour à l'autre ; on corrige deux fois moins fort.
  const resting = learn.fresh?.phase === 'rest';
  const maxMove = Math.max(sc.res, (sc.range ? sc.range * 0.05 : sc.unit * 4) * (resting ? 0.5 : 1));
  let c = coarse(g, sc);
  let basis = 0;
  const timed = target && method?.clock === 'time' && num(params?.time) !== null;
  if (timed) {
    const { k, n } = learnSlope(learn.pool || [], sc);
    const hist = learn.history?.length ? sameBag(learn.history) : [{ params }];
    const { drift } = learnDrift(learn.pool || [], sc, k, target);
    const ideal = idealGrind(hist, target, k, sc, num(params.out), { drift, now: brewAge(hist[0]) });
    if (ideal) {
      c = coarse(g, sc) + clamp(ideal.c - coarse(g, sc), -maxMove, maxMove);
      basis = ideal.used;
    }
    // L'apprentissage peut contredire la dégustation du jour : on garde au moins un cran dans le bon sens.
    const minStep = sc.unit;
    if (dir === 'coarser' && c < coarse(g, sc) + minStep) c = coarse(g, sc) + minStep;
    if (dir === 'finer' && c > coarse(g, sc) - minStep) c = coarse(g, sc) - minStep;
    learn.k = k;
    learn.n = n;
  } else {
    // Sans chrono : un pas mesuré, plus large pour les méthodes douces (piston, filtre) que pour l'espresso.
    const full = sc.range ? sc.range * ((method?.base || method?.id) === 'm-espresso' ? 0.01 : 0.03) : sc.unit;
    const step = Math.max(sc.res, resting ? full / 2 : full);
    c += dir === 'coarser' ? step : -step;
  }
  let grind = roundTo(fromCoarse(c, sc), sc.res);
  if (sc.min !== null) grind = clamp(grind, sc.min, sc.max);
  if (grind === g) return { kind: null, grind: g, title: '', text: t('Rien à changer.') };
  const title = dir === 'coarser' ? t('Ouvre la mouture à {g}', { g: fr(grind, 2) }) : t('Affine la mouture à {g}', { g: fr(grind, 2) });
  const text = timed && basis > 1 ? `${t('{why} : {effect}.', { why, effect })} ${t('Calculé sur tes {n} dernières tasses de ce paquet.', { n: basis })}` : t('{why} : {effect}.', { why, effect });
  return { kind: 'grind', dir, grind, title, text, basis };
}

function ratioMove(r, method, why, effect) {
  const label = `1:${fr(r.ratio, 2)}`;
  const amount = r.key === 'out' ? t('{g} g en tasse', { g: fr(r.value, 0) }) : t('{g} g d’eau', { g: fr(r.value, 0) });
  return {
    kind: 'ratio',
    grind: null,
    change: { key: r.key, value: r.value },
    ratio: r.ratio,
    title: t('Passe au ratio {r} ({amount})', { r: label, amount }),
    text: `${t('{why} : {effect}.', { why, effect })} ${t('La mouture ne bouge pas.')}`,
  };
}

// Ce que l'âge du café change au réglage : trop frais il dégaze (tasses irrégulières), en vieillissant il coule plus vite.
function freshHint(fresh, method, a) {
  if (!fresh) return '';
  if (fresh.phase === 'rest') return t('Café torréfié il y a {n} j : il dégaze encore et les tasses varient d’un jour à l’autre, la correction est donc réduite de moitié.', { n: fresh.days });
  if (fresh.phase === 'old' && (a.dir === 'finer' || (method?.clock === 'time' && a.kind === null))) return t('À {n} j, le café coule plus vite en vieillissant : affiner peu à peu est normal.', { n: fresh.days });
  return '';
}

// Mouture de départ d'un café nouveau sur ce poste : médiane des recettes validées des autres cafés (même
// méthode), à défaut des dernières tasses dans la cible. null si le poste n'a encore rien appris.
export function learnedStart(d, setup, methodId, coffeeId) {
  const med = (xs) => {
    const s = xs.filter((x) => x !== null).sort((a, b) => a - b);
    return s.length ? (s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2) : null;
  };
  const coffees = (rows) => new Set(rows.filter((r) => num(r.params?.grind) !== null).map((r) => r.coffee_id)).size;
  const okRows = d.recipes.filter((r) => r.setup_id === setup?.id && r.method_id === methodId && r.coffee_id !== coffeeId && r.status === 'ok');
  let g = med(okRows.map((r) => num(r.params?.grind)));
  let n = coffees(okRows);
  if (g === null) {
    const m = methodOf(methodId);
    const tgt = m?.target;
    const good = d.brews.filter((b) => b.setup_id === setup?.id && b.method_id === methodId && b.coffee_id !== coffeeId && (!tgt || (num(b.params?.time) >= tgt[0] && num(b.params?.time) <= tgt[1]))).slice(0, 10);
    g = med(good.map((b) => num(b.params?.grind)));
    n = coffees(good);
  }
  if (g === null) return null;
  return { grind: roundTo(g, grindScale(setup).res), n };
}

// Réglages de départ proposés par la communauté (lignes de community_settings) : le même café en priorité, sinon
// le même moulin tous cafés confondus. Renvoie { params, note, scope, households } ou null.
export function communityStart(rows, method, setup, base = {}) {
  const r = (rows || []).find((x) => x.scope === 'coffee') || (rows || []).find((x) => x.scope === 'grinder');
  if (!r || r.grind === null || r.grind === undefined) return null;
  const sc = grindScale(setup);
  const params = { ...base, grind: roundTo(Number(r.grind), sc.res) };
  const dose = num(params.dose);
  const ratio = Number(r.ratio);
  if (dose && ratio > 0) params[method.ratio === 'out' ? 'out' : 'water'] = Math.round(dose * ratio);
  const note = r.scope === 'coffee' ? t('Réglage de la communauté : {n} foyers avec ce moulin et ce café.', { n: r.households }) : t('Réglage de la communauté : {n} foyers avec ce moulin.', { n: r.households });
  return { params, note, scope: r.scope, households: r.households };
}
