-- Coffeegeny : langue de l'appli retenue par compte (null = celle du téléphone). Ré-exécutable.
alter table public.profiles add column if not exists lang text;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'profiles_lang_check') then
    alter table public.profiles add constraint profiles_lang_check check (lang is null or lang in ('fr', 'en'));
  end if;
end $$;
