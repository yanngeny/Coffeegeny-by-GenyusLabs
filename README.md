# Coffeegeny by GenyusLabs

Tes réglages de café, toutes méthodes confondues (espresso, piston, pour-over, AeroPress, moka, filtre, cold brew… et les tiennes), retrouvés en un geste le matin.

- **Mon café** : le café du moment et sa recette validée, « Refaire ce café » en un tap.
- **Nouvelle tasse** : champs propres à chaque méthode, pré-remplis depuis la recette, ratio calculé, chrono intégré, conseil de réglage selon le temps obtenu (et le sens de ton moulin).
- **Dégustation facultative** : curseurs de 0 à 5 (acidité, amertume, corps, douceur, astringence ; liste modifiable). Un curseur jamais touché n'est pas noté. Note globale en étoiles.
- **Fiche café** : origine, procédé, altitude, score SCA, profil ; recettes par poste ; historique des essais.
- **Postes café** : une machine, un moulin, des méthodes. Un foyer partage un poste ; ailleurs, chacun a le sien. Une recette d'un autre poste sert de point de départ (la mouture n'est reprise que si le moulin est le même modèle).
- **Plusieurs personnes, un seul fichier** : chaque tasse est signée ; le journal filtre « Moi / Tout le monde ».
- **Base de données = un seul fichier JSON** que tu choisis (téléphone ou Google Drive), synchronisé automatiquement après chaque action. Plusieurs appareils peuvent partager le même fichier : la fusion se fait ligne par ligne.
- **Mises à jour** : l'appli vérifie les releases GitHub (réglages).

## Stack

HTML / CSS / JavaScript sans framework, empaqueté avec [Capacitor](https://capacitorjs.com) (Android maintenant, iOS possible plus tard).
Un plugin Java (`native/android/CoffeegenyFilePlugin.java`) donne accès au fichier via le Storage Access Framework et ouvre les liens de mise à jour dans le navigateur.

## Développement

```
npm test            # tests de la logique (modèle, fusion, temps, ratio, conseils)
npm run build:web   # copie l'appli dans www/
```

Dans un navigateur sur PC, servir le dossier (`npx serve .` par exemple) : le fichier JSON passe alors par l'API File System Access.

Le projet Android n'est pas versionné : il est généré à chaque build (`npx cap add android` puis `npm run android:setup`).

## Publier une version

Le workflow *Release APK* se déclenche sur un tag :

```
git tag v1.0.0
git push origin v1.0.0
```

Secrets GitHub pour un APK signé (sinon un APK debug est produit) : `KEYSTORE_BASE64`, `KEYSTORE_PASSWORD`, `KEY_ALIAS`.
Garde une copie de la clé de signature en dehors de GitHub : sans elle, impossible de mettre à jour l'appli installée.

## Feuille de route (V2)

- Stock : date de torréfaction, paquet bientôt fini, rappel de commande.
- Photo de l'étiquette d'un paquet → fiche café pré-remplie (lecture sur le téléphone).
- Photo de l'écran de la balance → poids en tasse et temps.

## Confidentialité

Le dépôt est public : aucune donnée personnelle ne doit y figurer (les fichiers `Coffeegeny_*.json` sont ignorés par Git). Les données ne vivent que dans le fichier JSON que tu choisis.
