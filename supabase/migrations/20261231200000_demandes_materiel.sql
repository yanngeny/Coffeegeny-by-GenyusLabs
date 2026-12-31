-- Coffeegeny : matériel absent du catalogue. Le poste garde un nom provisoire (grinder_id ou machine_id vides) ; dès que
-- l'équipe ajoute le modèle ou le relie à un modèle existant, les postes concernés prennent son nom et ses graduations.
-- Ré-exécutable.
alter table public.gear_requests add column if not exists status text not null default 'open';
alter table public.gear_requests drop constraint if exists gear_requests_status;
alter table public.gear_requests add constraint gear_requests_status check (status in ('open', 'done', 'refused'));
alter table public.gear_requests add column if not exists gear_id uuid references public.catalog_gear (id) on delete set null;
-- L'utilisateur ne choisit que le type et le nom.
revoke insert on public.gear_requests from authenticated;
grant insert (kind, name) on public.gear_requests to authenticated;

-- Même clé que gearKey (js/model.js) : sans accents, espaces ni ponctuation, marques vendues sous un autre nom ramenées.
create or replace function public.gear_key(p text) returns text language sql immutable set search_path = public as $$
  select regexp_replace(regexp_replace(regexp_replace(translate(lower(coalesce(p, '')), 'àâäáãåçéèêëíìîïñóòôöõúùûüýÿ', 'aaaaaaceeeeiiiinooooouuuuyy'), '[^a-z0-9]+', '', 'g'), '^breville', 'sage'), '^turin', 'df')
$$;

-- Relie un poste à un modèle : son vrai nom, et ses graduations si la personne n'en a pas donné.
create or replace function public.link_setup(p_setup uuid, p_gear uuid) returns void language plpgsql security definer set search_path = public as $$
declare g public.catalog_gear; m public.catalog_gear;
begin
  select * into g from public.catalog_gear where id = p_gear and verified;
  if not found then return; end if;
  if g.kind = 'machine' then
    update public.setups set machine_id = g.id, machine = trim(g.brand || ' ' || g.model), grinder = case when grinder_builtin then trim(g.brand || ' ' || g.model) else grinder end where id = p_setup;
    -- Moulin intégré : il porte le nom de la machine.
    select * into m from public.catalog_gear where kind = 'grinder' and verified and lower(brand) = lower(g.brand) and lower(model) = lower(g.model);
    if not found or not exists (select 1 from public.setups where id = p_setup and grinder_builtin) then return; end if;
    g := m;
  end if;
  update public.setups set
    grinder_id = g.id,
    grinder = trim(g.brand || ' ' || g.model),
    grind_stepless = case when grind_min is null and grind_max is null then coalesce(g.stepless, grind_stepless) else grind_stepless end,
    grind_step = case when grind_min is null and grind_max is null and g.stepless is false and g.grind_step is not null then g.grind_step else grind_step end,
    coarser_up = case when grind_min is null and grind_max is null then coalesce(g.coarser_up, coarser_up) else coarser_up end,
    grind_min = case when grind_min is null and grind_max is null and g.grind_max is not null then g.grind_min else grind_min end,
    grind_max = case when grind_min is null and grind_max is null and g.grind_min is not null then g.grind_max else grind_max end
  where id = p_setup;
end $$;

-- Un modèle entre au catalogue (appli, migration ou tableau de bord) : les postes qui portent déjà ce nom sont reliés.
create or replace function public.match_gear() returns trigger language plpgsql security definer set search_path = public as $$
declare k text := public.gear_key(new.brand || ' ' || new.model); s uuid;
begin
  if not new.verified then return null; end if;
  for s in select id from public.setups where case new.kind when 'machine' then machine_id is null and public.gear_key(machine) = k else grinder_id is null and public.gear_key(grinder) = k end loop
    perform public.link_setup(s, new.id);
  end loop;
  update public.gear_requests set status = 'done', gear_id = new.id where status <> 'done' and kind = new.kind and public.gear_key(name) = k;
  return null;
end $$;
drop trigger if exists catalog_gear_match on public.catalog_gear;
create trigger catalog_gear_match after insert or update of brand, model, verified on public.catalog_gear for each row execute function public.match_gear();

-- Rattrapage des modèles ajoutés avant cette version.
do $$ declare g record; begin
  for g in select distinct c.id, c.kind, r.name from public.gear_requests r join public.catalog_gear c on c.verified and c.kind = r.kind and public.gear_key(c.brand || ' ' || c.model) = public.gear_key(r.name) where r.status = 'open' loop
    update public.catalog_gear set verified = true where id = g.id;
  end loop;
end $$;

/* ---------- administration ---------- */
-- Demandes à traiter, une ligne par personne et par nom (la machine à moulin intégré avait fait deux demandes).
create or replace function public.admin_gear() returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  perform public.need_admin();
  return (select coalesce(jsonb_agg(x order by x ->> 'created_at'), '[]'::jsonb) from (
    select jsonb_build_object('id', r.id, 'kind', r.kind, 'name', r.name, 'created_at', r.created_at,
      'builtin', coalesce(bool_or(s.grinder_builtin), false), 'cups', (select count(*) from public.brews b where b.setup_id = any (array_agg(s.id))),
      'stepless', bool_or(s.grind_stepless), 'grind_step', max(s.grind_step), 'grind_min', min(s.grind_min), 'grind_max', max(s.grind_max)) as x
    from public.gear_requests r
    left join public.household_members h on h.user_id = r.created_by
    left join public.setups s on s.household_id = h.household_id and public.gear_key(case r.kind when 'machine' then s.machine else s.grinder end) = public.gear_key(r.name)
    where r.status = 'open'
      and not (r.kind = 'grinder' and exists (select 1 from public.gear_requests o where o.created_by = r.created_by and o.kind = 'machine' and o.status = 'open' and public.gear_key(o.name) = public.gear_key(r.name)))
    group by r.id) q);
end $$;

-- p_gear : le modèle du catalogue. Vide : nom trop vague, l'appli demandera son modèle à la personne.
create or replace function public.admin_gear_done(p_request uuid, p_gear uuid) returns void language plpgsql security definer set search_path = public as $$
declare r public.gear_requests; s uuid;
begin
  perform public.need_admin();
  select * into r from public.gear_requests where id = p_request;
  if not found then raise exception 'demande introuvable'; end if;
  if p_gear is not null then
    if not exists (select 1 from public.catalog_gear where id = p_gear and kind = r.kind and verified) then raise exception 'modèle introuvable'; end if;
    for s in select x.id from public.setups x join public.household_members h on h.household_id = x.household_id and h.user_id = r.created_by
      where case r.kind when 'machine' then x.machine_id is null and public.gear_key(x.machine) = public.gear_key(r.name) else x.grinder_id is null and public.gear_key(x.grinder) = public.gear_key(r.name) end loop
      perform public.link_setup(s, p_gear);
    end loop;
  end if;
  update public.gear_requests set status = case when p_gear is null then 'refused' else 'done' end, gear_id = p_gear
    where created_by = r.created_by and public.gear_key(name) = public.gear_key(r.name) and status = 'open' and (id = r.id or kind = 'grinder');
end $$;

-- Nouveau modèle : ajouté au catalogue (et son moulin s'il est intégré), puis relié à la demande.
create or replace function public.admin_gear_add(p_request uuid, p jsonb) returns void language plpgsql security definer set search_path = public as $$
declare r public.gear_requests; b text := trim(p ->> 'brand'); m text := trim(p ->> 'model'); k text; g uuid;
begin
  perform public.need_admin();
  select * into r from public.gear_requests where id = p_request;
  if not found then raise exception 'demande introuvable'; end if;
  if length(coalesce(b, '')) not between 2 and 60 or length(coalesce(m, '')) not between 1 and 80 then raise exception 'marque et modèle obligatoires'; end if;
  foreach k in array case when r.kind = 'machine' and (p ->> 'builtin')::boolean then array['grinder', 'machine'] else array[r.kind] end loop
    insert into public.catalog_gear (kind, brand, model, stepless, grind_step, grind_min, grind_max, coarser_up, created_by, verified)
      values (k, b, m, case when k = 'grinder' then (p ->> 'stepless')::boolean end, case when k = 'grinder' then (p ->> 'grind_step')::numeric end,
        case when k = 'grinder' then (p ->> 'grind_min')::numeric end, case when k = 'grinder' then (p ->> 'grind_max')::numeric end, case when k = 'grinder' then (p ->> 'coarser_up')::boolean end, null, true)
      on conflict (kind, lower(brand), lower(model)) do update set verified = true returning id into g;
  end loop;
  perform public.admin_gear_done(p_request, g);
end $$;

do $$ declare f text; begin
  foreach f in array array['link_setup(uuid, uuid)', 'match_gear()'] loop execute format('revoke all on function public.%s from public, anon, authenticated', f); end loop;
  foreach f in array array['admin_gear()', 'admin_gear_done(uuid, uuid)', 'admin_gear_add(uuid, jsonb)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
