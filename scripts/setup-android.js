// À lancer APRÈS `npx cap add android` : installe le plugin natif, le lien navigateur et l'icône.
import { readFileSync, writeFileSync, mkdirSync, copyFileSync, cpSync } from 'node:fs';

const pkgDir = 'android/app/src/main/java/com/genyuslabs/coffeegeny';
mkdirSync(pkgDir, { recursive: true });
for (const f of ['CoffeegenyFilePlugin.java', 'MainActivity.java']) {
  copyFileSync(`native/android/${f}`, `${pkgDir}/${f}`);
}

// Android 11+ : déclarer qu'on ouvre des liens https (téléchargement des mises à jour).
const manifestPath = 'android/app/src/main/AndroidManifest.xml';
let xml = readFileSync(manifestPath, 'utf8');
if (!xml.includes('<queries>')) {
  const queries =
    '<queries><intent><action android:name="android.intent.action.VIEW"/>' +
    '<category android:name="android.intent.category.BROWSABLE"/>' +
    '<data android:scheme="https"/></intent></queries>\n    <application';
  xml = xml.replace('<application', queries);
  writeFileSync(manifestPath, xml);
}
// Icône de l'appli : adaptative (Android 8+) et PNG de secours.
cpSync('native/android/res', 'android/app/src/main/res', { recursive: true });

console.log('Plugin Android et icône installés');
