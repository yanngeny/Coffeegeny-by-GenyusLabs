// À lancer APRÈS `npx cap add android` : lien de retour de connexion (Google, e-mail), liens https et icône.
import { readFileSync, writeFileSync, mkdirSync, copyFileSync, cpSync } from 'node:fs';

const pkgDir = 'android/app/src/main/java/com/genyuslabs/coffeegeny';
mkdirSync(pkgDir, { recursive: true });
copyFileSync('native/android/MainActivity.java', `${pkgDir}/MainActivity.java`);

const manifestPath = 'android/app/src/main/AndroidManifest.xml';
let xml = readFileSync(manifestPath, 'utf8');

// Retour dans l'appli après Google, la confirmation d'e-mail ou le changement de mot de passe :
// com.genyuslabs.coffeegeny://auth?code=…
if (!xml.includes('android:scheme="com.genyuslabs.coffeegeny"')) {
  const filter =
    '<intent-filter android:autoVerify="false">\n' +
    '                <action android:name="android.intent.action.VIEW" />\n' +
    '                <category android:name="android.intent.category.DEFAULT" />\n' +
    '                <category android:name="android.intent.category.BROWSABLE" />\n' +
    '                <data android:scheme="com.genyuslabs.coffeegeny" android:host="auth" />\n' +
    '            </intent-filter>\n' +
    '        </activity>';
  xml = xml.replace('</activity>', filter);
}
// L'appli ne doit avoir qu'une instance : le retour de connexion revient dans la même.
xml = xml.replace(/android:launchMode="[^"]*"/, 'android:launchMode="singleTask"');

// Android 11+ : déclarer qu'on ouvre des liens https (Google, mises à jour).
if (!xml.includes('<queries>')) {
  const queries =
    '<queries><intent><action android:name="android.intent.action.VIEW"/>' +
    '<category android:name="android.intent.category.BROWSABLE"/>' +
    '<data android:scheme="https"/></intent></queries>\n    <application';
  xml = xml.replace('<application', queries);
}
writeFileSync(manifestPath, xml);

cpSync('native/android/res', 'android/app/src/main/res', { recursive: true });
console.log('Lien de connexion, liens https et icône installés');
