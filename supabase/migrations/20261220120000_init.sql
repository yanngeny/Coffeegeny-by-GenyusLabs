-- Coffeegeny : schéma Supabase
-- Appliqué automatiquement par l’intégration GitHub de Supabase (push sur main). Ré-exécutable sans risque.
--
-- Organisation des données :
--   profiles          un profil par compte (prénom, poste actif, café en cours)
--   households        un foyer : ce qui se partage entre plusieurs comptes (postes, cafés, recettes)
--   household_members qui fait partie de quel foyer (on rejoint un foyer avec son code d'invitation)
--   setups            postes café : machine + moulin + méthodes
--   roasters          torréfacteurs
--   coffees           fiches café
--   recipes           recette de référence : café × méthode × poste × variante
--   brews             journal : une ligne par tasse, signée par son auteur

create extension if not exists pgcrypto;

-- ---------- tables ----------

create table if not exists public.households (
  id uuid primary key default gen_random_uuid(),
  name text not null default 'Mon foyer',
  invite_code text not null unique default upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8)),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists public.household_members (
  household_id uuid not null references public.households (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role text not null default 'member' check (role in ('owner', 'member')),
  joined_at timestamptz not null default now(),
  primary key (household_id, user_id)
);
create index if not exists household_members_user_idx on public.household_members (user_id);

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null default '',
  household_id uuid references public.households (id) on delete set null,
  current_setup_id uuid,
  current_coffee_id uuid,
  current_recipe_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.setups (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  name text not null,
  machine text not null default '',
  grinder text not null default '',
  grind_step numeric not null default 0.5,
  coarser_up boolean not null default true, -- true : un chiffre plus haut donne une mouture plus grosse
  methods text[] not null default array['m-espresso'],
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists setups_household_idx on public.setups (household_id);

create table if not exists public.roasters (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  name text not null,
  created_at timestamptz not null default now()
);
create index if not exists roasters_household_idx on public.roasters (household_id);

create table if not exists public.coffees (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  roaster_id uuid references public.roasters (id) on delete set null,
  name text not null,
  country text not null default '',
  region text not null default '',
  process text not null default '',
  altitude text not null default '',
  sca text not null default '',
  variety text not null default '',
  roast text not null default '',
  species text not null default '',
  profile text not null default '',
  notes text not null default '',
  decaf boolean not null default false,
  status text not null default 'active' check (status in ('active', 'done')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists coffees_household_idx on public.coffees (household_id);

create table if not exists public.recipes (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  coffee_id uuid not null references public.coffees (id) on delete cascade,
  setup_id uuid not null references public.setups (id) on delete cascade,
  method_id text not null,
  variant text not null default '',
  status text not null default 'test' check (status in ('test', 'tune', 'ok')),
  params jsonb not null default '{}'::jsonb, -- dose, out, water, grind, time, temp, preinf, steep…
  target_lo int,
  target_hi int,
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists recipes_coffee_idx on public.recipes (coffee_id);
create index if not exists recipes_household_idx on public.recipes (household_id);

create table if not exists public.brews (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  setup_id uuid references public.setups (id) on delete set null,
  coffee_id uuid not null references public.coffees (id) on delete cascade,
  recipe_id uuid references public.recipes (id) on delete set null,
  method_id text not null,
  params jsonb not null default '{}'::jsonb,
  taste jsonb not null default '{}'::jsonb, -- {acidity, bitterness, body, sweetness, astringency} de 0 à 5, clé absente = non noté
  notes text not null default '',
  brewed_at timestamptz not null default now()
);
create index if not exists brews_coffee_idx on public.brews (coffee_id, brewed_at desc);
create index if not exists brews_household_idx on public.brews (household_id, brewed_at desc);

-- ---------- updated_at automatique ----------

create or replace function public.touch_updated_at() returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end $$;

do $$
declare t text;
begin
  foreach t in array array['profiles', 'setups', 'coffees', 'recipes'] loop
    execute format('drop trigger if exists %I_touch on public.%I', t, t);
    execute format('create trigger %I_touch before update on public.%I for each row execute function public.touch_updated_at()', t, t);
  end loop;
end $$;

-- ---------- appartenance au foyer ----------

-- security definer : lit household_members sans repasser par ses propres règles (évite la récursion).
create or replace function public.is_member(hid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.household_members where household_id = hid and user_id = auth.uid());
$$;

-- Profil créé à l'inscription (prénom pris dans les infos Google ou le formulaire).
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'display_name', new.raw_user_meta_data ->> 'given_name', split_part(coalesce(new.raw_user_meta_data ->> 'full_name', ''), ' ', 1), ''))
  on conflict (id) do nothing;
  return new;
end $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();

-- Crée un foyer et en fait le foyer actif du compte.
create or replace function public.create_household(p_name text) returns public.households
language plpgsql security definer set search_path = public as $$
declare h public.households;
begin
  if auth.uid() is null then raise exception 'Non connecté'; end if;
  insert into public.households (name, created_by) values (coalesce(nullif(trim(p_name), ''), 'Mon foyer'), auth.uid()) returning * into h;
  insert into public.household_members (household_id, user_id, role) values (h.id, auth.uid(), 'owner');
  insert into public.profiles (id) values (auth.uid()) on conflict (id) do nothing;
  update public.profiles set household_id = h.id where id = auth.uid();
  return h;
end $$;

-- Rejoint un foyer avec son code d'invitation.
create or replace function public.join_household(p_code text) returns public.households
language plpgsql security definer set search_path = public as $$
declare h public.households;
begin
  if auth.uid() is null then raise exception 'Non connecté'; end if;
  select * into h from public.households where invite_code = upper(trim(p_code));
  if h.id is null then raise exception 'Code inconnu'; end if;
  insert into public.household_members (household_id, user_id) values (h.id, auth.uid()) on conflict do nothing;
  insert into public.profiles (id) values (auth.uid()) on conflict (id) do nothing;
  update public.profiles set household_id = h.id, current_setup_id = null, current_coffee_id = null, current_recipe_id = null where id = auth.uid();
  return h;
end $$;

-- Quitte un foyer (le dernier membre qui part le supprime avec toutes ses données).
create or replace function public.leave_household(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  delete from public.household_members where household_id = p_id and user_id = auth.uid();
  update public.profiles set household_id = null, current_setup_id = null, current_coffee_id = null, current_recipe_id = null where id = auth.uid() and household_id = p_id;
  if not exists (select 1 from public.household_members where household_id = p_id) then
    delete from public.households where id = p_id;
  end if;
end $$;

-- Membres du foyer avec leur prénom (pour signer les tasses dans l'historique).
create or replace function public.household_people(p_id uuid) returns table (user_id uuid, display_name text, role text)
language sql stable security definer set search_path = public as $$
  select m.user_id, coalesce(p.display_name, ''), m.role
  from public.household_members m left join public.profiles p on p.id = m.user_id
  where m.household_id = p_id and public.is_member(p_id);
$$;

revoke all on function public.create_household(text) from public, anon;
revoke all on function public.join_household(text) from public, anon;
revoke all on function public.leave_household(uuid) from public, anon;
revoke all on function public.household_people(uuid) from public, anon;
grant execute on function public.create_household(text) to authenticated;
grant execute on function public.join_household(text) to authenticated;
grant execute on function public.leave_household(uuid) to authenticated;
grant execute on function public.household_people(uuid) to authenticated;

-- ---------- sécurité : chaque compte ne voit que les données de son foyer ----------

alter table public.households enable row level security;
alter table public.household_members enable row level security;
alter table public.profiles enable row level security;
alter table public.setups enable row level security;
alter table public.roasters enable row level security;
alter table public.coffees enable row level security;
alter table public.recipes enable row level security;
alter table public.brews enable row level security;

drop policy if exists households_select on public.households;
create policy households_select on public.households for select to authenticated using (public.is_member(id));
drop policy if exists households_update on public.households;
create policy households_update on public.households for update to authenticated using (public.is_member(id)) with check (public.is_member(id));

drop policy if exists members_select on public.household_members;
create policy members_select on public.household_members for select to authenticated using (public.is_member(household_id));

drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles for select to authenticated using (id = auth.uid());
drop policy if exists profiles_update on public.profiles;
create policy profiles_update on public.profiles for update to authenticated
  using (id = auth.uid())
  with check (id = auth.uid() and (household_id is null or public.is_member(household_id)));
drop policy if exists profiles_insert on public.profiles;
create policy profiles_insert on public.profiles for insert to authenticated with check (id = auth.uid());

do $$
declare t text;
begin
  foreach t in array array['setups', 'roasters', 'coffees', 'recipes'] loop
    execute format('drop policy if exists %I_all on public.%I', t, t);
    execute format('create policy %I_all on public.%I for all to authenticated using (public.is_member(household_id)) with check (public.is_member(household_id))', t, t);
  end loop;
end $$;

-- Tasses : tout le foyer les lit ; chacun n'écrit, ne modifie et ne supprime que les siennes.
drop policy if exists brews_select on public.brews;
create policy brews_select on public.brews for select to authenticated using (public.is_member(household_id));
drop policy if exists brews_insert on public.brews;
create policy brews_insert on public.brews for insert to authenticated with check (public.is_member(household_id) and user_id = auth.uid());
drop policy if exists brews_update on public.brews;
create policy brews_update on public.brews for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid() and public.is_member(household_id));
drop policy if exists brews_delete on public.brews;
create policy brews_delete on public.brews for delete to authenticated using (user_id = auth.uid());
