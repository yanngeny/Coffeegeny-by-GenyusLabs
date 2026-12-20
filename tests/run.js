// Tests sans dépendance : `node tests/run.js`
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  num, fr, parseTime, fmtTime, timeInput, ratioOf, fmtRatio, summary, headline, methodOf, nextAdvice, startingPoint,
  similarRoaster, cleanTaste, cleanParams, tasteLine, targetOf, METHODS, TASTE,
} from '../js/model.js';
import { isNewer, releaseNotes } from '../js/update.js';
import { parseLabel } from '../js/label.js';
import { parseScale } from '../js/scale.js';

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

t('conseil : la dégustation prime, puis le temps', () => {
  const esp = methodOf('m-espresso');
  const df54 = { coarser_up: true, grind_step: 0.5 };
  const tgt = [25, 33];
  let a = nextAdvice(esp, { time: 30, grind: 18 }, { bitterness: 4 }, tgt, df54);
  assert.equal(a.dir, 'coarser');
  assert.equal(a.grind, 18.5);
  assert.match(a.title, /Ouvre la mouture à 18,5/);
  a = nextAdvice(esp, { time: 30, grind: 18 }, { acidity: 5 }, tgt, df54);
  assert.equal(a.dir, 'finer');
  assert.equal(a.grind, 17.5);
  a = nextAdvice(esp, { time: 30, grind: 18 }, { acidity: 4 }, tgt, { coarser_up: false, grind_step: 1 });
  assert.equal(a.grind, 19);
  a = nextAdvice(esp, { time: 55, grind: 18 }, {}, tgt, df54);
  assert.equal(a.dir, 'coarser');
  assert.match(a.text, /trop lent/);
  a = nextAdvice(esp, { time: 20, grind: 18 }, { sweetness: 5 }, tgt, df54);
  assert.equal(a.dir, 'finer');
  a = nextAdvice(esp, { time: 30, grind: 18 }, { bitterness: 2 }, tgt, df54);
  assert.equal(a.dir, null);
  assert.match(a.text, /dans la cible/);
  // amer et acide à la fois : on se fie au temps
  a = nextAdvice(esp, { time: 30, grind: 18 }, { bitterness: 4, acidity: 4 }, tgt, df54);
  assert.equal(a.dir, null);
  // piston : pas de cible de temps
  assert.equal(nextAdvice(methodOf('m-piston'), { steep: 240, grind: 30 }, {}, null, df54).dir, null);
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

t('notes de version lisibles', () => {
  assert.deepEqual(releaseNotes("Coffeegeny 2.3.0 : choix de la mesure\n\n- Trois façons de mesurer\n- Photo de la balance\n"), ['Trois façons de mesurer', 'Photo de la balance']);
  assert.deepEqual(releaseNotes('Coffeegeny 2.2.1 : adresse de contact'), ['adresse de contact']);
  assert.deepEqual(releaseNotes('**Full Changelog**: https://github.com/x/y/compare/a...b'), []);
});

t('isNewer (mises à jour)', () => {
  assert.equal(isNewer('2.0.1', '2.0.0'), true);
  assert.equal(isNewer('v1.0.0', '2.0.0'), false);
});

console.log(`\n${n} tests OK`);
