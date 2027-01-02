// Tests sans dépendance : `node tests/run.js`
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  num, fr, parseTime, fmtTime, timeInput, ratioOf, fmtRatio, summary, headline, methodOf, startingPoint,
  similarRoaster, coffeeMatch, closestCoffee, cleanTaste, cleanParams, tasteLine, targetOf, METHODS, TASTE, setCustomMethods, allMethods, defaultsOf, findGear, gearSuggest, gearSearch, gearLabel, splitGear, brandOnly, sameGear, guessGear,
  costPerCup, money, cleanBlend, blendLine, blendTotal, stars, ratingAverage, extraction, extractionLine, tdsRange, freshness, freshLine, stockLeft, stockState, tasteAverage,
} from '../js/model.js';
import { radar, ratedCount } from '../js/radar.js';
import { bandsOf, profileOf, pumpDetector, pumpQuality, MIN_QUALITY } from '../js/pump.js';
import { nextAdvice, grindScale, learnSlope, priorSlope, learnedStart, communityStart, learnDrift, ageAdjust, brewAge, sameBag } from '../js/advice.js';
import { careOf, careCount, careDue, careRate, careFrom, hasCare } from '../js/care.js';
import { searchCoffees, searchBrews } from '../js/search.js';
import { evolution } from '../js/charts.js';
import { readBackup, planRestore } from '../js/backup.js';
import { computeStats, yearHeatmap, monthlySpend, brewCost } from '../js/stats.js';
import { caffeineMg } from '../js/caffeine.js';
import { planReminders } from '../js/reminders.js';
import { sharePayload, shareLink, readShare, importParams, cafeCode, readCafe } from '../js/share.js';
import { cleanFlavors, flavorLine, flavorCounts } from '../js/flavors.js';
import { VERSION } from '../js/version.js';
import { CHANGELOG, newsSince, isNewer } from '../js/changelog.js';
import { defaultSteps, stepsOf, stepLabel, stepAt, scaleParams } from '../js/steps.js';
import { drinkName, drinkLine, autoName, isAuto, renamed, shortName, cleanDrink, nextAmount, iceOf, milkChoices, startAmount } from '../js/drink.js';
import { brewsCsv, coffeesCsv, pdfText } from '../js/export.js';
import { setLang, t as tr, tn, lang } from '../js/i18n.js';
import EN from '../js/lang/en.js';
import { allKeys } from './i18n-keys.js';
import { SECTIONS as PRIVACY } from '../js/privacy.js';

setLang('fr'); // les tests de logique sont écrits en français
import { parseLabel } from '../js/label.js';
import { parseScale } from '../js/scale.js';
import { installOffer, installTarget, DAY } from '../js/install.js';
import { thumbSize } from '../js/photo.js';

let n = 0;
const t = (name, fn) => {
  fn();
  n++;
  console.log('ok  ' + name);
};

t('tous les fichiers js/ sont syntaxiquement valides', () => {
  const dir = new URL('../js/', import.meta.url);
  for (const f of readdirSync(dir).filter((x) => x.endsWith('.js'))) {
    execFileSync(process.execPath, ['--check', fileURLToPath(new URL(f, dir))], { stdio: 'pipe' });
  }
});

t('nombres à la française', () => {
  assert.equal(num('18,5'), 18.5);
  assert.equal(num(''), null);
  assert.equal(fr(18.5), '18,5');
  assert.equal(fr(18), '18');
});

t('temps : saisie et affichage', () => {
  assert.equal(parseTime('32'), 32);
  assert.equal(parseTime('4:00'), 240);
  assert.equal(parseTime('1m30'), 90);
  assert.equal(parseTime(''), null);
  assert.equal(fmtTime(32), '32 s');
  assert.equal(fmtTime(240), '4:00');
  assert.equal(timeInput(90), '1:30');
});

t('ratio et titres de recette', () => {
  const esp = methodOf('m-espresso');
  const pis = methodOf('m-piston');
  assert.equal(fmtRatio(ratioOf(esp, { dose: 18, out: 36 })), '1:2');
  assert.equal(fmtRatio(ratioOf(pis, { dose: 30, water: 480 })), '1:16');
  assert.equal(headline(esp, { dose: 18, out: 36 }), '18 g → 36 g');
  assert.equal(headline(pis, { dose: 30, water: 480 }), '30 g · 480 g d’eau');
  assert.equal(summary(esp, { dose: 18, out: 36, grind: 18.5, time: 32 }, 'DF54'), '18 → 36 g · DF54 18,5 · 32 s');
  assert.equal(summary(pis, { dose: 30, water: 480, steep: 240 }, 'DF54'), '30 g / 480 g · 4:00');
});

t('âge du café : dérive mesurée, nouveau paquet, repos', () => {
  const esp = methodOf('m-espresso');
  const setup = { id: 'S', grind_stepless: true, grind_min: 0, grind_max: 90, coarser_up: true };
  const sc = grindScale(setup);
  const tgt = [25, 33];
  const day = (d) => new Date(Date.UTC(2026, 10, 1 + d, 8)).toISOString();
  const b = (age, grind, time, roasted = '2026-11-01', coffee = 'A') => ({ id: `${roasted}-${age}`, coffee_id: coffee, method_id: 'm-espresso', setup_id: 'S', brewed_at: new Date(Date.parse(`${roasted}T08:00:00Z`) + age * 86400000).toISOString(), params: { dose: 18, out: 36, grind, time, roasted } });
  // Paquet 1 : toujours dans la cible, mais il faut affiner de 0,1 par jour en vieillissant.
  const pool = [b(22, 18.8, 29), b(18, 19.2, 29), b(14, 19.6, 29), b(10, 20, 29)];
  assert.equal(brewAge(pool[0]), 22);
  assert.equal(brewAge({ params: { grind: 1 }, brewed_at: day(3) }), null); // ancienne tasse : paquet inconnu
  const { k } = learnSlope(pool, sc);
  const dr = learnDrift(pool, sc, k, tgt);
  assert.equal(dr.n, 4);
  assert.ok(Math.abs(dr.drift + 0.1) < 1e-9, `dérive ${dr.drift}`);
  // Trop peu de recul (moins d'une semaine) : on ne devine pas.
  assert.equal(learnDrift(pool.slice(0, 2), sc, k, tgt).drift, 0);
  // Les tasses du repos ne comptent pas : elles dégazent.
  assert.equal(learnDrift([b(6, 25, 29), b(4, 30, 29), b(2, 35, 29), b(1, 40, 29)], sc, k, tgt).drift, 0);
  // Le café a vieilli de 6 jours depuis la dernière tasse : la recette est affinée d'avance.
  const coffee = { id: 'A', roast_date: '2026-11-01' };
  const old = ageAdjust(18.8, pool, coffee, 'm-espresso', setup, tgt, new Date(2026, 10, 29, 9));
  assert.deepEqual([old.grind, old.why], [18.2, 'older']);
  // Même jour que la dernière tasse : rien à recaler.
  assert.equal(ageAdjust(18.8, pool, coffee, 'm-espresso', setup, tgt, new Date(2026, 10, 23, 9)), null);
  // Piston (temps d'infusion fixé, pas de chrono d'écoulement) : pas de recalage.
  assert.equal(ageAdjust(18.8, pool, coffee, 'm-piston', setup, tgt, new Date(2026, 10, 29, 9)), null);
  // Nouveau paquet, torréfié le 25 : on repart plus gros. Le repos compte comme sa fin (7 j).
  const fresh = { id: 'A', roast_date: '2026-11-25' };
  const nb = ageAdjust(18.8, pool, fresh, 'm-espresso', setup, tgt, new Date(2026, 10, 27, 9));
  assert.deepEqual([nb.grind, nb.why], [20.3, 'fresher']);
  // Première tasse du nouveau paquet : l'apprentissage ne repart que de ce paquet.
  const first = b(2, 20.3, 38, '2026-11-25');
  const hist = [first, ...pool];
  assert.deepEqual(sameBag(hist), [first]);
  // Tasse d'avant le suivi des paquets, faite après la torréfaction du paquet en cours : elle en fait partie.
  const legacy = { ...pool[0], params: { ...pool[0].params, roasted: undefined }, brewed_at: '2026-11-26T08:00:00Z' };
  assert.deepEqual(sameBag([first, legacy, pool[1]]), [first, legacy]);
  const both = nextAdvice(esp, first.params, {}, tgt, setup, null, { pool: hist, history: hist });
  const alone = nextAdvice(esp, first.params, {}, tgt, setup, null, { pool: hist, history: [first] });
  assert.equal(both.grind, alone.grind);
  assert.equal(both.dir, 'coarser');
  // Café au repos : la correction est réduite de moitié, et le message le dit.
  const normal = nextAdvice(esp, { dose: 18, out: 36, time: 60, grind: 20 }, {}, tgt, setup);
  const resting = nextAdvice(esp, { dose: 18, out: 36, time: 60, grind: 20 }, {}, tgt, setup, { phase: 'rest', days: 3 });
  assert.equal(normal.grind, 24.5);
  assert.equal(resting.grind, 22.3);
  assert.match(resting.text, /réduite de moitié/);
});

t('chrono au bruit de la pompe : vibrante, rotative, purge, voix', () => {
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5) * 2;
  const noisy = (base) => base.map((v) => v + rnd() * 2.5);
  const ambient = Array.from({ length: 24 }, (_, b) => -78 + b * 0.3);
  // Vibrante : gros bourdonnement dans les graves (50 Hz et multiples). Rotative : souffle large et discret.
  const vib = ambient.map((v, b) => (b < 8 ? v + 30 - b * 2 : v + 8));
  const rot = ambient.map((v) => v + 7);
  const voice = ambient.map((v, b) => (b >= 12 && b <= 18 ? v + 25 : v));
  // Scénario : liste de [son, durée ms] ; renvoie les événements du détecteur.
  const run = (pump, script, opts) => {
    const ref = { pump: profileOf([pump, pump]), ambient: profileOf([ambient]) };
    const d = pumpDetector(ref, opts);
    const ev = [];
    let t0 = 0;
    for (const [snd, ms] of script) {
      for (let x = 0; x < ms; x += 50) {
        const e = d.push(noisy(snd), t0 + x);
        if (e) ev.push(e);
      }
      t0 += ms;
    }
    return ev;
  };
  // Vibrante, avec préinfusion pulsée (1 s / 1,5 s de pause / 1 s) puis 24 s d'extraction.
  const e1 = run(vib, [[ambient, 2000], [vib, 1000], [ambient, 1500], [vib, 25000], [ambient, 2000]], { preinfMs: 3000 });
  assert.deepEqual(e1.map((e) => e.type), ['start', 'stop']);
  assert.ok(Math.abs(e1[0].at - 2000) <= 100, `départ ${e1[0].at}`);
  assert.ok(Math.abs(e1[1].at - 29500) <= 100, `arrêt ${e1[1].at}`);
  // Rotative discrète (+7 dB) : détectée aussi.
  const e2 = run(rot, [[ambient, 1500], [rot, 28000], [ambient, 2000]]);
  assert.deepEqual(e2.map((e) => e.type), ['start', 'stop']);
  assert.ok(Math.abs((e2[1].at - e2[0].at) / 1000 - 28) <= 0.2);
  // Purge du groupe (2 s) avant la tasse : oubliée, la vraie tasse est chronométrée.
  const e3 = run(vib, [[ambient, 1000], [vib, 2000], [ambient, 3000], [vib, 27000], [ambient, 2000]]);
  assert.deepEqual(e3.map((e) => e.type), ['start', 'cancel', 'start', 'stop']);
  assert.ok(Math.abs((e3[3].at - e3[2].at) / 1000 - 27) <= 0.2);
  // Quelqu'un parle à côté : pas de départ.
  assert.deepEqual(run(vib, [[ambient, 1000], [voice, 5000], [ambient, 1000]]), []);
  // Netteté de l'empreinte.
  assert.ok(pumpQuality(vib, ambient) >= MIN_QUALITY && pumpQuality(rot, ambient) >= MIN_QUALITY);
  assert.ok(pumpQuality(ambient.map((v) => v + 1), ambient) < MIN_QUALITY);
  // Bandes : un pic à 50 Hz tombe dans les premières bandes.
  const spec = new Float32Array(2048).fill(-100);
  spec[4] = -20; // 4 × 11,7 Hz ≈ 47 Hz
  const bands = bandsOf(spec, 48000, 4096);
  assert.equal(bands.length, 24);
  assert.ok(bands.indexOf(Math.max(...bands)) <= 2);
});

t('temps au dixième de seconde', () => {
  assert.equal(parseTime('27,4'), 27.4);
  assert.equal(parseTime('27.46'), 27.5);
  assert.equal(parseTime('1:05,3'), 65.3);
  assert.equal(parseTime('4:00'), 240);
  assert.equal(parseTime(28), 28);
  assert.match(fmtTime(27.4), /^27[.,]4 s$/);
  assert.equal(fmtTime(28), '28 s');
  assert.match(fmtTime(65.3), /^1:05[.,]3$/);
  assert.equal(fmtTime(240), '4:00');
  assert.match(timeInput(27.4), /^27[.,]4$/);
});

t('catalogue : tolérance aux mots oubliés et aux fautes de frappe', () => {
  const C = [
    ['machine', 'Lelit', 'Anna'], ['machine', 'Lelit', 'Anna PL41EM'], ['machine', 'De’Longhi', 'Magnifica Evo'], ['machine', 'De’Longhi', 'Magnifica S'],
    ['machine', 'De’Longhi', 'Magnifica Plus'], ['grinder', 'DF', 'DF54'], ['grinder', 'DF', 'DF64'], ['grinder', 'Eureka', 'Mignon Specialità'], ['machine', 'Nespresso', 'U'],
  ].map(([kind, brand, model], i) => ({ id: `g${i}`, kind, brand, model, verified: true }));
  const s = (kind, x) => gearSuggest(C, kind, x)?.model ?? null;
  assert.equal(s('machine', 'Lelit PL41EM'), 'Anna PL41EM'); // mot oublié
  assert.equal(s('machine', 'PL41EM'), 'Anna PL41EM');
  assert.equal(s('machine', 'Magnica evo'), 'Magnifica Evo'); // faute de frappe
  assert.equal(s('grinder', 'Mignon Specilita'), 'Mignon Specialità');
  assert.equal(s('machine', 'Nespreso U'), 'U');
  assert.equal(s('machine', 'Magnifica'), null); // plusieurs modèles possibles : pas de choix à sa place
  assert.equal(s('machine', 'Lelit'), null); // la marque seule
  assert.equal(s('machine', 'Ma machine perso'), null);
  assert.equal(s('grinder', 'DF54'), null); // nom exact : pas de suggestion
});

t('catalogue : mots de gamme en trop (« LatteGo 2200 »)', () => {
  const C = [['Philips', 'Série 2200'], ['Philips', 'Série 3200'], ['Philips', '4300 Series LatteGo'], ['De’Longhi', 'La Specialista'], ['De’Longhi', 'La Specialista Arte']]
    .map(([brand, model], i) => ({ id: `g${i}`, kind: 'machine', brand, model, verified: true }));
  const names = (x) => gearSearch(C, 'machine', x).map((g) => g.model);
  assert.deepEqual(names('Philips LatteGo 2200'), ['Série 2200']);
  assert.deepEqual(names('Philips 2200 series'), ['Série 2200']);
  assert.deepEqual(names('LatteGo'), ['4300 Series LatteGo']); // seul, le mot compte
  assert.equal(names('Delonghi La Specialista')[0], 'La Specialista');
  assert.equal(gearSuggest(C, 'machine', 'Philips LatteGo 2200')?.model, 'Série 2200');
  assert.equal(gearSuggest(C, 'machine', 'Philips LatteGo'), C[2]);
  assert.equal(gearSuggest(C, 'machine', 'Machine expresso'), null);
  // Références, ordre des mots, fautes, lettres inversées, mot inconnu du catalogue.
  assert.equal(names('EP2231/40')[0], 'Série 2200');
  assert.equal(gearSuggest(C, 'machine', 'EC9335.M')?.model, 'La Specialista');
  assert.equal(names('specialista delongi')[0], 'La Specialista');
  assert.equal(names('Specailista')[0], 'La Specialista');
  assert.equal(names('Specialista rouge 2022')[0], 'La Specialista'); // l’année ne compte pas
  assert.equal(names('De’Longhi Specialista rouge')[0], 'La Specialista');
  assert.deepEqual(names('Philips 9999'), [], 'la marque seule ne suffit pas');
  assert.deepEqual(names('Cecotec'), []);
});

t('méthode V60 : champs du pour-over, étapes guidées', () => {
  const m = methodOf('m-v60');
  assert.equal(m.name, 'V60');
  assert.deepEqual(m.fields, methodOf('m-pourover').fields);
  assert.equal(defaultsOf('m-v60').bloom, 45);
  const st = defaultSteps(m, { dose: 15, water: 250, bloom: 45, pours: 3 });
  assert.deepEqual(st.map((x) => x.key), ['bloom', 'pour', 'pour', 'serve']);
  assert.equal(st[1].at, 45);
});

t('étiquettes : cinq vrais paquets photographiés, champs reconnus', () => {
  // tests/labels.json : lignes lues par ocr.js sur de vraies photos (texte et place seulement).
  const all = JSON.parse(readFileSync(new URL('./labels.json', import.meta.url), 'utf8'));
  for (const [name, { lines, expect }] of Object.entries(all)) assert.deepEqual(parseLabel('', [], new Date('2026-12-29'), lines), expect, name);
  // Torréfacteur déjà connu du foyer : repris tel quel, et le nom du café ne change pas.
  const g = parseLabel('', [{ name: 'La Fumisterie' }], new Date(), all.ganache.lines);
  assert.equal(g.roaster, 'La Fumisterie');
  assert.equal(g.name, 'Ganache');
  // Conseils de conservation et arômes ne sont pas des procédés ; formats au choix : pas de poids deviné.
  assert.equal(parseLabel('Rwanda\nCaramel, miel\nA conserver dans un endroit sec').process, undefined);
  // Plusieurs procédés, et « semi-lavé » seul.
  assert.equal(parseLabel('Colombie\nLavé, fermentation anaérobie').process, 'Lavé, Anaérobie');
  assert.equal(parseLabel('Brésil\nProcédé : semi-lavé').process, 'Semi-lavé');
  assert.equal(parseLabel('Mexique Chiapas\n250g 500g 1kg').bag_weight, undefined);
  assert.equal(parseLabel('Mexique Chiapas\nPoids net 250 g').bag_weight, 250);
});

t('nouveautés : la version publiée est décrite, en deux langues ; seules les versions pas encore vues', () => {
  assert.equal(CHANGELOG[0].v, VERSION, 'js/changelog.js : décrire la nouvelle version');
  for (const r of CHANGELOG) for (const l of ['fr', 'en']) assert.ok(r[l].title && r[l].notes.length, `${r.v} ${l}`);
  assert.deepEqual(newsSince('2.34.0', '2.35.0').map((r) => r.v), ['2.35.0', '2.34.1']);
  assert.deepEqual(newsSince('2.35.0', '2.35.0'), []);
  assert.ok(isNewer('2.100.0', '2.35.9') && !isNewer('2.35.0', '2.35.0'));
});

t('conseil : le temps d’abord, puis la dégustation choisit entre ratio et mouture', () => {
  const esp = methodOf('m-espresso');
  const df54 = { coarser_up: true, grind_step: 0.5 }; // ancien poste, sans plage
  const tgt = [25, 33];
  // temps bon, amer : tasse plus courte, mouture inchangée
  let a = nextAdvice(esp, { dose: 18, out: 36, time: 30, grind: 18 }, { bitterness: 4 }, tgt, df54);
  assert.equal(a.kind, 'ratio');
  assert.deepEqual(a.change, { key: 'out', value: 32 });
  assert.match(a.title, /Passe au ratio 1:1,75 \(32 g en tasse\)/);
  assert.match(a.text, /La mouture ne bouge pas/);
  // temps bon, acide : tasse plus longue
  a = nextAdvice(esp, { dose: 18, out: 36, time: 30, grind: 18 }, { acidity: 4 }, tgt, df54);
  assert.deepEqual([a.kind, a.change.value, a.ratio], ['ratio', 41, 2.25]);
  // ratio déjà au plus long : on affine d'un cran
  a = nextAdvice(esp, { dose: 18, out: 63, time: 30, grind: 18 }, { acidity: 5 }, tgt, df54);
  assert.deepEqual([a.kind, a.dir, a.grind], ['grind', 'finer', 17.5]);
  // sens du moulin inversé
  a = nextAdvice(esp, { time: 30, grind: 18 }, { acidity: 4 }, tgt, { coarser_up: false, grind_step: 1 });
  assert.equal(a.grind, 19);
  // trop lent : mouture calculée (26 s d'écart, 6 s par unité, limité à 4 crans)
  a = nextAdvice(esp, { time: 55, grind: 18 }, {}, tgt, df54);
  assert.deepEqual([a.kind, a.dir, a.grind], ['grind', 'coarser', 20]);
  assert.match(a.text, /trop lent/);
  // trop rapide : 9 s d'écart → 1,5 plus fin
  a = nextAdvice(esp, { time: 20, grind: 18 }, { sweetness: 5 }, tgt, df54);
  assert.deepEqual([a.dir, a.grind], ['finer', 16.5]);
  // dans la cible, rien à redire
  a = nextAdvice(esp, { time: 30, grind: 18 }, { bitterness: 2 }, tgt, df54);
  assert.equal(a.kind, null);
  assert.match(a.text, /dans la cible/);
  // acide et amer : préparation
  a = nextAdvice(esp, { time: 30, grind: 18 }, { bitterness: 4, acidity: 4 }, tgt, df54);
  assert.equal(a.kind, 'prep');
  assert.match(a.text, /inégale/);
  // piston : pas de cible ; acide → plus fin d'un pas large (3 % de la plage), plate → moins d'eau
  const range = { coarser_up: true, grind_min: 0, grind_max: 90 };
  assert.equal(nextAdvice(methodOf('m-piston'), { steep: 240, grind: 30 }, {}, null, range).kind, null);
  a = nextAdvice(methodOf('m-piston'), { dose: 30, water: 480, steep: 240, grind: 30 }, { acidity: 4 }, null, range);
  assert.deepEqual([a.dir, a.grind], ['finer', 27.5]);
  a = nextAdvice(methodOf('m-piston'), { dose: 30, water: 480, steep: 240, grind: 30 }, { body: 1 }, null, range);
  assert.deepEqual([a.kind, a.change], ['ratio', { key: 'water', value: 450 }]);
});

t('mouture : graduation du moulin et apprentissage sur les tasses', () => {
  const esp = methodOf('m-espresso');
  const df54 = { coarser_up: true, grind_min: 0, grind_max: 90 };
  const sc = grindScale(df54);
  assert.deepEqual([sc.range, sc.res], [90, 0.5]);
  assert.equal(grindScale({ grind_stepless: true, grind_step: 1 }).res, 0.1);
  assert.equal(grindScale({ grind_step: 1, grind_min: 1, grind_max: 30 }).res, 1);
  // stepless : le réglage tombe au dixième (11 s de trop, ~3,9 s par unité sur un 0–90)
  const stepless = { ...df54, grind_stepless: true };
  assert.equal(nextAdvice(esp, { time: 40, grind: 18 }, {}, [25, 33], stepless).grind, 20.8);
  // à crans de 1 : on reste sur un cran
  assert.equal(nextAdvice(esp, { time: 40, grind: 18 }, {}, [25, 33], { ...df54, grind_step: 1 }).grind, 21);
  // stepless, acide sans pouvoir allonger : au moins un demi-point plus fin
  assert.equal(nextAdvice(esp, { time: 30, grind: 18 }, { acidity: 4 }, [25, 33], stepless).grind, 17.5);
  // tasses du café A : plus fin → plus lent, 6 s par unité ; café B : même pente
  const b = (id, coffee, grind, time) => ({ id, coffee_id: coffee, brewed_at: id, params: { dose: 18, out: 36, grind, time } });
  const pool = [b('6', 'A', 16, 34), b('5', 'A', 17, 28), b('4', 'A', 18, 22), b('3', 'B', 20, 30), b('2', 'B', 21, 24), b('1', 'B', 22, 18)];
  const { k, n } = learnSlope(pool, sc);
  assert.equal(n, 4);
  assert.ok(k > 5 && k < 6, `pente apprise ${k}`);
  assert.equal(learnSlope([], sc).k, priorSlope(sc));
  // les trois tasses du café A pointent toutes vers ~16,8 : on y va (au demi-cran près)
  const history = pool.filter((x) => x.coffee_id === 'A');
  const a = nextAdvice(esp, history[0].params, {}, [25, 33], df54, null, { pool, history });
  assert.deepEqual([a.dir, a.grind], ['coarser', 17]);
  assert.match(a.text, /3 dernières tasses/);
  // jamais plus de 5 % de la plage d'un coup, et jamais hors de la graduation
  assert.equal(nextAdvice(esp, { time: 90, grind: 18 }, {}, [25, 33], df54).grind, 22.5);
  assert.equal(nextAdvice(esp, { time: 90, grind: 89 }, {}, [25, 33], df54).grind, 90);
});

t('mouture de départ d’un nouveau café : d’après les autres cafés du poste', () => {
  const d = {
    recipes: [
      { coffee_id: 'A', setup_id: 's', method_id: 'm-espresso', status: 'ok', params: { grind: 17 } },
      { coffee_id: 'B', setup_id: 's', method_id: 'm-espresso', status: 'ok', params: { grind: 18.4 } },
      { coffee_id: 'C', setup_id: 's', method_id: 'm-espresso', status: 'test', params: { grind: 25 } },
      { coffee_id: 'D', setup_id: 'autre', method_id: 'm-espresso', status: 'ok', params: { grind: 40 } },
    ],
    brews: [],
  };
  assert.deepEqual(learnedStart(d, { id: 's', grind_min: 0, grind_max: 90 }, 'm-espresso', 'N'), { grind: 17.5, n: 2 });
  assert.equal(learnedStart(d, { id: 's' }, 'm-piston', 'N'), null);
  const d2 = { recipes: [], brews: [{ coffee_id: 'A', setup_id: 's', method_id: 'm-espresso', params: { grind: 19, time: 29 } }, { coffee_id: 'A', setup_id: 's', method_id: 'm-espresso', params: { grind: 12, time: 50 } }] };
  assert.deepEqual(learnedStart(d2, { id: 's' }, 'm-espresso', 'N'), { grind: 19, n: 1 });
});

t('cible : celle de la recette, sinon celle de la méthode', () => {
  const esp = methodOf('m-espresso');
  assert.deepEqual(targetOf({ target_lo: 25, target_hi: 30 }, esp), [25, 30]);
  assert.deepEqual(targetOf({ target_lo: null }, esp), [25, 33]);
  assert.equal(targetOf(null, methodOf('m-piston')), null);
});

t('dégustation : 5 critères fixes, un curseur jamais touché n’est pas enregistré', () => {
  assert.equal(TASTE.length, 5);
  assert.deepEqual(cleanTaste({ acidity: 2, bitterness: undefined, body: null, sweetness: 0, autre: 3 }), { acidity: 2, sweetness: 0 });
  assert.deepEqual(cleanTaste({ body: 9 }), { body: 5 });
  assert.equal(tasteLine({ acidity: 2, sweetness: 4 }), 'Acidité 2 · Douceur 4');
});

t('paramètres saisis nettoyés pour la base', () => {
  const esp = methodOf('m-espresso');
  assert.deepEqual(cleanParams(esp, { dose: '18', out: '36,5', grind: '18,5', time: '32', temp: '', extra: 'x' }), { dose: 18, out: 36.5, grind: 18.5, time: 32 });
  assert.deepEqual(cleanParams(methodOf('m-aeropress'), { dose: 15, steep: '1:30', inverted: true, filter: ' papier ' }), { dose: 15, steep: 90, inverted: true, filter: 'papier' });
});

t('point de départ depuis un autre poste : mouture seulement si même moulin', () => {
  const d = {
    setups: [
      { id: 's1', name: 'Cuisine', grinder: 'DF54' },
      { id: 's2', name: 'Bureau', grinder: 'Niche Zero' },
      { id: 's3', name: 'Chalet', grinder: 'df54' },
    ],
    recipes: [{ id: 'r1', coffee_id: 'c1', method_id: 'm-espresso', setup_id: 's1', status: 'ok', params: { dose: 18, out: 36, grind: 18 }, updated_at: '2026-12-20' }],
  };
  const s = startingPoint(d, 'c1', 'm-espresso', d.setups[1]);
  assert.equal(s.from.name, 'Cuisine');
  assert.equal(s.params.grind, undefined);
  assert.equal(startingPoint(d, 'c1', 'm-espresso', d.setups[2]).params.grind, 18);
  assert.equal(startingPoint(d, 'c1', 'm-espresso', d.setups[0]), null);
});

t('torréfacteur au nom proche reconnu', () => {
  const r = [{ id: 'r1', name: 'Brûlerie de Pithecus' }];
  assert.equal(similarRoaster(r, 'Brulerie de Pitecus')?.id, 'r1');
  assert.equal(similarRoaster(r, 'Les Cafés Félix'), null);
  assert.equal(similarRoaster(r, 'La Brûlerie de Pithecus')?.id, 'r1');
});

t('méthodes : chaque champ du chrono fait partie de la méthode', () => {
  for (const m of METHODS) {
    assert.ok(m.fields.includes('dose'), m.name);
    if (m.clock) assert.ok(m.fields.includes(m.clock), m.name);
  }
});

t('migration Supabase : toutes les tables ont la sécurité par ligne', () => {
  const dir = new URL('../supabase/migrations/', import.meta.url);
  const sql = readdirSync(dir).map((f) => readFileSync(new URL(f, dir), 'utf8')).join('\n');
  const tables = [...sql.matchAll(/create table if not exists public\.(\w+)/g)].map((m) => m[1]);
  assert.ok(tables.length >= 8);
  for (const tb of tables) assert.match(sql, new RegExp(`alter table public\\.${tb} enable row level security`), tb);
});

t('étiquette : paquet français classique', () => {
  const r = parseLabel('LES CAFÉS FÉLIX\nBURUNDI\nKAYANZA - SHIKANKONI\n100% ARABICA\nProcédé : Lavé\nAltitude : 1800 m\nNotes : agrumes, thé noir, fruits à noyau\n250 g');
  assert.equal(r.name, 'Burundi Kayanza Shikankoni');
  assert.equal(r.roaster, 'Les Cafés Félix');
  assert.equal(r.country, 'Burundi');
  assert.equal(r.region, 'Kayanza');
  assert.equal(r.process, 'Lavé');
  assert.equal(r.altitude, '1 800 m');
  assert.equal(r.species, '100 % Arabica');
  assert.equal(r.profile, 'agrumes, thé noir, fruits à noyau');
});

t('étiquette : plage d’altitude, score SCA, nom imprimé, torréfaction', () => {
  const r = parseLabel('Brûlerie de Pithecus\nMOKA SIDAMO\nÉthiopie\nSCA 85\n1900-2100 m\nNature\nFloral & fruité : fruits rouges, abricot, citron\nTorréfaction claire');
  assert.equal(r.name, 'Moka Sidamo');
  assert.equal(r.roaster, 'Brûlerie de Pithecus');
  assert.equal(r.country, 'Éthiopie');
  assert.equal(r.altitude, '1 900 – 2 100 m');
  assert.equal(r.sca, '85');
  assert.equal(r.process, 'Nature');
  assert.equal(r.roast, 'claire');
});

t('étiquette : paquet en anglais traduit en français', () => {
  const r = parseLabel('ONYX COFFEE LAB\nETHIOPIA GUJI\nWashed\nVariety: Heirloom\n2000 MASL\nTasting notes: jasmine, peach, black tea\nRoast: Light\nThe best of the season');
  assert.equal(r.name, 'Éthiopie Guji');
  assert.equal(r.process, 'Lavé');
  assert.equal(r.variety, 'Heirloom');
  assert.equal(r.altitude, '2 000 m');
  assert.equal(r.roast, 'claire');
  assert.equal(r.profile, 'jasmine, peach, black tea');
});

t('étiquette : assemblage, décaféiné, torréfacteur déjà connu, ferme', () => {
  const b = parseLabel('Brûlerie de Pithecus\nBLEND ITALIEN\nAssemblage Brésil, Inde\nTorréfaction foncée');
  assert.equal(b.name, 'Blend Italien');
  assert.equal(b.process, 'Assemblage');
  assert.equal(b.roast, 'foncée');
  const d = parseLabel('MÉO\nDÉCAFÉINÉ\nColombie');
  assert.equal(d.decaf, true);
  assert.equal(d.name, 'Décaféiné Colombie');
  const k = parseLabel('CAFES FELIX\nCOLOMBIE HUILA\nfinca: El Paraiso\nPink Bourbon\nHoney\n1 650 - 1 900 m\n86,5 pts', [{ id: 'r', name: 'Les Cafés Félix' }]);
  assert.equal(k.roaster, 'Les Cafés Félix');
  assert.equal(k.name, 'Colombie Huila El Paraiso');
  assert.equal(k.variety, 'Pink Bourbon');
  assert.equal(k.process, 'Honey');
  assert.equal(k.sca, '86,5');
  assert.equal(k.altitude, '1 650 – 1 900 m');
  assert.deepEqual(parseLabel(''), {});
});

t('balance : poids et temps lus sur l’écran', () => {
  const E = { weight: 36, time: 30 };
  assert.deepEqual(parseScale('0:28\n36.4 g', E), { time: 28, weight: 36.4 });
  assert.deepEqual(parseScale('36.4\n0:29', E), { time: 29, weight: 36.4 });
  assert.deepEqual(parseScale('FELICITA\n00:27\n35.8g\nTARE', E), { time: 27, weight: 35.8 });
  assert.deepEqual(parseScale('0:55\n36,0 g', E), { time: 55, weight: 36 });
  assert.deepEqual(parseScale('1:05\n40.2', E), { time: 65, weight: 40.2 });
});

t('balance : chiffres à segments mal lus et virgule perdue', () => {
  const E = { weight: 36, time: 30 };
  assert.deepEqual(parseScale('364\n0:31', E), { time: 31, weight: 36.4 });
  assert.deepEqual(parseScale('3B.O g\n0:2B', E), { time: 28, weight: 38 });
  assert.deepEqual(parseScale('28.3\n36.1', E), { weight: 36.1, time: 28 });
  assert.deepEqual(parseScale('TARE\nMODE', E), {});
});



t('recherche : cafés et tasses, sans accents ni casse, tous les mots', () => {
  const d = {
    roasters: [{ id: 'r1', name: 'Les Cafés Félix' }],
    coffees: [
      { id: 'c1', name: 'Kayanza', roaster_id: 'r1', country: 'Burundi', process: 'Lavé', profile: 'Fruits rouges, cacao' },
      { id: 'c2', name: 'Guji', country: 'Éthiopie', process: 'Nature', profile: 'Jasmin' },
      { id: 'c3', name: 'Sans caf', decaf: true, country: 'Colombie' },
    ],
    brews: [
      { id: 'b1', coffee_id: 'c1', method_id: 'm-espresso', notes: 'super crema', rating: 5 },
      { id: 'b2', coffee_id: 'c2', method_id: 'm-piston', notes: '' },
      { id: 'b3', coffee_id: 'c2', method_id: 'm-espresso', notes: '', rating: 3 },
    ],
  };
  const ids = (l) => l.map((x) => x.id);
  assert.deepEqual(ids(searchCoffees(d, 'felix')), ['c1']);
  assert.deepEqual(ids(searchCoffees(d, 'ETHIOPIE nature')), ['c2']);
  assert.deepEqual(ids(searchCoffees(d, 'ethiopie lave')), []);
  assert.deepEqual(ids(searchCoffees(d, 'cacao')), ['c1']);
  assert.deepEqual(ids(searchCoffees(d, 'déca')), ['c3']);
  assert.equal(searchCoffees(d, '  ').length, 3);
  assert.deepEqual(ids(searchBrews(d, 'piston')), ['b2']);
  assert.deepEqual(ids(searchBrews(d, 'crema')), ['b1']);
  assert.deepEqual(ids(searchBrews(d, 'jasmin', { methodId: 'm-espresso' })), ['b3']);
  assert.deepEqual(ids(searchBrews(d, '', { minRating: 4 })), ['b1']);
  setLang('en');
  try {
    assert.deepEqual(ids(searchCoffees(d, 'ethiopia natural')), ['c2']);
    assert.deepEqual(ids(searchBrews(d, 'french press')), ['b2']);
  } finally {
    setLang('fr');
  }
});

t('méthodes : nouvelles méthodes et méthodes perso sur un modèle', () => {
  assert.equal(methodOf('m-chemex').ratio, 'water');
  setCustomMethods([{ id: 'u1', name: 'Hario Switch', base_method: 'm-clever' }, { id: 'u2', name: 'Fantôme', base_method: 'm-inconnue' }]);
  try {
    const m = methodOf('x-u1');
    assert.deepEqual([m.name, m.clock, m.ratio, m.custom, m.base], ['Hario Switch', 'steep', 'water', true, 'm-clever']);
    assert.equal(methodOf('x-u2'), null);
    assert.equal(defaultsOf('x-u1').steep, 180);
    assert.ok(allMethods().some((x) => x.id === 'x-u1'));
    // une méthode perso sur le modèle de l'espresso suit les repères de fraîcheur de l'espresso
    setCustomMethods([{ id: 'u3', name: 'Ristretto', base_method: 'm-espresso' }]);
    assert.equal(freshness('2026-12-15', 'x-u3', new Date('2026-12-20T10:00:00')).phase, 'rest');
    const a = nextAdvice(methodOf('x-u3'), { dose: 18, out: 27, time: 30, grind: 18 }, { acidity: 4 }, [25, 33], {});
    assert.equal(a.kind, 'ratio');
  } finally {
    setCustomMethods([]);
  }
});

t('communauté : catalogue et réglages de départ', () => {
  const cat = [{ kind: 'grinder', brand: 'DF', model: 'DF54' }, { kind: 'grinder', brand: 'Niche', model: 'Zero' }, { kind: 'machine', brand: 'Lelit', model: 'Anna PL41EM' }];
  assert.equal(findGear(cat, 'grinder', 'df54').model, 'DF54');
  assert.equal(findGear(cat, 'grinder', ' DF  DF54 ').model, 'DF54');
  assert.equal(findGear(cat, 'grinder', 'niche zero').brand, 'Niche');
  assert.equal(findGear(cat, 'machine', 'DF54'), null);
  assert.equal(gearLabel(cat[2]), 'Lelit Anna PL41EM');
  assert.deepEqual(splitGear(' Eureka  Mignon Specialità '), { brand: 'Eureka', model: 'Mignon Specialità' });
  assert.deepEqual(splitGear('Kingrinder'), { brand: 'Kingrinder', model: 'Kingrinder' });
  const esp = methodOf('m-espresso');
  const rows = [{ scope: 'grinder', grind: '17.83', ratio: '2.15', secs: 29, households: 7 }, { scope: 'coffee', grind: '18.2', ratio: '2', secs: 28, households: 3 }];
  const cs = communityStart(rows, esp, { grind_stepless: true }, { dose: 18, out: 36 });
  assert.deepEqual([cs.scope, cs.params.grind, cs.params.out], ['coffee', 18.2, 36]);
  assert.match(cs.note, /3 foyers avec ce moulin et ce café/);
  const g = communityStart([rows[0]], esp, { grind_step: 0.5 }, { dose: 18, out: 36 });
  assert.deepEqual([g.params.grind, g.params.out], [18, 39]);
  assert.equal(communityStart([], esp, {}, {}), null);
});

t('fiche café : prix par tasse, assemblage, note', () => {
  assert.equal(costPerCup({ price: 14.5, bag_weight: 250 }, 18), 1.04);
  assert.equal(costPerCup({ price: null, bag_weight: 250 }, 18), null);
  assert.equal(money(1.04), '1,04\u00a0€');
  const b = cleanBlend([{ name: ' Brésil ', pct: '60' }, { name: '', pct: 10 }, { name: 'Éthiopie', pct: '40,4' }, { name: 'Inde', pct: 140 }]);
  assert.deepEqual(b, [{ name: 'Brésil', pct: 60 }, { name: 'Éthiopie', pct: 40 }, { name: 'Inde' }]);
  assert.equal(blendLine(b), 'Brésil 60 % · Éthiopie 40 % · Inde');
  assert.equal(blendTotal(b), 100);
  assert.equal(stars(4), '★★★★☆');
  assert.equal(stars(0), '');
  assert.deepEqual(ratingAverage([{ rating: 5 }, { rating: 4 }, {}, { rating: 4 }]), { avg: 4.3, n: 3 });
  const l = parseLabel('Kenya Nyeri\nFerme : Gatomboya\nLot n° 24-117\nRécolte 2025/26', [], new Date('2026-12-20'));
  assert.deepEqual([l.producer, l.lot, l.harvest], ['Gatomboya', '24-117', '2025/26']);
  assert.equal(parseLabel('Lot de 2 paquets', []).lot, undefined);
});

t('graphique d’évolution : mouture, temps et note', () => {
  const br = (i, grind, time, rating) => ({ method_id: 'm-espresso', brewed_at: String(i), params: { grind, time }, ...(rating ? { rating } : {}) });
  const brews = [br(4, 17.5, 29, 5), br(3, 18, 26, 4), br(2, 18.5, 22), br(1, 19, 20, 2)]; // la plus récente d'abord
  const svg = evolution(brews, 'DF54');
  assert.equal((svg.match(/<svg/g) || []).length, 3);
  assert.match(svg, /DF54<\/span><b>17,5<\/b>/);
  assert.match(svg, /<b>29 s<\/b>/);
  assert.match(svg, /<b>5\/5<\/b>/);
  assert.doesNotMatch(svg, /NaN/);
  assert.equal(evolution(brews.slice(0, 2)), '');
});

t('exports : CSV au format de la langue, texte du PDF', () => {
  const d = {
    people: [{ user_id: 'u1', display_name: 'Yann' }],
    setups: [{ id: 's1', name: 'Cuisine' }],
    roasters: [{ id: 'r1', name: 'Félix' }],
    coffees: [{ id: 'c1', name: 'Kenya; "AA"', roaster_id: 'r1', country: 'Kenya', process: 'Lavé', blend: [], price: 14.5, bag_weight: 250 }],
    brews: [{ id: 'b1', coffee_id: 'c1', setup_id: 's1', user_id: 'u1', method_id: 'm-espresso', brewed_at: '2026-12-20T07:30:00Z', params: { dose: 18, out: 36.5, grind: 18.5, time: 29 }, taste: { acidity: 3 }, rating: 4, notes: 'ligne 1\nligne 2' }],
  };
  const csv = brewsCsv(d);
  assert.ok(csv.startsWith('\ufeffDate;Heure;Café;'));
  const row = csv.split('\r\n')[1];
  assert.match(row, /^2026-12-20;\d\d:\d\d;"Kenya; ""AA""";Félix;Espresso;;Cuisine;18;36,5;;2,03;18,5;29;;;;;3;;;;;;4;"ligne 1\nligne 2";Yann$/);
  assert.match(coffeesCsv(d).split('\r\n')[1], /^"Kenya; ""AA""";Félix;Kenya;;Lavé;/);
  setLang('en');
  try {
    assert.ok(brewsCsv(d).startsWith('\ufeffDate,Time of day,Coffee,'));
    assert.match(brewsCsv(d).split('\r\n')[1], /,36\.5,,2\.03,18\.5,29,/);
  } finally {
    setLang('fr');
  }
  assert.equal(pdfText('L’Éthiopie « fruitée » → 18 g ★★☆ … 2–3 €'), 'L\'Éthiopie "fruitée" -> 18 g **- ... 2-3 €');
  assert.equal(pdfText('咖啡 ok'), ' ok');
});


t('réfractomètre : extraction et conseil', () => {
  const esp = methodOf('m-espresso');
  const x = extraction(esp, { dose: 18, out: 36, tds: 9.5 });
  assert.deepEqual([x.ey, x.status, x.estimated], [19, 'ok', false]);
  assert.equal(extraction(esp, { dose: 18, out: 36, tds: 8 }).status, 'under');
  const pis = methodOf('m-piston');
  const y = extraction(pis, { dose: 30, water: 500, tds: 1.3 });
  assert.deepEqual([y.ey, y.estimated], [19.1, true]);
  assert.equal(extraction(esp, { dose: 18, out: 36 }), null);
  assert.equal(extractionLine(esp, { dose: 18, out: 36, tds: 9.5 }), 'TDS 9,5 % · Extraction 19 %');
  assert.deepEqual(tdsRange(esp), [8, 12]);
  // temps bon, rien au goût, mais sous-extrait : tasse plus longue
  let a = nextAdvice(esp, { dose: 18, out: 36, time: 29, grind: 18, tds: 8 }, {}, [25, 33], { grind_step: 0.5 });
  assert.equal(a.kind, 'ratio');
  assert.match(a.text, /Extraction 16 %, sous-extraite/);
  // piston sur-extrait : plus gros
  a = nextAdvice(pis, { dose: 30, water: 500, steep: 240, grind: 60, tds: 1.7 }, {}, null, { grind_step: 1 });
  assert.deepEqual([a.dir, a.grind], ['coarser', 61]);
  // le goût passe avant la mesure
  a = nextAdvice(esp, { dose: 18, out: 36, time: 29, grind: 18, tds: 8 }, { bitterness: 5 }, [25, 33], { grind_step: 0.5 });
  assert.match(a.text, /Amer/);
  const br = (i, tds) => ({ method_id: 'm-espresso', brewed_at: String(i), params: { dose: 18, out: 36, grind: 18, time: 28, tds } });
  assert.match(evolution([br(3, 10), br(2, 9), br(1, 8.5)]), /Extraction<\/span><b>20 %<\/b>/);
});

t('minuteur guidé : étapes proposées, perso, position, mise à l’échelle', () => {
  const po = methodOf('m-pourover');
  const s = defaultSteps(po, { dose: 15, water: 250, bloom: 30, pours: 3, time: 180 });
  assert.deepEqual(s.map((x) => [x.at, x.key, x.water]), [[0, 'bloom', 38], [30, 'pour', 144], [60, 'pour', 250], [180, 'serve', undefined]]);
  assert.equal(stepLabel(s[1]), 'Verse jusqu’à 144 g');
  const pis = defaultSteps(methodOf('m-piston'), { dose: 30, water: 480, steep: 240 });
  assert.deepEqual(pis.map((x) => x.key), ['pour', 'stir', 'press']);
  assert.deepEqual(defaultSteps(methodOf('m-espresso'), { dose: 18 }), []);
  // étapes perso gardées et triées ; une étape sans texte est ignorée
  const own = stepsOf(po, { dose: 15, water: 250, steps: [{ at: 60, key: 'custom', text: 'Remue', water: 0 }, { at: 0, key: 'custom', text: 'Verse 50 g', water: 50 }, { at: 10, key: 'custom', text: '' }] });
  assert.deepEqual(own.map((x) => [x.at, x.text]), [[0, 'Verse 50 g'], [60, 'Remue']]);
  assert.equal(stepLabel(own[0]), 'Verse 50 g (50 g)');
  // où en est-on
  assert.deepEqual([stepAt(s, 0).index, stepAt(s, 45).index, stepAt(s, 45).inSecs, stepAt(s, 200).next], [0, 1, 15, null]);
  // dose du jour : l'eau suit, la mouture et les temps non
  const sc = scaleParams(po, { dose: 15, water: 250, grind: 22, time: 180, steps: [{ at: 0, key: 'custom', text: 'x', water: 40 }] }, 22.5);
  assert.deepEqual([sc.dose, sc.water, sc.grind, sc.time, sc.steps[0].water], [22.5, 375, 22, 180, 60]);
  assert.deepEqual(scaleParams(methodOf('m-espresso'), { dose: 18, out: 36 }, 20), { dose: 20, out: 40 });
  setLang('en');
  try {
    assert.equal(stepLabel({ key: 'press' }), 'Press and serve');
  } finally {
    setLang('fr');
  }
});

t('roue des arômes : notes, comptage, recherche', () => {
  assert.deepEqual(cleanFlavors(['peach', 'nope', 'jasmine', 'peach']), ['peach', 'jasmine']);
  assert.equal(flavorLine(['jasmine', 'peach']), 'Pêche, Jasmin');
  const c = flavorCounts([{ flavors: ['peach', 'jasmine'] }, { flavors: ['peach'] }, {}]);
  assert.deepEqual(c.map((x) => [x.id, x.n]), [['peach', 2], ['jasmine', 1]]);
  assert.match(c[0].color, /^#/);
  const d = { roasters: [], coffees: [{ id: 'c1', name: 'Guji' }], brews: [{ id: 'b1', coffee_id: 'c1', method_id: 'm-espresso', flavors: ['peach'] }, { id: 'b2', coffee_id: 'c1', method_id: 'm-espresso', flavors: [] }] };
  assert.deepEqual(searchBrews(d, 'peche').map((b) => b.id), ['b1']);
  setLang('en');
  try {
    assert.equal(flavorLine(['peach', 'darkchoc']), 'Peach, Dark chocolate');
  } finally {
    setLang('fr');
  }
});

t('caféine estimée et coût figé de la tasse', () => {
  assert.equal(caffeineMg({ species: 'Arabica' }, 'm-espresso', 18), 175);
  assert.equal(caffeineMg({ species: '100 % Robusta' }, 'm-piston', 30), 595);
  assert.equal(caffeineMg({ blend: [{ name: 'Brésil arabica' }, { name: 'Inde robusta' }] }, 'm-pourover', 15), 230);
  assert.equal(caffeineMg({ species: 'Arabica', decaf: true }, 'm-espresso', 18), 10);
  assert.equal(caffeineMg({}, 'm-espresso', ''), null);
  const c = { price: 15, bag_weight: 250 };
  assert.equal(brewCost({ params: { dose: 18, cost: 0.5 } }, c), 0.5);
  assert.equal(brewCost({ params: { dose: 18 } }, c), 1.08);
  assert.equal(brewCost({ params: { dose: 18 } }, { price: 15 }), null);
  const d = {
    coffees: [{ id: 'c1', price: 15, bag_weight: 250, species: 'Arabica' }, { id: 'c2' }],
    brews: [
      { coffee_id: 'c1', user_id: 'u1', method_id: 'm-espresso', brewed_at: '2026-12-02T07:00:00', params: { dose: 18, cost: 0.9 } },
      { coffee_id: 'c1', user_id: 'u2', method_id: 'm-espresso', brewed_at: '2026-12-03T07:00:00', params: { dose: 18 } },
      { coffee_id: 'c1', user_id: 'u1', method_id: 'm-espresso', brewed_at: '2026-10-15T07:00:00', params: { dose: 18, cost: 1 } },
      { coffee_id: 'c2', user_id: 'u1', method_id: 'm-piston', brewed_at: '2026-12-04T07:00:00', params: { dose: 30 } },
      { coffee_id: 'c1', user_id: 'u1', method_id: 'm-espresso', brewed_at: '2025-11-30T07:00:00', params: { dose: 18, cost: 2 } },
    ],
    roasters: [],
  };
  const m = monthlySpend(d, { now: new Date('2026-12-20T12:00:00') });
  assert.equal(m.length, 12);
  assert.deepEqual([m[0].month, m[11].month], ['2026-01', '2026-12']);
  assert.deepEqual([m[11].spent, m[11].cups, m[9].spent], [1.98, 2, 1]);
  assert.equal(monthlySpend(d, { who: 'u1', now: new Date('2026-12-20T12:00:00') })[11].spent, 0.9);
  const s = computeStats(d, { from: new Date('2026-12-01T00:00:00'), to: new Date('2026-12-21T00:00:00') });
  assert.deepEqual([s.spent, s.priced, s.perCup], [1.98, 2, 0.99]);
  assert.equal(s.caffeinePerDay, Math.round((175 + 175 + 30000 * 0.012 * 0.9) / 3 / 5) * 5);
});

t('balance à segments : deux-points perdus, zéro en tête', () => {
  assert.deepEqual(parseScale('031 39.7', { weight: 36, time: 28 }), { time: 31, weight: 39.7 });
  assert.deepEqual(parseScale('03 397', { weight: 36, time: 28 }), { weight: 39.7 });
  assert.deepEqual(parseScale('245 250.1', { weight: 250, time: 170 }), { time: 165, weight: 250.1 });
  assert.equal(parseScale('0:31 39.7 571', { weight: 36, time: 28 }).weight, 39.7);
});

t('statistiques : totaux, classements, calendrier', () => {
  const d = {
    roasters: [{ id: 'r1', name: 'Félix' }],
    coffees: [{ id: 'c1', name: 'Kenya', roaster_id: 'r1', country: 'Kenya', price: 15, bag_weight: 250 }, { id: 'c2', name: 'Blend', country: 'Brésil, Éthiopie' }],
    brews: [
      { coffee_id: 'c1', user_id: 'u1', method_id: 'm-espresso', brewed_at: '2026-12-18T07:00:00Z', params: { dose: 18 }, rating: 5, flavors: ['peach'] },
      { coffee_id: 'c1', user_id: 'u1', method_id: 'm-espresso', brewed_at: '2026-12-19T07:00:00Z', params: { dose: 18 }, rating: 4 },
      { coffee_id: 'c2', user_id: 'u2', method_id: 'm-piston', brewed_at: '2026-12-19T08:00:00Z', params: { dose: 30 }, rating: 2 },
      { coffee_id: 'c2', user_id: 'u2', method_id: 'm-piston', brewed_at: '2025-06-01T08:00:00Z', params: { dose: 30 } },
    ],
  };
  const s = computeStats(d, { from: new Date('2026-01-01'), to: new Date('2026-12-21') });
  assert.deepEqual([s.cups, s.days, s.grams, s.spent, s.priced], [3, 2, 66, 2.16, 2]);
  assert.deepEqual(s.coffees.map((x) => [x.name, x.count]), [['Kenya', 2], ['Blend', 1]]);
  assert.deepEqual(s.countries.map((x) => x.key), ['Kenya', 'Brésil', 'Éthiopie']);
  assert.deepEqual(s.best, { id: 'c1', avg: 4.5, n: 2, name: 'Kenya' });
  assert.equal(s.flavors[0].id, 'peach');
  assert.equal(computeStats(d, { who: 'u2' }).cups, 2);
  const svg = yearHeatmap(s.byDay, 2026);
  assert.equal((svg.match(/<rect/g) || []).length, 365);
  assert.equal((svg.match(/class="h1"/g) || []).length, 1);
  assert.equal((svg.match(/class="h2"/g) || []).length, 1);
});

t('rappels : fraîcheur, paquet, cold brew', () => {
  const now = new Date('2026-12-20T10:00:00');
  const d = {
    coffees: [{ id: 'c1', name: 'Kenya', roast_date: '2026-12-18', status: 'active', stock_g: 40, stock_at: '2026-12-01T00:00:00Z' }, { id: 'c2', name: 'Fini', roast_date: '2026-01-01', status: 'done' }],
    brews: [{ id: 'b1', coffee_id: 'c1', method_id: 'm-espresso', brewed_at: '2026-12-20T07:00:00', params: { dose: 18 } }, { id: 'b2', coffee_id: 'c9', method_id: 'm-coldbrew', brewed_at: '2026-12-20T09:00:00', params: { dose: 80, steepH: 16 } }],
  };
  const r = planReminders(d, now);
  const by = (re) => r.find((x) => re.test(x.title));
  assert.equal(new Date(by(/est prêt/).at).toISOString().slice(0, 10), '2026-12-25');
  assert.equal(new Date(by(/vieillit/).at).getDate(), 17); // J+61 : 17 février
  assert.equal(new Date(by(/Plus beaucoup/).at).getHours(), 17);
  assert.equal(by(/cold brew/).at, +new Date('2026-12-21T01:00:00'));
  assert.ok(r.every((x) => x.id >= 1000 && x.id < 2000));
  assert.equal(new Set(r.map((x) => x.id)).size, r.length);
  assert.ok(!r.some((x) => /Fini/.test(x.title)));
});

t('partage d’un café : rien de privé, lien bricolé sans effet', () => {
  const coffee = { name: 'Moka Sidamo', country: 'Éthiopie', notes: 'privé', price: 14.5, stock_g: 100, household_id: 'h' };
  const code = cafeCode({ coffee, roaster: 'Pithecus', rating: 5, flavors: ['inconnu'], word: 'x'.repeat(300), recipe: { method_id: 'm-espresso', params: { dose: 18, out: 40, grind: 21.5, time: 28, cost: 1.04, roasted: '2026-12-01' }, target_lo: 25, target_hi: 33 }, grinder: 'DF54' });
  const raw = Buffer.from(code, 'base64url').toString();
  assert.ok(!/privé|14\.5|1\.04|2026/.test(raw), raw);
  const back = readCafe(`Goûte : https://x.fr/?cafe=${code} !`);
  assert.deepEqual(back.coffee, { name: 'Moka Sidamo', country: 'Éthiopie' });
  assert.deepEqual([back.roaster, back.rating, back.flavors.length, back.word.length, back.grinder], ['Pithecus', 5, 0, 140, 'DF54']);
  assert.deepEqual(back.recipe, { m: 'm-espresso', mn: '', n: '', p: { dose: 18, out: 40, grind: 21.5, time: 28 }, tl: 25, th: 33 });
  const enc = (x) => `?cafe=${Buffer.from(JSON.stringify(x)).toString('base64url')}`;
  assert.equal(readCafe(enc([1, [''], 0])), null);
  assert.equal(readCafe(enc({ v: 1 })), null);
  assert.equal(readCafe('?cafe=pas-du-tout-ca'), null);
  const odd = readCafe(enc([1, ['A', { x: 1 }, 'z'.repeat(500)], 1, ['b'], 99, 'a,b', null, ['toString', '', { dose: 1 }], {}]));
  assert.deepEqual([odd.coffee.country, odd.coffee.region.length, odd.roaster, odd.rating, odd.recipe, odd.word], [undefined, 80, '', 5, null, '']);
  assert.equal(readCafe(enc([1, ['A'], 0, '', 0, '', '', ['m-espresso', '', { dose: '<b>', out: -4, grind: 1e9 }, 'x', 3]])).recipe, null);
});

t('partage : lien, lecture, mouture seulement pour le même moulin', () => {
  const recipe = { method_id: 'm-espresso', variant: 'Espresso 1:2', params: { dose: 18, out: 36, grind: 18, time: 28 }, target_lo: 26, target_hi: 30 };
  const p = sharePayload({ coffee: { name: 'Kenya « AA »', country: 'Kenya', notes: 'privé', stock_g: 100 }, roaster: 'Félix', recipe, setup: { grinder: 'DF54' }, from: 'Yann' });
  assert.equal(p.c.notes, undefined);
  assert.equal(p.c.stock_g, undefined);
  const link = shareLink(p);
  assert.match(link, /^com\.genyuslabs\.coffeegeny:\/\/import\?r=[A-Za-z0-9_-]+$/);
  const back = readShare(`Regarde ça : ${link} !`);
  assert.deepEqual([back.c.name, back.ro, back.r.m, back.f], ['Kenya « AA »', 'Félix', 'm-espresso', 'Yann']);
  assert.equal(importParams(back, { grinder: 'df54' }).grind, 18);
  assert.equal(importParams(back, { grinder: 'Niche' }).grind, undefined);
  assert.equal(readShare('n’importe quoi'), null);
  assert.equal(readShare(link.slice(0, -5)), null);
});

t('sauvegarde : restauration sans doublon, liens refaits', () => {
  const backup = {
    app: 'Coffeegeny',
    custom_methods: [{ id: 'm1', name: 'Hario Switch', base_method: 'm-clever' }],
    setups: [{ id: 's1', name: 'Cuisine', grinder: 'DF54', methods: ['m-espresso', 'x-m1'] }, { id: 's2', name: 'Bureau', methods: ['x-m1'] }],
    roasters: [{ id: 'r1', name: 'Félix' }],
    coffees: [{ id: 'c1', name: 'Kenya', roaster_id: 'r1' }, { id: 'c2', name: 'Guji', roaster_id: 'r1' }],
    recipes: [{ id: 'rc1', coffee_id: 'c2', setup_id: 's2', method_id: 'x-m1', variant: 'Switch', params: { dose: 15 } }],
    my_brews: [{ id: 'b1', coffee_id: 'c2', setup_id: 's2', recipe_id: 'rc1', method_id: 'x-m1', brewed_at: '2026-12-01T07:00:00Z', params: { dose: 15 }, user_id: 'quelquun', household_id: 'autre' }, { id: 'b2', coffee_id: 'c1', method_id: 'm-espresso', brewed_at: '2026-12-02T07:00:00Z', params: {} }],
  };
  // foyer actuel : la Cuisine, Félix, le Kenya et sa tasse existent déjà
  const d = { custom_methods: [], setups: [{ id: 'S', name: 'cuisine' }], roasters: [{ id: 'R', name: 'FELIX' }], coffees: [{ id: 'C', name: 'Kenya', roaster_id: 'R' }], recipes: [], brews: [{ coffee_id: 'C', method_id: 'm-espresso', brewed_at: '2026-12-02T08:00:00+01:00' }] };
  const { rows, counts, skipped } = planRestore(backup, d);
  assert.deepEqual(counts, { custom_methods: 1, setups: 1, roasters: 0, coffees: 1, recipes: 1, brews: 1 });
  assert.deepEqual(skipped, { custom_methods: 0, setups: 1, roasters: 1, coffees: 1, recipes: 0, brews: 1 });
  const xm = `x-${rows.custom_methods[0].id}`;
  assert.deepEqual(rows.setups[0].methods, [xm]);
  assert.equal(rows.coffees[0].roaster_id, 'R');
  assert.deepEqual([rows.recipes[0].coffee_id, rows.recipes[0].setup_id, rows.recipes[0].method_id], [rows.coffees[0].id, rows.setups[0].id, xm]);
  const b = rows.brews[0];
  assert.deepEqual([b.coffee_id, b.recipe_id, b.method_id, b.user_id, b.household_id], [rows.coffees[0].id, rows.recipes[0].id, xm, undefined, undefined]);
  assert.notEqual(b.id, 'b1');
  assert.equal(readBackup('{"app":"Autre"}'), null);
  assert.equal(readBackup('pas du json'), null);
});


t('fraîcheur : repos, pic, vieillissement selon la méthode', () => {
  const now = new Date('2026-12-20T10:00:00');
  assert.equal(freshness(null, 'm-espresso', now), null);
  const f = freshness('2026-12-17', 'm-espresso', now);
  assert.deepEqual([f.days, f.phase, f.readyIn], [3, 'rest', 4]);
  assert.equal(freshness('2026-12-17', 'm-pourover', now).phase, 'peak');
  assert.equal(freshness('2026-11-01', 'm-espresso', now).phase, 'ok');
  assert.equal(freshness('2026-09-01', 'm-espresso', now).phase, 'old');
  assert.equal(freshLine(f), 'J+3 · au repos (prêt dans 4 j)');
});

t('stock : reste = stock noté moins les doses depuis', () => {
  const c = { id: 'c1', stock_g: 250, stock_at: '2026-12-10T08:00:00Z' };
  const brews = [
    { coffee_id: 'c1', brewed_at: '2026-12-09T08:00:00Z', params: { dose: 18 } }, // avant le paquet
    { coffee_id: 'c1', brewed_at: '2026-12-11T08:00:00Z', params: { dose: 18 } },
    { coffee_id: 'c1', brewed_at: '2026-12-12T08:00:00Z', params: { dose: 18.5 } },
    { coffee_id: 'c2', brewed_at: '2026-12-12T08:00:00Z', params: { dose: 30 } },
  ];
  assert.equal(stockLeft(c, brews), 213.5);
  assert.equal(stockLeft({ id: 'c1', stock_g: null }, brews), null);
  assert.equal(stockLeft({ id: 'c1', stock_g: 20, stock_at: '2026-12-10T00:00:00Z' }, brews), 0);
  assert.deepEqual(stockState(50, 18), { left: 50, cups: 2, low: true, empty: false });
  assert.equal(stockState(5, 18).empty, true);
  assert.equal(stockState(null, 18), null);
});

t('conseil : tient compte de la fraîcheur', () => {
  const m = methodOf('m-espresso');
  const a = nextAdvice(m, { grind: 18, time: 20 }, {}, [25, 33], {}, { days: 70, phase: 'old' });
  assert.equal(a.dir, 'finer');
  assert.match(a.text, /70 j.*plus vite/);
  assert.match(nextAdvice(m, { grind: 18, time: 28 }, {}, [25, 33], {}, { days: 2, phase: 'rest' }).text, /dégaze/);
  assert.doesNotMatch(nextAdvice(m, { grind: 18, time: 28 }, {}, [25, 33], {}, { days: 12, phase: 'peak' }).text, /dégaze|vieilli/);
});

t('toile d’araignée : moyenne et dessin', () => {
  const avg = tasteAverage([{ taste: { acidity: 2, body: 4 } }, { taste: { acidity: 3 } }, { taste: {} }]);
  assert.deepEqual(avg, { values: { acidity: 2.5, body: 4 }, n: 2 });
  assert.equal(ratedCount({ acidity: 1, body: 2, sweetness: 0 }), 3);
  const svg = radar([{ values: { acidity: 5, bitterness: 0, body: 3 }, cls: 'cur' }]);
  assert.match(svg, /^<svg class="radar"/);
  assert.equal((svg.match(/<circle/g) || []).length, 3);
  assert.match(svg, /class="rl off"[^>]*>Douceur/);
  assert.doesNotMatch(svg, /NaN/);
});

t('étiquette : date de torréfaction et poids', () => {
  const now = new Date('2026-12-20T10:00:00');
  const a = parseLabel('Éthiopie Guji\nTorréfié le 08/12/2026\nÀ consommer avant le 08/06/2027\n250 g', [], now);
  assert.equal(a.roast_date, '2026-12-08');
  assert.equal(a.bag_weight, 250);
  const b = parseLabel('Roast date\n14.12.26\nBest before 14.06.27\nPoids net : 1 kg', [], now);
  assert.deepEqual([b.roast_date, b.bag_weight, b.name], ['2026-12-14', 1000, undefined]);
  assert.equal(parseLabel('Roasted on 3 déc. 2026', [], now).roast_date, '2026-12-03');
  assert.equal(parseLabel('DDM 12/06/2027\nAltitude 1800 m', [], now).roast_date, undefined);
  assert.equal(parseLabel('Altitude 1800 m\nDose 18 g', [], now).bag_weight, undefined);
});

t('traduction : chaque texte de l’appli existe en anglais', () => {
  const keys = allKeys();
  assert.ok(keys.length > 300);
  const missing = keys.filter((k) => !(k in EN));
  assert.deepEqual(missing, [], 'textes sans traduction anglaise');
  const stale = Object.keys(EN).filter((k) => !keys.includes(k));
  assert.deepEqual(stale, [], 'traductions qui ne servent plus');
  for (const k of keys) {
    const ph = (s) => (s.match(/\{\w+\}/g) || []).sort().join();
    assert.equal(ph(EN[k]), ph(k), `paramètres différents : ${k}`);
    assert.equal(EN[k].includes('<br>'), k.includes('<br>'), `retour à la ligne : ${k}`);
  }
});

t('aucune fenêtre du navigateur dans l’appli', () => {
  for (const f of readdirSync(new URL('../js/', import.meta.url)).filter((x) => x.endsWith('.js') && x !== 'ocr-worker.js')) {
    const src = readFileSync(new URL(`../js/${f}`, import.meta.url), 'utf8').replace(/^\s*\/\/.*$/gm, '');
    assert.doesNotMatch(src, /\b(window\.)?(confirm|alert)\(|window\.prompt\(|<select|type="(date|time|month|color)"|type: '(date|month|color)'/, `${f} : utiliser ask(), dateField() ou une liste de l’appli`);
  }
});

t('catalogue : recherche pendant la frappe', () => {
  const g = (kind, brand, model, verified = true) => ({ kind, brand, model, verified });
  const C = [g('machine', 'Lelit', 'Anna PL41TEM'), g('machine', 'Lelit', 'Anna PL41EM'), g('machine', 'Lelit', 'Mara X'), g('machine', 'Sage', 'Barista Express'), g('grinder', 'DF', 'DF54'), g('grinder', 'DF', 'DF54W'), g('grinder', 'Eureka', 'Mignon', false)];
  const find = (k, q) => gearSearch(C, k, q).map((x) => x.model);
  assert.deepEqual(find('machine', 'lelit an'), ['Anna PL41EM', 'Anna PL41TEM']);
  assert.deepEqual(find('machine', 'BREVILLE bar'), ['Barista Express']);
  assert.deepEqual(find('grinder', 'df5'), ['DF54', 'DF54W']);
  assert.deepEqual(find('grinder', 'd'), []);
  assert.deepEqual(find('grinder', 'mignon'), [], 'ajouts non vérifiés ignorés');
});

t('version web : lien de recette, installation proposée, miniature', () => {
  const p = sharePayload({ coffee: { name: 'Gesha' }, roaster: '', recipe: { method_id: 'm-espresso', params: { dose: 18, out: 36 } }, setup: {} });
  const web = shareLink(p, 'https://yanngeny.github.io/Coffeegeny-by-GenyusLabs/');
  assert.match(web, /^https:\/\/yanngeny\.github\.io\/Coffeegeny-by-GenyusLabs\/\?r=/);
  assert.equal(readShare(web).c.name, 'Gesha');
  assert.equal(readShare(`${web}&code=abc`).c.name, 'Gesha');
  // Popup d'installation : premier lancement, puis une fois par jour au plus, 3 fois en tout.
  const now = 10 * DAY;
  assert.equal(installOffer({}, now), true);
  assert.equal(installOffer({}, now, true), false, 'déjà installée');
  assert.equal(installOffer({ never: true }, now), false, 'ne plus afficher');
  assert.equal(installOffer({ shown: 1, last: now - DAY / 2 }, now), false, 'déjà proposée aujourd’hui');
  assert.equal(installOffer({ shown: 2, last: now - DAY }, now), true);
  assert.equal(installOffer({ shown: 3, last: now - 5 * DAY }, now), false, '3 fois au plus');
  const IOS = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1';
  assert.equal(installTarget(IOS, false), 'ios-safari');
  assert.equal(installTarget(IOS.replace('Version/18.1', 'CriOS/131.0'), false), 'ios-other');
  assert.equal(installTarget(`${IOS} [FBAN/FBIOS]`, false), 'ios-other');
  assert.equal(installTarget('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari/605', true), 'ios-safari', 'iPad en mode ordinateur');
  assert.equal(installTarget('Mozilla/5.0 (Linux; Android 14; SM-G780G) Chrome/131.0 Mobile Safari/537.36', false), 'other');
  assert.deepEqual(thumbSize(4000, 3000), { w: 480, h: 360 });
  assert.deepEqual(thumbSize(300, 200), { w: 300, h: 200 });
});

t('traduction : aucun texte en dur oublié dans les écrans', () => {
  // Morceaux de texte français entre balises, hors appels t() : il ne doit en rester aucun.
  const src = readFileSync(new URL('../js/ui.js', import.meta.url), 'utf8');
  const left = [];
  src.split('\n').forEach((line, i) => {
    if (/^\s*\/\//.test(line)) return;
    for (const m of line.matchAll(/>([^<>${}`]*[À-ÿ’][^<>${}`]*)</g)) if (m[1].trim()) left.push(`${i + 1}: ${m[1].trim()}`);
    for (const m of line.matchAll(/(?:flash|confirm|Error)\('([^']*)'/g)) left.push(`${i + 1}: ${m[1]}`);
  });
  assert.deepEqual(left, []);
});

t('traduction : anglais, pluriels, nombres et conseils', () => {
  setLang('en');
  try {
    assert.equal(lang(), 'en');
    assert.equal(tr('Bonne dégustation'), 'Enjoy your coffee');
    assert.equal(tr('Bienvenue {name}', { name: 'Yann' }), 'Welcome Yann');
    assert.equal(tn(1, 'reste ~{g} g · {n} tasse', 'reste ~{g} g · {n} tasses', { g: 50 }), '~50 g left · 1 cup');
    assert.equal(tn(0, 'reste ~{g} g · {n} tasse', 'reste ~{g} g · {n} tasses', { g: 5 }), '~5 g left · 0 cups');
    assert.equal(fr(18.5), '18.5');
    assert.equal(headline(methodOf('m-piston'), { dose: 30, water: 480 }), '30 g · 480 g water');
    const a = nextAdvice(methodOf('m-espresso'), { grind: 18, time: 40 }, {}, [25, 33], { coarser_up: true, grind_step: 0.5 });
    assert.equal(a.title, 'Grind coarser, at 20');
    assert.equal(a.text, '40 s, too slow: a coarser grind will soften the cup.');
    assert.equal(nextAdvice(methodOf('m-espresso'), { dose: 18, out: 36, time: 30, grind: 18 }, { acidity: 4 }, [25, 33], {}).title, 'Switch to a 1:2.25 ratio (41 g in the cup)');
    assert.equal(freshLine(freshness('2026-12-17', 'm-espresso', new Date('2026-12-20T10:00:00'))), 'Day 3 · resting (ready in 4 d)');
    assert.equal(tasteLine({ acidity: 2, body: 4 }), 'Acidity 2 · Body 4');
    assert.match(radar([{ values: { acidity: 3, body: 2, sweetness: 4 }, cls: 'cur' }]), />Sweetness</);
    assert.equal(PRIVACY()[0][0], 'Who is responsible for your data');
  } finally {
    setLang('fr');
  }
  assert.equal(tr('Bonne dégustation'), 'Bonne dégustation');
  assert.equal(fr(18.5), '18,5');
  assert.equal(tn(1, '{n} tasse', '{n} tasses'), '1 tasse');
  assert.equal(tn(0, '{n} tasse', '{n} tasses'), '0 tasse');
});

t('café en double : ressemblance', () => {
  const P = 'Brûlerie de Pithecus';
  const mine = { name: 'Moka Sidamo', country: 'Éthiopie', region: 'Sidamo', process: 'Nature', altitude: '1 900 – 2 100 m', sca: '85' };
  const pct = (a, ra, b, rb) => coffeeMatch(a, ra, b, rb).pct;
  // La fiche du torréfacteur, écrite autrement.
  const his = { name: 'Éthiopie - Moka Sidamo', country: 'Éthiopie', region: 'Sidama', process: 'Nature', altitude: '1900', sca: '85', variety: 'Arabica', roast: 'Moyenne', producer: 'Ferme sidama' };
  assert.ok(pct(his, 'La Brûlerie de Pithecus', mine, P) >= 95);
  // Même maison, autres cafés.
  const col = { name: 'Colombie Excelso', country: 'Colombie', region: 'Quindío', process: 'Lavé', altitude: '1 000 – 1 900 m' };
  assert.ok(pct(his, P, col, P) < 65);
  assert.ok(pct({ ...col, name: 'Colombie Supremo' }, P, col, P) < 65);
  assert.ok(pct({ name: 'Blend Italien', process: 'Assemblage' }, P, { name: 'Blend Maison', process: 'Assemblage' }, P) < 65);
  assert.ok(pct({ name: 'Mexique', country: 'Mexique', process: 'Lavé' }, P, { name: 'Blend Italien', process: 'Assemblage' }, P) < 65);
  // Même café, autre procédé : ça ressemble, sans plus. Autre torréfacteur ou déca : ce n'est pas lui.
  const nat = pct({ ...mine, process: 'Lavé' }, P, mine, P);
  assert.ok(nat >= 65 && nat < 85, String(nat));
  assert.ok(pct(mine, 'Les Cafés Félix', mine, P) < 65);
  assert.ok(pct({ ...mine, decaf: true }, P, mine, P) < 65);
  // Anglais et français, torréfacteur inconnu.
  assert.ok(pct({ name: 'Ethiopia Moka Sidamo', country: 'Ethiopia', process: 'Natural' }, P, mine, P) >= 85);
  const alone = pct(mine, '', mine, P);
  assert.ok(alone >= 65 && alone < 85);
  const d = { coffees: [{ id: 'a', roaster_id: 'r', ...col }, { id: 'b', roaster_id: 'r', status: 'done', ...mine }, { id: 'c', roaster_id: 'r', status: 'active', ...mine }], roasters: [{ id: 'r', name: P }] };
  assert.equal(closestCoffee(d, his, 'La Brûlerie de Pithecus').coffee.id, 'c');
  assert.equal(closestCoffee(d, { name: 'Yirgacheffe', country: 'Éthiopie' }, P), null);
});

t('boissons : noms, quantités, glaçons', () => {
  const E = methodOf('m-espresso');
  const V = methodOf('m-v60');
  const C = methodOf('m-coldbrew');
  const p = { dose: 18, out: 36, grind: 18 };
  assert.equal(drinkName(E, p), '');
  assert.deepEqual([10, 35, 80, 145].map((milk) => drinkName(E, { ...p, milk })), ['Macchiato', 'Cortado', 'Flat white', 'Latte']);
  assert.equal(drinkName(E, { ...p, milk: 90, foam: 1 }), 'Cappuccino');
  assert.equal(drinkName(E, { ...p, milk: 200, foam: 1 }), 'Latte'); // trop de lait pour un cappuccino
  assert.equal(drinkName(E, { ...p, milk: 145, iced: 1 }), 'Latte glacé');
  assert.equal(drinkName(E, { ...p, added: 120 }), 'Americano');
  assert.equal(drinkName(E, { ...p, tonic: 120, iced: 1 }), 'Espresso tonic');
  assert.equal(drinkName(C, { dose: 20, water: 160, milk: 100 }), 'Cold brew au lait');
  assert.equal(drinkName(V, { dose: 15, water: 240, milk: 200 }), 'Café au lait');
  assert.equal(headline(E, { ...p, milk: 145 }), '18 g → 36 g');
  assert.equal(drinkLine(E, { ...p, milk: 145 }), '+ 145 g de lait');
  assert.equal(drinkLine(E, { ...p, iced: 1 }), 'sur glaçons');
  // V60 glacé : l'eau de la recette se partage entre eau chaude et glaçons, les étapes ne versent que l'eau chaude.
  const ice = { dose: 15, water: 240, iced: 1, pours: 3 };
  assert.equal(iceOf(V, ice), 95);
  assert.equal(drinkName(V, ice), 'V60 glacé');
  assert.match(headline(V, ice), /^15 g · 145 g/);
  assert.equal(drinkLine(V, ice), '+ 95 g de glaçons');
  assert.equal(Math.max(...defaultSteps(V, ice).map((s) => s.water || 0)), 145);
  assert.equal(milkChoices(E, { ...p, milk: 145 }).find((d) => d.on).name, 'Latte');
  for (const d of milkChoices(E, { ...p, milk: 5 })) assert.equal(drinkName(E, { ...p, milk: d.milk, foam: d.foam }), d.name); // chaque raccourci donne bien son nom
  assert.equal(startAmount(E, p, 'milk'), 145);
  assert.equal(scaleParams(E, { ...p, milk: 145 }, 36).milk, 290);
  assert.deepEqual(cleanDrink(E, { milk: '145', tonic: 50, iced: '0', foam: 1 }), { milk: 145, foam: 1 }); // un seul ajout
  assert.deepEqual(cleanDrink(V, { tonic: 50 }), {});
  assert.deepEqual(cleanParams(E, { dose: '18', out: '36', milk: '120,5' }), { dose: 18, out: 36, milk: 120.5 });
});

t('boissons : nom de recette automatique, conseil, notes', () => {
  const E = methodOf('m-espresso');
  const p = { dose: 18, out: 36, grind: 18, time: 28 };
  assert.equal(autoName(E, p), 'Espresso 1:2');
  assert.equal(shortName(E, p), 'Espresso');
  assert.ok(isAuto(E, { variant: 'Espresso 1:2', params: p }) && !isAuto(E, { variant: 'Le mien', params: p }));
  assert.deepEqual(renamed(E, { variant: 'Espresso 1:2', params: p }, { ...p, milk: 145 }), { variant: 'Latte' });
  assert.deepEqual(renamed(E, { variant: 'Le mien', params: p }, { ...p, milk: 145 }), {});
  assert.deepEqual(nextAmount({ milk: 145, mix: -1 }), { key: 'milk', was: 145, value: 120 });
  assert.equal(nextAmount({ milk: 145, mix: 1 }).value, 175);
  assert.equal(nextAmount({ milk: 145, mix: 0 }), null);
  assert.equal(nextAmount({ mix: -1 }), null);
  const setup = { grinder: 'DF54', grind_stepless: true, grind_min: 0, grind_max: 90, coarser_up: true };
  const latte = { ...p, milk: 145, mix: -1 };
  const a = nextAdvice(E, latte, {}, [25, 33], setup);
  assert.equal(a.kind, 'add');
  assert.deepEqual(a.change, { key: 'milk', value: 120 });
  assert.match(a.text, /Garde la mouture à 18/);
  assert.equal(nextAdvice(E, { ...latte, time: 15 }, {}, [25, 33], setup).kind, 'grind'); // le temps d'abord
  // Les étoiles d'un latte ne comptent pas dans la moyenne d'un café déjà noté nature.
  const b = (rating, params) => ({ rating, params });
  assert.equal(ratingAverage([b(5, latte), b(3, p)]).avg, 3);
  assert.equal(ratingAverage([b(5, latte)]).avg, 5);
});

t('matériel : marque seule, marque et modèle devinés', () => {
  const C = [{ kind: 'machine', brand: 'Sage', model: 'Barista Express' }, { kind: 'machine', brand: 'De\u2019Longhi', model: 'Dedica' }, { kind: 'grinder', brand: 'DF', model: 'DF54' }];
  assert.equal(brandOnly(C, 'machine', ' sage '), 'Sage');
  assert.equal(brandOnly(C, 'machine', 'Breville'), 'Sage');
  assert.equal(brandOnly(C, 'machine', 'Sage Barista'), '');
  assert.equal(brandOnly(C, 'grinder', 'Sage'), '');
  assert.deepEqual(guessGear(C, 'delonghi  Truc 12'), { brand: 'De\u2019Longhi', model: 'Truc 12' });
  assert.deepEqual(guessGear(C, 'Sage'), { brand: 'Sage', model: '' });
  assert.deepEqual(guessGear(C, 'Zeta Uno Pro'), { brand: 'Zeta', model: 'Uno Pro' });
  assert.deepEqual(guessGear(C, 'Zeta'), { brand: '', model: 'Zeta' });
  assert.ok(sameGear('De’Longhi Dedica', 'delonghi dedica') && !sameGear('Sage', 'Sage Bambino'));
});

t('page de présentation : français et anglais au même niveau', () => {
  const read = (f) => readFileSync(new URL(`../decouvrir/${f}`, import.meta.url), 'utf8');
  const [a, b] = [read('index.html'), read('en/index.html')];
  const shape = (h) => (h.match(/<(section|details|h1|h2|h3|dt|li|img|button)\b/g) || []).join('');
  assert.equal(shape(a), shape(b));
  for (const h of [a, b]) assert.ok(!/https?:\/\/(?!yanngeny\.github\.io)/.test(h.replace(/<a href="https:[^"]*"/g, '')), 'rien n’est chargé ailleurs (les liens à toucher sont permis)');
  const social = (h) => (h.match(/rel="me noopener">[^<]+/g) || []).join();
  assert.ok(social(a) && social(a) === social(b), 'mêmes réseaux dans les deux langues');
  assert.ok(!/[«»]|[^&]\b(ton|tasse|réglage)\b/.test(b.replace(/Français/g, '')), 'français oublié dans la page anglaise');
});

t('entretien : compté en espressos, un seul rappel à la fois, rien sans demande', () => {
  const now = Date.parse('2027-01-02T12:00:00Z');
  const brews = Array.from({ length: 60 }, (_, i) => ({ setup_id: 's1', method_id: 'm-espresso', brewed_at: new Date(now - (i + 0.5) * 43200000).toISOString() }));
  const all = [...brews, { ...brews[0], method_id: 'm-v60' }, { ...brews[0], setup_id: 's2' }];
  const s = { id: 's1', methods: ['m-espresso', 'm-v60'] };
  assert.ok(hasCare(s) && !hasCare({ methods: ['m-v60'] }));
  assert.equal(careDue(s, all, '2027-01-02'), null, 'rien de réglé, rien à faire');
  const from = new Date(now - 25 * 86400000).toISOString();
  s.care = { group: { on: true, every: 50, from } };
  assert.equal(careCount(s, 'group', all), 50, 'ni V60, ni autre poste');
  assert.equal(careDue(s, all, '2027-01-02').kind, 'group');
  s.care.scale = { on: true, every: 25, from };
  assert.equal(careDue(s, all, '2027-01-02').kind, 'scale', 'le plus en retard');
  assert.equal(careDue({ ...s, care: { ...s.care, seen: '2027-01-02' } }, all, '2027-01-02'), null, 'pas deux le même jour');
  for (const on of [false, null]) assert.equal(careDue({ ...s, care: { group: { ...s.care.group, on } } }, all, 'x'), null);
  assert.equal(careDue({ ...s, care: { group: { ...s.care.group, snooze: 60 } } }, all, 'x'), null, 'plus tard');
  assert.ok(Math.abs(careRate(s, all, now) - 2) < 0.1, 'deux par jour');
  assert.equal(careRate(s, all.slice(0, 3), now), null);
  assert.equal(careOf({}, 'scale').every, 200);
  assert.ok(Date.parse(careFrom('2026-12-20', '2027-01-02')) > Date.parse('2026-12-20T20:00:00Z'));
});

console.log(`\n${n} tests OK`);
