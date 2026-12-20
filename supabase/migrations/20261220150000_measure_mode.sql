-- Coffeegeny : façon de mesurer l'extraction, retenue par compte (chrono intégré, photo de la balance, saisie directe).
-- Ré-exécutable.
alter table public.profiles add column if not exists measure_mode text not null default 'chrono';
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'profiles_measure_mode_check') then
    alter table public.profiles add constraint profiles_measure_mode_check check (measure_mode in ('chrono', 'photo', 'manual'));
  end if;
end $$;
