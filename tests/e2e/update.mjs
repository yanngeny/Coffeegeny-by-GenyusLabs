// Mises à jour automatiques, pour de vrai : vrai service worker, vrai cache du navigateur, et un petit serveur qui se
// comporte comme GitHub Pages (chaque fichier gardé 10 minutes par le navigateur). On publie plusieurs versions de suite.
// `npm run test:e2e` le lance après les autres scénarios.
import { createServer } from 'node:http';
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const MOCK = join(ROOT, 'tests/e2e/mock-supabase.js');
const TMP = mkdtempSync(join(tmpdir(), 'coffeegeny-maj-'));
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const edit = (f, fn) => writeFileSync(f, fn(readFileSync(f, 'utf8')));

// Construit le site d'une version (code actuel, numéro au choix, fausse base Supabase).
function build(version, from = ROOT) {
  const src = join(TMP, `src-${version}`);
  mkdirSync(src);
  for (const f of ['index.html', 'styles.css', 'manifest.webmanifest', 'sw.js', 'js', 'vendor', 'icons', 'decouvrir', 'scripts', 'package.json']) if (existsSync(join(from, f))) cpSync(join(from, f), join(src, f), { recursive: true });
  cpSync(MOCK, join(src, 'vendor/supabase.js'));
  edit(join(src, 'js/version.js'), (s) => s.replace(/VERSION = '[^']+'/, `VERSION = '${version}'`));
  // Chaque version marque aussi un autre fichier : un mélange de versions se verrait.
  edit(join(src, 'js/i18n.js'), (s) => `${s}\nglobalThis.__i18nVersion = '${version}';\n`);
  edit(join(src, 'js/app.js'), (s) => `${s}\nglobalThis.__appVersion = VERSION_;\n`.replace(/^/, "import { VERSION as VERSION_ } from './version.js';\n").replace("location.protocol === 'https:'", 'true'));
  execFileSync(process.execPath, ['scripts/build-pages.js'], { cwd: src });
  return join(src, '_site');
}

let site;
let broken = null; // fichier servi dans son ancienne version (publication à moitié propagée)
let hits = 0;
const server = createServer((req, res) => {
  const path = decodeURIComponent(new URL(req.url, 'http://x').pathname).replace('/app/', '') || 'index.html';
  hits++;
  const dir = broken && path === broken.path ? broken.site : site;
  const file = join(dir, path);
  if (!existsSync(file)) return res.writeHead(404).end();
  res.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream', 'cache-control': 'max-age=600' });
  res.end(readFileSync(file));
});
await new Promise((ok) => server.listen(0, ok));
const URL_ = `http://127.0.0.1:${server.address().port}/app/`;

const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME, args: ['--no-sandbox'] } : {});
let failed = 0;
const step = (ok, what) => {
  console.log(`${ok ? 'ok  ' : 'ÉCHEC'} mise à jour : ${what}`);
  if (!ok) failed++;
};
const versions = (p) => p.evaluate(() => [globalThis.__appVersion, globalThis.__i18nVersion].join('/')).catch(() => '');
const waitFor = async (p, v, ms = 15000) => {
  for (const end = Date.now() + ms; Date.now() < end; await p.waitForTimeout(200)) if ((await versions(p)) === `${v}/${v}`) return true;
  return false;
};
const newContext = async () => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'fr-FR' });
  await ctx.addInitScript("window.__swTest = true; localStorage.getItem('coffeegeny.web.install') || localStorage.setItem('coffeegeny.web.install', JSON.stringify({ never: true }));");
  return ctx;
};
const look = (p) => p.evaluate(async () => (await navigator.serviceWorker.getRegistration()).update().then(() => 'ok', () => 'refusé'));
const ready = (p) => p.evaluate(async () => (await navigator.serviceWorker.ready, new Promise((ok) => (navigator.serviceWorker.controller ? ok() : navigator.serviceWorker.addEventListener('controllerchange', ok)))));

try {
  const A = build('9.0.0');
  const B = build('9.0.1');
  const C = build('9.0.2');

  site = A;
  let ctx = await newContext();
  let p = await ctx.newPage();
  await p.goto(URL_);
  await ready(p);
  step((await versions(p)) === '9.0.0/9.0.0', 'première visite');

  // Publication pendant que l'appli est ouverte, au repos : elle passe seule à la nouvelle version.
  site = B;
  await look(p);
  step(await waitFor(p, '9.0.1'), 'appli ouverte au repos : passe seule à la nouvelle version');

  // Publication à moitié propagée : un fichier est encore l'ancien → on ne touche à rien, puis on réessaie.
  site = C;
  broken = { path: 'js/i18n.js', site: B };
  await look(p);
  await p.waitForTimeout(5000);
  await p.reload();
  step((await versions(p)) === '9.0.1/9.0.1', 'fichier périmé pendant la publication : l’ancienne version reste entière');
  broken = null;

  // Saisie en cours : on attend.
  await p.evaluate(() => (window.__coffeegenyQuiet = () => false));
  await look(p);
  await p.waitForTimeout(6000);
  step((await versions(p)) === '9.0.1/9.0.1', 'tasse ou saisie en cours : pas de rechargement');
  // Appli rouverte ensuite : nouvelle version.
  await p.close();
  p = await ctx.newPage();
  await p.goto(URL_);
  step(await waitFor(p, '9.0.2'), 'appli rouverte : nouvelle version');

  // Sans réseau : l'appli s'ouvre, dans la bonne version.
  await ready(p);
  await new Promise((ok) => (server.closeAllConnections(), server.close(ok)));
  await p.reload();
  step((await versions(p)) === '9.0.2/9.0.2', 'sans réseau : l’appli s’ouvre');
  await ctx.close();

  // Depuis la 2.34.1 (ancien service worker, sw.js?v=…), si son code est disponible.
  let old = null;
  try {
    old = join(TMP, 'v2.34.1');
    mkdirSync(old);
    execFileSync('sh', ['-c', `git archive v2.34.1 | tar -x -C '${old}'`], { cwd: ROOT, stdio: 'ignore' });
  } catch {
    old = null;
  }
  if (old && existsSync(join(old, 'index.html'))) {
    site = build('2.34.1', old);
    await new Promise((ok) => server.listen(Number(new URL(URL_).port), ok));
    ctx = await newContext();
    p = await ctx.newPage();
    await p.goto(URL_);
    await ready(p);
    await p.waitForTimeout(1000);
    site = A;
    await p.close();
    p = await ctx.newPage();
    await p.goto(URL_);
    // L'ancienne version peut encore s'ouvrir une fois (cache de 10 minutes) ; elle suffit à amener la nouvelle.
    await p.waitForTimeout(5000);
    await p.close();
    p = await ctx.newPage();
    await p.goto(URL_);
    step(await waitFor(p, '9.0.0', 5000), 'depuis la 2.34.1 : nouvelle version à la deuxième ouverture');
    // Une seule version du service worker ensuite, et l'ancien cache a disparu.
    await p.waitForTimeout(8000);
    const end = await p.evaluate(async () => [(await navigator.serviceWorker.getRegistration()).active.scriptURL.split('/').pop(), (await caches.keys()).length]);
    step(end[0] === 'sw.js' && end[1] === 1 && (await versions(p)) === '9.0.0/9.0.0', `ancien service worker et ancien cache remplacés (${end})`);
    await ctx.close();
  }
} catch (e) {
  step(false, e.stack);
}
await browser.close();
server.closeAllConnections();
server.close();
rmSync(TMP, { recursive: true, force: true });
process.exit(failed ? 1 : 0);
