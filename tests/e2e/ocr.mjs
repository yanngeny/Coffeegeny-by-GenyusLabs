// Lecture d'étiquette avec le vrai moteur (vendor/ocr) : une étiquette dessinée, photographiée couchée et de travers,
// clair sur foncé. `npm run test:e2e` le lance en dernier.
import { createServer } from 'node:http';
import { existsSync, readFileSync } from 'node:fs';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const TYPES = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.wasm': 'application/wasm', '.json': 'application/json' };
const server = createServer((req, res) => {
  const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (path === '/') return res.writeHead(200, { 'content-type': 'text/html' }).end('<!doctype html><body></body>');
  const file = join(ROOT, path);
  if (!existsSync(file)) return res.writeHead(404).end();
  res.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream' });
  res.end(readFileSync(file));
});
await new Promise((ok) => server.listen(0, ok));
const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME, args: ['--no-sandbox'] } : {});
const page = await (await browser.newContext({ locale: 'fr-FR' })).newPage();
await page.goto(`http://127.0.0.1:${server.address().port}/`);
const out = await page.evaluate(async () => {
  const c = document.createElement('canvas');
  c.width = 1600;
  c.height = 1200;
  const g = c.getContext('2d');
  g.fillStyle = '#b59a78';
  g.fillRect(0, 0, 1600, 1200);
  g.translate(800, 600);
  g.rotate(Math.PI / 2 + 0.12); // photo couchée et un peu de travers
  g.fillStyle = '#6b2f1a';
  g.fillRect(-420, -560, 840, 1120);
  g.fillStyle = '#f3e6d8';
  g.textAlign = 'center';
  const w = (t, y, s, b = 400) => ((g.font = `${b} ${s}px Arial, sans-serif`), g.fillText(t, 0, y));
  w('ALIZÉE', -380, 96, 700);
  w('Éthiopie, Guji', -270, 52);
  w('Procédé : Lavé', -120, 38);
  w('Altitude : 1900 à 2100 m', -60, 38);
  w('SCA : 87,5', 0, 38);
  w('Notes : jasmin, pêche, citron', 140, 38);
  w('KARAVAN', 400, 70, 700);
  const blob = await new Promise((ok) => c.toBlob(ok, 'image/jpeg', 0.85));
  const { recognize } = await import('/js/ocr.js');
  const { parseLabel } = await import('/js/label.js');
  const r = await recognize(new File([blob], 'x.jpg', { type: 'image/jpeg' }));
  return { text: r.text, found: parseLabel(r.text, [], new Date(), r.lines) };
});
await browser.close();
server.close();
const want = { name: 'Alizée', roaster: 'Karavan', country: 'Éthiopie', region: 'Guji', process: 'Lavé', sca: '87,5', profile: 'Jasmin, pêche, citron' };
const bad = Object.entries(want).filter(([k, v]) => out.found[k] !== v);
console.log(bad.length ? `ÉCHEC lecture d’étiquette : ${JSON.stringify(bad)}\n${JSON.stringify(out, null, 1)}` : 'ok   lecture d’étiquette avec le vrai moteur');
process.exit(bad.length ? 1 : 0);
