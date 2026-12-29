// Appli pour GitHub Pages : copie dans _site/ les seuls fichiers de l'appli (pas supabase/,
// tests/, scripts/…) et inscrit leur liste dans le service worker, pour qu'elle s'ouvre aussi hors ligne.
// Tous les chemins sont relatifs : l'appli marche sous https://yanngeny.github.io/Coffeegeny-by-GenyusLabs/.
import { rmSync, mkdirSync, cpSync, existsSync, readdirSync, statSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

const OUT = '_site';
const FILES = ['index.html', 'styles.css', 'manifest.webmanifest', 'sw.js'];
const DIRS = ['js', 'vendor', 'icons'];

rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });
for (const f of FILES) cpSync(f, join(OUT, f));
for (const d of DIRS) if (existsSync(d)) cpSync(d, join(OUT, d), { recursive: true });
// Pas de traitement Jekyll : les fichiers sont servis tels quels.
writeFileSync(join(OUT, '.nojekyll'), '');

const walk = (dir) => readdirSync(dir).flatMap((n) => (statSync(join(dir, n)).isDirectory() ? walk(join(dir, n)) : [join(dir, n)]));
// Fichiers gardés hors ligne dès l'installation : tout sauf le service worker lui-même, les textes de licence et le
// lecteur d'étiquette (vendor/tesseract, plusieurs Mo), gardé seulement s'il sert.
const list = walk(OUT)
  .map((f) => relative(OUT, f).split(sep).join('/'))
  .filter((f) => f !== 'sw.js' && !f.startsWith('.') && !f.startsWith('vendor/tesseract/') && /\.(html|css|js|json|webmanifest|png|svg)$/.test(f))
  .sort();
const sw = readFileSync(join(OUT, 'sw.js'), 'utf8');
if (!sw.includes('const FILES = [];')) throw new Error('sw.js : liste des fichiers introuvable');
writeFileSync(join(OUT, 'sw.js'), sw.replace('const FILES = [];', `const FILES = ${JSON.stringify(list)};`));
console.log(`${OUT}/ prêt : ${list.length} fichiers`);
