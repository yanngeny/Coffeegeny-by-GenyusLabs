-- Coffeegeny : arômes perçus dans la tasse (identifiants de la roue des arômes de l'appli). Ré-exécutable.
alter table public.brews add column if not exists flavors jsonb not null default '[]'::jsonb;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'brews_flavors_check') then
    alter table public.brews add constraint brews_flavors_check check (jsonb_typeof(flavors) = 'array' and jsonb_array_length(flavors) <= 40);
  end if;
end $$;
