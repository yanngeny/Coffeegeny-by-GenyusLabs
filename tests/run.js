// Tests sans dépendance : `node tests/run.js`
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  emptyData, normalize, mergeData, fingerprint, parseTime, fmtTime, timeInput, ratioOf, fmtRatio, num, fr, summary,
  advice, methodOf, startingPoint, similarRoaster, cleanTaste, currentCoffee, people, YEAR_MS, BUILTIN,
} from '../js/model.js';
import { isNewer } from '../js/update.js';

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
  assert.equal(num(' 36 '), 36);
  assert.equal(num(''), null);
  assert.equal(num('abc'), null);
  assert.equal(fr(18.5), '18,5');
  assert.equal(fr(18), '18');
});

t('temps : saisie et affichage', () => {
  assert.equal(parseTime('32'), 32);
  assert.equal(parseTime('32 s'), 32);
  assert.equal(parseTime('4:00'), 240);
  assert.equal(parseTime('1:30'), 90);
  assert.equal(parseTime('4min'), 240);
  assert.equal(parseTime('1m30'), 90);
  assert.equal(parseTime(''), null);
  assert.equal(parseTime('n'), null);
  assert.equal(fmtTime(32), '32 s');
  assert.equal(fmtTime(240), '4:00');
  assert.equal(timeInput(90), '1:30');
  assert.equal(timeInput(28), '28');
});

t('ratio : espresso sur la boisson, infusions sur l’eau', () => {
  const esp = methodOf(emptyData(), 'm-espresso');
  const pis = methodOf(emptyData(), 'm-piston');
  assert.equal(fmtRatio(ratioOf(esp, { dose: 18, out: 36 })), '1:2');
  assert.equal(fmtRatio(ratioOf(esp, { dose: 18, out: 54 })), '1:3');
  assert.equal(fmtRatio(ratioOf(pis, { dose: 30, water: 480 })), '1:16');
  assert.equal(ratioOf(esp, { dose: 18 }), null);
  assert.equal(summary(esp, { dose: 18, out: 36, grind: 18.5, time: 32 }, 'DF54'), '18 → 36 g · DF54 18,5 · 32 s');
  assert.equal(summary(pis, { dose: 30, water: 480, steep: 240 }, 'DF54'), '30 g / 480 g · 4:00');
});

t('conseil de réglage selon le sens du moulin', () => {
  const esp = methodOf(emptyData(), 'm-espresso');
  const df54 = { coarserUp: true, grindStep: 0.5 };
  assert.equal(advice(esp, { time: 55, grind: 18 }, null, df54).level, 'slow');
  assert.match(advice(esp, { time: 55, grind: 18 }, null, df54).text, /Ouvre.*18,5/);
  assert.match(advice(esp, { time: 20, grind: 18 }, null, df54).text, /Affine.*17,5/);
  assert.match(advice(esp, { time: 20, grind: 18 }, null, { coarserUp: false }).text, /18,5/);
  assert.equal(advice(esp, { time: 28 }, [25, 30], df54).level, 'ok');
  assert.equal(advice(esp, { time: 32 }, [25, 30], df54).level, 'slow');
  assert.equal(advice(methodOf(emptyData(), 'm-piston'), { time: 240 }, null, df54), null);
});

t('dégustation : un curseur jamais touché n’est pas enregistré', () => {
  assert.deepEqual(cleanTaste({ Acidité: 2, Amertume: undefined, Corps: null, Douceur: 0 }), { Acidité: 2, Douceur: 0 });
  assert.deepEqual(cleanTaste({ X: 9 }), { X: 5 });
});

t('normalize : fichier vide, fichier d’une autre appli', () => {
  const d = normalize(null);
  assert.equal(d.app, 'coffeegeny');
  assert.deepEqual(d.settings.criteria.length, 5);
  assert.throws(() => normalize({ app: 'budgeny' }));
  const e = normalize({ coffees: [{ id: 'a', name: 'X' }, null, { name: 'sans id' }] });
  assert.equal(e.coffees.length, 1);
});

const base = () => {
  const d = emptyData();
  d.postes = [{ id: 'p1', name: 'Cuisine', grinder: 'DF54', _m: 1 }];
  d.coffees = [{ id: 'c1', name: 'Burundi', _m: 1 }];
  return d;
};

t('fusion ligne par ligne : deux téléphones ajoutent chacun une tasse', () => {
  const a = base();
  const b = base();
  a.brews.push({ id: 'x', who: 'Yann', coffeeId: 'c1', at: '2026-12-20T07:00:00Z', _m: 10 });
  b.brews.push({ id: 'y', who: 'Autre', coffeeId: 'c1', at: '2026-12-20T07:05:00Z', _m: 11 });
  const m = mergeData(a, b);
  assert.equal(m.brews.length, 2);
  assert.deepEqual(people(m), ['Autre', 'Yann']);
  assert.equal(fingerprint(mergeData(m, a)), fingerprint(m));
});

t('fusion : la modification la plus récente gagne, la suppression ne ressuscite pas', () => {
  const a = base();
  const b = base();
  a.recipes.push({ id: 'r', variant: 'Espresso 1:2', params: { grind: 18 }, _m: 5 });
  b.recipes.push({ id: 'r', variant: 'Espresso 1:2', params: { grind: 18.5 }, _m: 7 });
  assert.equal(mergeData(a, b).recipes[0].params.grind, 18.5);
  a.coffees = [];
  a.deleted.push({ id: 'c1', _m: 9 });
  const m = mergeData(a, b);
  assert.equal(m.coffees.length, 0);
  assert.equal(mergeData(b, a).coffees.length, 0);
  // une modification postérieure à la suppression la fait revivre (choix explicite d'un autre téléphone)
  b.coffees[0] = { ...b.coffees[0], _m: 12 };
  assert.equal(mergeData(a, b).coffees.length, 1);
});

t('fusion : réglages un par un, suppressions purgées après un an', () => {
  const a = base();
  const b = base();
  a.settings = { ...a.settings, criteria: ['Acidité'], _m: 5, _f: { criteria: 5 } };
  assert.deepEqual(mergeData(a, b).settings.criteria, ['Acidité']);
  assert.deepEqual(mergeData(b, a).settings.criteria, ['Acidité']);
  a.deleted.push({ id: 'vieux', _m: 1 });
  a.brews.push({ id: 'z', _m: 1 + YEAR_MS + 10 });
  assert.equal(mergeData(a, b).deleted.some((x) => x.id === 'vieux'), false);
});

t('torréfacteur au nom proche reconnu', () => {
  const d = emptyData();
  d.roasters = [{ id: 'r1', name: 'Brûlerie de Pithecus' }];
  assert.equal(similarRoaster(d, 'Brulerie de Pitecus')?.id, 'r1');
  assert.equal(similarRoaster(d, 'brûlerie de pithecus')?.id, 'r1');
  assert.equal(similarRoaster(d, 'Les Cafés Félix'), null);
});

t('point de départ depuis un autre poste : mouture seulement si même moulin', () => {
  const d = base();
  d.postes.push({ id: 'p2', name: 'Bureau', grinder: 'Niche Zero' }, { id: 'p3', name: 'Chalet', grinder: 'df54' });
  d.recipes.push({ id: 'r1', coffeeId: 'c1', methodId: 'm-espresso', posteId: 'p1', status: 'ok', params: { dose: 18, out: 36, grind: 18 } });
  const s = startingPoint(d, 'c1', 'm-espresso', d.postes[1]);
  assert.equal(s.from.name, 'Cuisine');
  assert.equal(s.params.grind, undefined);
  assert.equal(s.params.out, 36);
  const s3 = startingPoint(d, 'c1', 'm-espresso', d.postes[2]);
  assert.equal(s3.sameGrinder, true);
  assert.equal(s3.params.grind, 18);
  assert.equal(startingPoint(d, 'c1', 'm-espresso', d.postes[0]), null);
});

t('café du moment : celui de la dernière tasse sur le poste', () => {
  const d = base();
  d.coffees.push({ id: 'c2', name: 'Sidamo', _m: 2 });
  d.brews.push({ id: 'b1', coffeeId: 'c1', posteId: 'p1', at: '2026-12-19T07:00:00Z' }, { id: 'b2', coffeeId: 'c2', posteId: 'p2', at: '2026-12-20T07:00:00Z' });
  assert.equal(currentCoffee(d, 'p1').coffee.id, 'c1');
  assert.equal(currentCoffee(d, 'p9').coffee.id, 'c2');
});

t('méthodes de base cohérentes', () => {
  for (const m of BUILTIN) assert.ok(m.fields.includes('dose'), m.name);
});

t('isNewer (mises à jour)', () => {
  assert.equal(isNewer('1.0.1', '1.0.0'), true);
  assert.equal(isNewer('v1.0.0', '1.0.0'), false);
});

console.log(`\n${n} tests OK`);
