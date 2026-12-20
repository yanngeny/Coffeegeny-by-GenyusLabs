-- Coffeegeny : graduation du moulin (mini, maxi) à la place du pas fixe d'un cran. Ré-exécutable.
-- La précision d'un cran et l'ampleur des corrections sont déduites de la plage ; grind_step reste pour les
-- postes qui n'ont pas encore renseigné leur plage.
alter table public.setups add column if not exists grind_min numeric;
alter table public.setups add column if not exists grind_max numeric;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'setups_grind_range_check') then
    alter table public.setups add constraint setups_grind_range_check check (grind_min is null or grind_max is null or grind_max > grind_min);
  end if;
end $$;
