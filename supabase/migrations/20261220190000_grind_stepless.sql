-- Coffeegeny : moulin sans cran (stepless, précision 0,1) ou à crans (taille d'un cran dans grind_step). Ré-exécutable.
alter table public.setups add column if not exists grind_stepless boolean not null default false;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'setups_grind_step_check') then
    alter table public.setups add constraint setups_grind_step_check check (grind_step > 0);
  end if;
end $$;
