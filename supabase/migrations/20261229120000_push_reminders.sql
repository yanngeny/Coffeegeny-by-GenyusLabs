-- Coffeegeny : rappels par notifications push (appli web installée, Android et iPhone).
-- Le téléphone s'abonne aux notifications (push_subscriptions) et dépose ses rappels à venir (reminders) ;
-- la fonction Edge send-reminders, appelée toutes les 5 minutes, envoie ceux qui sont dus. Ré-exécutable.

create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now()
);
create index if not exists push_subscriptions_user on public.push_subscriptions (user_id);

create table if not exists public.reminders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  rid int not null,
  fire_at timestamptz not null,
  title text not null check (char_length(title) <= 200),
  body text not null default '' check (char_length(body) <= 500),
  sent_at timestamptz
);
create index if not exists reminders_due on public.reminders (fire_at) where sent_at is null;
create index if not exists reminders_user on public.reminders (user_id);

alter table public.push_subscriptions enable row level security;
alter table public.reminders enable row level security;

-- Chacun ne voit et ne supprime que ses propres abonnements et rappels ; l'écriture passe par les fonctions
-- ci-dessous (un même téléphone peut changer de compte, et les rappels sont remplacés d'un bloc).
drop policy if exists "push : les miens" on public.push_subscriptions;
create policy "push : les miens" on public.push_subscriptions for select using (user_id = auth.uid());
drop policy if exists "push : supprimer les miens" on public.push_subscriptions;
create policy "push : supprimer les miens" on public.push_subscriptions for delete using (user_id = auth.uid());
drop policy if exists "rappels : les miens" on public.reminders;
create policy "rappels : les miens" on public.reminders for select using (user_id = auth.uid());
drop policy if exists "rappels : supprimer les miens" on public.reminders;
create policy "rappels : supprimer les miens" on public.reminders for delete using (user_id = auth.uid());

revoke insert, update on public.push_subscriptions from anon, authenticated;
revoke insert, update on public.reminders from anon, authenticated;

-- Abonnement du téléphone, rattaché au compte connecté (remplace celui d'un autre compte sur le même téléphone).
create or replace function public.save_push_subscription(p_endpoint text, p_p256dh text, p_auth text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'non connecté';
  end if;
  if p_endpoint is null or p_endpoint !~ '^https://' or char_length(p_endpoint) > 1000 then
    raise exception 'abonnement invalide';
  end if;
  delete from public.push_subscriptions where endpoint = p_endpoint;
  insert into public.push_subscriptions (user_id, endpoint, p256dh, auth) values (auth.uid(), p_endpoint, left(p_p256dh, 200), left(p_auth, 100));
end;
$$;

-- Rappels à venir du compte connecté, remplacés d'un bloc : [{ "rid": 1234, "at": "2026-12-30T07:00:00Z", "title": "…", "body": "…" }].
-- Au plus 60 rappels, dans les 120 jours.
create or replace function public.set_reminders(p_items jsonb)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'non connecté';
  end if;
  delete from public.reminders where user_id = auth.uid() and sent_at is null;
  insert into public.reminders (user_id, rid, fire_at, title, body)
  select auth.uid(), (x ->> 'rid')::int, (x ->> 'at')::timestamptz, left(x ->> 'title', 200), left(coalesce(x ->> 'body', ''), 500)
  from jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) with ordinality as e(x, n)
  where n <= 60
    and (x ->> 'at')::timestamptz > now()
    and (x ->> 'at')::timestamptz < now() + interval '120 days'
    and coalesce(x ->> 'title', '') <> '';
end;
$$;

revoke all on function public.save_push_subscription(text, text, text) from public, anon;
revoke all on function public.set_reminders(jsonb) from public, anon;
grant execute on function public.save_push_subscription(text, text, text) to authenticated;
grant execute on function public.set_reminders(jsonb) to authenticated;
