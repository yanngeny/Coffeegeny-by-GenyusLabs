# Rappels par notifications push

Les rappels (café prêt après son repos, café qui vieillit, paquet presque vide, cold brew prêt) sont calculés
par l'appli, déposés dans Supabase, puis envoyés à l'heure dite par une fonction Edge, appli fermée comprise.

```
Téléphone ──(abonnement push + rappels à venir)──► Supabase (push_subscriptions, reminders)
pg_cron, toutes les 5 min ──► fonction Edge send-reminders ──► service push du navigateur ──► notification
```

- Android : Chrome, Edge, Firefox, Samsung Internet.
- iPhone : iOS 16.4 ou plus, **appli installée sur l'écran d'accueil** (Safari n'envoie rien à un simple onglet).
- La migration `20261229120000_push_reminders.sql` crée les tables et les fonctions ; elle est appliquée par le
  workflow « Base Supabase » comme les autres.

## 1. Clés VAPID

Sur ton PC :

```
npx web-push generate-vapid-keys
```

Tu obtiens une **clé publique** et une **clé privée**. La publique va dans l'appli (`js/push.js`,
`VAPID_PUBLIC_KEY`) : envoie-la moi ou colle-la toi-même. La privée ne doit aller **que** dans les secrets de la
fonction (étape 2) : jamais dans le code, jamais dans un chat.

## 2. Secrets de la fonction

Supabase › Edge Functions › Secrets (ou en ligne de commande) :

```
supabase secrets set --project-ref eptsdtqyqyopkkratzay \
  VAPID_PUBLIC_KEY=<clé publique> \
  VAPID_PRIVATE_KEY=<clé privée> \
  VAPID_SUBJECT=mailto:yann.geny.perso@gmail.com \
  CRON_SECRET=<une longue chaîne aléatoire, par ex. openssl rand -hex 32>
```

## 3. Déployer la fonction

```
supabase functions deploy send-reminders --project-ref eptsdtqyqyopkkratzay --no-verify-jwt
```

`--no-verify-jwt` : la fonction n'est pas appelée par un utilisateur mais par pg_cron ; elle refuse tout appel
sans le bon `x-cron-secret`.

Test à la main (doit répondre `{"sent":0}` ou le nombre envoyé) :

```
curl -X POST https://eptsdtqyqyopkkratzay.supabase.co/functions/v1/send-reminders -H "x-cron-secret: <CRON_SECRET>"
```

## 4. Planifier l'appel toutes les 5 minutes

Supabase › Database › Extensions : activer **pg_cron** et **pg_net**. Puis dans le SQL Editor (remplace
`<CRON_SECRET>` par la même valeur qu'à l'étape 2 ; elle est rangée dans le coffre-fort de la base, pas en clair
dans la tâche) :

```sql
select vault.create_secret('<CRON_SECRET>', 'coffeegeny_cron_secret');

select cron.schedule(
  'coffeegeny-rappels',
  '*/5 * * * *',
  $$
  select net.http_post(
    url := 'https://eptsdtqyqyopkkratzay.supabase.co/functions/v1/send-reminders',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'coffeegeny_cron_secret')
    ),
    body := '{}'::jsonb
  );
  $$
);
```

Vérifier : `select * from cron.job_run_details order by start_time desc limit 5;` (statut `succeeded`), et
`select * from net._http_response order by created desc limit 5;` (code 200).

## 5. Essai de bout en bout

1. Appli installée sur l'écran d'accueil, Réglages › Rappels › « Autoriser les notifications ».
2. Vérifier l'abonnement : `select count(*) from push_subscriptions;`
3. Créer un rappel dans 2 minutes pour ton compte :

```sql
insert into reminders (user_id, rid, fire_at, title, body)
select id, 1, now() + interval '2 minutes', 'Test Coffeegeny', 'Si tu lis ceci, les rappels marchent.'
from auth.users where email = 'yann.geny.perso@gmail.com';
```

4. Fermer l'appli : la notification arrive au plus 5 minutes après l'heure prévue.

## Café de la semaine

Le lundi, `announce_spotlight()` prévient ceux qui ont autorisé les notifications et gardé « Café de la semaine » coché.
La migration `20261230200000_semaine.sql` crée la tâche `coffeegeny-cafe-semaine`, qui l'appelle toutes les 5 minutes.
Rien ne part avant 8 h ni après midi (heure de Paris), deux fois pour le même café, ou pour une mise en avant payée.

Vérifier : `select starts_on, roaster, announced_at from spotlights order by starts_on desc limit 3;`

## Arrêter

```sql
select cron.unschedule('coffeegeny-rappels');
select cron.unschedule('coffeegeny-cafe-semaine');
```
