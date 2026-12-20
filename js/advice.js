// Conseil pour la tasse suivante : mouture apprise sur les tasses enregistrées, ou ratio, ou préparation.
//
// Mouture. Sur une plage où l'on règle un espresso, le temps d'extraction varie à peu près linéairement avec la
// mouture : t ≈ a − k·c, où c est la « grosseur » (le chiffre du moulin, retourné si un chiffre plus haut donne
// plus fin) et k le nombre de secondes gagnées par cran plus fin. k dépend du moulin : on le mesure sur les tasses
// du poste (pente calculée café par café, puis mise en commun), en partant d'une valeur standard tant qu'il y a
// peu de tasses. Le réglage idéal est celui qui ramène chacune des dernières tasses au milieu de la cible ; on
// fait la moyenne de ces estimations, les plus récentes comptant le plus.
//
// Ratio. Quand le temps est bon, c'est la dégustation qui décide : acide → tasse plus longue, amer ou plate →
// plus courte. Acide et amer à la fois : extraction inégale, on garde les réglages et on soigne la préparation.
import { num, fr, fmtTime, fmtRatio, ratioOf, methodOf, extraction } from './model.js';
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
export function idealGrind(history, target, k, sc, out) {
  const T = (target[0] + target[1]) / 2;
  let sw = 0;
  let sc2 = 0;
  let used = 0;
  history.slice(0, 5).forEach((b, i) => {
    const g = num(b.params?.grind);
    const tm = timeAt(b, out);
    if (g === null || tm === null) return;
    const w = 0.6 ** i;
    sc2 += w * (coarse(g, sc) + (tm - T) / k);
    sw += w;
    used++;
  });
  if (!sw) return null;
  return { c: sc2 / sw, used };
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
  const a = baseAdvice(method, params, taste || {}, target, setup, learn);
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
  const maxMove = Math.max(sc.res, sc.range ? sc.range * 0.05 : sc.unit * 4);
  let c = coarse(g, sc);
  let basis = 0;
  const timed = target && method?.clock === 'time' && num(params?.time) !== null;
  if (timed) {
    const { k, n } = learnSlope(learn.pool || [], sc);
    const hist = learn.history?.length ? learn.history : [{ params }];
    const ideal = idealGrind(hist, target, k, sc, num(params.out));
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
    const step = sc.range ? Math.max(sc.res, sc.range * ((method?.base || method?.id) === 'm-espresso' ? 0.01 : 0.03)) : sc.unit;
    c += dir === 'coarser' ? step : -step;
  }
  let grind = roundTo(fromCoarse(c, sc), sc.res);
  if (sc.min !== null) grind = clamp(grind, sc.min, sc.max);
  if (grind === g) return { kind: null, grind: g, title: '', text: t('Rien à changer.') };
  const title = dir === 'coarser' ? t('Ouvre la mouture à {g}', { g: fr(grind, 2) }) : t('Affine la mouture à {g}', { g: fr(grind, 2) });
  const text = timed && basis > 1 ? `${t('{why} : {effect}.', { why, effect })} ${t('Calculé sur tes {n} dernières tasses de ce café.', { n: basis })}` : t('{why} : {effect}.', { why, effect });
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
  if (fresh.phase === 'rest') return t('Café torréfié il y a {n} j : il dégaze encore et les tasses varient d’un jour à l’autre, corrige par petites touches.', { n: fresh.days });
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
