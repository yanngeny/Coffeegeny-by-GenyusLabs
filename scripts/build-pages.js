// Appli pour GitHub Pages : copie dans _site/ les seuls fichiers de l'appli (pas supabase/,
// tests/, scripts/…) et inscrit leur liste dans le service worker, pour qu'elle s'ouvre aussi hors ligne.
// Tous les chemins sont relatifs : l'appli marche sous https://yanngeny.github.io/Coffeegeny-by-GenyusLabs/.
import { rmSync, mkdirSync, cpSync, existsSync, readdirSync, statSync, readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, relative, sep } from 'node:path';

const OUT = process.argv[2] || '_site';
const FILES = ['index.html', 'styles.css', 'manifest.webmanifest', 'sw.js'];
const DIRS = ['js', 'vendor', 'icons', 'decouvrir'];

rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });
for (const f of FILES) cpSync(f, join(OUT, f));
for (const d of DIRS) if (existsSync(d)) cpSync(d, join(OUT, d), { recursive: true });
// Pas de traitement Jekyll : les fichiers sont servis tels quels.
writeFileSync(join(OUT, '.nojekyll'), '');

const walk = (dir) => readdirSync(dir).flatMap((n) => (statSync(join(dir, n)).isDirectory() ? walk(join(dir, n)) : [join(dir, n)]));
// Fichiers gardés hors ligne dès l'installation : tout sauf le service worker lui-même, les textes de licence et le
// lecteur d'étiquette (vendor/ocr, plusieurs Mo), gardé seulement s'il sert, et la page de présentation (decouvrir/).
const list = walk(OUT)
  .map((f) => relative(OUT, f).split(sep).join('/'))
  .filter((f) => f !== 'sw.js' && !f.startsWith('.') && !f.startsWith('vendor/ocr/') && !f.startsWith('decouvrir/') && /\.(html|css|js|json|webmanifest|png|svg)$/.test(f))
  .sort();
// Version et empreinte de chaque fichier, inscrites dans le service worker (voir sw.js).
const sha = (...bufs) => bufs.reduce((h, b) => h.update(b), createHash('sha256')).digest('hex');
const hashes = Object.fromEntries(list.map((f) => [f, sha(readFileSync(join(OUT, f)))]));
const version = readFileSync('js/version.js', 'utf8').match(/VERSION = '([^']+)'/)[1];
const ocr = walk(join(OUT, 'vendor', 'ocr')).sort().map((f) => readFileSync(f));
let sw = readFileSync(join(OUT, 'sw.js'), 'utf8');
const put = (from, to) => {
  if (!sw.includes(from)) throw new Error(`sw.js : « ${from} » introuvable`);
  sw = sw.replace(from, () => to);
};
put("const VERSION = 'dev';", `const VERSION = '${version}-${sha(JSON.stringify(hashes)).slice(0, 8)}';`);
put('const FILES = {};', `const FILES = ${JSON.stringify(hashes)};`);
put("const OCR = 'dev';", `const OCR = '${sha(...ocr).slice(0, 12)}';`);
writeFileSync(join(OUT, 'sw.js'), sw);
console.log(`${OUT}/ prêt : ${list.length} fichiers`);
