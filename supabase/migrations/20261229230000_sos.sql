-- SOS réglage : une tasse ratée devient un lien à partager ; n'importe qui, même sans compte, peut y proposer une
-- mouture et un poids. Ré-exécutable.
--
-- Garde-fous : lien impossible à deviner (128 bits), 7 jours, 20 réponses, des nombres bornés et un prénom facultatif
-- (lettres et chiffres seulement). La page ne montre que le café, le matériel, les réglages et le pseudo.

create table if not exists public.sos (
  id uuid primary key default gen_random_uuid(),
  token text not null unique default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  user_id uuid not null references auth.users (id) on delete cascade,
  brew_id uuid not null unique references public.brews (id) on delete cascade,
  data jsonb not null default '{}'::jsonb, -- copie des champs montrés sur la page
  closed boolean not null default false,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '7 days'
);
create index if not exists sos_user on public.sos (user_id, created_at desc);
create table if not exists public.sos_replies (
  id uuid primary key default gen_random_uuid(),
  sos_id uuid not null references public.sos (id) on delete cascade,
  name text not null default '' check (name ~ '^[[:alnum:]][[:alnum:] ._-]{0,19}$' or name = ''),
  grind numeric check (grind between 0 and 10000),
  yield numeric check (yield between 1 and 5000), -- poids en tasse, ou eau versée
  created_at timestamptz not null default now(),
  check (grind is not null or yield is not null)
);
create index if not exists sos_replies_sos on public.sos_replies (sos_id, created_at);
alter table public.sos enable row level security;
alter table public.sos_replies enable row level security;
revoke all on public.sos from anon, authenticated;
revoke all on public.sos_replies from anon, authenticated;

-- Créer (ou retrouver) le SOS d'une de ses tasses.
create or replace function public.create_sos(p_brew uuid, p_problems text[] default '{}') returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  me uuid := public.need_user();
  b record;
  s record;
  weight text;
begin
  select x.*, c.name as coffee, r.name as roaster, st.machine, st.grinder, st.grinder_builtin, st.grind_step, st.grind_stepless, st.coarser_up, re.target_lo, re.target_hi,
      cm.name as cm_name, cm.base_method
    into b from public.brews x join public.coffees c on c.id = x.coffee_id left join public.roasters r on r.id = c.roaster_id
      left join public.setups st on st.id = x.setup_id left join public.recipes re on re.id = x.recipe_id
      left join public.custom_methods cm on 'x-' || cm.id::text = x.method_id
    where x.id = p_brew and x.user_id = me;
  if b.id is null then raise exception 'tasse introuvable'; end if;
  delete from public.sos where user_id = me and expires_at < now() - interval '30 days';
  if not exists (select 1 from public.sos where brew_id = p_brew)
    and (select count(*) from public.sos where user_id = me and created_at > now() - interval '1 day') >= 5 then raise exception 'trop de SOS aujourd''hui'; end if;
  insert into public.sos (user_id, brew_id) values (me, p_brew)
    on conflict (brew_id) do update set closed = false, expires_at = greatest(sos.expires_at, now() + interval '7 days');
  update public.sos x set data = jsonb_strip_nulls(jsonb_build_object(
      'method_id', case when b.method_id like 'm-%' then b.method_id else coalesce(b.base_method, 'm-espresso') end, 'method_name', left(coalesce(b.cm_name, ''), 40),
      'coffee', left(b.coffee, 80), 'roaster', left(coalesce(b.roaster, ''), 80), 'machine', left(coalesce(b.machine, ''), 80),
      'grinder', left(coalesce(case when b.grinder_builtin then b.machine else b.grinder end, ''), 80),
      'step', case when b.grind_stepless then 0.5 else coalesce(b.grind_step, 0.5) end, 'coarser_up', coalesce(b.coarser_up, true), 'lo', b.target_lo, 'hi', b.target_hi,
      'age', case when b.params ->> 'roasted' ~ '^\d{4}-\d{2}-\d{2}$' then b.brewed_at::date - (b.params ->> 'roasted')::date end,
      'params', (select coalesce(jsonb_object_agg(k, v), '{}'::jsonb) from jsonb_each(b.params) as e(k, v) where k in ('dose', 'out', 'water', 'grind', 'time', 'temp', 'steep', 'steepH') and jsonb_typeof(v) = 'number'),
      'problems', (select coalesce(jsonb_agg(p), '[]'::jsonb) from unnest(p_problems[1:4]) p where p in ('fast', 'slow', 'sour', 'bitter', 'dry', 'weak')),
      'tries', (select coalesce(jsonb_agg(t), '[]'::jsonb) from (select jsonb_strip_nulls(jsonb_build_object('grind', o.params -> 'grind', 'time', o.params -> 'time')) as t from public.brews o
        where o.user_id = me and o.coffee_id = b.coffee_id and o.setup_id = b.setup_id and o.method_id = b.method_id and o.brewed_at < b.brewed_at order by o.brewed_at desc limit 3) q)))
    where x.brew_id = p_brew returning * into s;
  return jsonb_build_object('id', s.id, 'token', s.token, 'data', s.data);
end $$;

-- Mes SOS ouverts et les réglages reçus.
create or replace function public.my_sos() returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'token', s.token, 'brew_id', s.brew_id, 'data', s.data,
    'replies', (select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'name', r.name, 'grind', r.grind, 'yield', r.yield) order by r.created_at desc), '[]'::jsonb) from public.sos_replies r where r.sos_id = s.id)) order by s.created_at desc), '[]'::jsonb)
  from public.sos s where s.user_id = auth.uid() and not s.closed and s.expires_at > now()
$$;
create or replace function public.close_sos(p_id uuid) returns void language plpgsql security definer set search_path = public as $$
declare me uuid := public.need_user();
begin
  update public.sos set closed = true where id = p_id and user_id = me;
end $$;
create or replace function public.delete_sos_reply(p_id uuid) returns void language plpgsql security definer set search_path = public as $$
declare me uuid := public.need_user();
begin
  delete from public.sos_replies r using public.sos s where r.id = p_id and s.id = r.sos_id and s.user_id = me;
end $$;

-- La page du lien, ouverte à tous : null si le lien n'existe pas, est fermé ou trop vieux.
create or replace function public.sos_get(p_token text) returns jsonb language sql stable security definer set search_path = public as $$
  select s.data || jsonb_build_object('handle', coalesce((select handle from public.public_profiles p where p.user_id = s.user_id), ''),
    'mine', coalesce(s.user_id = auth.uid(), false), 'full', (select count(*) from public.sos_replies r where r.sos_id = s.id) >= 20)
  from public.sos s where s.token = p_token and not s.closed and s.expires_at > now()
$$;
create or replace function public.sos_reply(p_token text, p_name text, p_grind numeric, p_yield numeric) returns void
language plpgsql security definer set search_path = public as $$
declare
  s record;
  who text := regexp_replace(trim(coalesce(p_name, '')), '\s+', ' ', 'g');
  en boolean;
begin
  select * into s from public.sos where token = p_token and not closed and expires_at > now() for update; -- un envoi à la fois
  if s.id is null then raise exception 'lien expiré'; end if;
  if s.user_id = auth.uid() then raise exception 'ton propre SOS'; end if;
  if who <> '' and who !~ '^[[:alnum:]][[:alnum:] ._-]{0,19}$' then raise exception 'prénom invalide'; end if;
  if p_grind is null and p_yield is null then raise exception 'réglage vide'; end if;
  if p_grind not between 0 and 10000 or p_yield not between 1 and 5000 then raise exception 'réglage impossible'; end if;
  if (select count(*) from public.sos_replies where sos_id = s.id) >= 20 then raise exception 'déjà 20 réponses'; end if;
  insert into public.sos_replies (sos_id, name, grind, yield) values (s.id, who, round(p_grind, 2), round(p_yield, 1));
  -- Notification : les 8 premières réponses seulement.
  if (select count(*) from public.sos_replies where sos_id = s.id) <= 8 then
    select coalesce(lang, '') = 'en' into en from public.profiles where id = s.user_id;
    insert into public.reminders (user_id, rid, fire_at, title, body) values (s.user_id, 5000 + (random() * 100000)::int, now(),
      case when en then coalesce(nullif(who, ''), 'Someone') || ' suggests a setting' else coalesce(nullif(who, ''), 'Quelqu''un') || ' te propose un réglage' end,
      concat_ws(' · ', case when p_grind is not null then case when en then 'Grind ' else 'Mouture ' end || replace(trim_scale(round(p_grind, 2))::text, '.', case when en then '.' else ',' end) end,
        case when p_yield is not null then trim_scale(round(p_yield, 1))::text || ' g' end, s.data ->> 'coffee'));
  end if;
end $$;

do $$
declare f text;
begin
  foreach f in array array['create_sos(uuid, text[])', 'my_sos()', 'close_sos(uuid)', 'delete_sos_reply(uuid)', 'sos_get(text)', 'sos_reply(text, text, numeric, numeric)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
  -- Les deux seules fonctions ouvertes sans compte.
  grant execute on function public.sos_get(text) to anon;
  grant execute on function public.sos_reply(text, text, numeric, numeric) to anon;
end $$;
