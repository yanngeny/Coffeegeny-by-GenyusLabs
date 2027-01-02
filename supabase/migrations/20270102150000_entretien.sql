-- Coffeegeny : rappels d'entretien de la machine (nettoyage du groupe, détartrage), réglés sur le poste et partagés
-- par le foyer. Vide = rien de demandé. Ré-exécutable.
alter table public.setups add column if not exists care jsonb not null default '{}';
alter table public.setups drop constraint if exists setups_care_check;
alter table public.setups add constraint setups_care_check check (jsonb_typeof(care) = 'object' and length(care::text) <= 1000);
