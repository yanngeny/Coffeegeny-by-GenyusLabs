# Configuration de Supabase pour Coffeegeny

L'appli parle au projet Supabase `eptsdtqyqyopkkratzay`. L'URL et la clé « publishable » sont dans `js/supa.js` ; elles sont faites pour être publiques : la protection des données vient des règles RLS de la base (chaque compte ne voit que son foyer).

Ne mets jamais la clé `service_role` / `secret` dans l'appli ni dans le dépôt.

## 1. Base de données

Le schéma est dans `supabase/migrations/`, un fichier par évolution, appliqués dans l'ordre de leur nom. Ils sont appliqués automatiquement par GitHub Actions (section suivante). En secours : Supabase › SQL Editor › coller le fichier › Run (chaque fichier peut être relancé sans risque).

### Migrations automatiques (GitHub Actions)

Le workflow `.github/workflows/database.yml` se lance à chaque modification de `supabase/` :

1. **Vérifier** : il rejoue toutes les migrations sur une base Postgres jetable, les relance une seconde fois (elles doivent rester sans effet), puis lance `supabase/tests/10_security_test.sql` (cloisonnement des foyers, droits du propriétaire, codes d'invitation, suppression de compte). Le moindre échec arrête tout.
2. **Appliquer** (seulement sur `main`, après la vérification) : `supabase db push` applique à la vraie base uniquement les migrations qu'elle n'a pas encore. Supabase tient le registre dans `supabase_migrations.schema_migrations` : une migration n'est jamais jouée deux fois.

Il faut un secret GitHub **`SUPABASE_DB_URL`** (Settings › Secrets and variables › Actions › New repository secret) :

- Supabase › bouton **Connect** (en haut) › onglet « Connection string » › **Session pooler** (compatible IPv4 ; la connexion directe est en IPv6, que GitHub Actions ne gère pas).
- Copier l'URI, de la forme `postgresql://postgres.eptsdtqyqyopkkratzay:[YOUR-PASSWORD]@aws-0-eu-west-1.pooler.supabase.com:5432/postgres`.
- Remplacer `[YOUR-PASSWORD]` par le mot de passe de la base (Settings › Database › Reset database password si tu ne l'as plus). Si le mot de passe contient des caractères spéciaux (`@`, `:`, `/`, `#`…), les encoder (ex. `@` → `%40`).

Pour qu'une seule chose applique les migrations, désactiver le déploiement automatique de l'intégration GitHub de Supabase s'il est activé (Project Settings › Integrations › GitHub).

Ajouter une évolution de la base : créer `supabase/migrations/AAAAMMJJHHMMSS_description.sql` (écrit pour pouvoir être rejoué sans casse), compléter les tests si besoin, pousser sur `main`.

Vérification : Table Editor doit montrer `households`, `household_members`, `profiles`, `setups`, `roasters`, `coffees`, `recipes`, `brews`, toutes marquées RLS.

## 2. Liens de retour dans l'appli

Supabase › Authentication › URL Configuration :

- **Site URL** : `https://yanngeny.github.io/Coffeegeny-by-GenyusLabs/`
- **Redirect URLs** › Add URL : `https://yanngeny.github.io/Coffeegeny-by-GenyusLabs/**`

Ce lien ramène dans l'appli après Google, après le clic sur l'e-mail de confirmation et après « mot de passe oublié ». L'ancienne adresse de l'APK (`com.genyuslabs.coffeegeny://auth`) peut être retirée.

## 2 bis. Version web (GitHub Pages)

- GitHub › Settings › Pages › Build and deployment › Source : **GitHub Actions**. Le workflow `.github/workflows/pages.yml` publie ensuite l'appli à chaque modification de `main` (ou à la main : Actions › Version web › Run workflow).
- Adresse : https://yanngeny.github.io/Coffeegeny-by-GenyusLabs/
- Seuls `index.html`, `styles.css`, `manifest.webmanifest`, `sw.js`, `js/`, `vendor/` et `icons/` sont publiés (`npm run build:pages`, dossier `_site/`). Seule la clé publique Supabase est dans l'appli.
- **Mises à jour** : à la publication, `scripts/build-pages.js` inscrit dans `sw.js` la version et l'empreinte de chaque fichier. Les téléphones téléchargent la nouvelle version en arrière-plan, la vérifient, et basculent dessus quand l'appli est au repos (`js/update.js`). À chaque version : changer `js/version.js` et `package.json`, et décrire les nouveautés en français et en anglais dans `js/changelog.js` (fenêtre « Nouveautés » ; un test vérifie que c'est fait).

## 3. Connexion par e-mail

Supabase › Authentication › Sign In / Providers › Email : activé par défaut.

- « Confirm email » activé : le compte doit cliquer sur le lien reçu avant de se connecter (ouvrir le lien sur le téléphone où l'appli est installée).
- Authentication › Sign In / Providers › Email : « Minimum password length » à **8** (l'appli l'exige aussi à l'inscription).
- L'envoi d'e-mails intégré à Supabase est limité à quelques messages par heure : suffisant pour tester. Pour un usage communautaire, brancher un SMTP (Authentication › Emails › SMTP Settings).

## 4. Connexion avec Google

1. Google Cloud Console › APIs & Services › OAuth consent screen : type « External », nom « Coffeegeny », e-mail de contact, puis publier (sinon seuls les comptes de test ajoutés peuvent se connecter).
2. Credentials › Create credentials › OAuth client ID › type **Web application** :
   - Authorized JavaScript origins : `https://yanngeny.github.io` (bouton officiel, `js/google.js` ; toute nouvelle adresse va ici et dans `ORIGINS`)
   - Authorized redirect URIs : `https://eptsdtqyqyopkkratzay.supabase.co/auth/v1/callback` (chemin de secours)
3. Copier le Client ID et le Client secret.
4. Supabase › Authentication › Sign In / Providers › Google : activer, coller le Client ID et le Client secret, enregistrer.

Dans l'appli, « Continuer avec Google » ouvre la page Google dans le navigateur, puis revient automatiquement dans Coffeegeny.

## 5. Partager un foyer

Réglages › Foyer affiche un code d'invitation. L'autre personne crée son compte, choisit « Rejoindre ce foyer » et saisit le code : vous partagez alors postes, cafés et recettes, chacun signant ses tasses.

## 6. Sécurité et RGPD

- Région du projet : eu-west-1 (Irlande, Union européenne).
- Chaque compte ne voit que son foyer (règles RLS). Supprimer un café, une recette ou un poste : propriétaire du foyer ou auteur seulement.
- Code d'invitation de 12 caractères, renouvelable par le propriétaire, 10 essais ratés par heure au maximum.
- Dans l'appli : export des données, suppression du compte (efface aussi l'identifiant de connexion), politique de confidentialité (`docs/CONFIDENTIALITE.md`, à relire avant une diffusion publique).
- Supabase › Settings › Legal : l'accord de sous-traitance (DPA) de Supabase s'y accepte, à conserver avec le registre des traitements.

## Rappels (notifications push)

Voir [`NOTIFICATIONS.md`](NOTIFICATIONS.md).
