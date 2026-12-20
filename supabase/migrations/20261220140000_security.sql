-- Coffeegeny : durcissement pour un usage communautaire (RGPD et sécurité).
-- Appliqué automatiquement par l’intégration GitHub de Supabase, ou à coller dans SQL Editor. Ré-exécutable.
--
--  • codes d’invitation de 12 caractères (≈ 60 bits), renouvelables, essais limités à 10 par heure
--  • suppression d’un café, d’une recette ou d’un poste : propriétaire du foyer ou auteur seulement
--  • le propriétaire peut retirer un membre ; s’il quitte le foyer, la propriété passe au plus ancien membre
--  • suppression complète de son compte (droit à l’effacement)
--  • date d’acceptation de la politique de confidentialité

-- ---------- codes d’invitation ----------

-- Alphabet sans caractères ambigus (pas de 0/O, 1/I/L) : 31 symboles, 12 caractères.
create or replace function public.gen_invite_code() returns text
language plpgsql volatile set search_path = public as $$
declare
  alphabet constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  bytes bytea := decode(replace(gen_random_uuid()::text, '-', ''), 'hex'); -- 16 octets aléatoires, sans extension
  out text := '';
  i int;
begin
  for i in 0..11 loop
    out := out || substr(alphabet, 1 + (get_byte(bytes, i) % 31), 1);
  end loop;
  return out;
end $$;

alter table public.households alter column invite_code set default public.gen_invite_code();
update public.households set invite_code = public.gen_invite_code() where length(invite_code) < 12;

create table if not exists public.join_attempts (
  user_id uuid not null references auth.users (id) on delete cascade,
  at timestamptz not null default now()
);
create index if not exists join_attempts_user_idx on public.join_attempts (user_id, at desc);
alter table public.join_attempts enable row level security; -- aucune règle : lisible seulement par les fonctions

-- Rejoint un foyer avec son code. Renvoie null si le code est faux (sans lever d’erreur, pour que l’essai
-- raté reste compté) ; au-delà de 10 essais ratés en une heure, refuse.
create or replace function public.join_household(p_code text) returns public.households
language plpgsql security definer set search_path = public as $$
declare h public.households;
begin
  if auth.uid() is null then raise exception 'Non connecté'; end if;
  if (select count(*) from public.join_attempts where user_id = auth.uid() and at > now() - interval '1 hour') >= 10 then
    raise exception 'Trop d’essais : réessaie dans une heure.';
  end if;
  select * into h from public.households where invite_code = upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g'));
  if h.id is null then
    insert into public.join_attempts (user_id) values (auth.uid());
    return null;
  end if;
  delete from public.join_attempts where user_id = auth.uid();
  insert into public.household_members (household_id, user_id) values (h.id, auth.uid()) on conflict do nothing;
  insert into public.profiles (id) values (auth.uid()) on conflict (id) do nothing;
  update public.profiles set household_id = h.id, current_setup_id = null, current_coffee_id = null, current_recipe_id = null where id = auth.uid();
  return h;
end $$;

create or replace function public.is_owner(hid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.household_members where household_id = hid and user_id = auth.uid() and role = 'owner');
$$;

-- Nouveau code (l’ancien ne marche plus) : propriétaire seulement.
create or replace function public.regenerate_invite_code(p_id uuid) returns text
language plpgsql security definer set search_path = public as $$
declare c text;
begin
  if not public.is_owner(p_id) then raise exception 'Réservé au propriétaire du foyer'; end if;
  update public.households set invite_code = public.gen_invite_code() where id = p_id returning invite_code into c;
  return c;
end $$;

-- ---------- membres ----------

-- Donne la propriété au membre le plus ancien quand le propriétaire s’en va.
create or replace function public.ensure_owner(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from public.household_members where household_id = p_id)
     and not exists (select 1 from public.household_members where household_id = p_id and role = 'owner') then
    update public.household_members set role = 'owner'
    where (household_id, user_id) = (select household_id, user_id from public.household_members where household_id = p_id order by joined_at limit 1);
  end if;
end $$;

create or replace function public.leave_household(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  delete from public.household_members where household_id = p_id and user_id = auth.uid();
  update public.profiles set household_id = null, current_setup_id = null, current_coffee_id = null, current_recipe_id = null where id = auth.uid() and household_id = p_id;
  if not exists (select 1 from public.household_members where household_id = p_id) then
    delete from public.households where id = p_id;
  else
    perform public.ensure_owner(p_id);
  end if;
end $$;

-- Retire un membre (ses tasses restent dans l’historique du foyer) : propriétaire seulement.
create or replace function public.remove_member(p_id uuid, p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_owner(p_id) then raise exception 'Réservé au propriétaire du foyer'; end if;
  if p_user = auth.uid() then raise exception 'Pour partir, utilise « Quitter ce foyer »'; end if;
  delete from public.household_members where household_id = p_id and user_id = p_user;
  update public.profiles set household_id = null, current_setup_id = null, current_coffee_id = null, current_recipe_id = null where id = p_user and household_id = p_id;
end $$;

-- ---------- suppression du compte (droit à l’effacement) ----------

-- Efface tout ce qui concerne le compte : ses tasses, son profil, son identifiant de connexion, et les
-- foyers dont il était le seul membre (avec leurs cafés et recettes). Dans un foyer partagé, les cafés,
-- recettes et postes restent aux autres membres, sans lien vers lui.
create or replace function public.delete_my_account() returns void
language plpgsql security definer set search_path = public, auth as $$
declare
  me uuid := auth.uid();
  h uuid;
begin
  if me is null then raise exception 'Non connecté'; end if;
  for h in select household_id from public.household_members where user_id = me loop
    delete from public.household_members where household_id = h and user_id = me;
    if not exists (select 1 from public.household_members where household_id = h) then
      delete from public.households where id = h;
    else
      perform public.ensure_owner(h);
    end if;
  end loop;
  delete from public.brews where user_id = me;
  delete from public.join_attempts where user_id = me;
  delete from public.profiles where id = me;
  delete from auth.users where id = me;
end $$;

-- ---------- auteur des cafés, recettes, postes ----------

alter table public.setups add column if not exists created_by uuid default auth.uid() references auth.users (id) on delete set null;
alter table public.roasters add column if not exists created_by uuid default auth.uid() references auth.users (id) on delete set null;
alter table public.coffees add column if not exists created_by uuid default auth.uid() references auth.users (id) on delete set null;
alter table public.recipes add column if not exists created_by uuid default auth.uid() references auth.users (id) on delete set null;

-- Lire, ajouter, modifier : tout le foyer. Supprimer : le propriétaire du foyer ou l’auteur.
do $$
declare t text;
begin
  foreach t in array array['setups', 'roasters', 'coffees', 'recipes'] loop
    execute format('drop policy if exists %I_all on public.%I', t, t);
    execute format('drop policy if exists %I_select on public.%I', t, t);
    execute format('drop policy if exists %I_insert on public.%I', t, t);
    execute format('drop policy if exists %I_update on public.%I', t, t);
    execute format('drop policy if exists %I_delete on public.%I', t, t);
    execute format('create policy %I_select on public.%I for select to authenticated using (public.is_member(household_id))', t, t);
    execute format('create policy %I_insert on public.%I for insert to authenticated with check (public.is_member(household_id) and created_by = auth.uid())', t, t);
    execute format('create policy %I_update on public.%I for update to authenticated using (public.is_member(household_id)) with check (public.is_member(household_id))', t, t);
    execute format('create policy %I_delete on public.%I for delete to authenticated using (public.is_owner(household_id) or created_by = auth.uid())', t, t);
  end loop;
end $$;

-- Renommer le foyer : propriétaire seulement.
drop policy if exists households_update on public.households;
create policy households_update on public.households for update to authenticated using (public.is_owner(id)) with check (public.is_owner(id));

-- ---------- confidentialité ----------

alter table public.profiles add column if not exists privacy_accepted_at timestamptz;

-- ---------- droits d’exécution ----------

revoke all on function public.gen_invite_code() from public, anon, authenticated;
revoke all on function public.regenerate_invite_code(uuid) from public, anon;
revoke all on function public.remove_member(uuid, uuid) from public, anon;
revoke all on function public.delete_my_account() from public, anon;
revoke all on function public.ensure_owner(uuid) from public, anon, authenticated;
revoke all on function public.is_owner(uuid) from public, anon;
grant execute on function public.regenerate_invite_code(uuid) to authenticated;
grant execute on function public.remove_member(uuid, uuid) to authenticated;
grant execute on function public.delete_my_account() to authenticated;
grant execute on function public.is_owner(uuid) to authenticated;
grant execute on function public.join_household(text) to authenticated;
grant execute on function public.leave_household(uuid) to authenticated;
