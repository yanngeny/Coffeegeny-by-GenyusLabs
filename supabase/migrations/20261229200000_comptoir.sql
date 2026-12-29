-- Le comptoir : pseudos publics, tasses publiées, cafés offerts (☕), abonnements, signalements, et torréfacteur de la
-- semaine. Ré-exécutable.
--
-- Principe : l'appli ne lit ni n'écrit directement ces tables, tout passe par les fonctions ci-dessous. Une tasse
-- publiée est une copie de quelques champs, faite par la base à partir de la vraie tasse. Ne sortent jamais : l'e-mail,
-- le prénom, le foyer, le prix, les notes écrites, l'heure exacte.

create table if not exists public.public_profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  handle text not null check (handle ~ '^[a-z0-9][a-z0-9._-]{2,19}$'),
  machine text not null default '',
  grinder text not null default '',
  notify_follow boolean not null default true,
  created_at timestamptz not null default now()
);
create unique index if not exists public_profiles_handle on public.public_profiles (handle);

create table if not exists public.posts (
  id uuid primary key default gen_random_uuid(),
  seq bigint generated always as identity,
  user_id uuid not null references public.public_profiles (user_id) on delete cascade,
  brew_id uuid not null unique references public.brews (id) on delete cascade,
  method_id text not null,
  method_name text not null default '',
  coffee jsonb not null default '{}'::jsonb,
  roaster text not null default '',
  params jsonb not null default '{}'::jsonb,
  rating smallint,
  flavors jsonb not null default '[]'::jsonb,
  machine text not null default '',
  grinder text not null default '',
  hidden boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists posts_seq on public.posts (seq desc);
create index if not exists posts_user on public.posts (user_id, seq desc);

create table if not exists public.post_likes (
  post_id uuid not null references public.posts (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (post_id, user_id)
);
create table if not exists public.follows (
  follower uuid not null references auth.users (id) on delete cascade,
  followee uuid not null references public.public_profiles (user_id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (follower, followee),
  check (follower <> followee)
);
create index if not exists follows_followee on public.follows (followee);
-- Une seule notification par couple, même si on se désabonne puis se réabonne.
create table if not exists public.follow_notices (
  follower uuid not null references auth.users (id) on delete cascade,
  followee uuid not null references auth.users (id) on delete cascade,
  primary key (follower, followee)
);
create table if not exists public.blocks (
  blocker uuid not null references auth.users (id) on delete cascade,
  blocked uuid not null references auth.users (id) on delete cascade,
  primary key (blocker, blocked)
);
create table if not exists public.post_reports (
  post_id uuid not null references public.posts (id) on delete cascade,
  reporter uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (post_id, reporter)
);
create table if not exists public.app_admins (user_id uuid primary key references auth.users (id) on delete cascade);

create table if not exists public.spotlights (
  id uuid primary key default gen_random_uuid(),
  starts_on date not null,
  ends_on date not null,
  roaster text not null check (char_length(roaster) between 1 and 80),
  intro text not null default '' check (char_length(intro) <= 280),
  shop_url text not null default '' check (shop_url = '' or (shop_url ~ '^https://' and char_length(shop_url) <= 300)),
  coffee jsonb not null check (jsonb_typeof(coffee) = 'object' and coalesce(coffee ->> 'name', '') <> ''),
  photo text not null default '' check (char_length(photo) <= 400000 and photo ~ '^[A-Za-z0-9+/=]*$'),
  sponsored boolean not null default false,
  created_at timestamptz not null default now(),
  check (ends_on > starts_on and ends_on <= starts_on + 31)
);
create index if not exists spotlights_dates on public.spotlights (starts_on, ends_on);

-- Aucune règle d'accès direct : personne ne lit ni n'écrit ces tables sans passer par les fonctions.
alter table public.public_profiles enable row level security;
revoke all on public.public_profiles from anon, authenticated;
alter table public.posts enable row level security;
revoke all on public.posts from anon, authenticated;
alter table public.post_likes enable row level security;
revoke all on public.post_likes from anon, authenticated;
alter table public.follows enable row level security;
revoke all on public.follows from anon, authenticated;
alter table public.follow_notices enable row level security;
revoke all on public.follow_notices from anon, authenticated;
alter table public.blocks enable row level security;
revoke all on public.blocks from anon, authenticated;
alter table public.post_reports enable row level security;
revoke all on public.post_reports from anon, authenticated;
alter table public.app_admins enable row level security;
revoke all on public.app_admins from anon, authenticated;
alter table public.spotlights enable row level security;
revoke all on public.spotlights from anon, authenticated;

/* ---------- outils ---------- */
create or replace function public.need_user() returns uuid language plpgsql stable set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'non connecté'; end if;
  return auth.uid();
end $$;
create or replace function public.is_admin() returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.app_admins where user_id = auth.uid())
$$;
create or replace function public.hidden_between(a uuid, b uuid) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.blocks where (blocker = a and blocked = b) or (blocker = b and blocked = a))
$$;
-- Matériel affiché : celui du poste actif de la personne.
create or replace function public.gear_of(p_user uuid, out machine text, out grinder text) language sql stable security definer set search_path = public as $$
  select left(coalesce(s.machine, ''), 80), left(coalesce(case when s.grinder_builtin then s.machine else s.grinder end, ''), 80)
  from public.profiles p left join public.setups s on s.id = p.current_setup_id and s.household_id = p.household_id where p.id = p_user
$$;

/* ---------- pseudo ---------- */
create or replace function public.my_public_profile() returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('handle', p.handle, 'notify_follow', p.notify_follow,
    'followers', (select count(*) from public.follows where followee = p.user_id),
    'posts', (select count(*) from public.posts where user_id = p.user_id),
    'blocked', (select coalesce(jsonb_agg(jsonb_build_object('user_id', b.blocked, 'handle', q.handle) order by q.handle), '[]'::jsonb)
                from public.blocks b join public.public_profiles q on q.user_id = b.blocked where b.blocker = p.user_id))
  from public.public_profiles p where p.user_id = auth.uid()
$$;
create or replace function public.set_public_profile(p_handle text, p_notify boolean default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  me uuid := public.need_user();
  h text := lower(trim(coalesce(p_handle, '')));
  g record;
begin
  if h !~ '^[a-z0-9][a-z0-9._-]{2,19}$' then raise exception 'pseudo invalide'; end if;
  if h ~ '(coffeegeny|genyus|admin|moderat|support|officiel)' and not public.is_admin() then raise exception 'pseudo réservé'; end if;
  if exists (select 1 from public.public_profiles where handle = h and user_id <> me) then raise exception 'pseudo déjà pris'; end if;
  select * into g from public.gear_of(me);
  insert into public.public_profiles (user_id, handle, machine, grinder, notify_follow)
    values (me, h, coalesce(g.machine, ''), coalesce(g.grinder, ''), coalesce(p_notify, true))
  on conflict (user_id) do update set handle = excluded.handle, machine = excluded.machine, grinder = excluded.grinder,
    notify_follow = coalesce(p_notify, public_profiles.notify_follow);
  return public.my_public_profile();
end $$;
-- Quitter le comptoir : pseudo, tasses publiées, abonnements et cafés offerts disparaissent. Les blocages restent.
create or replace function public.delete_public_profile() returns void language plpgsql security definer set search_path = public as $$
declare me uuid := public.need_user();
begin
  delete from public.post_likes where user_id = me;
  delete from public.follows where follower = me;
  delete from public.public_profiles where user_id = me;
end $$;

/* ---------- publier ---------- */
-- Copie des seuls champs publics d'une tasse.
create or replace function public.fill_post(p_brew uuid) returns void language sql security definer set search_path = public as $$
  update public.posts x set
    method_id = case when b.method_id like 'm-%' then b.method_id else coalesce(cm.base_method, 'm-espresso') end,
    method_name = case when b.method_id like 'm-%' then '' else left(coalesce(cm.name, ''), 40) end,
    coffee = (select coalesce(jsonb_object_agg(k, left(v, 200)), '{}'::jsonb)
              from jsonb_each_text(to_jsonb(c)) as e(k, v)
              where k in ('name', 'country', 'region', 'process', 'altitude', 'sca', 'variety', 'roast', 'species', 'profile') and coalesce(v, '') <> ''),
    roaster = left(coalesce(r.name, ''), 80),
    params = (select coalesce(jsonb_object_agg(k, v), '{}'::jsonb) from jsonb_each(b.params) as e(k, v)
              where k in ('dose', 'out', 'water', 'grind', 'time', 'temp', 'preinf', 'bloom', 'pours', 'steep', 'steepH', 'tds') and jsonb_typeof(v) = 'number'),
    rating = b.rating,
    flavors = b.flavors,
    machine = left(coalesce(s.machine, ''), 80),
    grinder = left(coalesce(case when s.grinder_builtin then s.machine else s.grinder end, ''), 80)
  from public.brews b
    join public.coffees c on c.id = b.coffee_id
    left join public.roasters r on r.id = c.roaster_id
    left join public.setups s on s.id = b.setup_id
    left join public.custom_methods cm on 'x-' || cm.id::text = b.method_id
  where b.id = p_brew and x.brew_id = b.id
$$;
create or replace function public.publish_brew(p_brew uuid) returns uuid language plpgsql security definer set search_path = public as $$
declare
  me uuid := public.need_user();
  pid uuid;
begin
  if not exists (select 1 from public.public_profiles where user_id = me) then raise exception 'choisis d''abord un pseudo'; end if;
  if not exists (select 1 from public.brews where id = p_brew and user_id = me) then raise exception 'tasse introuvable'; end if;
  if (select count(*) from public.posts where user_id = me and created_at > now() - interval '1 day') >= 20 then raise exception 'trop de tasses publiées aujourd''hui'; end if;
  insert into public.posts (user_id, brew_id, method_id) values (me, p_brew, 'm-espresso') on conflict (brew_id) do nothing;
  perform public.fill_post(p_brew);
  update public.public_profiles p set machine = coalesce(g.machine, ''), grinder = coalesce(g.grinder, '') from public.gear_of(me) g where p.user_id = me;
  select id into pid from public.posts where brew_id = p_brew;
  return pid;
end $$;
create or replace function public.unpublish_brew(p_brew uuid) returns void language plpgsql security definer set search_path = public as $$
declare me uuid := public.need_user();
begin
  delete from public.posts where brew_id = p_brew and user_id = me;
end $$;
create or replace function public.my_published() returns setof uuid language sql stable security definer set search_path = public as $$
  select brew_id from public.posts where user_id = auth.uid()
$$;
-- Une tasse corrigée depuis l'historique se corrige aussi au comptoir.
create or replace function public.refresh_post() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from public.posts where brew_id = new.id) then perform public.fill_post(new.id); end if;
  return null;
end $$;
drop trigger if exists brews_refresh_post on public.brews;
create trigger brews_refresh_post after update on public.brews for each row execute function public.refresh_post();

/* ---------- lire ---------- */
-- Le fil : p_before = « curseur » de la dernière tasse reçue. La date est donnée au jour près.
create or replace function public.comptoir_feed(p_following boolean default false, p_user uuid default null, p_before bigint default null, p_limit int default 20)
returns table (id uuid, cursor bigint, user_id uuid, handle text, day date, brew_id uuid, method_id text, method_name text, coffee jsonb, roaster text, params jsonb,
  rating smallint, flavors jsonb, machine text, grinder text, likes bigint, liked boolean, following boolean, mine boolean)
language sql stable security definer set search_path = public as $$
  select x.id, x.seq, x.user_id, p.handle, x.created_at::date, case when x.user_id = auth.uid() then x.brew_id end, x.method_id, x.method_name, x.coffee, x.roaster, x.params,
    x.rating, x.flavors, x.machine, x.grinder,
    (select count(*) from public.post_likes l where l.post_id = x.id),
    exists (select 1 from public.post_likes l where l.post_id = x.id and l.user_id = auth.uid()),
    exists (select 1 from public.follows f where f.follower = auth.uid() and f.followee = x.user_id),
    x.user_id = auth.uid()
  from public.posts x join public.public_profiles p on p.user_id = x.user_id
  where auth.uid() is not null
    and (not x.hidden or x.user_id = auth.uid())
    and (p_user is null or x.user_id = p_user)
    and (p_before is null or x.seq < p_before)
    and (not coalesce(p_following, false) or x.user_id = auth.uid() or exists (select 1 from public.follows f where f.follower = auth.uid() and f.followee = x.user_id))
    and not public.hidden_between(auth.uid(), x.user_id)
  order by x.seq desc
  limit least(greatest(coalesce(p_limit, 20), 1), 50)
$$;
-- Une personne, ou une recherche par pseudo, moulin ou machine.
create or replace function public.find_people(p_q text default '', p_grinder boolean default false, p_machine boolean default false, p_user uuid default null)
returns table (user_id uuid, handle text, machine text, grinder text, posts bigint, followers bigint, following boolean, mine boolean)
language sql stable security definer set search_path = public as $$
  with me as (select lower(coalesce(g.machine, '')) as machine, lower(coalesce(g.grinder, '')) as grinder from public.gear_of(auth.uid()) g),
  q as (select replace(replace(replace(lower(trim(left(coalesce(p_q, ''), 60))), '\', ''), '%', ''), '_', '\_') as w)
  select p.user_id, p.handle, p.machine, p.grinder,
    (select count(*) from public.posts x where x.user_id = p.user_id and not x.hidden),
    (select count(*) from public.follows f where f.followee = p.user_id),
    exists (select 1 from public.follows f where f.follower = auth.uid() and f.followee = p.user_id),
    p.user_id = auth.uid()
  from public.public_profiles p, q
  where auth.uid() is not null
    and case when p_user is not null then p.user_id = p_user
        else p.user_id <> auth.uid()
          and (q.w <> '' or p_grinder or p_machine)
          and (q.w = '' or p.handle like '%' || q.w || '%' or lower(p.machine) like '%' || q.w || '%' or lower(p.grinder) like '%' || q.w || '%')
          and (not coalesce(p_grinder, false) or (p.grinder <> '' and lower(p.grinder) = (select grinder from me)))
          and (not coalesce(p_machine, false) or (p.machine <> '' and lower(p.machine) = (select machine from me)))
        end
    and not public.hidden_between(auth.uid(), p.user_id)
  order by 5 desc, p.handle
  limit 30
$$;

/* ---------- réagir ---------- */
create or replace function public.like_post(p_post uuid, p_on boolean) returns void language plpgsql security definer set search_path = public as $$
declare me uuid := public.need_user();
begin
  if not coalesce(p_on, true) then
    delete from public.post_likes where post_id = p_post and user_id = me;
  elsif exists (select 1 from public.posts x where x.id = p_post and not x.hidden and not public.hidden_between(me, x.user_id)) then
    insert into public.post_likes (post_id, user_id) values (p_post, me) on conflict do nothing;
  end if;
end $$;
create or replace function public.follow_user(p_user uuid, p_on boolean) returns void language plpgsql security definer set search_path = public as $$
declare
  me uuid := public.need_user();
  mine record;
  en boolean;
  n int;
begin
  if not coalesce(p_on, true) then
    delete from public.follows where follower = me and followee = p_user;
    return;
  end if;
  if p_user = me or public.hidden_between(me, p_user) or not exists (select 1 from public.public_profiles where user_id = p_user) then raise exception 'personne introuvable'; end if;
  if (select count(*) from public.follows where follower = me and created_at > now() - interval '1 day') >= 100 then raise exception 'trop d''abonnements aujourd''hui'; end if;
  insert into public.follows (follower, followee) values (me, p_user) on conflict do nothing;
  -- « lea_v60 te suit » : seulement si celui qui suit a un pseudo, et une seule fois par personne.
  select * into mine from public.public_profiles where user_id = me;
  if mine.user_id is null or not (select notify_follow from public.public_profiles where user_id = p_user) then return; end if;
  insert into public.follow_notices (follower, followee) values (me, p_user) on conflict do nothing;
  get diagnostics n = row_count;
  if n = 1 then
    select coalesce(lang, '') = 'en' into en from public.profiles where id = p_user;
    insert into public.reminders (user_id, rid, fire_at, title, body)
      values (p_user, 5000 + (random() * 100000)::int, now(), mine.handle || case when en then ' follows you' else ' te suit' end,
        concat_ws(' · ', nullif(mine.machine, ''), nullif(nullif(mine.grinder, ''), mine.machine)));
  end if;
end $$;
create or replace function public.block_user(p_user uuid, p_on boolean) returns void language plpgsql security definer set search_path = public as $$
declare me uuid := public.need_user();
begin
  if not coalesce(p_on, true) then
    delete from public.blocks where blocker = me and blocked = p_user;
  elsif p_user <> me then
    insert into public.blocks (blocker, blocked) values (me, p_user) on conflict do nothing;
    delete from public.follows where (follower = me and followee = p_user) or (follower = p_user and followee = me);
  end if;
end $$;
-- Trois signalements de personnes différentes masquent la tasse, en attendant qu'un administrateur regarde.
create or replace function public.report_post(p_post uuid) returns void language plpgsql security definer set search_path = public as $$
declare me uuid := public.need_user();
begin
  if not exists (select 1 from public.posts where id = p_post and user_id <> me) then return; end if;
  insert into public.post_reports (post_id, reporter) values (p_post, me) on conflict do nothing;
  if (select count(*) from public.post_reports where post_id = p_post) >= 3 then update public.posts set hidden = true where id = p_post; end if;
end $$;

/* ---------- torréfacteur de la semaine ---------- */
create or replace function public.current_spotlight() returns jsonb language sql stable security definer set search_path = public as $$
  select to_jsonb(s) - 'created_at' from public.spotlights s
  where auth.uid() is not null and (now() at time zone 'Europe/Paris')::date >= s.starts_on and (now() at time zone 'Europe/Paris')::date < s.ends_on
  order by s.starts_on desc, s.created_at desc limit 1
$$;

/* ---------- administration ---------- */
create or replace function public.need_admin() returns void language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'réservé à l''administrateur'; end if;
end $$;
create or replace function public.admin_comptoir() returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  perform public.need_admin();
  return jsonb_build_object(
    'spotlights', (select coalesce(jsonb_agg(to_jsonb(s) - 'photo' || jsonb_build_object('has_photo', s.photo <> '') order by s.starts_on desc), '[]'::jsonb) from (select * from public.spotlights order by starts_on desc limit 30) s),
    'reports', (select coalesce(jsonb_agg(jsonb_build_object('post_id', x.id, 'handle', p.handle, 'coffee', x.coffee ->> 'name', 'roaster', x.roaster, 'method', x.method_name, 'hidden', x.hidden, 'n', r.n) order by r.n desc), '[]'::jsonb)
      from (select post_id, count(*) n from public.post_reports group by post_id) r join public.posts x on x.id = r.post_id join public.public_profiles p on p.user_id = x.user_id));
end $$;
create or replace function public.admin_save_spotlight(p jsonb) returns uuid language plpgsql security definer set search_path = public as $$
declare
  sid uuid := coalesce(nullif(p ->> 'id', '')::uuid, gen_random_uuid());
begin
  perform public.need_admin();
  insert into public.spotlights (id, starts_on, ends_on, roaster, intro, shop_url, coffee, photo, sponsored)
    values (sid, (p ->> 'starts_on')::date, (p ->> 'ends_on')::date, trim(p ->> 'roaster'), coalesce(trim(p ->> 'intro'), ''), coalesce(trim(p ->> 'shop_url'), ''), p -> 'coffee', coalesce(p ->> 'photo', ''), coalesce((p ->> 'sponsored')::boolean, false))
  on conflict (id) do update set starts_on = excluded.starts_on, ends_on = excluded.ends_on, roaster = excluded.roaster, intro = excluded.intro, shop_url = excluded.shop_url,
    coffee = excluded.coffee, photo = case when p ? 'photo' then excluded.photo else spotlights.photo end, sponsored = excluded.sponsored;
  return sid;
end $$;
create or replace function public.admin_delete_spotlight(p_id uuid) returns void language plpgsql security definer set search_path = public as $$
begin
  perform public.need_admin();
  delete from public.spotlights where id = p_id;
end $$;
-- Signalement traité : la tasse reste masquée (p_hide) ou revient au fil ; les signalements sont soldés.
create or replace function public.admin_review(p_post uuid, p_hide boolean) returns void language plpgsql security definer set search_path = public as $$
begin
  perform public.need_admin();
  update public.posts set hidden = p_hide where id = p_post;
  delete from public.post_reports where post_id = p_post;
end $$;

/* ---------- rappels : les notifications d'abonnement (rid ≥ 5000) ne sont pas remplacées par l'appli ---------- */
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
  delete from public.reminders where user_id = auth.uid() and sent_at is null and rid < 5000;
  insert into public.reminders (user_id, rid, fire_at, title, body)
  select auth.uid(), least((x ->> 'rid')::int, 4999), (x ->> 'at')::timestamptz, left(x ->> 'title', 200), left(coalesce(x ->> 'body', ''), 500)
  from jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) with ordinality as e(x, n)
  where n <= 60
    and (x ->> 'at')::timestamptz > now()
    and (x ->> 'at')::timestamptz < now() + interval '120 days'
    and coalesce(x ->> 'title', '') <> '';
end;
$$;

/* ---------- droits ---------- */
do $$
declare f text;
begin
  -- Outils internes : appelés seulement par les autres fonctions.
  foreach f in array array['need_user()', 'hidden_between(uuid, uuid)', 'gear_of(uuid)', 'fill_post(uuid)', 'refresh_post()', 'need_admin()'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
  end loop;
  foreach f in array array['is_admin()', 'my_public_profile()', 'set_public_profile(text, boolean)', 'delete_public_profile()', 'publish_brew(uuid)', 'unpublish_brew(uuid)', 'my_published()',
    'comptoir_feed(boolean, uuid, bigint, int)', 'find_people(text, boolean, boolean, uuid)', 'like_post(uuid, boolean)', 'follow_user(uuid, boolean)', 'block_user(uuid, boolean)', 'report_post(uuid)',
    'current_spotlight()', 'admin_comptoir()', 'admin_save_spotlight(jsonb)', 'admin_delete_spotlight(uuid)', 'admin_review(uuid, boolean)', 'set_reminders(jsonb)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
