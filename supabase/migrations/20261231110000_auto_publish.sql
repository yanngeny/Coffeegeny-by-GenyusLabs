-- Coffeegeny : publier d'office ses tasses réussies au comptoir. Ré-exécutable.
-- null = jamais demandé, true = choisi par la personne, false = refusé ou arrêté. Jamais activé d'office : rien ne devient
-- visible des autres sans son geste (RGPD, article 25). L'appli publie ensuite une tasse à la fois, avec publish_brew.
alter table public.profiles add column if not exists auto_publish boolean;
