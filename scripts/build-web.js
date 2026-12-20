import { rmSync, mkdirSync, cpSync, existsSync } from 'node:fs';

rmSync('www', { recursive: true, force: true });
mkdirSync('www', { recursive: true });
// Le manifeste et les icônes servent à la version web ; inutiles mais sans gêne dans l'APK (pas de service worker).
for (const f of ['index.html', 'styles.css', 'manifest.webmanifest']) cpSync(f, `www/${f}`);
for (const d of ['js', 'vendor', 'icons']) if (existsSync(d)) cpSync(d, `www/${d}`, { recursive: true });
console.log('www/ prêt');
