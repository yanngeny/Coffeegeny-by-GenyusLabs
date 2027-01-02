// Tests de bout en bout : l'appli tourne dans un vrai navigateur (Chromium), avec une fausse base Supabase en
// mémoire et de faux modules Android (appareil photo, notifications, vibration, widget). Chaque scénario part
// d'un compte neuf. `npm run test:e2e` ; en CI, Chromium est installé par `npx playwright install chromium`.
// En local, CHROME=/chemin/vers/chrome utilise un navigateur déjà installé.
import { createServer } from 'node:http';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const MOCK = readFileSync(new URL('./mock-supabase.js', import.meta.url), 'utf8');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json' };

// Petit serveur de fichiers pour index.html, js/, vendor/…
const server = createServer((req, res) => {
  const path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^(\.\.[/\\])+/, '');
  const file = join(ROOT, path.endsWith('/') ? `${path}index.html` : path);
  if (!file.startsWith(ROOT) || !existsSync(file)) {
    res.writeHead(404);
    return res.end();
  }
  res.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream' });
  res.end(readFileSync(file));
});
await new Promise((ok) => server.listen(0, ok));
const BASE = `http://127.0.0.1:${server.address().port}/index.html`;

const VERSION = readFileSync(join(ROOT, 'js/version.js'), 'utf8').match(/VERSION = '([^']+)'/)[1];
const LABEL = 'Brûlerie de Pithecus\nMOKA SIDAMO\nÉthiopie\nSCA 85\n1900-2100 m\nNature\nFloral & fruité : fruits rouges, abricot\nTorréfié le 12/12/2026\nPoids net 250 g';
// Fausses fonctions du téléphone (vibration, notifications push, lecture d'étiquette), et traces des appels.
const FAKES = `
window.__vib = []; navigator.vibrate = (p) => (window.__vib.push(p), true);
window.__VAPID = 'AAAA'; window.__fakeOcr = ${JSON.stringify(LABEL)};
window.__perm = 'default';
window.Notification = { get permission() { return window.__perm; }, requestPermission: async () => (window.__perm = 'granted') };
window.PushManager = function () {};
(() => {
  let on = false;
  const sub = { endpoint: 'https://push.example/test', toJSON() { return { endpoint: this.endpoint, keys: { p256dh: 'k', auth: 'a' } }; } };
  const reg = { pushManager: { getSubscription: async () => (on ? sub : null), subscribe: async () => ((on = true), sub) } };
  Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: { register: async () => reg, getRegistration: async () => reg, ready: Promise.resolve(reg) } });
})();
`;

// Données d'un foyer type : un poste, trois cafés, des recettes et des tasses.
const SEED = (hid) => {
  const d = (n, h) => {
    const t = new Date();
    t.setDate(t.getDate() - n);
    t.setHours(h, 12, 0, 0);
    return t.toISOString();
  };
  const DB = window.__DB;
  DB.setups.push({ id: 's1', household_id: hid, name: 'Cuisine', machine: 'Lelit', grinder: 'DF54', grind_stepless: true, grind_min: 0, grind_max: 90, grinder_id: 'g-df54', coarser_up: true, refractometer: true, methods: ['m-espresso', 'm-piston'], created_by: 'u-yann' });
  DB.roasters.push({ id: 'r1', household_id: hid, name: 'Les Cafés Félix', created_by: 'u-yann' }, { id: 'r2', household_id: hid, name: 'Brûlerie de Pithecus', created_by: 'u-yann' });
  DB.coffees.push(
    { id: 'c1', household_id: hid, roaster_id: 'r1', name: 'Burundi Kayanza', country: 'Burundi', process: 'Lavé', status: 'active', roast_date: d(12, 12).slice(0, 10), bag_weight: 250, stock_g: 250, stock_at: d(10, 6), price: 15, blend: [], created_by: 'u-yann' },
    { id: 'c2', household_id: hid, roaster_id: 'r2', name: 'Congo Lac Kivu', country: 'RD Congo', process: 'Lavé', status: 'active', blend: [], created_by: 'u-yann' },
    { id: 'c3', household_id: hid, roaster_id: 'r2', name: 'Blend Maison', process: 'Assemblage', status: 'active', roast_date: d(2, 12).slice(0, 10), bag_weight: 250, stock_g: 80, stock_at: d(6, 6), blend: [], created_by: 'u-yann' },
  );
  DB.recipes.push(
    { id: 'rc1', household_id: hid, coffee_id: 'c1', setup_id: 's1', method_id: 'm-espresso', variant: 'Espresso 1:2', status: 'ok', params: { dose: 18, out: 36, grind: 18, time: 30 }, target_lo: 25, target_hi: 33, created_at: '1', created_by: 'u-yann' },
    { id: 'rc3', household_id: hid, coffee_id: 'c3', setup_id: 's1', method_id: 'm-piston', variant: 'Piston 1:16', status: 'ok', params: { dose: 30, water: 480, grind: 70, steep: 240 }, created_at: '3', created_by: 'u-yann' },
  );
  const b = (id, n, c, r, m, p, taste, rating) => DB.brews.push({ id, household_id: hid, user_id: 'u-yann', setup_id: 's1', coffee_id: c, recipe_id: r, method_id: m, params: p, taste, rating, flavors: [], notes: '', brewed_at: d(n, 7) });
  b('b1', 1, 'c1', 'rc1', 'm-espresso', { dose: 18, out: 36, grind: 18, time: 32 }, { acidity: 2, sweetness: 4, body: 3 }, 5);
  b('b2', 2, 'c1', 'rc1', 'm-espresso', { dose: 18, out: 36, grind: 18.5, time: 36 }, { bitterness: 3, body: 4, sweetness: 3 }, 3);
  b('b3', 3, 'c1', 'rc1', 'm-espresso', { dose: 18, out: 36, grind: 19, time: 27 }, {}, null);
  b('b4', 4, 'c3', 'rc3', 'm-piston', { dose: 30, water: 480, grind: 70, steep: 240 }, { body: 4 }, 4);
  b('b5', 5, 'c2', null, 'm-espresso', { dose: 18, out: 36, grind: 17, time: 30 }, {}, null);
  const p = DB.profiles.find((x) => x.id === 'u-yann');
  Object.assign(p, { current_setup_id: 's1', current_coffee_id: 'c1', current_recipe_id: 'rc1' });
};

const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME, args: ['--no-sandbox'] } : {});
const results = [];
const ONLY = process.env.ONLY;

// Ouvre l'appli sur un compte neuf avec le foyer type ; `run` déroule le scénario.
// install: true → la popup d'installation peut s'ouvrir (sinon « Ne plus afficher » est déjà choisi) ;
// notif: true → la fenêtre « Activer les notifications » peut s'ouvrir ;
// query : paramètres ajoutés à l'adresse (raccourcis de l'icône) ; `start` passe avant la connexion,
// first: true → `run` part du compte tout neuf, sans foyer ni données ;
// `init` est un script ajouté au chargement de chaque page, `setup` prépare le contexte (fausses réponses…).
async function scenario(name, run, { locale = 'fr-FR', install = false, notif = false, news = false, splash = false, query = '', first = false, start, init, setup, userAgent } = {}) {
  if (ONLY && !name.includes(ONLY)) return;
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale, ...(userAgent ? { userAgent } : {}) });
  await ctx.route('**/vendor/supabase.js', (r) => r.fulfill({ status: 200, contentType: 'text/javascript', body: MOCK }));
  await ctx.addInitScript(FAKES);
  if (!install) await ctx.addInitScript("localStorage.getItem('coffeegeny.web.install') || localStorage.setItem('coffeegeny.web.install', JSON.stringify({ never: true }));");
  if (!notif) await ctx.addInitScript("addEventListener('DOMContentLoaded', () => localStorage.setItem('coffeegeny.notif.ask.v1', JSON.stringify({ shown: 3 })))"); // après le calcul des nouveautés
  if (!install && !news) await ctx.addInitScript(`localStorage.setItem('coffeegeny.version', '${VERSION}')`);
  if (!splash) await ctx.addInitScript("sessionStorage.setItem('coffeegeny.nosplash', '1')"); // pas d'animation de démarrage
  if (init) await ctx.addInitScript(init);
  if (setup) await setup(ctx);
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('dialog', (d) => (errors.push(`fenêtre du navigateur : ${d.message()}`), d.accept()));
  // Les questions de l'appli reçoivent « oui » toutes seules, sauf si le scénario veut répondre (window.__noYes).
  await page.addInitScript(() => new MutationObserver(() => !window.__noYes && document.querySelector('[data-act="askyes"]')?.click()).observe(document, { childList: true, subtree: true }));
  await page.clock.install();
  const t0 = Date.now();
  try {
    await page.goto(BASE + query);
    await page.clock.runFor(1500);
    if (start) await start(page);
    if (await page.locator('[data-act="amode"][data-v="in"]').count()) await page.click('[data-act="amode"][data-v="in"]');
    await page.clock.runFor(200);
    if (await page.locator('.s-auth').count()) await page.click('[data-act="google"]');
    await page.clock.runFor(1500);
    if (first) {
      await run(page, ctx);
      if (errors.length) throw new Error(`erreur JavaScript : ${errors[0]}`);
      results.push([true, name, Date.now() - t0]);
      return;
    }
    await page.click('[data-act="mkhouse"]');
    await page.clock.runFor(1500);
    await page.click('[data-act="wzskip"]'); // premiers pas : plus tard
    await page.clock.runFor(300);
    await page.evaluate(SEED, await page.evaluate(() => window.__DB.households[0].id));
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await page.clock.runFor(1500);
    await run(page, ctx);
    if (errors.length) throw new Error(`erreur JavaScript : ${errors[0]}`);
    results.push([true, name, Date.now() - t0]);
  } catch (e) {
    results.push([false, name, Date.now() - t0, e.message.split('\n')[0] + (/Timeout/.test(e.message) ? ` [${e.message.match(/locator\(.*\)/)?.[0] || ''}]` : '') + (errors.length && !/erreur JavaScript/.test(e.message) ? ` (erreur JavaScript : ${errors[0]})` : '')]);
  } finally {
    await ctx.close();
  }
}

const check = (ok, what) => {
  if (!ok) throw new Error(what);
};
const text = (p, sel) => p.innerText(sel);
// Réglages, puis une de leurs sous-pages (set-<page>).
async function settingsPage(p, page) {
  await p.click('[data-act="go"][data-v="settings"]');
  await p.clock.runFor(300);
  await p.click(`[data-act="go"][data-v="set-${page}"]`);
  await p.clock.runFor(300);
}
// Attend qu'une condition (évaluée dans la page) devienne vraie, en faisant avancer l'horloge simulée.
async function until(p, fn, what, tries = 40) {
  for (let i = 0; i < tries; i++) {
    if (await p.evaluate(fn)) return;
    await p.clock.runFor(250);
    await p.waitForTimeout(25);
  }
  throw new Error(`délai dépassé : ${what}`);
}
const screen = (p) => p.evaluate(() => document.querySelector('.screen')?.dataset.s);
const db = (p, fn, arg) => p.evaluate(fn, arg);
async function brew(p, secs, after = async () => {}) {
  await p.click('[data-act="launch"]');
  await p.clock.runFor(secs * 1000 + 20);
  await p.click('[data-act="stop"]');
  await p.clock.runFor(300);
  await after();
  await p.click('[data-act="savebrew"]');
  await p.clock.runFor(1500);
}

/* ---------- scénarios ---------- */

// Boissons : un latte à côté de l'espresso, noté sur le lait, conseillé sur le lait.
await scenario('boissons : latte, notation, conseil, V60 glacé', async (p) => {
  const shot = async (n) => process.env.SHOTS && (await p.waitForTimeout(200), await p.screenshot({ path: `${process.env.SHOTS}/${n}.png` }));
  const tick = (ms = 400) => p.clock.runFor(ms);
  const slide = (k, v) => p.locator(`[data-in="${k}"]`).evaluate((el, x) => ((el.value = x), el.dispatchEvent(new Event('input', { bubbles: true }))), v);
  await p.click('.segadd');
  await tick();
  check(/Espresso/.test(await text(p, '#dkhead')) && /18 g → 36 g/.test(await text(p, '#dkhead')) && /DF54 18/.test(await text(p, '[data-act="dkmore"]')), 'repart de la recette du café');
  await p.click('[data-act="dkkind"][data-v="milk"]');
  await tick();
  check(/Latte[\s\S]*145 g de lait/.test(await text(p, '#dkhead')), `latte proposé : ${await text(p, '#dkhead')}`);
  await slide('dk.addr', '35');
  check(/Cortado/.test(await text(p, '#dkhead')) && (await text(p, '#dknames .on')) === 'Cortado' && (await p.locator('[data-in="dk.add"]').inputValue()) === '35', 'le nom suit le curseur');
  await p.click('#dknames button:has-text("Cappuccino")');
  await tick();
  check(/Cappuccino[\s\S]*90 g/.test(await text(p, '#dkhead')), 'raccourci cappuccino');
  await p.click('#dknames button:has-text("Latte")');
  await tick();
  await slide('dk.ratio', '2.5');
  check(/18 g → 45 g/.test(await text(p, '#dkhead')) && /1:2,5/.test(await text(p, '#rratio')), 'curseur du ratio');
  await slide('dk.ratio', '2');
  await shot('boisson-fiche');
  await p.click('[data-act="saverecipe"]');
  await tick(1500);
  const main = await text(p, 'main');
  check(/Latte/.test(await text(p, '.seg .on')) && /18 g → 36 g[\s\S]*\+ 145 g de lait/.test(main), `matin : ${main.slice(0, 200)}`);
  await shot('boisson-matin');
  await brew(p, 28, async () => {
    check((await p.locator('.taste').count()) === 0 && (await p.locator('.flrow[data-act="openwheel"]').count()) === 0 && (await p.locator('.mix button').count()) === 3, 'pas de curseurs de goût pour un latte');
    await p.click('[data-act="tastefull"]');
    check((await p.locator('.taste').count()) === 5 && (await p.locator('[data-act="openwheel"]').count()) === 1, 'café goûté avant : notation complète');
    await p.click('[data-act="tastefull"]');
    await p.click('[data-act="mix"][data-v="-1"]');
    await p.click('[data-act="rate"][data-v="3"]');
    await shot('boisson-note');
  });
  check(/Un peu moins de lait[\s\S]*145 g[\s\S]*120 g[\s\S]*Garde la mouture à 18/.test(await text(p, '.adv')), `conseil : ${await text(p, '.adv')}`);
  await shot('boisson-conseil');
  const b = await db(p, () => window.__DB.brews.at(-1));
  check(b.params.milk === 145 && b.params.mix === -1 && !Object.keys(b.taste).length, `tasse : ${JSON.stringify(b.params)}`);
  await p.click('[data-act="applyadv"]');
  await tick(1200);
  check(/\+ 120 g de lait/.test(await text(p, 'main')), 'quantité retenue');
  // Tasse trop rapide : la mouture change aussi sur l'espresso du même café.
  await brew(p, 15);
  await p.click('[data-act="applyadv"]');
  await tick(1200);
  const g = await db(p, () => window.__DB.recipes.filter((r) => r.coffee_id === 'c1' && r.method_id === 'm-espresso').map((r) => r.params.grind));
  check(g.length === 2 && g[0] === g[1] && g[0] !== 18, `mouture commune : ${g}`);
  await p.click('[data-act="go"][data-v="history"]');
  await tick();
  await p.click('[data-act="hmilk"]');
  await tick();
  check((await p.locator('.hrow').count()) === 2 && /(Latte|Flat white|Cappuccino) · 18 → 36 g · 120 g de lait/.test(await text(p, 'main')), 'historique : au lait seulement');
  await shot('boisson-historique');
  await p.click('[data-act="go"][data-v="matin"]');
  await tick();
  await p.click('.seg button:has-text("Espresso")');
  await tick();
  check(!/lait/.test(await text(p, '.recipe-big')), 'espresso nature intact');
  await brew(p, 28, async () => check((await p.locator('.taste').count()) === 5 && (await p.locator('.mix').count()) === 0, 'café nature : notation complète'));
});

// Retour du téléphone : jamais d'entrée ajoutée pendant un retour (deux retours rapprochés fermeraient l'appli), et le
// nombre d'entrées suit toujours la profondeur de l'appli.
await scenario('bouton Retour : deux retours de suite, tasse en cours, fenêtres', async (p) => {
  const tick = (ms = 300) => p.clock.runFor(ms);
  const lvl = () => p.evaluate(() => window.history.state?.coffeegeny || 0);
  await p.evaluate(() => {
    window.__noYes = true;
    window.__pushed = 0;
    const push = window.history.pushState.bind(window.history);
    window.history.pushState = (...a) => (window.__pushed++, push(...a));
  });
  const back = async () => {
    await p.evaluate(() => (window.__pushed = 0));
    await p.evaluate(() => window.history.back());
    await p.waitForTimeout(120);
    await tick();
    check((await p.evaluate(() => window.__pushed)) === 0, 'aucune entrée ajoutée pendant un retour');
  };
  check((await lvl()) === 0, `au départ : ${await lvl()}`);
  // Réglages › sous-page, puis deux retours sans toucher l'écran.
  await p.click('[data-act="go"][data-v="settings"]');
  await tick();
  await p.click('[data-act="go"][data-v="set-mesure"]');
  await tick();
  check((await lvl()) === 2, `deux niveaux : ${await lvl()}`);
  await back();
  check((await screen(p)) === 'settings', 'premier retour');
  await back();
  check((await screen(p)) === 'matin' && (await lvl()) === 0, 'deuxième retour');
  // Fermé avec les boutons de l'appli : les entrées en trop sont rendues.
  await p.click('.recipe-big .big');
  await tick();
  await p.click('.sheet [data-act="editrecipe"]');
  await tick();
  await p.click('[data-act="back"]');
  await p.waitForTimeout(120);
  await tick();
  check((await screen(p)) === 'matin' && (await lvl()) === 0, `flèche de l'appli : ${await lvl()}`);
  // Tasse mesurée : Retour demande d'abord, un deuxième retour confirme.
  const n = await db(p, () => window.__DB.brews.length);
  await p.click('[data-act="launch"]');
  await tick(20000);
  await back();
  check((await p.locator('.ask').count()) === 1 && /Abandonner cette tasse/.test(await text(p, '.ask')) && (await screen(p)) === 'chrono', 'le chrono n’est pas perdu');
  await p.click('#askno');
  await p.waitForTimeout(120);
  await tick(5000);
  await p.click('[data-act="stop"]');
  await tick();
  await back();
  check((await screen(p)) === 'result' && (await p.locator('.ask').count()) === 1, 'la notation non plus');
  await back();
  check((await screen(p)) === 'matin' && (await lvl()) === 0 && (await db(p, () => window.__DB.brews.length)) === n, 'deuxième retour : abandonnée');
  // Écran de fin.
  await brew(p, 28);
  await back();
  await p.waitForTimeout(120);
  await tick();
  check((await screen(p)) === 'matin' && (await lvl()) === 0, `après la fin : ${await screen(p)} ${await lvl()}`);
});

// Demandes de matériel : l'administrateur relie, ajoute ou redemande ; la personne concernée voit la question.
await scenario('administration : demandes de matériel', async (p) => {
  const tick = (ms = 500) => p.clock.runFor(ms);
  await p.evaluate(() => {
    window.__CPT.admin = true;
    const DB = window.__DB;
    ['Lelit Anna', 'Zeta Uno', 'Sage'].forEach((name, i) => DB.gear_requests.push({ id: `r${i}`, kind: 'machine', name, created_by: 'u-yann', status: 'open' }));
    Object.assign(DB.setups[0], { machine: 'Sage', machine_id: null });
  });
  await p.click('[data-act="go"][data-v="settings"]');
  await tick(1200);
  check(/3 demandes à traiter/.test(await text(p, '.sgroup.adm')), 'compteur');
  await p.click('[data-v="set-materiel"]');
  await tick();
  await p.click('[data-act="gropen"][data-v="r0"]');
  await tick();
  if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/demandes.png` });
  await p.click('#grhits [data-act="grlink"][data-v="m-lelit"]');
  await tick(900);
  await p.click('[data-act="gropen"][data-v="r1"]');
  await tick();
  await p.click('[data-act="gradd"]');
  await tick();
  check((await p.inputValue('[data-in="gr.brand"]')) === 'Zeta' && (await p.inputValue('[data-in="gr.model"]')) === 'Uno', 'marque et modèle devinés');
  await p.click('[data-act="grsave"]');
  await tick(900);
  await p.click('[data-act="gropen"][data-v="r2"]');
  await tick();
  await p.click('[data-act="grvague"]');
  await tick();
  if (await p.locator('#askyes').count()) await p.click('#askyes');
  await tick(900);
  const A = await p.evaluate(() => window.__ADM.map(([n, a]) => [n, a.p_request, a.p_gear ?? null]));
  check(JSON.stringify(A) === JSON.stringify([['admin_gear_done', 'r0', 'm-lelit'], ['admin_gear_add', 'r1', null], ['admin_gear_done', 'r2', null]]), JSON.stringify(A));
  check(/Aucune demande/.test(await text(p, 'main')), 'liste vide');

  await p.goBack();
  await tick();
  await p.click('[data-act="go"][data-v="matin"]');
  await tick(900);
  check(/modèle exact de ton matériel Sage/.test(await text(p, 'main')), 'la personne est interrogée');
  if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/redemande.png` });
});

// Un nouveau café déjà publié par d'autres : ratio et temps pour tous, mouture seulement avec le même moulin.
await scenario('réglages des autres à la première tasse d’un café', async (p) => {
  const shot = async (n) => process.env.SHOTS && (await p.waitForTimeout(250), await p.screenshot({ path: `${process.env.SHOTS}/${n}.png` }));
  await p.evaluate(() => {
    const DB = window.__DB;
    const x = (id, handle, grinder, params, name = 'Kenya Nyeri', roaster = 'Les Cafés Félix') => ({ id, handle, method_id: 'm-espresso', method_name: '', coffee: { name }, roaster, params, rating: 5, flavors: ['blackcurrant'], machine: 'Lelit', grinder });
    window.__OTHERS = [x('o1', 'lea.cafe', 'DF64', { dose: 17, out: 40, grind: 33, time: 29 }), x('o2', 'max.expresso', 'DF54', { dose: 18, out: 38, grind: 21, time: 28, milk: 120 }), x('o3', 'zoe', 'DF54', { dose: 18, out: 30, grind: 12 }, 'Colombie Huila', 'Autre')];
    DB.coffees.push({ id: 'c9', household_id: DB.households[0].id, roaster_id: 'r1', name: 'Kenya Nyeri', status: 'active', blend: [], created_by: 'u-yann' });
    Object.assign(DB.profiles.find((y) => y.id === 'u-yann'), { current_coffee_id: 'c9', current_recipe_id: null });
  });
  await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await p.clock.runFor(1500);
  const row = '[data-act="sheet"][data-v="others"]';
  check(/2 réglages[\s\S]*1 avec ton moulin/.test(await text(p, row)), `ligne : ${await text(p, row)}`);
  await shot('autres-matin');
  await p.click(row);
  await p.clock.runFor(300);
  const cards = await p.locator('.sheet .cpost').allInnerTexts();
  check(cards.length === 2 && /max\.expresso[\s\S]*Même moulin[\s\S]*120 g de lait[\s\S]*21/.test(cards[0]), `même moulin d’abord : ${cards[0]}`);
  check(/DF64[\s\S]*17 g → 40 g[\s\S]*Mouture à trouver/.test(cards[1]) && !/33/.test(cards[1]), `autre moulin sans sa mouture : ${cards[1]}`);
  await shot('autres-fenetre');
  await p.click('[data-act="othertry"][data-v="o1"]');
  await p.clock.runFor(1500);
  const r = await db(p, () => window.__DB.recipes.at(-1));
  check(r.coffee_id === 'c9' && r.params.out === 40 && r.params.grind !== 33 && /17 g → 40 g/.test(await text(p, 'main')), `recette : ${JSON.stringify(r.params)}`);
});

await scenario('matin : café, fraîcheur, stock, recette', async (p) => {
  const pick = await text(p, '.coffee-pick');
  check(/Burundi Kayanza/.test(pick) && /J\+12/.test(pick) && /au top/.test(pick), `écran du matin : ${pick}`);
  check(/reste ~196 g/.test(pick), `stock : ${pick}`);
  check(/18 g → 36 g/.test(await text(p, '.recipe-big')), 'recette en gros');
});

await scenario('tasse : chrono, dégustation, arômes, note, conseil de ratio', async (p) => {
  await brew(p, 29, async () => {
    await p.locator('[data-in="t.bitterness"]').fill('4');
    await p.click('[data-act="openwheel"]');
    const rot = () => p.evaluate(() => Number(getComputedStyle(document.querySelector('#wheel')).getPropertyValue('--r')));
    const h = () => p.evaluate(() => document.querySelector('#wheel').clientHeight);
    const [r0, h0] = [await rot(), await h()];
    const box = await p.locator('#wheel').boundingBox();
    const seen = (id) => p.evaluate((v) => {
      const x = document.querySelector(`.wh-n[data-v="${v}"] span`).getBoundingClientRect();
      const w = document.querySelector('#wheel').getBoundingClientRect();
      return x.left > 40 && x.top > w.top + 60 && x.bottom < w.bottom - 60;
    }, id);
    // Glisser fait tourner et ne choisit rien.
    await p.mouse.move(250, box.y + 420);
    await p.mouse.down();
    await p.mouse.move(250, box.y + 300, { steps: 6 });
    await p.mouse.up();
    await p.clock.runFor(2500);
    check((await rot()) < r0 - 8 && (await p.locator('.wh-n.on').count()) === 0, `la roue tourne : ${r0} → ${await rot()}`);
    for (let i = 0; i < 9 && !(await seen('peach')); i++) await p.click('[data-act="wheelturn"][data-v="1"]'), await p.clock.runFor(600);
    await p.locator('.wh-n[data-v="peach"] span').click();
    await p.locator('.wh-n[data-v="apricot"] span').click();
    check((await h()) === h0 && (await p.locator('.wh-c .chip').first().textContent()).startsWith('Abricot'), 'la roue garde sa taille, dernier choix en premier');
    await p.click('.wh-c [data-v="apricot"]');
    await p.goBack();
    await p.clock.runFor(300);
    check((await p.locator('.sheet').count()) === 0 && /Pêche/.test(await text(p, '.flrow')), 'Retour du téléphone : arômes gardés');
    await p.click('[data-act="rate"][data-v="4"]');
  });
  check((await screen(p)) === 'done', 'écran de fin');
  const adv = await text(p, '.adv');
  check(/Passe au ratio 1:1,75/.test(adv), `conseil : ${adv}`);
  check(/Prochaine tasse/i.test(adv) && /1:2[\s\S]*plus serré[\s\S]*1:1,75/.test(adv) && (await p.locator('.adv .nxr-dot').count()) === 2, `visuel du ratio : ${adv}`);
  check(/pour la prochaine tasse/.test(await text(p, '[data-act="applyadv"]')), 'bouton « prochaine tasse »');
  if (process.env.SHOTS) await p.locator('.card.adv').screenshot({ path: `${process.env.SHOTS}/prochaine-ratio.png` });
  const b = await db(p, () => window.__DB.brews.at(-1));
  check(b.params.time === 29 && b.rating === 4 && b.flavors[0] === 'peach', `tasse enregistrée : ${JSON.stringify(b)}`);
  await p.click('[data-act="applyadv"]');
  await p.clock.runFor(800);
  const r = await db(p, () => window.__DB.recipes.find((x) => x.id === 'rc1'));
  check(r.params.out === 32 && r.status === 'tune', `ratio retenu : ${JSON.stringify(r.params)}`);
});

await scenario('mouture apprise : tasse trop lente', async (p) => {
  await brew(p, 41);
  const adv = (await text(p, '.adv')).replace(/\n/g, ' | ');
  check(/Ouvre la mouture à 1[89],\d/.test(adv) && /dernières tasses/.test(adv), `conseil : ${adv}`);
  check(/Cette tasse[\s\S]*plus gros[\s\S]*Prochaine/.test(adv) && (await p.locator('.adv .nxr-move.right').count()) === 1, `visuel de la mouture : ${adv}`);
  if (process.env.SHOTS) await p.locator('.card.adv').screenshot({ path: `${process.env.SHOTS}/prochaine-mouture.png` });
});

await scenario('âge du paquet : mouture du jour recalée', async (p) => {
  // Paquet torréfié il y a 30 jours ; quatre tasses (10 à 22 jours) montrent qu'il faut affiner de 0,1 par jour.
  await p.evaluate(() => {
    const DB = window.__DB;
    const day = 86400000;
    const now = new Date();
    const roast = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 30, 12);
    const rd = `${roast.getFullYear()}-${String(roast.getMonth() + 1).padStart(2, '0')}-${String(roast.getDate()).padStart(2, '0')}`;
    DB.coffees.find((c) => c.id === 'c1').roast_date = rd;
    const hid = DB.households[0].id;
    [[22, 18.8], [18, 19.2], [14, 19.6], [10, 20]].forEach(([age, grind]) => DB.brews.push({ id: `ag${age}`, household_id: hid, coffee_id: 'c1', setup_id: 's1', recipe_id: 'rc1', method_id: 'm-espresso', brewed_at: new Date(+roast + age * day).toISOString(), params: { dose: 18, out: 36, grind, time: 29, roasted: rd }, taste: {}, notes: '', created_by: 'u-yann' }));
    DB.recipes.find((r) => r.id === 'rc1').params.grind = 18.8;
  });
  await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await p.clock.runFor(1500);
  const big = (await text(p, '.recipe-big')).replace(/\n/g, ' | ');
  check(/18 \(recette 18,8\)/.test(big) && /recalée : le paquet a vieilli/.test(big), `écran du matin : ${big}`);
  if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/age-paquet.png` });
  await brew(p, 29);
  const last = await db(p, () => window.__DB.brews.at(-1).params);
  check(last.grind === 18 && /^\d{4}-\d{2}-\d{2}$/.test(last.roasted), `tasse : ${JSON.stringify(last)}`);
  check((await db(p, () => window.__DB.recipes.find((x) => x.id === 'rc1').params.grind)) === 18, 'la recette suit la mouture du jour');
});

await scenario('grammage au dixième de gramme', async (p) => {
  // Dose du jour : un pas = 0,1 g.
  await p.click('[data-act="sheet"][data-v="dose"]');
  await p.click('[data-act="dosestep"][data-v="1"]');
  await p.clock.runFor(300);
  check((await p.locator('[data-in="dt.dose"]').inputValue()) === '18,1', 'dose du jour : 18,1 g');
  await p.locator('[data-in="dt.dose"]').fill('18,4');
  await p.locator('[data-in="dt.dose"]').blur();
  await p.clock.runFor(300);
  check(/18,4 g → 36,8 g/.test(await text(p, '.sheet')), `dose tapée : ${await text(p, '.sheet')}`);
  await p.click('.sheet [data-act="closesheet"].btn');
  await p.clock.runFor(300);
  // Poids en tasse : + 0,1 g, puis valeur tapée.
  await brew(p, 29, async () => {
    await p.click('[data-act="step"][data-v="out:1"]');
    await p.clock.runFor(200);
    check((await p.locator('[data-in="rw.out"]').inputValue()) === '36,9', 'poids en tasse : +0,1 g');
    await p.locator('[data-in="rw.out"]').fill('37,3');
    await p.locator('[data-in="rw.out"]').blur();
    await p.clock.runFor(200);
    if (process.env.SHOTS) await p.locator('.tiles').first().screenshot({ path: `${process.env.SHOTS}/grammes-dixieme.png` });
  });
  const b = await db(p, () => window.__DB.brews.at(-1).params);
  check(b.dose === 18.4 && b.out === 37.3, `tasse enregistrée : ${JSON.stringify(b)}`);
});

await scenario('chrono au bruit de la pompe : enregistrement, départ et arrêt seuls', async (p) => {
  // Faux micro : calme ou pompe, avec un peu de bruit.
  await p.evaluate(() => {
    const amb = Array.from({ length: 24 }, (_, b) => -78 + b * 0.3);
    const pump = amb.map((v, b) => (b < 8 ? v + 30 - b * 2 : v + 8));
    window.__pumpSound = 'calm';
    window.__pumpFrames = () => (window.__pumpSound === 'pump' ? pump : amb).map((v) => v + (Math.random() - 0.5) * 4);
  });
  const sound = (s) => p.evaluate((x) => (window.__pumpSound = x), s);
  await settingsPage(p, 'mesure');
  await p.click('[data-act="pumprec"]');
  await p.clock.runFor(200);
  await p.click('[data-act="pumpgo"]');
  await p.clock.runFor(1000);
  check(/Calme/.test(await text(p, '.sheet')), 'étape calme');
  await p.clock.runFor(2500);
  check(/Lance la pompe maintenant/.test(await text(p, '.sheet')), 'attend la pompe');
  await sound('pump');
  await p.clock.runFor(3600);
  check(/Pompe enregistrée/.test(await text(p, '.sheet')), `enregistrée : ${await text(p, '.sheet')}`);
  await p.clock.runFor(300);
  check(/Pompe en marche/.test(await text(p, '#pumplive')), 'test en direct : pompe en marche');
  await sound('calm');
  await p.clock.runFor(300);
  check(/Pompe arrêtée/.test(await text(p, '#pumplive')), 'test en direct : pompe arrêtée');
  if (process.env.SHOTS) await p.locator('.sheet').screenshot({ path: `${process.env.SHOTS}/pompe-enregistree.png` });
  await p.click('[data-act="pumpdone"].btn');
  await p.clock.runFor(300);
  check(/Pompe de .* enregistrée/.test(await text(p, '.pumpc')), 'carte des réglages');
  await p.click('[data-act="back"]');
  await p.clock.runFor(300);
  check(/Chrono intégré · pompe enregistrée/.test(await text(p, 'main')), 'accueil des réglages : état du chrono');
  // Tasse : le chrono attend la pompe, part seul, s'arrête seul.
  await p.click('[data-act="go"][data-v="matin"]');
  await p.clock.runFor(300);
  await p.click('[data-act="launch"]');
  await p.clock.runFor(2000);
  check(/En attente de la pompe/.test(await text(p, '.chrono')) && /^0[,.]0$/.test(await text(p, '#secs')), `en attente de la pompe : ${await text(p, '#secs')}`);
  if (process.env.SHOTS) await p.locator('.screen').screenshot({ path: `${process.env.SHOTS}/pompe-attente.png` });
  await sound('pump');
  await p.clock.runFor(28000);
  check(/Arrêt automatique/.test(await text(p, '.chrono')) && +(await text(p, '#secs')).replace(',', '.') >= 27, `chrono parti seul : ${await text(p, '#secs')}`);
  await sound('calm');
  await p.clock.runFor(1500);
  check((await screen(p)) === 'result', 'arrêt seul : écran du résultat');
  // Au dixième : la pompe a tourné 28 s ; l'écoute se fait par tranches de 50 ms.
  const v = +(await p.locator('[data-in="rw.time"]').inputValue()).replace(',', '.');
  check(Math.abs(v - 28) <= 0.2, `temps chronométré : ${v}`);
  await p.click('[data-act="savebrew"]');
  await p.clock.runFor(1500);
  const tm = await db(p, () => window.__DB.brews.at(-1).params.time);
  check(Math.abs(tm - 28) <= 0.2 && Math.round(tm * 10) === tm * 10, `tasse enregistrée à 28 s au dixième : ${tm}`);
  // L'empreinte est sur le compte ; un appareil qui n'a pas la sienne emprunte celle d'un autre.
  check((await db(p, () => window.__DB.pump_prints.map((r) => `${r.kind} ${r.print.pump.length}`).join())) === 'computer 24', 'empreinte gardée sur le compte');
  await sound('calm');
  await p.evaluate(() => {
    window.__DB.pump_prints[0].device = 'autre';
    window.__DB.pump_prints[0].kind = 'phone';
    for (const k of Object.keys(localStorage)) if (k.startsWith('coffeegeny.pump.')) localStorage.removeItem(k);
  });
  await p.click('[data-act="applyadv"], [data-act="validate"], [data-act="finish"]');
  await p.clock.runFor(1500);
  await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await p.clock.runFor(1500);
  await p.click('[data-act="launch"]');
  await p.clock.runFor(1000);
  check(/En attente de la pompe/.test(await text(p, '.chrono')), 'empreinte d’un autre appareil essayée');
  await p.click('[data-act="manualstart"]');
  await p.clock.runFor(26000);
  await p.click('[data-act="stop"]');
  await p.clock.runFor(300);
  await p.click('.note[data-act="pumprec"]');
  await p.clock.runFor(200);
  await p.click('[data-act="pumpgo"]');
  await p.clock.runFor(3200);
  await sound('pump');
  await p.clock.runFor(3500);
  await p.click('[data-act="pumpdone"].btn');
  await p.clock.runFor(300);
  check((await db(p, () => window.__DB.pump_prints.length)) === 2 && !(await p.locator('.note[data-act="pumprec"]').count()), 'cet appareil a maintenant la sienne');
  await p.click('[data-act="savebrew"]');
  await p.clock.runFor(1500);
  await p.click('[data-act="applyadv"], [data-act="validate"], [data-act="finish"]');
  await p.clock.runFor(1500);
  await p.click('.tabbar [data-v="settings"]');
  await p.clock.runFor(300);
  await p.click('[data-v="set-mesure"]');
  await p.clock.runFor(300);
  await p.click('[data-act="pumpforget"]');
  await p.clock.runFor(500);
  check((await db(p, () => window.__DB.pump_prints.length)) === 0 && /Enregistrer ma pompe/.test(await text(p, '.pumpc')), 'oubliée partout');
});

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1';
await scenario('iPhone et iPad : le micro n’est demandé que si on le choisit', async (p) => {
  await p.evaluate(() => {
    const v = Array.from({ length: 24 }, () => -90);
    window.__mic = 0;
    window.__pumpFrames = () => (window.__mic++, v);
    window.__DB.pump_prints.push({ user_id: 'u-yann', setup_id: 's1', device: 'autre', kind: 'phone', print: { pump: v.map((x) => x + 30), ambient: v, at: '2026-12-31T08:00:00Z' } });
  });
  await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await p.clock.runFor(1500);
  await p.click('[data-act="launch"]');
  await p.clock.runFor(3000);
  check((await p.evaluate(() => window.__mic)) === 0 && parseFloat((await text(p, '#secs')).replace(',', '.')) >= 2, 'micro pas demandé, chrono parti au toucher');
  await p.click('[data-act="stop"]');
  await p.clock.runFor(300);
  await p.click('[data-act="savebrew"]');
  await p.clock.runFor(1500);
  await p.click('[data-act="applyadv"], [data-act="validate"], [data-act="finish"]');
  await p.clock.runFor(1500);
  await settingsPage(p, 'mesure');
  check(!(await p.isChecked('[data-in="x.pumpauto"]')) && /redemandent l’accès/.test(await text(p, '.pumpc')), 'option éteinte et expliquée');
  await p.check('[data-in="x.pumpauto"]');
  await p.clock.runFor(300);
  await p.click('[data-act="back"]');
  await p.clock.runFor(300);
  await p.click('.tabbar [data-v="matin"]');
  await p.clock.runFor(300);
  await p.click('[data-act="launch"]');
  await p.clock.runFor(1000);
  check(/En attente de la pompe/.test(await text(p, '.chrono')) && (await p.evaluate(() => window.__mic)) > 0, 'écoute une fois choisie');
}, { userAgent: IPHONE });

await scenario('écran gardé allumé : toujours au chrono, et toute la préparation si on le choisit', async (p) => {
  const on = async () => {
    await p.waitForTimeout(60);
    return p.evaluate(() => window.__locks.filter((l) => !l.off).length);
  };
  const cup = async (v) => {
    await p.click('[data-act="launch"]');
    await p.clock.runFor(15 * 60000);
    check((await on()) === 1, 'chrono : allumé, même longtemps');
    // Autre appli puis retour : le navigateur a lâché le verrou, l'appli le reprend.
    await p.evaluate(() => window.__locks.forEach((l) => l.drop()));
    await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    check((await on()) === 1, 'repris au retour dans l’appli');
    await p.click('[data-act="stop"]');
    await p.clock.runFor(300);
    check((await on()) === v, `notation : ${v}`);
    await p.click('[data-act="savebrew"]');
    await p.clock.runFor(1500);
    check((await on()) === v, `conseil : ${v}`);
    await p.click('[data-act="applyadv"], [data-act="validate"], [data-act="finish"]');
    await p.clock.runFor(1500);
  };
  check((await on()) === 0, 'matin : veille normale par défaut');
  await cup(0);
  await settingsPage(p, 'mesure');
  await p.check('[data-in="x.stayon"]');
  check((await on()) === 0, 'réglages : pas concernés');
  await p.click('[data-act="back"]');
  await p.clock.runFor(300);
  await p.click('.tabbar [data-v="matin"]');
  await p.clock.runFor(300);
  check((await on()) === 1, 'matin : allumé');
  await p.clock.runFor(11 * 60000);
  check((await on()) === 0, 'oubliée 10 minutes : la veille revient');
  await p.click('.seg .on');
  check((await on()) === 1, 'un toucher la rallume');
  await cup(1);
}, {
  init: `window.__locks = [];
    Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: { request: async () => {
      const l = new EventTarget();
      l.off = false;
      l.drop = () => { if (!l.off) { l.off = true; l.dispatchEvent(new Event('release')); } };
      l.release = async () => l.drop();
      window.__locks.push(l);
      return l;
    } } });`,
});

await scenario('entretien : rien sans demande, réglage, rappel du matin, c’est fait', async (p) => {
  const shot = async (n) => process.env.SHOTS && (await p.waitForTimeout(300), await p.screenshot({ path: `${process.env.SHOTS}/entretien-${n}.png` }));
  const care = () => db(p, () => window.__DB.setups[0].care || null);
  check(!(await p.locator('.careb').count()), 'pas de rappel au départ');
  await settingsPage(p, 'postes');
  check(/Entretien/.test(await text(p, '.screen')) && (await p.locator('.carel').count()) === 2 && (await p.locator('.careg').count()) === 0, 'carte entretien, rien de réglé');
  await shot('carte-vide');
  await p.click('.carel[data-v$="|group"]');
  await p.clock.runFor(300);
  check(await p.isDisabled('[data-act="caresave"]'), 'groupe : une réponse d’abord');
  await shot('groupe-question');
  await p.click('[data-act="careon"][data-v="null"]');
  await p.clock.runFor(200);
  check(!(await p.locator('[data-act="carestep"]').count()) && /notice/.test(await text(p, '.sheet')), 'je ne sais pas : pas de rappel, la notice');
  await p.click('[data-act="careon"][data-v="true"]');
  await p.clock.runFor(200);
  for (let i = 0; i < 9; i++) await p.click('[data-act="carestep"][data-v="-1"]');
  check(/10 tasses/.test(await text(p, '.sheet')), 'au moins 10 tasses');
  // Dernière fois : le mois d'avant, au calendrier.
  await p.click('.sheet [data-act="cal"]');
  await p.clock.runFor(200);
  await p.click('[data-act="calmove"][data-v="-1"]');
  await p.clock.runFor(200);
  await p.click('.cday >> nth=0');
  await p.clock.runFor(200);
  await shot('groupe');
  await p.click('[data-act="caresave"]');
  await p.clock.runFor(600);
  const c = await care();
  check(c.group.on === true && c.group.every === 10 && !c.scale, `réglage gardé : ${JSON.stringify(c)}`);
  await p.click('.carel[data-v$="|scale"]');
  await p.clock.runFor(300);
  await shot('detartrage');
  await p.check('[data-in="x.careoff"]');
  await p.clock.runFor(200);
  await p.click('[data-act="caresave"]');
  await p.clock.runFor(600);
  check((await care()).scale.on === false && (await care()).group.every === 10 && /Pas de rappel/.test(await text(p, '.carel[data-v$="|scale"]')), 'détartrage coupé, groupe inchangé');
  await shot('carte');
  // Assez d'espressos depuis : le rappel arrive le matin.
  await p.evaluate(() => {
    for (let i = 0; i < 12; i++) window.__DB.brews.push({ ...window.__DB.brews[0], id: `care${i}`, setup_id: 's1', method_id: 'm-espresso', brewed_at: new Date(Date.now() - (i + 1) * 3600000).toISOString() });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await p.clock.runFor(1500);
  await p.click('[data-act="back"]');
  await p.clock.runFor(300);
  await p.click('.tabbar [data-v="matin"]');
  await p.clock.runFor(700);
  check(/Groupe à nettoyer/.test(await text(p, '.careb')), 'rappel du matin');
  await shot('matin');
  await p.click('.careb');
  await p.clock.runFor(300);
  await shot('rappel');
  await p.click('[data-act="carelater"]');
  await p.clock.runFor(600);
  check(!(await p.locator('.careb').count()) && (await care()).group.snooze >= 20, 'plus tard : dans 10 tasses');
  await p.evaluate(() => {
    Object.assign(window.__DB.setups[0].care, { seen: '' });
    window.__DB.setups[0].care.group.snooze = 0;
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await p.clock.runFor(1500);
  await p.click('.careb');
  await p.clock.runFor(300);
  await p.click('[data-act="caredone"]');
  await p.clock.runFor(600);
  check(!(await p.locator('.careb').count()) && Date.now() - Date.parse((await care()).group.from) < 86400000, 'c’est fait : compteur à zéro');
});

await scenario('tablette : menu à gauche en paysage, en bas en portrait, rien qui déborde', async (p) => {
  const box = (q) => p.locator(q).first().boundingBox();
  const over = () => p.evaluate(() => document.querySelector('.screen').scrollWidth - document.querySelector('.screen').clientWidth + document.documentElement.scrollWidth - innerWidth);
  for (const [w, h] of [[1180, 820], [820, 1180]]) {
    await p.setViewportSize({ width: w, height: h });
    await p.clock.runFor(300);
    const wide = w > h;
    for (const v of ['cafes', 'history', 'comptoir', 'settings', 'matin']) {
      await p.click(`.tabbar [data-v="${v}"]`);
      await p.clock.runFor(700);
      await p.waitForTimeout(250); // fin du glissement
      const [m, s] = [await box('.tabbar'), await box('.screen')];
      check(wide ? m.width <= 84 && m.height >= h - 2 && s.x >= m.width - 1 && s.width > 1000 : m.width >= w - 2 && m.height <= 62 && s.width >= w - 2, `${v} ${w} : menu ${Math.round(m.width)} × ${Math.round(m.height)}`);
      check((await over()) <= 0, `${v} ${w} : rien ne déborde`);
    }
  }
  await p.setViewportSize({ width: 390, height: 844 });
  await p.waitForTimeout(200); // le navigateur signale le changement de taille avec un léger retard
  await p.clock.runFor(300);
  check(!(await p.locator('.side').count()), 'téléphone : écran du matin inchangé');
});

await scenario('première tasse : régler la recette avant de faire une tasse', async (p) => {
  // Café neuf, encore jamais fait sur ce poste : pas de recette.
  await p.evaluate(() => {
    const DB = window.__DB;
    DB.coffees.push({ id: 'c9', household_id: DB.households[0].id, roaster_id: 'r1', name: 'Kenya Nyeri', status: 'active', blend: [], created_by: 'u-yann' });
    Object.assign(DB.profiles.find((x) => x.id === 'u-yann'), { current_coffee_id: 'c9', current_recipe_id: null });
  });
  await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await p.clock.runFor(1500);
  const big = await text(p, '.recipe-big');
  check(/Première tasse de ce café ici/.test(big) && (await p.locator('.recipe-big svg').count()) === 1, `bloc de départ : ${big}`);
  check((await p.locator('.recipe-big[data-act="newrecipe"][data-v="m-espresso"]').count()) === 1, 'bloc de départ cliquable');
  await p.click('.recipe-big');
  await p.clock.runFor(300);
  if (!(await p.locator('[data-in="fp.dose"]').count())) await p.click('[data-act="dkmore"]');
  check((await screen(p)) === 'recipe' && (await p.locator('[data-in="fp.dose"]').inputValue()) === '18', 'fiche recette remplie avec le point de départ');
  await p.fill('[data-in="fp.dose"]', '10');
  await p.fill('[data-in="fp.out"]', '20');
  await p.clock.runFor(100);
  check(/1:2\b/.test(await text(p, '#rratio')), 'ratio 1:2');
  await p.click('[data-act="saverecipe"]');
  await p.clock.runFor(1500);
  const after = await text(p, '.recipe-big');
  check((await screen(p)) === "matin" && /10 g → 20 g/.test(after), `écran du matin (${await screen(p)}) : ${after}`);
  check(/^Espresso$/m.test(await text(p, '.seg')), `onglet au nom court : ${await text(p, '.seg')}`);
  const rid = await db(p, () => window.__DB.profiles.find((x) => x.id === 'u-yann').current_recipe_id);
  check(!!rid && rid !== 'rc1', 'recette en cours = la nouvelle');
  await brew(p, 25);
  const b = await db(p, () => window.__DB.brews.at(-1));
  check(b.coffee_id === 'c9' && b.params.dose === 10 && b.params.out === 20 && b.recipe_id === rid, `tasse : ${JSON.stringify(b.params)}`);
  // Le « + » des recettes existantes marche toujours.
  await p.click('[data-act="finish"]');
  await p.clock.runFor(500);
  await p.click('.segadd');
  await p.clock.runFor(300);
  check((await screen(p)) === 'recipe', '« + » ouvre une nouvelle recette');
});

await scenario('réglages : accueil en groupes et sous-pages', async (p) => {
  await p.click('[data-act="go"][data-v="settings"]');
  await p.clock.runFor(300);
  const home = await text(p, 'main');
  check(['MON CAFÉ', 'PARTAGE', 'SUR CET APPAREIL', 'MES DONNÉES'].every((g) => home.toUpperCase().includes(g)), `groupes : ${home.slice(0, 200)}`);
  check(/Cuisine · Lelit · DF54/.test(home) && /Chrono intégré/.test(home), `états affichés : ${home.slice(0, 300)}`);
  if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/reglages-accueil.png`, fullPage: true });
  for (const [page, title] of [['compte', 'Mon compte'], ['comptoir', 'Mon pseudo'], ['postes', 'Postes café'], ['mesure', 'Mesure et chrono'], ['foyer', 'Foyer et membres'], ['communaute', 'Communauté'], ['recette', 'Recette reçue'], ['langue', 'Langue'], ['exports', 'Exports'], ['donnees', 'Données et confidentialité']]) {
    await p.click(`[data-act="go"][data-v="set-${page}"]`);
    await p.clock.runFor(200);
    check((await text(p, '.hd-t')) === title, `titre de la sous-page ${page} : ${await text(p, '.hd-t')}`);
    if (page === 'mesure' && process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/reglages-mesure.png`, fullPage: true });
    if (page === 'donnees') check(/Zone sensible/i.test(await text(p, 'main')) && (await p.locator('[data-act="leavehouse"]').count()) === 1, 'zone sensible');
    await p.click('[data-act="back"]');
    await p.clock.runFor(200);
    check((await screen(p)) === 'settings', `retour à l’accueil des réglages depuis ${page}`);
  }
  // Mesure : choisir la saisie directe met à jour l'état sur l'accueil.
  await p.click('[data-act="go"][data-v="set-mesure"]');
  await p.click('[data-act="setmode"][data-v="manual"]');
  await p.clock.runFor(300);
  check((await p.locator('.optc.on[data-v="manual"]').count()) === 1, 'option choisie');
  await p.click('[data-act="back"]');
  await p.clock.runFor(200);
  check(/Saisie directe/.test(await text(p, 'main')), 'état mis à jour');
});

await scenario('chrono au dixième de seconde', async (p) => {
  await p.click('[data-act="launch"]');
  await p.clock.runFor(12340);
  check((await text(p, '#secs')) === '12,3', `chrono : ${await text(p, '#secs')}`);
  if (process.env.SHOTS) await p.locator('.screen').screenshot({ path: `${process.env.SHOTS}/chrono-dixieme.png` });
  await p.clock.runFor(15000);
  await p.click('[data-act="stop"]');
  await p.clock.runFor(300);
  const stopped = await p.locator('[data-in="rw.time"]').inputValue();
  check(/^27,[34]$/.test(stopped), `temps arrêté au dixième : ${stopped}`);
  await p.click('[data-act="step"][data-v="time:1"]');
  await p.clock.runFor(200);
  check((await p.locator('[data-in="rw.time"]').inputValue()) === `28,${stopped.slice(-1)}`, '+1 s');
  await p.locator('[data-in="rw.time"]').fill('27,6');
  await p.locator('[data-in="rw.time"]').blur();
  await p.clock.runFor(200);
  await p.click('[data-act="savebrew"]');
  await p.clock.runFor(1500);
  check((await db(p, () => window.__DB.brews.at(-1).params.time)) === 27.6, 'tasse enregistrée à 27,6 s');
});

await scenario('minuteur guidé du piston, dose du jour, vibrations', async (p) => {
  await p.click('[data-act="sheet"][data-v="coffees"]');
  await p.click('[data-act="pickcoffee"][data-v="c3"]');
  await p.clock.runFor(800);
  await p.click('[data-act="sheet"][data-v="dose"]');
  await p.click('[data-act="doseset"]:has-text("2 tasses")');
  await p.click('.sheet .btn[data-act="closesheet"]');
  check(/60 g · 960 g d’eau/.test(await text(p, '.recipe-big')), 'dose du jour');
  await p.click('[data-act="launch"]');
  await p.clock.runFor(62000);
  check(/Remue doucement/.test(await text(p, '#steps')), 'étape 2');
  await p.clock.runFor(180000);
  check((await db(p, () => window.__vib.length)) >= 2, 'vibrations');
  await p.click('[data-act="stop"]');
  await p.click('[data-act="savebrew"]');
  await p.clock.runFor(1500);
  check((await db(p, () => window.__DB.brews.at(-1).params.water)) === 960, 'eau de la dose du jour');
});

await scenario('étiquette : nouveau café rempli depuis la photo', async (p) => {
  await p.click('[data-act="sheet"][data-v="coffees"]');
  await p.click('[data-act="photosrc"][data-v="scanphoto"]');
  await p.clock.runFor(200);
  const chooser = p.waitForEvent('filechooser');
  await p.click('.sheet [data-act="scanphoto"][data-v="camera"]');
  const fc = await chooser;
  check(fc.element() && (await fc.element().getAttribute('capture')) === 'environment', 'appareil photo arrière demandé');
  await fc.setFiles(new URL('../../icons/icon-512.png', import.meta.url).pathname);
  await until(p, () => !!document.querySelector('[data-in="c.country"]')?.value, 'étiquette lue', 80);
  await p.clock.runFor(300);
  check((await p.inputValue('[data-in="c.country"]')) === 'Éthiopie', 'pays lu');
  check((await p.getAttribute('[data-act="cal"]', 'data-day')) === '2026-12-12', 'date de torréfaction lue');
  await p.click('[data-act="savecoffee"]');
  await p.clock.runFor(1500);
  const c = await db(p, () => window.__DB.coffees.at(-1));
  check(c.name === 'Moka Sidamo' && c.bag_weight === 250 && c.stock_g === 250, `café : ${JSON.stringify(c)}`);
  check((await db(p, () => window.__DB.coffee_photos.length)) === 1, 'photo du paquet gardée');
});

await scenario('hors ligne : file d’attente puis envoi au retour du réseau', async (p, ctx) => {
  const n0 = await db(p, () => window.__DB.brews.length);
  await ctx.setOffline(true);
  await p.clock.runFor(300);
  await brew(p, 28);
  await p.click('[data-act="finish"]');
  await p.clock.runFor(500);
  check(/Hors ligne/.test(await text(p, '.offbar')), 'bandeau hors ligne');
  check((await db(p, () => window.__DB.brews.length)) === n0, 'rien envoyé hors ligne');
  await ctx.setOffline(false);
  await p.evaluate((n) => (window.__n0 = n), n0);
  await until(p, () => window.__DB.brews.length > window.__n0, 'envoi au retour du réseau', 60);
  await p.clock.runFor(500);
  check((await db(p, () => window.__DB.brews.length)) === n0 + 1, 'tasse envoyée au retour du réseau');
  check((await p.locator('.offbar').count()) === 0, 'bandeau disparu');
});

await scenario('historique : recherche, meilleures, comparaison, statistiques', async (p) => {
  await p.click('[data-act="go"][data-v="history"]');
  await p.clock.runFor(400);
  await p.click('[data-in="hq.q"]');
  await p.keyboard.type('pithecus');
  await p.clock.runFor(300);
  check((await p.locator('.hrow').count()) === 2, 'recherche');
  await p.fill('[data-in="hq.q"]', '');
  await p.dispatchEvent('[data-in="hq.q"]', 'input');
  await p.click('[data-act="hscope"][data-v="all"]');
  await p.click('[data-act="cmpmode"]');
  await p.locator('[data-act="cmppick"]').nth(0).click();
  await p.locator('[data-act="cmppick"]').nth(1).click();
  await p.clock.runFor(300);
  check((await screen(p)) === 'compare' && (await p.locator('.cmprow.diff').count()) > 0, 'comparaison');
  await p.click('[data-act="back"]');
  await p.click('[data-act="go"][data-v="stats"]');
  await p.clock.runFor(300);
  check(/5\s*tasses/.test(await text(p, '.stiles')), `statistiques : ${await text(p, '.stiles')}`);
});

await scenario('partage : recette importée depuis un lien', async (p) => {
  const link = await p.evaluate(async () => {
    const s = await import('/js/share.js');
    return s.shareLink(s.sharePayload({ coffee: { name: 'Gesha Panama', country: 'Panama' }, roaster: 'Ami', recipe: { method_id: 'm-espresso', params: { dose: 18, out: 40, grind: 16 } }, setup: { grinder: 'DF54' }, from: 'Claire' }));
  });
  await settingsPage(p, 'recette');
  await p.fill('[data-in="x.importtext"]', link);
  await p.dispatchEvent('[data-in="x.importtext"]', 'change');
  await p.click('[data-act="importpaste"]');
  await p.clock.runFor(300);
  await p.click('[data-act="importdo"]');
  await p.clock.runFor(1500);
  check(/Gesha Panama/.test(await text(p, '.coffee-pick')), 'café importé en cours');
  const r = await db(p, () => window.__DB.recipes.at(-1));
  check(r.params.grind === 16 && r.params.out === 40, `recette importée : ${JSON.stringify(r.params)}`);
});

await scenario('notifications : fenêtre des premiers lancements et rappels', async (p) => {
  check((await p.locator('.sheet [data-act="notifask"]').count()) === 1 && (await p.locator('.note.notif').count()) === 0, 'fenêtre');
  if (process.env.SHOTS) await p.waitForTimeout(300), await p.screenshot({ path: `${process.env.SHOTS}/notif-popup.png` });
  await p.click('.sheet [data-act="notifask"]');
  await p.clock.runFor(3000);
  check((await p.locator('.sheet').count()) === 0, 'fenêtre fermée');
  check((await db(p, () => window.__push?.endpoint)) === 'https://push.example/test', 'abonnement rangé sur le compte');
  const titles = await db(p, () => (window.__reminders || []).map((n) => n.title));
  check(titles.some((x) => /vieillit|est prêt/.test(x)), `rappels déposés : ${titles}`);
  check((await db(p, () => (window.__reminders || []).every((n) => n.rid && n.at && Date.parse(n.at) > Date.now()))), 'rappels datés dans le futur');
}, { notif: true });
await scenario('notifications : « Plus tard » ne revient pas tout de suite', async (p) => {
  await p.click('.sheet .btn.sec[data-act="closesheet"]');
  await p.clock.runFor(300);
  await p.click('[data-act="go"][data-v="settings"]');
  await p.clock.runFor(300);
  await p.click('[data-act="go"][data-v="matin"]');
  await p.clock.runFor(300);
  check((await p.locator('.sheet').count()) === 0 && (await p.evaluate(() => JSON.parse(localStorage.getItem('coffeegeny.notif.ask.v1')).shown)) === 1, 'une fois par jour');
}, { notif: true });

const SHARED = (await import('../../js/share.js')).shareLink((await import('../../js/share.js')).sharePayload({ coffee: { name: 'Gesha Village' }, roaster: 'Café Lomi', recipe: { method_id: 'm-espresso', params: { dose: 17, out: 40, grind: 15, time: 30 } }, setup: {} }), '');
await scenario(
  'partage : lien de recette ouvert dans le navigateur',
  async (p) => {
    await until(p, () => document.querySelector('.screen')?.dataset.s === 'import', 'aperçu de la recette reçue', 40);
    check(/Gesha Village/.test(await text(p, 'main')), 'café de la recette');
    check(!/r=/.test(await p.evaluate(() => location.search)), 'lien retiré de l’adresse');
  },
  { query: SHARED },
);

await scenario('sauvegarde : exporter, perdre un café, restaurer', async (p) => {
  const json = await p.evaluate(async () => (await import('/js/data.js')).exportJson());
  await p.evaluate(() => {
    const DB = window.__DB;
    DB.coffees = DB.coffees.filter((c) => c.id !== 'c3');
    DB.recipes = DB.recipes.filter((r) => r.coffee_id !== 'c3');
    DB.brews = DB.brews.filter((b) => b.coffee_id !== 'c3');
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await p.clock.runFor(1500);
  const n = await db(p, () => window.__DB.coffees.length);
  await settingsPage(p, 'donnees');
  await p.setInputFiles('[data-in="x.backup"]', { name: 'sauvegarde.json', mimeType: 'application/json', buffer: Buffer.from(json) });
  await until(p, () => /restaurée/.test(document.querySelector('.toast')?.textContent || ''), 'restauration');
  const after = await db(p, () => ({ coffees: window.__DB.coffees.map((c) => c.name), recipes: window.__DB.recipes.length, piston: window.__DB.brews.filter((b) => b.method_id === 'm-piston').length }));
  check(after.coffees.length === n + 1 && after.coffees.includes('Blend Maison'), `cafés après restauration : ${after.coffees}`);
  check(after.recipes === 2 && after.piston === 1, `recette et tasse du café restauré : ${JSON.stringify(after)}`);
  // une deuxième restauration n'ajoute rien
  await p.setInputFiles('[data-in="x.backup"]', { name: 'sauvegarde.json', mimeType: 'application/json', buffer: Buffer.from(json) });
  await until(p, () => /déjà dans ton foyer/.test(document.querySelector('.toast')?.textContent || ''), 'seconde restauration sans effet');
  check((await db(p, () => window.__DB.coffees.length)) === n + 1, 'pas de doublon');
});

await scenario(
  'raccourci de l’icône : Refaire mon café',
  async (p) => {
    await until(p, () => document.querySelector('.screen')?.dataset.s === 'chrono', 'chrono lancé par le raccourci', 60);
    check(!/go=/.test(await p.evaluate(() => location.search)), 'paramètre retiré de l’adresse');
  },
  { query: '?go=brew' },
);
await scenario(
  'raccourci de l’icône : Nouveau paquet',
  async (p) => {
    check((await screen(p)) === 'coffee', 'fiche d’un nouveau café');
  },
  { query: '?go=newcoffee' },
);

await scenario('coût de la tasse, dépenses et caféine', async (p) => {
  await brew(p, 29);
  const b = await db(p, () => window.__DB.brews.at(-1));
  check(b.params.cost === 1.08, `coût figé : ${JSON.stringify(b.params)}`);
  const doneTxt = await text(p, '.donep');
  check(/1,08\s€ la tasse/.test(doneTxt) && /≈ 175 mg de caféine/.test(doneTxt), `fin : ${doneTxt}`);
  // Le paquet suivant coûte plus cher : la tasse déjà bue garde son prix.
  await p.evaluate(() => (window.__DB.coffees.find((c) => c.id === 'c1').price = 30));
  await p.click('[data-act="finish"]');
  await p.clock.runFor(500);
  await p.click('[data-act="go"][data-v="history"]');
  await p.clock.runFor(300);
  await p.click('[data-act="go"][data-v="stats"]');
  await p.clock.runFor(300);
  const st = await text(p, 'main');
  if (process.env.SHOTS) await p.locator('.spend').locator('..').screenshot({ path: `${process.env.SHOTS}/depenses.png` });
  check(/Dépenses par mois/.test(st) && /Ce mois-ci/.test(st) && /mg\s*de caféine par jour de café/.test(st), `stats : ${st.slice(0, 400)}`);
  await p.click('[data-act="back"]');
  await p.clock.runFor(300);
  await p.locator(`[data-act="delbrew"][data-v="${b.id}"]`).click();
  await p.clock.runFor(800);
  check(!(await db(p, (id) => window.__DB.brews.some((x) => x.id === id), b.id)), 'tasse supprimée');
});

// Photo de l'écran d'une balance à LED (chiffres à segments) : le poids et le temps doivent être lus sur l'image,
// même quand la lecture de texte ne rend que du bruit.
const BALANCE = new URL('./fixtures/balance-led.jpg', import.meta.url);
// Texte de l'écran, plus les valeurs des champs (poids saisissables au clavier).
const fieldValues = (p) => p.evaluate(() => `${document.querySelector('.screen')?.innerText} ${[...document.querySelectorAll('.screen input')].map((i) => i.value).join(' ')}`.replace(/\s+/g, ' '));
async function scalePhotoFlow(p, pick) {
  await settingsPage(p, 'mesure');
  await p.click('[data-act="setmode"][data-v="photo"]');
  await p.clock.runFor(500);
  await p.click('[data-act="back"]');
  await p.clock.runFor(300);
  await p.click('[data-act="go"][data-v="matin"]');
  await p.clock.runFor(300);
  await pick();
  await until(p, () => document.querySelector('.screen')?.dataset.s === 'result', 'écran du résultat', 80);
  await p.clock.runFor(300);
  const v = await fieldValues(p);
  check(/39[.,]7/.test(v) && /\b31\b/.test(v), `poids et temps lus sur la photo : ${v.slice(0, 300)}`);
}
await scenario('photo de la balance : photo importée de la photothèque', async (p) => {
  await scalePhotoFlow(p, async () => {
    const chooser = p.waitForEvent('filechooser');
    await p.click('[data-act="launch"][data-v="gallery"]');
    const fc = await chooser;
    check(!(await fc.element().getAttribute('capture')), 'photothèque (pas l’appareil photo forcé)');
    await fc.setFiles(BALANCE.pathname);
  });
});
await scenario(
  'photo de la balance : appareil photo et lecture des segments',
  async (p) => {
    await scalePhotoFlow(p, async () => {
      const chooser = p.waitForEvent('filechooser');
      await p.click('[data-act="launch"]:not([data-v])');
      const fc = await chooser;
      check((await fc.element().getAttribute('capture')) === 'environment', 'appareil photo pour Lancer');
      await fc.setFiles(BALANCE.pathname);
    });
  },
  {},
);

await scenario('poste avec moulin intégré, catalogue tenu par l’équipe', async (p) => {
  await settingsPage(p, 'postes');
  await p.click('[data-act="newsetup"]');
  await p.clock.runFor(300);
  await p.fill('[data-in="s.name"]', 'Bureau');
  // Breville est le nom de Sage hors d'Europe : le modèle doit être reconnu quand même.
  await p.fill('[data-in="s.machine"]', 'breville barista-express');
  await p.locator('[data-in="s.machine"]').blur();
  await p.clock.runFor(200);
  check((await p.locator('[data-in="s.grinder"]').count()) === 1, 'champ Moulin présent avant de cocher');
  await p.check('[data-in="s.grinder_builtin"]');
  await p.clock.runFor(300);
  check((await p.locator('[data-in="s.grinder"]').count()) === 0, 'champ Moulin masqué une fois la case cochée');
  check((await p.inputValue('[data-in="s.grind_max"]')) === '16', 'graduation du moulin intégré reprise du catalogue');
  await p.click('[data-act="savesetup"]');
  await p.clock.runFor(800);
  const s = await db(p, () => window.__DB.setups.find((x) => x.name === 'Bureau'));
  check(s && s.grinder_builtin === true && s.grinder_id === 'g-sage-be' && s.machine_id === 'm-sage-be', `poste relié au catalogue : ${JSON.stringify(s)}`);
  check(/\(moulin intégré\)/.test(await text(p, 'main')), 'liste des postes : moulin intégré');
  // Moulin inconnu : pas d'ajout au catalogue, une demande pour l'équipe.
  const before = await db(p, () => window.__DB.catalog_gear.length);
  await p.click('[data-act="newsetup"]');
  await p.clock.runFor(300);
  await p.fill('[data-in="s.name"]', 'Chalet');
  await p.fill('[data-in="s.grinder"]', 'Moulin Mystère 3000');
  await p.locator('[data-in="s.grinder"]').blur();
  await p.clock.runFor(300);
  // Nom libre refusé : il faut choisir, ou demander l'ajout avec une marque et un modèle.
  await p.click('[data-act="savesetup"]');
  await p.clock.runFor(500);
  check(!(await db(p, () => window.__DB.setups.some((x) => x.name === 'Chalet'))) && (await db(p, () => window.__DB.gear_requests.length)) === 0, 'nom hors catalogue refusé');
  await p.click('#gs-grinder [data-act="gearask"]');
  await p.clock.runFor(300);
  await p.fill('[data-in="ga.model"]', '');
  await p.click('[data-act="gearsend"]');
  await p.clock.runFor(300);
  check((await p.locator('.sheet').count()) === 1, 'marque seule refusée');
  await p.fill('[data-in="ga.model"]', 'Mystère 3000');
  await p.clock.runFor(3000);
  if (process.env.SHOTS) await p.waitForTimeout(300), await p.screenshot({ path: `${process.env.SHOTS}/demande.png` });
  await p.click('[data-act="gearsend"]');
  await p.clock.runFor(600);
  check((await p.locator('.sheet').count()) === 0 && /ajout demandé/.test(await text(p, 'main')), 'nom provisoire accepté');
  // Marque seule : tous ses modèles.
  await p.click('[data-in="s.machine"]');
  await p.keyboard.type('sage');
  check(/Quel modèle de Sage/.test(await text(p, '#gs-machine')) && /Barista Express/.test(await text(p, '#gs-machine')), 'marque seule : ses modèles');
  await p.fill('[data-in="s.machine"]', '');
  await p.click('[data-act="savesetup"]');
  await p.clock.runFor(800);
  check((await db(p, () => window.__DB.catalog_gear.length)) === before, 'catalogue inchangé');
  const req = await db(p, () => window.__DB.gear_requests);
  check(req.some((r) => r.kind === 'grinder' && r.name === 'Moulin Mystère 3000'), `demande d’ajout : ${JSON.stringify(req)}`);
  // Mot oublié : « Lelit PL41EM » propose « Lelit Anna PL41EM », accepté d'un appui.
  await p.click('[data-act="newsetup"]');
  await p.clock.runFor(300);
  await p.fill('[data-in="s.name"]', 'Atelier');
  await p.fill('[data-in="s.machine"]', 'Lelit PL41EM');
  await p.locator('[data-in="s.machine"]').blur();
  await p.clock.runFor(300);
  check(/tu voulais dire « Lelit Anna PL41EM »/.test(await text(p, 'main')), 'suggestion du bon nom');
  await p.click('[data-act="gearpick"]');
  await p.clock.runFor(200);
  check((await p.inputValue('[data-in="s.machine"]')) === 'Lelit Anna PL41EM', 'nom corrigé');
  // Recherche pendant la frappe : mots dans le désordre et faute ; un appui choisit et remplit la graduation.
  await p.click('[data-in="s.grinder"]');
  await p.keyboard.type('encor bara');
  check(/Baratza Encore/.test(await text(p, '#gs-grinder')), 'propositions pendant la frappe');
  if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/recherche.png` });
  await p.click('#gs-grinder [data-act="gearpick"]');
  await p.clock.runFor(200);
  check((await p.inputValue('[data-in="s.grinder"]')) === 'Baratza Encore' && (await p.inputValue('[data-in="s.grind_max"]')) === '40', 'moulin choisi, graduation remplie');
  // Faute de frappe laissée telle quelle : reliée quand même à l'enregistrement, avec son vrai nom.
  await p.fill('[data-in="s.grinder"]', 'Baratza Encor');
  await p.locator('[data-in="s.grinder"]').blur();
  await p.clock.runFor(300);
  await p.click('[data-act="savesetup"]');
  await p.clock.runFor(800);
  const s3 = await db(p, () => window.__DB.setups.find((x) => x.name === 'Atelier'));
  const reqs2 = await db(p, () => window.__DB.gear_requests.length);
  check(s3.machine_id === 'm-lelit' && s3.grinder_id === 'g-encore' && s3.grinder === 'Baratza Encore' && reqs2 === req.length, `poste relié malgré la faute : ${JSON.stringify(s3)}`);
});

await scenario('aide des mots de la dégustation', async (p) => {
  await brew(p, 29, async () => {
    if (process.env.SHOTS) {
      await p.locator('[data-k="acidity"]').scrollIntoViewIfNeeded();
      await p.screenshot({ path: `${process.env.SHOTS}/degustation.png` });
    }
    await p.click('[data-act="tastehelp"][data-v="acidity"]');
    await p.clock.runFor(300);
    if (process.env.SHOTS) {
      await p.waitForTimeout(800);
      await p.screenshot({ path: `${process.env.SHOTS}/aide.png` });
    }
    const sheet = await text(p, '.sheet');
    check(/citron/.test(sheet) && /chicorée/.test(sheet) && /thé trop infusé/.test(sheet), `explications : ${sheet.slice(0, 200)}`);
    check((await p.locator('.thelp-item.on#thelp-acidity').count()) === 1, 'critère touché mis en avant');
    await p.click('.sheet [data-act="closesheet"]');
    await p.clock.runFor(300);
    check((await p.locator('.sheet').count()) === 0, 'fenêtre refermée');
    const b = await db(p, () => window.__DB.brews.length);
    check(b >= 0 && (await p.locator('input[data-in="t.acidity"]').count()) === 1, 'curseur toujours là, aucune note ajoutée par l’aide');
  });
});

await scenario('aides : ratio, temps, mouture, conseil', async (p) => {
  // Fiche recette : ratio affiché et mis à jour pendant la saisie, « ? » sur les champs.
  await p.click('.recipe-big [data-act="editrecipe"]');
  await p.clock.runFor(300);
  const before = await text(p, '#rratio');
  await p.click('[data-act="dkmore"]');
  await p.fill('[data-in="fp.out"]', '45');
  await p.clock.runFor(100);
  const after = await text(p, '#rratio');
  check(before !== after && /1:2[,.]5/.test(after), `ratio en direct : ${before} → ${after}`);
  if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/recette.png`, fullPage: true });
  check((await p.locator('[data-act="help"][data-v="time"], [data-act="help"][data-v="dose"]').count()) >= 2, '« ? » sur les champs de la recette');
  await p.click('[data-act="help"][data-v="ratio"]');
  await p.clock.runFor(300);
  let sheet = await text(p, '.sheet');
  check(/18 g de café pour 36 g/.test(sheet) && /Voir aussi/.test(sheet), `explication du ratio : ${sheet.slice(0, 120)}`);
  // « Voir aussi » mène à une autre notion dans la même fenêtre.
  await p.click('.sheet [data-act="help"][data-v="dose"]');
  await p.clock.runFor(300);
  sheet = await text(p, '.sheet');
  check(/dixième de gramme/.test(sheet), 'notion liée ouverte');
  await p.click('.sheet .btn[data-act="closesheet"]');
  await p.clock.runFor(300);
  await p.click('[data-act="back"]');
  await p.clock.runFor(300);
  // Écran du résultat et conseil du lendemain.
  await brew(p, 29, async () => {
    if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/resultat.png` });
    check((await p.locator('.card.step [data-act="help"][data-v="time"]').count()) === 1, '« ? » sur le temps');
    check((await p.locator('.card.step [data-act="help"][data-v="grind"]').count()) === 1, '« ? » sur la mouture');
    await p.click('.card.step [data-act="help"][data-v="time"]');
    await p.clock.runFor(300);
    check(/25 à 33 s/.test(await text(p, '.sheet')), 'explication du temps');
    await p.click('.sheet .btn[data-act="closesheet"]');
    await p.clock.runFor(300);
  });
  check((await p.locator('.card.adv [data-act="help"][data-v="advice"]').count()) === 1, '« ? » sur le conseil du lendemain');
});

await scenario(
  'anglais',
  async (p) => {
    check(/target/.test(await text(p, '.recipe-big')), 'écran du matin en anglais');
    await p.click('[data-act="go"][data-v="settings"]');
    check(/Settings/.test(await text(p, '.hd-m')), 'réglages en anglais');
  },
  { locale: 'en-GB' },
);

// iPhone (Safari) : popup d'installation, carte des réglages, photo du paquet, lien de recette web.
await scenario(
  'iPhone : popup d’installation, carte Installer, photo du paquet, lien web',
  async (p) => {
    check((await p.locator('.sheet').count()) === 0, 'aucune popup après connexion (installation déjà proposée)');
    // Réglages : carte « Installer Coffeegeny », rappels annoncés après installation, pas d'APK ni de Santé Connect.
    await p.click('[data-act="go"][data-v="settings"]');
    await p.clock.runFor(300);
    const card = await text(p, '.webcard');
    check(/Installer Coffeegeny/.test(card) && /rappels/.test(card), `carte Installer : ${card}`);
    check((await p.locator('[data-act="getandroid"], [data-act="checkupd"], [data-act="getupd"], [data-v="set-sante"]').count()) === 0, 'ni APK, ni mise à jour à télécharger, ni Santé Connect');
    check(/se met à jour toute seule/.test(await text(p, 'main')), 'mise à jour automatique expliquée');
    await p.click('[data-act="installopen"]');
    await p.clock.runFor(300);
    check(/Sur l’écran d’accueil/.test(await text(p, '.sheet.install')) && (await p.locator('.sheet.install .ios-share').count()) === 1, 'étapes Safari avec l’icône Partager');
    await p.click('.sheet.install [data-act="installnever"]');
    await p.clock.runFor(300);
    check((await p.locator('.sheet').count()) === 0, 'popup fermée');
    check(JSON.parse(await p.evaluate(() => localStorage.getItem('coffeegeny.web.install'))).never === true, '« Ne plus afficher » retenu');
    await p.click('[data-act="go"][data-v="matin"]');
    await p.clock.runFor(300);
    // La lecture d'étiquette est proposée ; la photo du paquet passe par un choix d'image, réduite à 480 px.
    await p.click('[data-act="sheet"][data-v="coffees"]');
    check((await p.locator('[data-act="photosrc"][data-v="scanphoto"]').count()) === 1, 'Photographier un nouveau paquet');
    await p.click('[data-act="newcoffee"]');
    await p.clock.runFor(300);
    await p.click('[data-act="photosrc"][data-v="bagphoto"]');
    await p.clock.runFor(200);
    const chooser = p.waitForEvent('filechooser');
    await p.click('.sheet [data-act="bagphoto"][data-v="gallery"]');
    await (await chooser).setFiles(new URL('../../icons/icon-512.png', import.meta.url).pathname);
    await until(p, () => !!document.querySelector('img.bagph'), 'miniature du paquet');
    const w = await p.evaluate(() => new Promise((ok) => { const i = new Image(); i.onload = () => ok(i.naturalWidth); i.src = document.querySelector('img.bagph').src; }));
    check(w === 480, `miniature réduite à 480 px : ${w}`);
    await p.click('[data-act="back"]');
    await p.clock.runFor(300);
    // Recette partagée : un lien web.
    await p.click('[data-act="editrecipe"]');
    await p.clock.runFor(300);
    await p.click('[data-act="sheet"][data-v="share"]');
    await p.clock.runFor(300);
    check(/ouvre Coffeegeny dans le navigateur/.test(await text(p, '.sheet')), 'texte du partage web');
    await p.click('[data-act="sharelink"]');
    await p.clock.runFor(300);
    const shared = await db(p, () => window.__shared?.text || '');
    check(/http:\/\/127\.0\.0\.1:\d+\/index\.html\?r=/.test(shared) && !/com\.genyuslabs/.test(shared), `lien partagé : ${shared}`);
  },
  {
    install: true,
    userAgent: IPHONE,
    init: 'navigator.share = async (o) => { window.__shared = o; }; delete window.PushManager;',
    start: async (p) => {
      // Premier lancement : popup d'installation qui explique l'intérêt.
      const pop = await text(p, '.sheet.install');
      check(/Installer Coffeegeny/.test(pop) && /rappels/.test(pop) && /Partager/.test(pop), `popup d’installation : ${pop}`);
      await p.click('.sheet.install [data-act="installlater"]');
      await p.clock.runFor(300);
      check((await p.locator('.sheet').count()) === 0, '« Plus tard » ferme la popup');
      await p.reload();
      await p.clock.runFor(1500);
      check((await p.locator('.sheet').count()) === 0, 'pas reproposée le jour même');
      await p.evaluate(() => { const s = JSON.parse(localStorage.getItem('coffeegeny.web.install')); s.last -= 86400000; localStorage.setItem('coffeegeny.web.install', JSON.stringify(s)); });
      await p.reload();
      await p.clock.runFor(1500);
      check((await p.locator('.sheet.install').count()) === 1, 'reproposée le lendemain');
      await p.click('.sheet.install [data-act="installlater"]');
      await p.clock.runFor(300);
    },
  },
);

await scenario(
  'iPhone : rappels seulement une fois l’appli installée',
  async (p) => {
    await p.click('[data-act="go"][data-v="settings"]');
    await p.clock.runFor(300);
    await p.click('[data-act="go"][data-v="set-rappels"]');
    await p.clock.runFor(300);
    check(/une fois Coffeegeny installée/.test(await text(p, 'main')) && (await p.locator('main [data-act="installopen"]').count()) === 1, 'rappels : installer d’abord');
  },
  { userAgent: IPHONE, init: 'delete window.PushManager;' },
);

await scenario(
  'appli déjà installée sur l’écran d’accueil',
  async (p) => {
    check((await p.locator('.sheet').count()) === 0, 'pas de popup d’installation');
    await p.click('[data-act="go"][data-v="settings"]');
    await p.clock.runFor(300);
    check((await p.locator('.webcard').count()) === 0 && (await p.locator('[data-act="installopen"]').count()) === 0, 'plus de carte d’installation');
  },
  {
    install: true,
    userAgent: IPHONE,
    // display-mode standalone simulé (ouverte depuis l'écran d'accueil)
    init: `const mm = window.matchMedia.bind(window); window.matchMedia = (q) => (/display-mode: standalone/.test(q) ? { matches: true, media: q, addEventListener() {}, removeEventListener() {} } : mm(q));`,
    start: async (p) => check((await p.locator('.sheet').count()) === 0, 'pas de popup au premier lancement'),
  },
);

// Historique : une tasse déjà notée se corrige ; le reste de la tasse ne bouge pas.
await scenario('historique : modifier une tasse, procédés multiples', async (p) => {
  await db(p, () => Object.assign(window.__DB.brews.find((b) => b.id === 'b1').params, { cost: 1.08, roasted: '2026-12-17' }));
  await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await p.clock.runFor(1500);
  await p.click('[data-act="go"][data-v="history"]');
  await p.clock.runFor(300);
  await p.click('[data-act="editbrew"][data-v="b1"]');
  await p.clock.runFor(300);
  check((await screen(p)) === 'result' && /Modifier la tasse/.test(await text(p, '.screen')) && /Burundi Kayanza/.test(await text(p, '.screen')), 'tasse rouverte');
  if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/modifier-tasse.png` });
  await p.click('[data-act="rate"][data-v="4"]');
  await p.click('[data-act="tclear"][data-v="body"]');
  await p.click('[data-act="step"][data-v="grind:1"]');
  await p.click('[data-act="more"]');
  await p.fill('[data-in="r.notes"]', 'Mieux refroidi');
  await p.click('[data-act="savebrew"]');
  await p.clock.runFor(1000);
  const b = await db(p, () => window.__DB.brews.find((x) => x.id === 'b1'));
  check(b.rating === 4 && b.taste.body === undefined && b.taste.sweetness === 4 && b.notes === 'Mieux refroidi' && b.params.grind > 18, `tasse corrigée : ${JSON.stringify(b)}`);
  check(b.params.cost === 1.08 && b.params.roasted === '2026-12-17' && b.params.dose === 18, 'le reste ne bouge pas');
  check((await screen(p)) === 'history' && /Mieux refroidi/.test(await text(p, '.screen')), 'retour à l’historique');
  check((await db(p, () => window.__DB.brews.length)) === 5, 'pas de tasse en plus');
  if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/historique.png` });
  // Retour sans enregistrer : rien ne change.
  await p.click('[data-act="editbrew"][data-v="b1"]');
  await p.click('[data-act="rate"][data-v="1"]');
  await p.click('[data-act="back"]');
  await p.clock.runFor(300);
  check((await screen(p)) === 'history' && (await db(p, () => window.__DB.brews.find((x) => x.id === 'b1').rating)) === 4, 'retour sans enregistrer');
  // Procédés multiples.
  await p.click('[data-act="go"][data-v="cafes"]');
  await p.clock.runFor(300);
  await p.click('[data-act="editcoffee"][data-v="c1"]');
  await p.clock.runFor(500);
  await p.click('[data-act="proc"][data-v="Lavé"]');
  await p.click('[data-act="proc"][data-v="Nature"]');
  await p.click('[data-act="proc"][data-v="Anaérobie"]');
  if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/procedes.png`, fullPage: true });
  await p.click('[data-act="savecoffee"]');
  await p.clock.runFor(1000);
  check((await db(p, () => window.__DB.coffees.find((c) => c.id === 'c1').process)) === 'Nature, Anaérobie', 'deux procédés enregistrés');
});

// Barre du bas : quatre écrans, au toucher ou en glissant ; bouton Retour ; écran « Mes cafés ».
await scenario('barre du bas, glissement, bouton Retour, mes cafés', async (p, ctx) => {
  const shot = async (n) => process.env.SHOTS && (await p.waitForTimeout(250), await p.screenshot({ path: `${process.env.SHOTS}/${n}.png` }));
  const cdp = await ctx.newCDPSession(p);
  const swipe = async (from, to, y = 420) => {
    const pt = (x) => [{ x, y }];
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pt(from) });
    for (let i = 1; i <= 6; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: pt(from + ((to - from) * i) / 6) });
    const mid = await p.evaluate(() => !!document.querySelector('.ghost'));
    if (process.env.SHOTS && to < 200) await p.screenshot({ path: `${process.env.SHOTS}/nav-glisse.png` });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await p.clock.runFor(400);
    return mid;
  };
  check((await p.locator('.tabbar .tb').count()) === 5 && (await p.locator('.tb-c.on').count()) === 1, 'barre à cinq entrées, café au centre');
  check(await p.evaluate(() => document.querySelector('.tabbar').getBoundingClientRect().bottom <= innerHeight + 1), 'barre entière à l’écran');
  await shot('nav-matin');
  // Glisser vers la droite : historique, puis cafés ; au bout, on reste.
  check(await swipe(80, 330), 'l’écran voisin suit le doigt');
  check((await screen(p)) === 'history' && (await p.locator('.ghost').count()) === 0, `glissé vers l’historique : ${await screen(p)}`);
  await swipe(80, 330, 780 - 120);
  check((await screen(p)) === 'cafes', `glissé vers les cafés : ${await screen(p)}`);
  await swipe(80, 330);
  check((await screen(p)) === 'cafes', 'au bout de la barre');
  await shot('nav-cafes');
  // Trois paquets, le café en cours d'abord ; toucher un autre paquet en fait le café en cours.
  check((await p.locator('.bagc').count()) === 3 && /Burundi Kayanza/.test(await text(p, '.bagc.on')) && /En cours/.test(await text(p, '.bagc.on')), 'mes cafés');
  check((await p.locator('.bagc.on .bagbar i').count()) === 1, 'ce qu’il reste du paquet');
  await p.click('[data-act="usecoffee"][data-v="c3"]');
  await p.clock.runFor(600);
  check((await db(p, () => window.__DB.profiles.find((x) => x.id === 'u-yann').current_coffee_id)) === 'c3' && /Blend Maison/.test(await text(p, '.bagc.on')), 'autre café en cours');
  await p.click('[data-act="usecoffee"][data-v="c3"]');
  await p.clock.runFor(300);
  check((await screen(p)) === 'matin', 'touché deux fois : on va le préparer');
  await swipe(330, 80);
  check((await screen(p)) === 'comptoir', 'glissé vers le comptoir');
  await p.clock.runFor(500);
  await swipe(330, 80, 300);
  check((await screen(p)) === 'settings', `glissé vers les réglages : ${await screen(p)}`);
  await shot('nav-reglages');
  // Fiche d'un café, puis bouton Retour du téléphone : fiche → cafés → matin.
  await p.click('[data-act="go"][data-v="cafes"]');
  await p.click('[data-act="editcoffee"][data-v="c1"]');
  await p.clock.runFor(300);
  check((await p.locator('.tabbar').count()) === 0, 'pas de barre sur une fiche');
  for (const want of ['cafes', 'matin']) {
    await p.evaluate(() => window.history.back());
    await p.waitForTimeout(150);
    await p.clock.runFor(200);
    check((await screen(p)) === want, `bouton Retour : ${await screen(p)}, attendu ${want}`);
  }
  // Pas de barre pendant une tasse.
  await p.click('[data-act="launch"]');
  await p.clock.runFor(300);
  check((await p.locator('.tabbar').count()) === 0, 'pas de barre pendant le chrono');
});

// Tasse réussie : la question en quittant l'écran de fin ; deux refus de suite et elle ne revient plus.
await scenario('comptoir : question après une tasse réussie, point sur l’onglet', async (p) => {
  const shot = async (n) => process.env.SHOTS && (await p.waitForTimeout(300), await p.screenshot({ path: `${process.env.SHOTS}/${n}.png` }));
  const tick = (ms = 500) => p.clock.runFor(ms);
  const cup = async (n) => {
    await brew(p, 28, async () => p.click(`[data-act="rate"][data-v="${n}"]`));
    await tick(800);
    check((await p.locator('[data-act="pubyes"]').count()) === 0, 'le conseil d’abord, la question après');
    await p.click('[data-act="finish"], [data-act="applyadv"]');
    await tick(900);
  };
  check((await p.locator('.tdot').count()) === 1, 'point : tasses jamais vues');
  await shot('cpt-point');
  await cup(3);
  check((await p.locator('.sheet').count()) === 0 && (await screen(p)) === 'matin', 'rien après une tasse moyenne');
  await cup(5);
  check(/Tu la montres au comptoir/.test(await text(p, '.sheet')) && (await p.locator('.sheet .cp-big').count()) === 1, 'question avec aperçu');
  await shot('cpt-question');
  await p.click('[data-act="pubyes"]');
  await tick();
  await p.fill('[data-in="cp.handle"]', 'yann_df54');
  await p.click('[data-act="savepseudo"]');
  await tick(900);
  check((await screen(p)) === 'matin' && (await p.locator('.sheet').count()) === 0 && (await p.evaluate(() => window.__CPT.posts.some((x) => x.handle === 'yann_df54' || x.user_id === 'u-yann'))), 'publiée, retour au matin');
  await cup(4);
  await p.click('[data-act="pubno"]');
  await tick();
  check((await screen(p)) === 'matin', 'refus : retour au matin');
  await cup(5);
  await p.goBack();
  await tick();
  check((await screen(p)) === 'matin' && (await p.locator('.sheet').count()) === 0, 'Retour du téléphone = refus');
  await cup(5);
  check((await p.locator('.sheet').count()) === 0 && (await screen(p)) === 'matin', 'plus de question après deux refus');
  // « Oui, et les prochaines aussi » : les suivantes partent seules, sauf si on décoche.
  await p.evaluate(() => Object.keys(localStorage).filter((k) => k.includes('comptoir.non')).forEach((k) => localStorage.removeItem(k)));
  const posts = () => p.evaluate(() => window.__CPT.posts.filter((x) => x.user_id === 'u-yann').length);
  const auto = () => p.evaluate(() => window.__DB.profiles.find((x) => x.id === 'u-yann').auto_publish);
  check(!(await auto()), 'jamais activé sans le demander');
  await cup(5);
  await p.click('[data-act="pubauto"]');
  await tick(900);
  const n0 = await posts();
  check((await auto()) === true && (await screen(p)) === 'matin', 'choix retenu');
  await cup(4);
  check((await p.locator('.sheet').count()) === 0 && (await posts()) === n0 + 1, 'publiée sans question');
  await cup(3);
  check((await posts()) === n0 + 1, 'une tasse moyenne ne part pas');
  await brew(p, 28, async () => p.click('[data-act="rate"][data-v="5"]'));
  await tick(800);
  check((await p.locator('[data-act="pubskip"]').getAttribute('aria-checked')) === 'true' && (await posts()) === n0 + 1, 'cochée, pas encore partie');
  await shot('cpt-auto');
  await p.click('[data-act="pubskip"]');
  await p.click('[data-act="finish"], [data-act="applyadv"]');
  await tick(900);
  check((await posts()) === n0 + 1 && (await screen(p)) === 'matin', 'décochée : elle reste chez soi');
  await p.click('[data-act="go"][data-v="comptoir"]');
  await tick(800);
  await p.click('[data-act="go"][data-v="matin"]');
  await tick();
  check((await p.locator('.tdot').count()) === 0, 'point effacé après la visite');
  // Un café mis en avant : la fenêtre s'ouvre au retour dans l'appli, une seule fois.
  await p.evaluate(() => (window.__CPT.spot = { id: 'sp9', roaster: 'Les Cafés Félix', intro: 'Deux frères, un four.', shop_url: 'https://boutique.example/x', starts_on: '2026-01-01', ends_on: '2026-01-08', coffee: { name: 'Alizée', country: 'Burundi' }, photo: '', sponsored: false }));
  const back = async () => {
    await tick(960000);
    await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await tick(800);
  };
  await back();
  check(/café de la semaine/.test(await text(p, '.sheet')) && /Alizée/.test(await text(p, '.sheet')), 'fenêtre de la semaine');
  await shot('cpt-semaine-popup');
  await p.click('.sheet [data-act="closesheet"]');
  await tick();
  check((await p.locator('.tdot').count()) === 1, 'le point reste pour le comptoir');
  await back();
  check((await p.locator('.sheet').count()) === 0, 'une seule fois');
});
// Le comptoir : publier avec un pseudo, offrir un café, suivre, chercher, essayer, signaler, bloquer.
await scenario('comptoir : publier, réagir, chercher, essayer, bloquer', async (p) => {
  const shot = async (n) => process.env.SHOTS && (await p.waitForTimeout(300), await p.screenshot({ path: `${process.env.SHOTS}/${n}.png` }));
  const tick = (ms = 400) => p.clock.runFor(ms);
  await brew(p, 28, async () => p.click('[data-act="rate"][data-v="5"]'));
  await tick(800);
  check((await screen(p)) === 'done', 'fin de tasse');
  // Première publication : le pseudo est demandé ; pris, invalide, puis bon.
  await p.click('.pubrow');
  await tick();
  check((await p.inputValue('[data-in="cp.handle"]')) === '', 'le prénom n’est pas proposé comme pseudo');
  await shot('cpt-pseudo');
  for (const [h, msg] of [['a', /Entre 3 et 20/], ['max.expresso', /déjà pris/]]) {
    await p.fill('[data-in="cp.handle"]', h);
    await p.click('[data-act="savepseudo"]');
    await tick();
    check(msg.test(await text(p, '.toast')), `refus du pseudo « ${h} »`);
  }
  await p.fill('[data-in="cp.handle"]', 'Yann DF54');
  await p.click('[data-act="savepseudo"]');
  await tick(900);
  check((await p.locator('.sheet').count()) === 0 && (await p.getAttribute('.pubrow', 'aria-checked')) === 'true' && /yann_df54/.test(await text(p, '.pubrow')), `publiée : ${await text(p, '.pubrow')}`);
  await shot('cpt-fin');
  const sent = await p.evaluate(() => window.__CPT.calls.filter(([n]) => n === 'publish_brew').map(([, a]) => Object.keys(a).join()));
  check(sent.length === 1 && sent[0] === 'p_brew', 'seul l’identifiant de la tasse est envoyé');
  await p.click('[data-act="finish"], [data-act="applyadv"]');
  await tick();
  // Le fil : ma tasse, les autres ; un nom de café piégé reste du texte.
  await p.click('[data-act="go"][data-v="comptoir"]');
  await tick(800);
  check((await p.locator('.cpost').count()) === 3 && /yann_df54/.test(await text(p, '.cpost >> nth=0')), 'le fil');
  check(/Santa <b>Rosa<\/b>/.test(await text(p, 'main')), 'nom de café affiché tel quel');
  await shot('cpt-fil');
  await p.click('[data-act="like"][data-v="p1"]');
  await tick();
  check(/5/.test(await text(p, '[data-act="like"][data-v="p1"]')) && (await p.evaluate(() => window.__CPT.likes.has('p1'))), 'café offert');
  await p.click('.cpost [data-act="follow"][data-v="u-max"]');
  await tick();
  await p.click('[data-act="cptonly"][data-v="1"]');
  await tick();
  check((await p.locator('.cpost').count()) === 2 && !/lea_v60/.test(await text(p, 'main')), 'mes abonnements');
  await p.click('[data-act="cptonly"][data-v=""]');
  await tick();
  // Recherche : même moulin, puis au clavier.
  await p.click('[data-act="samegear"][data-v="grinder"]');
  await tick();
  check((await p.locator('.cperson').count()) === 1 && /max\.expresso/.test(await text(p, '.cperson')), 'même moulin');
  await p.click('[data-act="samegear"][data-v="grinder"]');
  await p.click('[data-in="cp.q"]');
  await p.keyboard.type('comandante');
  await tick(800);
  check((await p.locator('.cperson').count()) === 1 && /lea_v60/.test(await text(p, '.cperson')) && (await p.inputValue('[data-in="cp.q"]')) === 'comandante', 'recherche par matériel');
  await p.click('.cperson [data-act="who"]');
  await tick();
  check(/lea_v60/.test(await text(p, '.cwho')) && (await p.locator('.sheet .cpost').count()) === 1, 'profil');
  await shot('cpt-profil');
  await p.click('.scrim', { position: { x: 20, y: 20 } });
  await p.fill('[data-in="cp.q"]', '');
  await tick(500);
  // Essayer : même moulin, la mouture suit.
  await p.click('[data-act="trypost"][data-v="p1"]');
  await tick();
  check((await screen(p)) === 'import' && /Alizée/.test(await text(p, 'main')) && /Même moulin/.test(await text(p, 'main')), 'essayer la recette');
  await p.click('[data-act="importdo"]');
  await tick(900);
  check(await db(p, () => window.__DB.recipes.some((r) => r.params.grind === 16.5 && r.params.out === 38)), 'recette ajoutée');
  // Signaler, bloquer, débloquer.
  await p.click('[data-act="go"][data-v="comptoir"]');
  await tick(500);
  await p.click('[data-act="postmenu"][data-v="p1"]');
  await p.click('[data-act="reportpost"]');
  await tick();
  check(await p.evaluate(() => window.__CPT.reports.includes('p1')), 'signalée');
  await p.click('[data-act="postmenu"][data-v="p1"]');
  await p.click('.sheet [data-act="blockuser"]');
  await tick(600);
  check(!/max\.expresso/.test(await text(p, 'main')), 'bloqué : plus dans le fil');
  await settingsPage(p, 'comptoir');
  await tick(500);
  check((await p.locator('.adm, [data-v="set-avant"], [data-v="set-signal"]').count()) === 0, 'mise en avant réservée à l’administrateur');
  check(/max\.expresso/.test(await text(p, 'main')), 'liste des personnes bloquées');
  await shot('cpt-reglages');
  await p.click('[data-act="unblock"]');
  await tick(600);
  await p.click('[data-act="leavecomptoir"]');
  await tick(600);
  check(await p.evaluate(() => !window.__CPT.me && window.__CPT.posts.every((x) => x.user_id !== 'u-yann')), 'comptoir quitté');
});

// Torréfacteur de la semaine : programmé par l'administrateur depuis un de ses cafés, ajouté en un geste par les autres.
await scenario(
  'comptoir : torréfacteur de la semaine',
  async (p) => {
    const tick = (ms = 500) => p.clock.runFor(ms);
    await p.click('[data-act="go"][data-v="settings"]');
    await tick();
    check((await p.locator('.adm .srow').count()) === 3 && /pour tout le monde/.test(await text(p, '.adm')) && (await p.locator('.sgroup:not(.adm) [data-v="set-avant"]').count()) === 0, 'rubrique Administration à part');
    if (process.env.SHOTS) await p.locator('.adm').scrollIntoViewIfNeeded(), await p.waitForTimeout(250), await p.screenshot({ path: `${process.env.SHOTS}/adm-reglages.png` });
    await p.click('[data-act="go"][data-v="set-avant"]');
    await tick();
    check(/chez tout le monde/.test(await text(p, '.admbar')), 'rappel en haut de l’écran');
    check((await p.locator('.wkrow').count()) === 8 && /cette semaine/.test(await text(p, '.wkrow >> nth=0')), 'programme sur 8 semaines');
    await p.click('[data-act="spotnew"] >> nth=1');
    await tick(200);
    await p.click('[data-act="sheet"][data-v="spotcoffee"]');
    await p.clock.runFor(200);
    await p.click('[data-act="spotcoffee"][data-v="c1"]');
    await p.clock.runFor(200);
    await p.fill('[data-in="sp.intro"]', 'Une petite maison près de chez nous.');
    await p.fill('[data-in="sp.shop_url"]', 'http://pas-securise.example');
    await p.click('[data-act="savespot"]');
    await tick();
    check(/https:/.test(await text(p, '.toast')), 'lien sans https refusé');
    await p.fill('[data-in="sp.shop_url"]', 'https://boutique.example/burundi');
    await p.click('[data-act="savespot"]');
    await tick(900);
    if (process.env.SHOTS) await p.waitForTimeout(250), await p.screenshot({ path: `${process.env.SHOTS}/adm-avant.png` });
    const s = await p.evaluate(() => window.__CPT.spot);
    check(s && s.roaster === 'Les Cafés Félix' && s.coffee.name === 'Burundi Kayanza' && !('notes' in s.coffee) && (new Date(s.ends_on) - new Date(s.starts_on)) / 864e5 === 7, `mise en avant : ${JSON.stringify(s)}`);
    // Deuxième café trois semaines plus loin ; puis la première est déplacée, sans rechoisir le café.
    check(/Libre/.test(await text(p, '.wkrow >> nth=0')) && /Les Cafés Félix/.test(await text(p, '.wkrow >> nth=1')), 'semaine prise');
    await p.click('.wkrow >> nth=3 >> [data-act="spotnew"]');
    await tick(200);
    await p.click('[data-act="sheet"][data-v="spotcoffee"]');
    await tick(200);
    await p.click('[data-act="spotcoffee"][data-v="c3"]');
    await tick(200);
    await p.click('[data-act="savespot"]');
    await tick(900);
    check((await p.locator('.wkrow.on').count()) === 2, 'deux semaines programmées');
    if (process.env.SHOTS) await p.waitForTimeout(250), await p.screenshot({ path: `${process.env.SHOTS}/programme.png` });
    await p.click('.wkrow >> nth=1 >> [data-act="spotedit"]');
    await tick(200);
    check((await p.inputValue('[data-in="sp.shop_url"]')) === 'https://boutique.example/burundi' && /Burundi Kayanza/.test(await text(p, 'main')), 'modification préremplie');
    await p.click('[data-act="sheet"][data-v="spotweek"]');
    await tick(200);
    check((await p.locator('.sheet .wrow').count()) === 25, `semaines libres seulement : ${await p.locator('.sheet .wrow').count()}`);
    if (process.env.SHOTS) await p.waitForTimeout(250), await p.screenshot({ path: `${process.env.SHOTS}/programme-semaine.png` });
    await p.click('.sheet .wrow >> nth=0');
    await tick(200);
    await p.click('[data-act="savespot"]');
    await tick(900);
    const L = await p.evaluate(() => window.__CPT.spots.map((x) => [x.coffee.name, x.starts_on, x.ends_on]));
    check(L.length === 2 && L[0][0] === 'Burundi Kayanza' && /en ce moment/.test(await text(p, '.wkrow >> nth=0')), `déplacée : ${JSON.stringify(L)}`);
    await p.click('.wkrow >> nth=1 >> [data-act="spotnew"]');
    await tick(200);
    await p.goBack();
    await tick(200);
    check((await p.locator('.wks').count()) === 1, 'Retour : le formulaire se ferme');
    await p.click('[data-act="back"]');
    await p.click('[data-act="go"][data-v="comptoir"]');
    await tick(800);
    check(/Les Cafés Félix/.test(await text(p, '.cspot')) && (await p.getAttribute('.cspot a', 'href')) === 'https://boutique.example/burundi', 'carte de la semaine');
    if (process.env.SHOTS) await p.waitForTimeout(300), await p.screenshot({ path: `${process.env.SHOTS}/cpt-semaine.png` });
    await p.click('[data-act="spotadd"]');
    await tick();
    check(/déjà ce café/.test(await text(p, '.twin')), 'café de la semaine déjà connu');
    await p.click('[data-act="twinnew"]');
    await tick();
    check((await screen(p)) === 'coffee' && (await p.inputValue('[data-in="c.name"]')) === 'Burundi Kayanza' && (await p.inputValue('[data-in="c.roaster"]')) === 'Les Cafés Félix', 'fiche déjà remplie');
  },
  { init: 'window.__cptAdmin = true;' },
);

// Première ouverture après une mise à jour : les nouveautés, une seule fois ; on les relit dans les réglages.
await scenario(
  'nouveautés après une mise à jour',
  async (p) => {
    const pop = await text(p, '.sheet');
    check(/Nouveautés/.test(pop) && pop.includes(VERSION) && /V60/.test(pop), `nouveautés depuis la dernière version vue : ${pop}`);
    await p.click('.sheet .btn');
    await p.clock.runFor(300);
    check((await p.locator('.sheet').count()) === 0, 'fenêtre fermée');
    check((await p.evaluate(() => localStorage.getItem('coffeegeny.version'))) === VERSION, 'version vue notée');
    await p.click('[data-act="go"][data-v="settings"]');
    await p.clock.runFor(300);
    await p.click('[data-act="opennews"]');
    await p.clock.runFor(300);
    check(/Nouveautés/.test(await text(p, '.sheet')), 'nouveautés dans les réglages');
  },
  { news: true, init: "localStorage.getItem('coffeegeny.version') || localStorage.setItem('coffeegeny.version', '2.33.0');" },
);

// Écran de démarrage : la tasse devient le bouton de lancement ; un toucher passe l'animation ; fondu ailleurs.
await scenario(
  'démarrage animé',
  async (p) => {
    const box = () => p.locator('#splash').count();
    await p.evaluate(() => window.__keep());
    await p.reload();
    check((await box()) === 1, 'écran de démarrage au lancement');
    let morph = false;
    for (let i = 0; i < 200 && (await box()); i++) {
      morph ||= await p.evaluate(() => /circle/.test(document.getElementById('splash')?.style.clipPath || ''));
      await p.clock.runFor(32);
    }
    check(morph, 'le fond se referme sur le bouton');
    check((await box()) === 0 && (await screen(p)) === 'matin', 'écran du matin ensuite');
    check(await p.evaluate(() => document.getElementById('app').style.opacity === '' && !!document.querySelector('.launch .cup') && document.querySelector('.launch').getAttribute('aria-label') === 'Lancer'), 'bouton au logo');
    // Toucher : on passe.
    await p.evaluate(() => window.__keep());
    await p.reload();
    await p.clock.runFor(400);
    if (await box()) await p.mouse.click(200, 200);
    await p.clock.runFor(100);
    check((await box()) === 0 && (await screen(p)) === 'matin', 'un toucher passe l’animation');
  },
  {
    splash: true,
    start: async (p) => {
      await p.clock.runFor(1500);
      check((await p.locator('#splash').count()) === 0, 'fondu sur l’écran de connexion');
    },
  },
);

await scenario('matin : écran allégé, dose et recette en un geste', async (p) => {
  const main = await text(p, 'main');
  check(!/Yann|Café en cours|À tester|Chrono|Dose :/i.test(main), `écran allégé : ${main}`);
  check(/36 g en 32 s · mouture 18$/m.test(await text(p, '.last')), `dernière tasse : ${await text(p, '.last')}`);
  if (process.env.SHOTS) {
    await p.screenshot({ path: `${process.env.SHOTS}/matin-clair.png` });
    await p.emulateMedia({ colorScheme: 'dark' });
    await p.screenshot({ path: `${process.env.SHOTS}/matin-sombre.png` });
  }
  await p.click('.recipe-big .big');
  await p.clock.runFor(300);
  await p.click('.sheet [data-act="editrecipe"]');
  await p.clock.runFor(300);
  check((await screen(p)) === 'recipe' && (await p.locator('.sheet').count()) === 0, 'recette depuis la dose du jour');
  await p.goBack();
  await p.clock.runFor(300);
  await p.click('.last');
  await p.clock.runFor(300);
  check((await screen(p)) === 'history', 'dernière tasse : historique');
});

// SOS réglage : tasse ratée, image partagée, lien copié, réponse reçue puis essayée.
await scenario(
  'SOS : partager une tasse ratée, recevoir un réglage, l’essayer',
  async (p) => {
    const shot = async (n) => process.env.SHOTS && (await p.waitForTimeout(300), await p.screenshot({ path: `${process.env.SHOTS}/${n}.png` }));
    const tick = (ms = 500) => p.clock.runFor(ms);
    // Tasse réussie : rien n'est proposé.
    await brew(p, 28, async () => p.click('[data-act="rate"][data-v="5"]'));
    await tick(800);
    check((await screen(p)) === 'done' && (await p.locator('.sosrow').count()) === 0, 'pas de SOS sur une bonne tasse');
    await p.click('[data-act="finish"], [data-act="applyadv"]');
    await tick();
    if (await p.locator('[data-act="pubno"]').count()) await p.click('[data-act="pubno"]'), await tick();
    await brew(p, 15, async () => p.click('[data-act="rate"][data-v="2"]'));
    await tick(800);
    check((await p.locator('.sosrow').count()) === 1, 'SOS proposé sur une tasse ratée');
    await shot('sos-fin');
    await p.click('.sosrow');
    await tick(900);
    check((await p.locator('.sosimg').count()) === 1, 'feuille SOS');
    check((await p.evaluate(() => window.__CPT.calls.find(([n]) => n === 'create_sos')[1].p_problems.join())) === 'fast', 'problème détecté');
    await shot('sos-feuille');
    if (process.env.SHOTS) await p.evaluate(() => document.querySelector('.sosimg').src).then((s) => writeFileSync(`${process.env.SHOTS}/sos-image.png`, Buffer.from(s.split(',')[1], 'base64')));
    // Menu de partage refermé : la feuille reste ; puis partage réussi.
    await p.evaluate(() => (window.__cancel = true));
    await p.click('[data-act="sosshare"]');
    await p.waitForTimeout(100);
    await tick();
    check((await p.locator('.sosimg').count()) === 1, 'partage annulé');
    await p.evaluate(() => (window.__cancel = false));
    await p.click('[data-act="sosshare"]');
    await p.waitForTimeout(100);
    await tick();
    const sent = await p.evaluate(() => ({ s: window.__shared, c: window.__clip }));
    check(sent.s.type === 'image/png' && /\?sos=a{64}$/.test(sent.s.text) && /\?sos=a{64}$/.test(sent.c) && (await p.locator('.sheet').count()) === 0, `partage : ${JSON.stringify(sent)}`);
    await p.click('[data-act="finish"], [data-act="applyadv"]');
    await tick();
    if (await p.locator('[data-act="pubno"]').count()) await p.click('[data-act="pubno"]'), await tick();
    // Une réponse arrive ; un prénom piégé reste du texte.
    await p.evaluate(() => {
      window.__CPT.sos.replies.push({ id: 'x1', name: 'Max', grind: 15.5, yield: 38 }, { id: 'x2', name: '<b>Zoé</b>', grind: null, yield: 34 });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await tick(900);
    check(/2 réglages proposés/.test(await text(p, '.sosb')), 'bandeau du matin');
    await shot('sos-matin');
    await p.click('.sosb');
    await tick();
    check(/<b>Zoé<\/b>/.test(await text(p, '.sheet')) && /Mouture 15,5 · 38 g en tasse/.test(await text(p, '.sheet')), 'réponses');
    await shot('sos-recus');
    await p.click('[data-act="sosdrop"][data-v="x2"]');
    await tick();
    check((await p.locator('[data-act="sostry"]').count()) === 1, 'réponse supprimée');
    await p.click('[data-act="sostry"][data-v="x1"]');
    await tick(900);
    const r = await p.evaluate(() => window.__DB.recipes.find((x) => x.id === 'rc1').params);
    check((await screen(p)) === 'matin' && r.grind === 15.5 && r.out === 38 && r.dose === 18, `recette : ${JSON.stringify(r)}`);
    await p.click('.sosb');
    await tick();
    await p.click('[data-act="sosclose"]');
    await tick(900);
    check((await p.locator('.sosb').count()) === 0, 'SOS fermé');
  },
  { init: `navigator.canShare = () => true; navigator.share = async (d) => { if (window.__cancel) throw new DOMException('x', 'AbortError'); window.__shared = { text: d.text, type: d.files[0].type }; }; Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (x) => { window.__clip = x; } } });` },
);
const SOSPAGE = { handle: 'yann_df54', method_id: 'm-espresso', method_name: '', coffee: 'Santa <b>Rosa</b>', roaster: 'Pithecus', machine: 'Lelit', grinder: 'DF54', step: 0.5, coarser_up: true, lo: 25, hi: 33, age: 12, params: { dose: 18, out: 36, grind: 18, time: 19 }, problems: ['fast', 'sour'], tries: [{ grind: 19, time: 16 }] };
await scenario('SOS : répondre par le lien, sans compte', async () => {}, {
  query: `?sos=${'a'.repeat(64)}`,
  init: `window.__sosPage = ${JSON.stringify(SOSPAGE)};`,
  start: async (p) => {
    const tick = (ms = 500) => p.clock.runFor(ms);
    await tick(800);
    const main = await text(p, '#app');
    check(/Aide yann_df54/.test(main) && /Trop rapide, trop acide/.test(main) && /Santa <b>Rosa<\/b>/.test(main), `page : ${main}`);
    check((await p.locator('.tabbar').count()) === 0, 'pas de barre');
    if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/sos-page.png`, fullPage: true });
    await p.click('[data-act="sosstep"][data-v="grind:-1"]');
    await p.click('[data-act="sosstep"][data-v="grind:-1"]');
    await tick();
    check(/Plus fin que sa mouture \(18\)/.test(await text(p, '#sr-grind')), 'plus fin');
    await p.fill('[data-in="sr.yield"]', '40');
    check(/Plus allongé/.test(await text(p, '#sr-yield')), 'plus allongé');
    await p.fill('[data-in="sr.name"]', '<b>');
    await p.click('[data-act="sossend"]');
    await tick();
    check(/Prénom/.test(await text(p, '.toast')), 'prénom refusé');
    await p.fill('[data-in="sr.name"]', 'Max');
    await p.click('[data-act="sossend"]');
    await tick();
    check(/Merci pour yann_df54/.test(await text(p, '#app')), 'merci');
    const r = await p.evaluate(() => window.__CPT.sos.replies[0]);
    check(r.grind === 17 && r.yield === 40 && r.name === 'Max', JSON.stringify(r));
    if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/sos-merci.png` });
    await p.click('[data-act="sosleave"]');
    await tick();
    check((await p.locator('[data-act="demo"]').count()) === 1, 'première page ensuite');
  },
});
// Page de présentation (decouvrir/) : elle tient sur un petit écran, l'exemple répond, et ses liens ouvrent l'appli au bon endroit.
for (const [dir, title, picked] of [['decouvrir/', 'Laisse couler jusqu’à 41 g', 'Trop acide'], ['decouvrir/en/', 'Let it run to 41 g', 'Too sour']]) {
  const name = `présentation : ${dir}`;
  if (ONLY && !name.includes(ONLY)) continue;
  const ctx = await browser.newContext({ viewport: { width: 360, height: 780 }, reducedMotion: 'reduce' });
  const p = await ctx.newPage();
  const t0 = Date.now();
  const errors = [];
  p.on('pageerror', (e) => errors.push(String(e)));
  p.on('response', (r) => r.status() >= 400 && errors.push(`${r.status()} ${r.url()}`));
  try {
    await p.goto(BASE.replace('index.html', dir), { waitUntil: 'networkidle' });
    check((await p.evaluate(() => document.documentElement.scrollWidth)) <= 360, 'la page dépasse de l’écran');
    await p.click(`text="${picked}"`);
    check((await p.textContent('#a-title')) === title, `exemple : ${await p.textContent('#a-title')}`);
    check((await p.locator('.picks [aria-pressed="true"]').count()) === 1, 'un seul choix à la fois');
    const missing = await p.evaluate(() => Promise.all([...document.images].map((i) => ((i.loading = 'eager'), i.decode().then(() => '', () => i.src)))));
    check(!missing.join(''), `image absente : ${missing.join(' ')}`);
    const links = await p.evaluate(() => [...document.querySelectorAll('a')].map((a) => a.href));
    const home = BASE.replace('index.html', '');
    check(links.includes(`${home}?go=demo`) && links.includes(`${home}?go=privacy`), links.join(' '));
    check(!errors.length, errors.join(' | '));
    if (process.env.SHOTS) for (const w of [390, 1280]) await p.setViewportSize({ width: w, height: 900 }), await p.screenshot({ path: `${process.env.SHOTS}/${dir.replace(/\W+/g, '-')}${w}.png`, fullPage: true });
    results.push([true, name, Date.now() - t0]);
  } catch (e) {
    results.push([false, name, Date.now() - t0, e]);
  }
  await ctx.close();
}
await scenario('présentation : le lien ouvre la démo', async () => {}, {
  query: '?go=demo',
  start: async (p) => {
    check((await screen(p)) === 'demo1' && !/go=/.test(p.url()), `${await screen(p)} ${p.url()}`);
    check((await p.evaluate(() => window.__counts.join())) === 'link,demo', 'compteurs');
    await p.goBack();
    await p.clock.runFor(500);
    check((await screen(p)) === 'auth', 'Retour : première page');
  },
});
await scenario('présentation : le lien ouvre la confidentialité', async (p) => check((await screen(p)) === 'matin', await screen(p)), {
  query: '?go=privacy',
  start: async (p) => {
    check((await screen(p)) === 'privacy', await screen(p));
    await p.click('[data-act="back"]');
    await p.clock.runFor(500);
    check((await screen(p)) === 'auth', 'Retour : première page');
  },
});
await scenario('SOS : lien terminé', async () => {}, {
  query: `?sos=${'b'.repeat(64)}`,
  start: async (p) => {
    await p.clock.runFor(800);
    check(/Ce SOS est terminé/.test(await text(p, '#app')), 'lien terminé');
    await p.click('[data-act="sosleave"]');
    await p.clock.runFor(500);
  },
});

// Partager un café : depuis la fin d'une bonne tasse et depuis sa fiche ; puis la page du lien, avec et sans compte.
let CAFELINK = '';
await scenario(
  'café partagé : image, phrase, lien, puis ajout avec un compte',
  async (p) => {
    const shot = async (n) => process.env.SHOTS && (await p.waitForTimeout(300), await p.screenshot({ path: `${process.env.SHOTS}/${n}.png` }));
    const tick = (ms = 500) => p.clock.runFor(ms);
    const image = async (n) => process.env.SHOTS && writeFileSync(`${process.env.SHOTS}/${n}.png`, Buffer.from((await p.evaluate(() => document.querySelector('.sosimg').src)).split(',')[1], 'base64'));
    await brew(p, 28, async () => p.click('[data-act="rate"][data-v="5"]'));
    await tick(800);
    check((await p.locator('[data-act="sharecup"]').count()) === 0, 'un seul bouton de partage');
    await p.click('[data-act="sharecafe"]');
    await until(p, () => !!document.querySelector('.sosimg'), 'feuille de partage');
    await tick();
    const before = await p.evaluate(() => document.querySelector('.sosimg').src.length);
    await p.fill('[data-in="cf.word"]', 'Un régal <b>le matin</b>');
    check((await p.evaluate(() => document.querySelector('.sosimg').src.length)) !== before && (await p.inputValue('[data-in="cf.word"]')) === 'Un régal <b>le matin</b>', 'image refaite avec la phrase');
    await p.click('[data-act="cafeshare"]');
    await p.waitForTimeout(100);
    await tick();
    const sent = await p.evaluate(() => ({ s: window.__shared, c: window.__clip }));
    check(sent.s.type === 'image/png' && /\?cafe=/.test(sent.c) && sent.s.text.endsWith(sent.c), `partage : ${JSON.stringify(sent)}`);
    CAFELINK = new URL(sent.c).search;
    check(CAFELINK.length < 700, `lien court : ${CAFELINK.length}`);
    await p.click('[data-act="finish"], [data-act="applyadv"]');
    await tick();
    if (await p.locator('[data-act="pubno"]').count()) await p.click('[data-act="pubno"]'), await tick();
    // Depuis la fiche, avec la photo du paquet.
    const b64 = readFileSync(new URL('../../icons/icon-512.png', import.meta.url)).toString('base64');
    await p.evaluate((x) => {
      (window.__DB.coffee_photos ||= []).push({ coffee_id: 'c1', data: x });
      Object.assign(window.__DB.coffees.find((c) => c.id === 'c1'), { region: 'Kayanza', altitude: '1 850 m', variety: 'Bourbon rouge' });
      window.__DB.brews.filter((b) => b.coffee_id === 'c1').forEach((b, i) => (b.flavors = ['redfruit', 'stonefruit', 'jasmine', 'milkchoc'].slice(i)));
      document.dispatchEvent(new Event('visibilitychange'));
    }, b64);
    await tick(900);
    await p.click('[data-act="go"][data-v="cafes"]');
    await tick();
    await p.click('[data-act="editcoffee"][data-v="c1"]');
    await tick();
    await p.click('[data-act="sharecafe"]');
    await until(p, () => !!document.querySelector('.sosimg'), 'partage depuis la fiche');
    await tick();
    check((await p.locator('[data-in="cf.photoOn"]').isChecked()) === true, 'photo proposée');
    await p.fill('[data-in="cf.word"]', 'Parfait en espresso, très fruité, et encore meilleur après trois semaines');
    await image('cafe-image-photo');
    await shot('cafe-feuille');
    await p.click('[data-in="cf.photoOn"]');
    await tick();
    await image('cafe-image');
    if (process.env.SHOTS) {
      // Le pire cas : tout est long.
      await p.evaluate(async () => {
        const { cafeImage } = await import('./js/export.js');
        const im = document.querySelector('#cafeimg');
        const L = { kicker: 'Un café à découvrir', roaster: 'Brûlerie artisanale de la Grande Rue de Pithecus', name: 'Éthiopie Guji Hambela Wamena Anaérobie Nature', origin: 'Éthiopie · Guji · Nature, Anaérobie · 1900-2100 m · Heirloom, 74110 · SCA 87,5', stars: '★★★★☆', flavors: ['Fruits de la passion', 'Fleur d’oranger', 'Chocolat au lait', 'Miel'].map((name) => ({ name, color: '#b5779f' })), recipe: ['Pour-over', '15 g · 250 g d’eau · 2:45'], word: 'Une explosion de fruits au nez, une tasse très longue et sucrée, parfaite le dimanche matin quand on a le temps de la laisser refroidir un peu.', foot: 'La fiche et ma recette : lien en commentaire' };
        window.__long = [cafeImage(L, im), cafeImage({ ...L, flavors: L.flavors.slice(0, 3) }, null)];
      });
      for (const i of [0, 1]) writeFileSync(`${process.env.SHOTS}/cafe-long-${i}.png`, Buffer.from(await p.evaluate((k) => window.__long[k], i), 'base64'));
    }
    check((await p.locator('[data-in="cf.photoOn"]').isChecked()) === false, 'photo retirée');
  },
  { init: `navigator.canShare = () => true; navigator.share = async (d) => { window.__shared = { text: d.text, type: d.files[0].type }; }; Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (x) => { window.__clip = x; } } });` },
);
if (CAFELINK)
  await scenario(
    'café partagé : ouvert sans compte, retrouvé après la connexion',
    async (p) => {
      // Le foyer type est là : le café gardé s'ouvre tout seul.
      await p.clock.runFor(600);
      const main = await text(p, 'main');
      check((await screen(p)) === 'import' && /Burundi Kayanza/.test(main) && /Les Cafés Félix/.test(main), `aperçu : ${main}`);
      const n = await p.evaluate(() => window.__DB.recipes.length);
      await p.click('[data-act="importdo"]');
      await p.clock.runFor(900);
      check((await screen(p)) === 'matin' && (await p.evaluate(() => window.__DB.recipes.length)) === n + 1, 'recette ajoutée');
    },
    {
      query: CAFELINK,
      start: async (p) => {
        const main = await text(p, '#app');
        check(/Les Cafés Félix/.test(main) && /Burundi Kayanza/.test(main) && /Un régal <b>le matin<\/b>/.test(main) && /18 g → /.test(main), `page : ${main}`);
        if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/cafe-page.png` });
        await p.click('[data-act="cafeadd"]');
        await p.clock.runFor(300);
        check((await p.locator('[data-act="google"]').count()) === 1 && /ce café t’y attendra/.test(await text(p, '.toast')), 'connexion demandée');
        check(!/cafe=/.test(p.url()), 'adresse nettoyée');
      },
    },
  );
// Le même café reçu par un lien, écrit autrement : on le reconnaît, on complète la fiche, et on peut toujours refuser.
const TWIN = `?cafe=${Buffer.from(JSON.stringify([1, ['Burundi - Kayanza', 'Burundi', 'Kayanza', 'Washed', '1800', '86', 'Red Bourbon', 'Claire', '', ''], 0, 'Cafés Félix', 0, '', ''])).toString('base64url')}`;
await scenario(
  'café en double : reconnu depuis un lien',
  async (p) => {
    const tick = (ms = 700) => p.clock.runFor(ms);
    await tick();
    const N = () => p.evaluate(() => [window.__DB.coffees.length, window.__DB.roasters.length, window.__DB.coffees.find((c) => c.id === 'c1')]);
    const [n, r] = await N();
    const body = await text(p, '.twin');
    check(/déjà ce café/.test(body) && /\d\d %/.test(body) && /sera complétée/.test(body), `fenêtre : ${body}`);
    if (process.env.SHOTS) await p.waitForTimeout(300), await p.screenshot({ path: `${process.env.SHOTS}/double.png` });
    // Retour : rien ne bouge. Puis le même café.
    await p.goBack();
    await tick();
    check((await p.locator('.twin').count()) === 0 && (await screen(p)) === 'matin' && (await N())[0] === n, 'annulé');
    const again = async (act) => {
      await p.evaluate(async (l) => localStorage.setItem((await import('./js/ui.js')).WEB_IMPORT || 'coffeegeny.web.import', l), `${BASE}${TWIN}`);
      await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
      await tick(1200);
      await p.click(`[data-act="${act}"]`);
      await tick(1200);
    };
    await again('twinsame');
    const [n2, r2, c] = await N();
    check(n2 === n && r2 === r && c.sca === '86' && (await screen(p)) === 'matin', `complété : ${JSON.stringify([n, n2, r, r2, c])}`);
    // Vraiment un autre : la fiche s'ouvre, et enregistrer ne redemande pas.
    await again('twinnew');
    check((await screen(p)) === 'coffee' && (await p.inputValue('[data-in="c.name"]')) === 'Burundi - Kayanza', 'fiche remplie');
    await p.click('[data-act="savecoffee"]');
    await tick(1200);
    check((await N())[0] === n + 1 && (await N())[1] === r && (await p.locator('.twin').count()) === 0, 'nouveau café, même torréfacteur');
  },
  {
    query: TWIN,
    start: async (p) => {
      check((await p.locator('[data-act="sosleave"]').count()) === 1, 'sortie sans ajouter');
      await p.click('[data-act="cafeadd"]');
      await p.clock.runFor(300);
    },
  },
);
await scenario('café partagé : lien abîmé', async () => {}, {
  query: '?cafe=n-importe-quoi',
  start: async (p) => {
    check(/Lien illisible/.test(await text(p, '#app')), 'lien illisible');
    await p.click('[data-act="sosleave"]');
    await p.clock.runFor(300);
  },
});

// Première ouverture : la démo, puis les quatre questions.
const demo = async (p, shot) => {
  const tick = (ms = 400) => p.clock.runFor(ms);
  check((await screen(p)) === 'demo1' && /Kayanza/.test(await text(p, 'main')), 'démo : le matin');
  await shot('demo-1');
  await p.click('.launch');
  await tick(4000);
  check(/20,6/.test((await text(p, '#dsecs')).replace(/\s/g, '')), `démo : chrono ${await text(p, '#dsecs')}`);
  await shot('demo-2');
  await p.click('.stop');
  await tick();
  check(/trop rapide/.test(await text(p, 'main')), 'démo : dégustation');
  await p.locator('[data-in="dm.acidity"]').fill('5');
  check((await text(p, '#dv-acidity')) === '5 / 5', 'démo : curseur');
  await shot('demo-3');
  await p.click('main [data-act="demogo"]');
  await tick();
  check(/Affine la mouture à 17/.test(await text(p, 'main')) && /trop acide/.test(await text(p, 'main')), 'démo : conseil');
  await shot('demo-4');
  await p.click('main .btn.big');
  await tick();
  check((await screen(p)) === 'demo5' && /29,1/.test(await text(p, 'main')), 'démo : la tasse du lendemain');
  await shot('demo-5');
};
await scenario(
  'premiers pas : démo avant le compte, quatre questions, première tasse',
  async (p) => {
    const shot = async (n) => process.env.SHOTS && (await p.waitForTimeout(250), await p.screenshot({ path: `${process.env.SHOTS}/${n}.png` }));
    const tick = (ms = 500) => p.clock.runFor(ms);
    check((await screen(p)) === 'household', `démo pas rejouée : ${await screen(p)}`);
    await shot('wiz-0');
    await p.click('[data-act="mkhouse"]');
    await tick(1500);
    check((await p.locator('.wtile').count()) === 6 && (await p.locator('[data-act="wznext"]').isDisabled()), 'question 1');
    await p.click('[data-act="wzmethod"][data-v="m-espresso"]');
    await p.click('[data-act="wzmethod"][data-v="m-v60"]');
    await shot('wiz-1');
    await p.click('[data-act="wznext"]');
    await tick();
    await p.fill('[data-in="wz.q_machine"]', 'lelit an');
    check((await p.locator('.wrow').first().innerText()) === 'Lelit Anna PL41EM', 'recherche de la machine');
    await shot('wiz-2');
    await p.click('.wrow >> nth=0');
    await tick();
    await p.click('[data-act="wznext"]');
    await tick();
    await p.fill('[data-in="wz.q_grinder"]', 'df5');
    await p.click('.wrow >> nth=0');
    await tick();
    check(/On connaît ce moulin/.test(await text(p, 'main')) && /Sans cran, de 0 à 90/.test(await text(p, 'main')), `moulin connu : ${await text(p, 'main')}`);
    await shot('wiz-3');
    await p.click('[data-act="wznext"]');
    await tick(900);
    let s = await p.evaluate(() => window.__DB.setups);
    check(s.length === 1 && s[0].grinder_id === 'g-df54' && s[0].grind_stepless === true && s[0].methods.join() === 'm-espresso,m-v60', JSON.stringify(s));
    // Étiquette lue, puis retour en arrière : le poste est modifié, pas doublé.
    await p.click('[data-act="photosrc"]');
    await tick();
    const chooser = p.waitForEvent('filechooser');
    await p.click('.sheet [data-act="scanlabel"][data-v="gallery"]');
    await (await chooser).setFiles(new URL('../../icons/icon-192.png', import.meta.url).pathname);
    await until(p, () => /Lu sur l/.test(document.querySelector('main').innerText), 'étiquette lue');
    await shot('wiz-4');
    check(/SIDAMO/i.test(await p.inputValue('[data-in="c.name"]')), 'nom lu');
    await p.click('[data-act="wzback"]');
    await tick();
    await p.click('[data-act="wznext"]');
    await tick(900);
    s = await p.evaluate(() => window.__DB.setups);
    check(s.length === 1 && /SIDAMO/i.test(await p.inputValue('[data-in="c.name"]')), 'retour sans doublon ni perte');
    await p.click('[data-act="wznext"]');
    await tick(1200);
    check(/Tout est prêt/.test(await text(p, 'main')) && /Lelit Anna PL41EM · DF DF54/.test(await text(p, 'main')), `résumé : ${await text(p, 'main')}`);
    await p.fill('[data-in="wz.grind"]', 'abc');
    await p.click('[data-act="wzdone"][data-v="go"]');
    await tick();
    check(/doit être un nombre/.test(await text(p, '.toast')), 'mouture refusée');
    await p.fill('[data-in="wz.grind"]', '18,5');
    await shot('wiz-5');
    await p.click('[data-act="wzdone"][data-v="go"]');
    await tick(1200);
    check((await screen(p)) === 'chrono', `première tasse lancée : ${await screen(p)}`);
    const d = await p.evaluate(() => ({ c: window.__DB.coffees.length, r: window.__DB.recipes, p: window.__DB.profiles.find((x) => x.id === 'u-yann') }));
    check(d.c === 1 && d.r.length === 1 && d.r[0].params.grind === 18.5 && d.p.current_recipe_id === d.r[0].id && d.p.current_coffee_id, JSON.stringify(d));
  },
  {
    first: true,
    init: 'window.__newUser = true;',
    start: async (p) => {
      const shot = async (n) => process.env.SHOTS && (await p.waitForTimeout(250), await p.screenshot({ path: `${process.env.SHOTS}/${n}.png` }));
      await shot('demo-0');
      await p.click('[data-act="demo"]');
      await p.clock.runFor(300);
      await demo(p, shot);
      await p.click('.btn.big');
      await p.clock.runFor(300);
      check((await screen(p)) === 'auth' && (await p.locator('[data-in="a.name"]').count()) === 1, 'création de compte après la démo');
      const counts = await p.evaluate(() => window.__counts.join());
      check(counts === 'home,demo,demo_end,signup', `compteurs : ${counts}`);
    },
  },
);
await scenario(
  'premiers pas : démo ouverte toute seule, moulin intégré, bouton Retour, plus tard',
  async (p) => {
    const tick = (ms = 500) => p.clock.runFor(ms);
    await demo(p, async () => {});
    await p.goBack();
    await tick();
    check((await screen(p)) === 'demo4', `Retour dans la démo : ${await screen(p)}`);
    await p.click('[data-act="demoskip"]');
    await tick();
    check((await screen(p)) === 'household', 'accueil après la démo');
    await p.click('[data-act="mkhouse"]');
    await tick(1500);
    await p.click('[data-act="wzmethod"][data-v="m-espresso"]');
    await p.click('[data-act="wznext"]');
    await tick();
    await p.fill('[data-in="wz.q_machine"]', 'barista exp');
    await p.click('.wrow >> nth=0');
    await tick();
    await p.click('[data-act="wzbuiltin"]');
    await tick();
    await p.click('[data-act="wznext"]');
    await tick(900);
    const s = await p.evaluate(() => window.__DB.setups[0]);
    check(s.grinder_builtin === true && s.grinder_id === 'g-sage-be' && s.grind_max === 16, `moulin intégré : ${JSON.stringify(s)}`);
    check((await p.locator('[data-in="c.name"]').count()) === 1, 'question du moulin sautée');
    await p.click('[data-act="wzskip"]');
    await tick();
    check((await screen(p)) === 'matin' && /Ajoute ton premier paquet/.test(await text(p, 'main')), 'paquet plus tard');
    await p.click('[data-act="go"][data-v="settings"]');
    await tick();
    await p.click('[data-act="demo"]');
    await tick();
    await p.click('[data-act="demoskip"]');
    await tick();
    check((await screen(p)) === 'settings', 'démo revue depuis les réglages');
  },
  { first: true, init: 'window.__newUser = true;' },
);
await scenario(
  'premiers pas : moulin inconnu, sans machine, café à la main',
  async (p) => {
    const tick = (ms = 500) => p.clock.runFor(ms);
    check((await screen(p)) === 'household', 'compte ancien : pas de démo');
    await p.click('[data-act="hascode"]');
    await tick();
    check((await p.locator('[data-in="h.code"]').count()) === 1, 'champ du code');
    await p.click('[data-act="mkhouse"]');
    await tick(1500);
    await p.click('[data-act="wzmethod"][data-v="m-piston"]');
    await p.click('[data-act="wznext"]');
    await tick();
    await p.fill('[data-in="wz.q_grinder"]', 'Moulin <b>Mystère</b>');
    await p.click('[data-act="wznext"]');
    await tick();
    check((await p.locator('[data-in="wz.q_grinder"]').count()) === 1 && !/Comment se règle-t-il/.test(await text(p, 'main')), 'premiers pas : nom libre refusé');
    await p.click('[data-act="gearask"]');
    await tick();
    await p.click('[data-act="gearsend"]');
    await tick(600);
    check(/Comment se règle-t-il/.test(await text(p, 'main')) && /Moulin <b>Mystère<\/b>/.test(await text(p, '.wlist')), 'moulin inconnu : on demande');
    await p.fill('[data-in="wz.step"]', '1');
    await p.fill('[data-in="wz.min"]', '1');
    await p.fill('[data-in="wz.max"]', '40');
    await p.click('[data-act="wznext"]');
    await tick(900);
    const s = await p.evaluate(() => window.__DB.setups[0]);
    check(s.grind_step === 1 && s.grind_max === 40 && !s.grinder_id && s.machine === '', JSON.stringify(s));
    await p.click('[data-act="wznext"]');
    await tick();
    check(/Donne un nom au café/.test(await text(p, '.toast')), 'nom demandé');
    await p.fill('[data-in="c.name"]', 'Kayanza');
    await p.click('[data-act="wznext"]');
    await tick(1200);
    check(/Tout est prêt/.test(await text(p, 'main')) && /30 g/.test(await text(p, 'main')), 'recette piston');
    await p.click('[data-act="wzdone"] >> nth=1');
    await tick(900);
    check((await screen(p)) === 'matin' && /Kayanza/.test(await text(p, 'main')) && /30 g/.test(await text(p, 'main')), 'écran du matin');
  },
  { first: true },
);

// Bouton officiel de Google, remplacé ici par un faux : jeton refusé, autre chemin proposé, puis connexion.
await scenario(
  'connexion : bouton officiel de Google',
  async (p) => {
    check((await screen(p)) === 'household', `connecté : ${await screen(p)}`);
    const r = await p.evaluate(async () => {
      const h = [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(window.__idToken.nonce)))].map((x) => x.toString(16).padStart(2, '0')).join('');
      return { same: window.__gInit.some((x) => x.nonce === h), n: window.__gInit.length };
    });
    check(r.same && r.n <= 3, `nonce : ${JSON.stringify(r)}`);
  },
  {
    first: true,
    init: `window.__testGoogle = true; window.__gInit = []; window.__cred = 'bad'; window.google = { accounts: { id: { initialize: (o) => window.__gInit.push(o), renderButton: (el, o) => { const b = document.createElement('button'); b.id = 'fakeg'; b.dataset.act = 'google0'; b.textContent = 'Google'; b.onclick = (e) => { e.stopPropagation(); o.click_listener(); if (window.__cred) window.__gInit.at(-1).callback({ credential: window.__cred }); }; el.append(b); } } } };`,
    start: async (p) => {
      const tick = (ms = 500) => p.clock.runFor(ms);
      await p.click('[data-act="amode"][data-v="in"]');
      await tick();
      await p.waitForSelector('.gslot.ready #fakeg');
      check(!(await p.locator('.btn.google').isVisible()), 'un seul bouton visible');
      await p.click('#fakeg');
      await tick();
      check(/Pas de connexion/.test(await text(p, '.toast')), 'erreur affichée');
      await p.waitForSelector('.gslot.ready #fakeg');
      await p.evaluate(() => (window.__cred = ''));
      await p.click('#fakeg');
      await tick(13000);
      check((await p.locator('.lnk[data-act="google"]').count()) === 1, 'autre chemin proposé');
      await p.waitForSelector('.gslot.ready #fakeg');
      await p.evaluate(() => (window.__cred = 'jeton'));
      await p.click('#fakeg');
      await tick(1500);
      // Le parcours de test cherche ensuite le bouton d'origine : la session est déjà ouverte.
    },
  },
);

// Questions et calendrier : ceux de l'appli.
await scenario('questions et calendrier dans l’appli, bouton Retour compris', async (p) => {
  const tick = (ms = 400) => p.clock.runFor(ms);
  const shot = async (n) => process.env.SHOTS && (await p.waitForTimeout(250), await p.screenshot({ path: `${process.env.SHOTS}/${n}.png` }));
  await p.evaluate(() => (window.__noYes = true));
  await p.click('[data-act="go"][data-v="cafes"]');
  await tick();
  await p.click('[data-act="editcoffee"][data-v="c1"]');
  await tick();
  // Calendrier : mois précédent, jour choisi ; pas de jour à venir pour une torréfaction.
  await p.click('[data-act="cal"]');
  await tick();
  // Le calendrier s'ouvre sur la date de torréfaction du café, 12 jours plus tôt.
  const now = new Date(Date.now() - 12 * 86400000);
  const last = now.getMonth() === new Date().getMonth();
  const month = (k) => new Date(now.getFullYear(), now.getMonth() + k, 1, 12);
  const long = (x) => x.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
  const same = async (k) => (await text(p, '.calh')).toLowerCase().includes(long(month(k)));
  check((await same(0)) && (await p.locator('.calh [data-v="1"]').isDisabled()) === last, `calendrier : ${await text(p, '.calh')}`);
  await shot('cal');
  await p.click('.calh [data-v="-1"]');
  await tick();
  check(await same(-1), 'mois précédent');
  const pick = new Date(now.getFullYear(), now.getMonth() - 1, 15, 12);
  await p.click(`[data-act="calpick"][data-v="${pick.getFullYear()}-${String(pick.getMonth() + 1).padStart(2, '0')}-15"]`);
  await tick();
  check((await text(p, '.datef')).includes(pick.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' })), `date : ${await text(p, '.datef')}`);
  // Question : Retour et Annuler ne font rien, le bouton rouge agit.
  const n = () => p.evaluate(() => window.__DB.coffees.length);
  const before = await n();
  await p.click('[data-act="delcoffee"]');
  await tick();
  check(/Supprimer ce café/.test(await text(p, '.ask h2')) && /Pour tout le foyer/.test(await text(p, '.ask p')), 'question');
  await shot('ask');
  await p.emulateMedia({ colorScheme: 'dark' });
  await shot('ask-sombre');
  await p.goBack();
  await tick();
  check((await p.locator('.ask').count()) === 0 && (await screen(p)) === 'coffee' && (await n()) === before, 'Retour : rien de supprimé');
  await p.click('[data-act="delcoffee"]');
  await tick();
  await p.click('#askno');
  await tick();
  check((await n()) === before && (await text(p, '.datef')).includes('15 '), 'Annuler : rien de supprimé');
  await p.click('[data-act="delcoffee"]');
  await tick();
  await p.click('[data-act="askyes"]');
  await tick(900);
  check((await n()) === before - 1, 'café supprimé');
});

await browser.close();
server.close();

/* ---------- résultat ---------- */
let failed = 0;
for (const [ok, name, ms, err] of results) {
  console.log(`${ok ? 'ok  ' : 'ÉCHEC'} ${name} (${(ms / 1000).toFixed(1)} s)${ok ? '' : `\n      ${err}`}`);
  if (!ok) failed++;
}
console.log(failed ? `\n${failed} scénario(s) en échec sur ${results.length}` : `\n${results.length} scénarios OK`);
process.exit(failed ? 1 : 0);
