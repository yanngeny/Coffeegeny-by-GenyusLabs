-- Coffeegeny : partie communautaire. Ré-exécutable.
--
-- 1. Catalogue commun de moulins et de machines, enrichi par les utilisateurs. Tout compte le lit ; chacun
--    ajoute des modèles et ne modifie ou ne supprime que les siens (les modèles de départ n'ont pas d'auteur).
-- 2. Un poste peut pointer vers un modèle du catalogue (grinder_id, machine_id).
-- 3. Partage des réglages : facultatif, décidé par le propriétaire du foyer (households.share_community).
--    Rien n'est jamais lu foyer par foyer : la fonction community_settings ne renvoie que des médianes, et
--    seulement quand au moins 3 foyers différents (hors le sien) y contribuent.

create table if not exists public.catalog_gear (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('grinder', 'machine')),
  brand text not null check (length(brand) between 1 and 40),
  model text not null check (length(model) between 1 and 60),
  stepless boolean,
  grind_step numeric check (grind_step is null or grind_step > 0),
  grind_min numeric,
  grind_max numeric,
  coarser_up boolean,
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  check (grind_min is null or grind_max is null or grind_max > grind_min)
);
create unique index if not exists catalog_gear_unique on public.catalog_gear (kind, lower(brand), lower(model));
alter table public.catalog_gear enable row level security;
drop policy if exists catalog_select on public.catalog_gear;
drop policy if exists catalog_insert on public.catalog_gear;
drop policy if exists catalog_update on public.catalog_gear;
drop policy if exists catalog_delete on public.catalog_gear;
create policy catalog_select on public.catalog_gear for select to authenticated using (true);
create policy catalog_insert on public.catalog_gear for insert to authenticated with check (created_by = auth.uid());
create policy catalog_update on public.catalog_gear for update to authenticated using (created_by = auth.uid()) with check (created_by = auth.uid());
create policy catalog_delete on public.catalog_gear for delete to authenticated using (created_by = auth.uid());
grant select, insert, update, delete on public.catalog_gear to authenticated;

-- Modèles de départ : seulement des caractéristiques sûres ; les autres restent vides, à compléter.
insert into public.catalog_gear (kind, brand, model, stepless, grind_step, grind_min, grind_max, coarser_up, created_by) values
  ('grinder', 'DF', 'DF54', true, null, 0, 90, true, null),
  ('grinder', 'DF', 'DF64', true, null, null, null, true, null),
  ('grinder', 'Niche', 'Zero', true, null, 0, 50, true, null),
  ('grinder', 'Baratza', 'Encore', false, 1, 1, 40, true, null),
  ('grinder', 'Sage', 'Smart Grinder Pro', false, 1, 1, 60, true, null),
  ('grinder', 'Eureka', 'Mignon Specialità', true, null, null, null, null, null),
  ('grinder', 'Comandante', 'C40', false, 1, null, null, true, null),
  ('grinder', 'Timemore', 'Chestnut C2', false, 1, null, null, true, null),
  ('grinder', '1Zpresso', 'JX-Pro', false, null, null, null, true, null),
  ('grinder', 'Fellow', 'Opus', false, null, null, null, true, null),
  ('machine', 'Lelit', 'Anna PL41EM', null, null, null, null, null, null),
  ('machine', 'Lelit', 'Bianca', null, null, null, null, null, null),
  ('machine', 'Gaggia', 'Classic Pro', null, null, null, null, null, null),
  ('machine', 'Rancilio', 'Silvia', null, null, null, null, null, null),
  ('machine', 'Sage', 'Barista Express', null, null, null, null, null, null),
  ('machine', 'Sage', 'Bambino Plus', null, null, null, null, null, null),
  ('machine', 'De’Longhi', 'Dedica', null, null, null, null, null, null),
  ('machine', 'Profitec', 'Pro 300', null, null, null, null, null, null),
  ('machine', 'La Marzocco', 'Linea Micra', null, null, null, null, null, null)
on conflict do nothing;

alter table public.setups add column if not exists grinder_id uuid references public.catalog_gear (id) on delete set null;
alter table public.setups add column if not exists machine_id uuid references public.catalog_gear (id) on delete set null;
alter table public.households add column if not exists share_community boolean not null default false;

-- Réglages médians des recettes validées d'autres foyers qui partagent, avec le même moulin et la même méthode.
--   scope 'coffee' : même café (torréfacteur + nom, sans casse ni espaces superflus) ; scope 'grinder' : tous cafés.
-- Une ligne par portée, seulement si au moins 3 foyers y contribuent.
create or replace function public.community_settings(p_grinder uuid, p_method text, p_roaster text default '', p_coffee text default '')
returns table (scope text, grind numeric, ratio numeric, secs numeric, households int)
language sql stable security definer set search_path = public as $$
  with mine as (
    select household_id from public.household_members where user_id = auth.uid()
  ), rows as (
    select r.household_id,
           (r.params->>'grind')::numeric as grind,
           coalesce((r.params->>'out')::numeric, (r.params->>'water')::numeric) / nullif((r.params->>'dose')::numeric, 0) as ratio,
           (r.params->>'time')::numeric as secs,
           lower(regexp_replace(trim(coalesce(ro.name, '')), '\s+', ' ', 'g')) = lower(regexp_replace(trim(coalesce(p_roaster, '')), '\s+', ' ', 'g'))
             and lower(regexp_replace(trim(c.name), '\s+', ' ', 'g')) = lower(regexp_replace(trim(coalesce(p_coffee, '')), '\s+', ' ', 'g'))
             and coalesce(p_coffee, '') <> '' as same_coffee
    from public.recipes r
    join public.setups s on s.id = r.setup_id
    join public.households h on h.id = r.household_id and h.share_community
    join public.coffees c on c.id = r.coffee_id
    left join public.roasters ro on ro.id = c.roaster_id
    where auth.uid() is not null
      and s.grinder_id = p_grinder
      and r.method_id = p_method
      and r.method_id like 'm-%'
      and r.status = 'ok'
      and (r.params->>'grind') ~ '^-?[0-9]+(\.[0-9]+)?$'
      and r.household_id not in (select household_id from mine)
  )
  select 'coffee', percentile_cont(0.5) within group (order by grind)::numeric, percentile_cont(0.5) within group (order by ratio)::numeric,
         percentile_cont(0.5) within group (order by secs)::numeric, count(distinct household_id)::int
  from rows where same_coffee having count(distinct household_id) >= 3
  union all
  select 'grinder', percentile_cont(0.5) within group (order by grind)::numeric, percentile_cont(0.5) within group (order by ratio)::numeric,
         percentile_cont(0.5) within group (order by secs)::numeric, count(distinct household_id)::int
  from rows having count(distinct household_id) >= 3;
$$;
revoke all on function public.community_settings(uuid, text, text, text) from public, anon;
grant execute on function public.community_settings(uuid, text, text, text) to authenticated;
