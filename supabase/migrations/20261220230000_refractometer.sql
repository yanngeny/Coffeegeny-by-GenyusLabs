-- Coffeegeny : réfractomètre sur le poste (mesure du TDS en fin de tasse, facultative). Ré-exécutable.
-- Le TDS mesuré est rangé avec les paramètres de la tasse (brews.params->>'tds').
alter table public.setups add column if not exists refractometer boolean not null default false;
