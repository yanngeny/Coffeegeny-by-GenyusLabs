# Base de données Coffeegeny

- `migrations/` : une évolution du schéma par fichier, appliquées dans l'ordre de leur nom. Chaque fichier doit pouvoir être rejoué sans casse.
- `tests/` : environnement Supabase minimal (`00_…`) et tests de sécurité (`10_…`) joués en CI sur une base jetable.

À chaque push sur `main` qui touche ce dossier, le workflow « Base Supabase » vérifie les migrations sur une base jetable, puis applique à la vraie base celles qui lui manquent (secret `SUPABASE_DB_URL`, voir `docs/CONFIGURATION.md`).
