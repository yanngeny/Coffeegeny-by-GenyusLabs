-- Coffeegeny : le lundi matin, une notification annonce le nouveau café de la semaine. Ré-exécutable.
-- Reçue par ceux qui ont autorisé les notifications sur leur téléphone et laissé « Café de la semaine » coché.
-- Une mise en avant payée (sponsored) n'est jamais envoyée en notification.
alter table public.profiles add column if not exists week_notice boolean not null default true;
alter table public.spotlights add column if not exists announced_at timestamptz;

-- Dépose les notifications dans reminders (rid ≥ 5000) ; send-reminders les envoie dans les 5 minutes.
-- Une seule fois par mise en avant, le lundi entre 8 h et 12 h, heure de Paris. Renvoie le nombre de personnes.
create or replace function public.announce_spotlight(p_now timestamptz default now()) returns int language plpgsql security definer set search_path = public as $$
declare
  paris timestamp := p_now at time zone 'Europe/Paris';
  s record;
  n int;
begin
  if extract(isodow from paris) <> 1 or extract(hour from paris) not between 8 and 11 then return 0; end if;
  update public.spotlights set announced_at = p_now
    where id = (select id from public.spotlights where starts_on = paris::date and ends_on > paris::date and announced_at is null and not sponsored order by created_at desc limit 1)
    returning roaster, coffee into s;
  if not found then return 0; end if;
  insert into public.reminders (user_id, rid, fire_at, title, body)
    select p.id, 5000 + (random() * 100000)::int, p_now, case when p.lang = 'en' then 'New coffee of the week' else 'Nouveau café de la semaine' end,
      left(concat_ws(' · ', s.coffee ->> 'name', nullif(s.roaster, '')), 500)
    from public.profiles p where p.week_notice and exists (select 1 from public.push_subscriptions x where x.user_id = p.id);
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.announce_spotlight(timestamptz) from public, anon, authenticated;

-- Le lundi, toutes les 5 minutes de 6 h à 10 h 55 UTC (8 h à Paris, été comme hiver) : la fonction fait le tri.
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('coffeegeny-cafe-semaine', '*/5 6-10 * * 1', 'select public.announce_spotlight()');
  end if;
end $$;
