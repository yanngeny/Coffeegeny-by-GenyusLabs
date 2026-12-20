# Configuration de Supabase pour Coffeegeny

L'appli parle au projet Supabase `eptsdtqyqyopkkratzay`. L'URL et la clé « publishable » sont dans `js/supa.js` ; elles sont faites pour être publiques : la protection des données vient des règles RLS de la base (chaque compte ne voit que son foyer).

Ne mets jamais la clé `service_role` / `secret` dans l'appli ni dans le dépôt.

## 1. Base de données

Le schéma est dans `supabase/migrations/`. Avec l'intégration GitHub de Supabase, il est appliqué à chaque push sur `main`. Sans elle : Supabase › SQL Editor › coller le fichier › Run (il peut être relancé sans risque).

Vérification : Table Editor doit montrer `households`, `household_members`, `profiles`, `setups`, `roasters`, `coffees`, `recipes`, `brews`, toutes marquées RLS.

## 2. Liens de retour dans l'appli

Supabase › Authentication › URL Configuration :

- **Redirect URLs** › Add URL : `com.genyuslabs.coffeegeny://auth`

Ce lien ramène dans l'appli après Google, après le clic sur l'e-mail de confirmation et après « mot de passe oublié ».

## 3. Connexion par e-mail

Supabase › Authentication › Sign In / Providers › Email : activé par défaut.

- « Confirm email » activé : le compte doit cliquer sur le lien reçu avant de se connecter (ouvrir le lien sur le téléphone où l'appli est installée).
- L'envoi d'e-mails intégré à Supabase est limité à quelques messages par heure : suffisant pour tester. Pour un usage communautaire, brancher un SMTP (Authentication › Emails › SMTP Settings).

## 4. Connexion avec Google

1. Google Cloud Console › APIs & Services › OAuth consent screen : type « External », nom « Coffeegeny », e-mail de contact, puis publier (sinon seuls les comptes de test ajoutés peuvent se connecter).
2. Credentials › Create credentials › OAuth client ID › type **Web application** :
   - Authorized redirect URIs : `https://eptsdtqyqyopkkratzay.supabase.co/auth/v1/callback`
3. Copier le Client ID et le Client secret.
4. Supabase › Authentication › Sign In / Providers › Google : activer, coller le Client ID et le Client secret, enregistrer.

Dans l'appli, « Continuer avec Google » ouvre la page Google dans le navigateur, puis revient automatiquement dans Coffeegeny.

## 5. Partager un foyer

Réglages › Foyer affiche un code d'invitation. L'autre personne crée son compte, choisit « Rejoindre ce foyer » et saisit le code : vous partagez alors postes, cafés et recettes, chacun signant ses tasses.
