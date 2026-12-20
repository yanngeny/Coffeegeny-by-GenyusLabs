# Coffeegeny by GenyusLabs

Tes réglages de café, toutes méthodes confondues (espresso, piston, pour-over, AeroPress, moka, filtre, cold brew), retrouvés en un geste le matin.

**Le matin, trois gestes : Lancer → Stop → Enregistrer.**

- **Écran du matin** : le café en cours, sa recette en très gros (18 g → 36 g, mouture, temps cible) et un grand bouton Lancer.
- **Chrono plein écran** avec la plage de temps cible.
- **C'était comment ?** : temps et poids pré-remplis (+ / −), mouture du jour, cinq curseurs facultatifs (acidité, amertume, corps, douceur, astringence ; un curseur non touché n'est pas noté).
- **Conseil pour demain** : d'après la dégustation puis le temps, et le sens de ton moulin (« Amer : ouvre à 18,5 »). Un geste pour le retenir ou valider la recette.
- **Photo de l'étiquette** : un nouveau paquet se remplit tout seul (nom, torréfacteur, pays, région, procédé, altitude, variété, score SCA, torréfaction, notes). Lecture sur le téléphone, hors ligne ; la photo est effacée aussitôt lue.
- **Comptes** : e-mail + mot de passe, ou Google.
- **Foyer partagé** : postes, cafés et recettes communs, tasses signées ; on rejoint un foyer avec son code d'invitation (renouvelable, essais limités) ; le propriétaire peut retirer un membre.
- **Données personnelles** : hébergées dans l'Union européenne ; export des données et suppression du compte depuis l'appli ; politique de confidentialité dans `docs/CONFIDENTIALITE.md`.

## Stack

HTML / CSS / JavaScript sans framework, empaqueté avec [Capacitor](https://capacitorjs.com) (Android).
Données et comptes sur [Supabase](https://supabase.com) (Postgres + RLS). Le client `vendor/supabase.js` est embarqué (pas d'étape de build).

- `supabase/migrations/` : schéma et règles d'accès, appliqués par GitHub Actions après vérification sur une base jetable (`supabase/tests/`).
- `docs/CONFIGURATION.md` : réglages à faire côté Supabase et Google.

## Développement

```
npm test            # tests de la logique (temps, ratio, conseils, recettes, sécurité du schéma)
npm run build:web   # copie l'appli dans www/
```

Le projet Android n'est pas versionné : il est généré à chaque build (`npx cap add android` puis `npm run android:setup`).

## Publier une version

Le workflow *Release APK* se déclenche sur un tag (`git tag v2.0.0 && git push origin v2.0.0`).
Secrets GitHub pour un APK signé : `KEYSTORE_BASE64`, `KEYSTORE_PASSWORD`, `KEY_ALIAS`.

## Feuille de route

- Partie communautaire : catalogue de machines et de moulins, réglages recommandés à partir de ceux des personnes qui ont le même équipement.
- Stock : date de torréfaction, paquet bientôt fini.
- Photo de l'écran de la balance.

## Droits

© 2026 Yann GENY — tous droits réservés. Le code est publié pour consultation : aucune réutilisation, modification ou redistribution sans autorisation écrite.
