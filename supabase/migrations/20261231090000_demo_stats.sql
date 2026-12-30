-- Coffeegeny : combien de fois la première page et la démo sont ouvertes. Ré-exécutable.
-- Des totaux par jour, rien d'autre : ni compte, ni appareil, ni adresse, ni heure. Lus par le tableau de bord d'administration.
create table if not exists public.demo_stats (
  day date not null,
  event text not null check (event in ('home', 'link', 'demo', 'demo_end', 'signup')),
  n int not null default 0,
  primary key (day, event)
);
alter table public.demo_stats enable row level security;
revoke all on public.demo_stats from public, anon, authenticated;

-- Ajoute un au total du jour (heure de Paris). Événement inconnu : ignoré. Plafonné, pour qu'un robot ne le gonfle pas sans fin.
create or replace function public.count_event(p_event text) returns void language plpgsql security definer set search_path = public as $$
begin
  if p_event is null or p_event not in ('home', 'link', 'demo', 'demo_end', 'signup') then return; end if;
  insert into public.demo_stats as s (day, event, n) values ((now() at time zone 'Europe/Paris')::date, p_event, 1)
    on conflict (day, event) do update set n = s.n + 1 where s.n < 20000;
end $$;
revoke all on function public.count_event(text) from public, authenticated;
grant execute on function public.count_event(text) to anon;
