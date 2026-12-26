// À lancer APRÈS `npx cap add android` : lecture d'étiquette (ML Kit), lien de retour de connexion
// (Google, e-mail), liens https et icône.
import { readFileSync, writeFileSync, mkdirSync, copyFileSync, cpSync } from 'node:fs';

const pkgDir = 'android/app/src/main/java/com/genyuslabs/coffeegeny';
mkdirSync(pkgDir, { recursive: true });
for (const f of ['MainActivity.java', 'CoffeegenyOcrPlugin.java', 'CoffeeWidget.java', 'CoffeegenyWidgetPlugin.java', 'CoffeegenyHealthPlugin.java', 'HealthApi34.java']) copyFileSync(`native/android/${f}`, `${pkgDir}/${f}`);

// Lecture de texte sur le téléphone (modèle embarqué, hors ligne).
const gradlePath = 'android/app/build.gradle';
let gradle = readFileSync(gradlePath, 'utf8');
if (!gradle.includes('com.google.mlkit:text-recognition')) {
  gradle = gradle.replace("implementation project(':capacitor-android')", "implementation project(':capacitor-android')\n    implementation 'com.google.mlkit:text-recognition:16.0.1'");
  if (!gradle.includes('com.google.mlkit:text-recognition')) throw new Error('build.gradle : dépendance ML Kit non ajoutée');
  writeFileSync(gradlePath, gradle);
}
// L'appareil photo écrit dans le cache privé via le FileProvider du modèle Capacitor : on vérifie qu'il est là.
if (!readFileSync('android/app/src/main/AndroidManifest.xml', 'utf8').includes('androidx.core.content.FileProvider')) throw new Error('FileProvider absent du manifeste');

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
    '                <data android:scheme="com.genyuslabs.coffeegeny" android:host="import" />\n' +
    '            </intent-filter>\n' +
    '        </activity>';
  xml = xml.replace('</activity>', filter);
}
// Raccourcis de l'icône (appui long) : Refaire mon café, Nouveau paquet, Historique.
if (!xml.includes('android.app.shortcuts')) {
  xml = xml.replace('</activity>', '    <meta-data android:name="android.app.shortcuts" android:resource="@xml/shortcuts" />\n        </activity>');
  if (!xml.includes('android.app.shortcuts')) throw new Error('Manifeste : raccourcis non ajoutés');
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
// Minuteur guidé et rappels : notifications à l'heure exacte (une étape d'infusion ne doit pas arriver en retard).
for (const perm of ['android.permission.SCHEDULE_EXACT_ALARM', 'android.permission.USE_EXACT_ALARM', 'android.permission.POST_NOTIFICATIONS']) {
  if (!xml.includes(perm)) xml = xml.replace('<application', `<uses-permission android:name="${perm}" />\n    <application`);
}
// Chrono au bruit de la pompe : micro (le son est analysé à la volée, rien n'est enregistré).
for (const perm of ['android.permission.RECORD_AUDIO', 'android.permission.MODIFY_AUDIO_SETTINGS']) {
  if (!xml.includes(perm)) xml = xml.replace('<application', `<uses-permission android:name="${perm}" />\n    <application`);
}
// Widget d'écran d'accueil « Refaire mon café ».
if (!xml.includes('.CoffeeWidget')) {
  const receiver =
    '<receiver android:name=".CoffeeWidget" android:exported="false" android:label="@string/widget_name">\n' +
    '            <intent-filter><action android:name="android.appwidget.action.APPWIDGET_UPDATE" /></intent-filter>\n' +
    '            <meta-data android:name="android.appwidget.provider" android:resource="@xml/widget_coffee_info" />\n' +
    '        </receiver>\n    </application>';
  xml = xml.replace('</application>', receiver);
  if (!xml.includes('.CoffeeWidget')) throw new Error('Manifeste : widget non ajouté');
}
// Santé Connect (Android 14+) : écrire la caféine. Android exige une page « usage de l'autorisation » :
// c'est l'appli elle-même (alias de l'activité principale).
if (!xml.includes('android.permission.health.WRITE_NUTRITION')) xml = xml.replace('<application', '<uses-permission android:name="android.permission.health.WRITE_NUTRITION" />\n    <application');
if (!xml.includes('VIEW_PERMISSION_USAGE')) {
  const alias =
    '<activity-alias android:name="ViewPermissionUsageActivity" android:exported="true" android:targetActivity=".MainActivity" android:permission="android.permission.START_VIEW_PERMISSION_USAGE">\n' +
    '            <intent-filter><action android:name="android.intent.action.VIEW_PERMISSION_USAGE" /><category android:name="android.intent.category.HEALTH_PERMISSIONS" /></intent-filter>\n' +
    '        </activity-alias>\n    </application>';
  xml = xml.replace('</application>', alias);
  if (!xml.includes('VIEW_PERMISSION_USAGE')) throw new Error('Manifeste : Santé Connect non déclaré');
}
writeFileSync(manifestPath, xml);

cpSync('native/android/res', 'android/app/src/main/res', { recursive: true });
console.log('Lecture d’étiquette, widget, Santé Connect, notifications, lien de connexion, liens https et icône installés');
