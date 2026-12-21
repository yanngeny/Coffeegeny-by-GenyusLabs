-- Coffeegeny : catalogue de matériel tenu par l'équipe. Ré-exécutable.
-- Les utilisateurs ne l'écrivent plus : un modèle inconnu est noté dans gear_requests, que l'équipe vérifie
-- avant de l'ajouter (un seul nom par modèle, pour que les réglages des foyers se rapprochent bien).
-- Les caractéristiques ne sont remplies que lorsqu'elles sont sûres ; sinon elles restent vides.

alter table public.catalog_gear add column if not exists verified boolean not null default false;
update public.catalog_gear set verified = true where created_by is null and not verified;

drop policy if exists catalog_insert on public.catalog_gear;
drop policy if exists catalog_update on public.catalog_gear;
drop policy if exists catalog_delete on public.catalog_gear;
revoke insert, update, delete on public.catalog_gear from authenticated;

create table if not exists public.gear_requests (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('grinder', 'machine')),
  name text not null check (length(trim(name)) between 1 and 80),
  created_by uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);
create unique index if not exists gear_requests_once on public.gear_requests (created_by, kind, lower(trim(name)));
alter table public.gear_requests enable row level security;
drop policy if exists gear_requests_insert on public.gear_requests;
drop policy if exists gear_requests_select on public.gear_requests;
create policy gear_requests_insert on public.gear_requests for insert to authenticated with check (created_by = auth.uid());
create policy gear_requests_select on public.gear_requests for select to authenticated using (created_by = auth.uid());
grant select, insert on public.gear_requests to authenticated;

insert into public.catalog_gear (kind, brand, model, stepless, grind_step, grind_min, grind_max, coarser_up, created_by, verified) values
  -- Moulins électriques
  ('grinder', 'DF', 'DF83', true, null, null, null, true, null, true),
  ('grinder', 'Niche', 'Duo', true, null, null, null, true, null, true),
  ('grinder', 'Baratza', 'Encore ESP', false, 1, 1, 40, true, null, true),
  ('grinder', 'Baratza', 'Virtuoso+', false, 1, 1, 40, true, null, true),
  ('grinder', 'Baratza', 'Sette 270', false, null, null, null, true, null, true),
  ('grinder', 'Sage', 'Dose Control Pro', false, 1, 1, 60, true, null, true),
  ('grinder', 'Eureka', 'Mignon Silenzio', true, null, null, null, null, null, true),
  ('grinder', 'Eureka', 'Mignon Manuale', true, null, null, null, null, null, true),
  ('grinder', 'Eureka', 'Mignon Crono', true, null, null, null, null, null, true),
  ('grinder', 'Eureka', 'Mignon Libra', true, null, null, null, null, null, true),
  ('grinder', 'Eureka', 'Atom 75', true, null, null, null, null, null, true),
  ('grinder', 'Mazzer', 'Mini', true, null, null, null, null, null, true),
  ('grinder', 'Rancilio', 'Rocky', false, null, null, null, true, null, true),
  ('grinder', 'Lagom', 'P64', true, null, null, null, true, null, true),
  ('grinder', 'Lagom', 'Mini', true, null, null, null, true, null, true),
  ('grinder', 'Varia', 'VS3', true, null, null, null, true, null, true),
  ('grinder', 'Timemore', 'Sculptor 064S', true, null, null, null, true, null, true),
  ('grinder', 'Fellow', 'Ode Gen 2', false, null, null, null, true, null, true),
  ('grinder', 'Wilfa', 'Svart Aroma', false, null, null, null, true, null, true),
  ('grinder', 'Wilfa', 'Uniform', false, null, null, null, true, null, true),
  ('grinder', 'Hibrew', 'G5', null, null, null, null, null, null, true),
  ('grinder', 'De’Longhi', 'KG79', false, null, null, null, true, null, true),
  ('grinder', 'De’Longhi', 'Dedica KG521', false, null, null, null, true, null, true),
  ('grinder', 'Melitta', 'Calibra', false, null, null, null, true, null, true),
  ('grinder', 'Bodum', 'Bistro', false, null, null, null, true, null, true),
  ('grinder', 'Graef', 'CM 800', false, null, null, null, true, null, true),
  ('grinder', 'Mahlkönig', 'X54', false, null, null, null, true, null, true),
  ('grinder', 'Mahlkönig', 'EK43', true, null, null, null, true, null, true),
  -- Moulins manuels
  ('grinder', 'Timemore', 'Chestnut C3', false, 1, null, null, true, null, true),
  ('grinder', '1Zpresso', 'J-Max', false, null, null, null, true, null, true),
  ('grinder', '1Zpresso', 'K-Ultra', false, null, null, null, true, null, true),
  ('grinder', '1Zpresso', 'Q2', false, null, null, null, true, null, true),
  ('grinder', '1Zpresso', 'ZP6 Special', false, null, null, null, true, null, true),
  ('grinder', 'Kingrinder', 'K6', false, 1, null, null, true, null, true),
  ('grinder', 'Kingrinder', 'K4', false, 1, null, null, true, null, true),
  ('grinder', 'Hario', 'Skerton Pro', false, null, null, null, true, null, true),
  -- Moulins intégrés aux machines (case « Moulin intégré à la machine »)
  ('grinder', 'Sage', 'Barista Express', false, 1, 1, 16, true, null, true),
  ('grinder', 'Sage', 'Barista Express Impress', false, 1, 1, 25, true, null, true),
  ('grinder', 'Sage', 'Barista Pro', false, 1, 1, 30, true, null, true),
  ('grinder', 'Sage', 'Barista Touch', false, 1, 1, 30, true, null, true),
  ('grinder', 'Sage', 'Barista Touch Impress', false, 1, null, null, true, null, true),
  ('grinder', 'De’Longhi', 'La Specialista Arte', false, 1, 1, 8, true, null, true),
  ('grinder', 'De’Longhi', 'La Specialista Prestigio', false, null, null, null, true, null, true),
  ('grinder', 'De’Longhi', 'Magnifica S', false, null, null, null, true, null, true),
  ('grinder', 'Philips', 'Série 2200', false, null, null, null, true, null, true),
  ('grinder', 'Philips', 'Série 3200', false, null, null, null, true, null, true),
  ('grinder', 'Jura', 'E8', false, null, null, null, true, null, true),
  ('grinder', 'Lelit', 'Kate', false, null, null, null, true, null, true),
  -- Machines
  ('machine', 'Lelit', 'Mara X', null, null, null, null, null, null, true),
  ('machine', 'Lelit', 'Elizabeth', null, null, null, null, null, null, true),
  ('machine', 'Lelit', 'Victoria', null, null, null, null, null, null, true),
  ('machine', 'Lelit', 'Kate', null, null, null, null, null, null, true),
  ('machine', 'Gaggia', 'Classic', null, null, null, null, null, null, true),
  ('machine', 'Gaggia', 'Classic Evo Pro', null, null, null, null, null, null, true),
  ('machine', 'Rancilio', 'Silvia Pro X', null, null, null, null, null, null, true),
  ('machine', 'Sage', 'Barista Express Impress', null, null, null, null, null, null, true),
  ('machine', 'Sage', 'Barista Pro', null, null, null, null, null, null, true),
  ('machine', 'Sage', 'Barista Touch', null, null, null, null, null, null, true),
  ('machine', 'Sage', 'Barista Touch Impress', null, null, null, null, null, null, true),
  ('machine', 'Sage', 'Bambino', null, null, null, null, null, null, true),
  ('machine', 'Sage', 'Dual Boiler', null, null, null, null, null, null, true),
  ('machine', 'Sage', 'Oracle', null, null, null, null, null, null, true),
  ('machine', 'De’Longhi', 'Dedica Arte', null, null, null, null, null, null, true),
  ('machine', 'De’Longhi', 'Stilosa', null, null, null, null, null, null, true),
  ('machine', 'De’Longhi', 'La Specialista Arte', null, null, null, null, null, null, true),
  ('machine', 'De’Longhi', 'La Specialista Prestigio', null, null, null, null, null, null, true),
  ('machine', 'De’Longhi', 'Magnifica S', null, null, null, null, null, null, true),
  ('machine', 'Philips', 'Série 2200', null, null, null, null, null, null, true),
  ('machine', 'Philips', 'Série 3200', null, null, null, null, null, null, true),
  ('machine', 'Jura', 'E8', null, null, null, null, null, null, true),
  ('machine', 'Profitec', 'Pro 400', null, null, null, null, null, null, true),
  ('machine', 'Profitec', 'Pro 600', null, null, null, null, null, null, true),
  ('machine', 'Profitec', 'Go', null, null, null, null, null, null, true),
  ('machine', 'ECM', 'Puristika', null, null, null, null, null, null, true),
  ('machine', 'ECM', 'Classika PID', null, null, null, null, null, null, true),
  ('machine', 'ECM', 'Synchronika', null, null, null, null, null, null, true),
  ('machine', 'ECM', 'Mechanika', null, null, null, null, null, null, true),
  ('machine', 'Rocket', 'Appartamento', null, null, null, null, null, null, true),
  ('machine', 'Rocket', 'Mozzafiato', null, null, null, null, null, null, true),
  ('machine', 'La Marzocco', 'Linea Mini', null, null, null, null, null, null, true),
  ('machine', 'La Marzocco', 'GS3', null, null, null, null, null, null, true),
  ('machine', 'Bezzera', 'Unica', null, null, null, null, null, null, true),
  ('machine', 'Bezzera', 'BZ13', null, null, null, null, null, null, true),
  ('machine', 'Quick Mill', 'Pippa', null, null, null, null, null, null, true),
  ('machine', 'Ascaso', 'Steel Duo', null, null, null, null, null, null, true),
  ('machine', 'Ascaso', 'Baby T', null, null, null, null, null, null, true),
  ('machine', 'Flair', '58', null, null, null, null, null, null, true),
  ('machine', 'Flair', 'Neo', null, null, null, null, null, null, true),
  ('machine', 'Cafelat', 'Robot', null, null, null, null, null, null, true),
  ('machine', 'Wacaco', 'Picopresso', null, null, null, null, null, null, true),
  ('machine', 'Bialetti', 'Moka Express', null, null, null, null, null, null, true)
on conflict (kind, lower(brand), lower(model)) do update set verified = true;
